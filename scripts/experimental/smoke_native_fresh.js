'use strict';
const fs=require('node:fs'),path=require('node:path');
if(!process.versions.electron){const env={...process.env};delete env.ELECTRON_RUN_AS_NODE;let output='';
    const child=require('node:child_process').spawn(require('electron'),[__filename],{env,stdio:['ignore','pipe','pipe'],windowsHide:true});
    child.stdout.on('data',chunk=>{output+=chunk;process.stdout.write(chunk);});child.stderr.on('data',chunk=>process.stderr.write(chunk));
    child.on('exit',code=>process.exitCode=code===0&&output.includes('"ok":true,"directory":')?0:1);child.on('error',e=>{console.error(e.message);process.exitCode=1;});
}else{
    const assert=require('node:assert/strict'),{app}=require('electron'),base=require('../../experimental_word_llm_native'),{createProfiles,createCurrentProfiles,createSession}=require('./native_store');
    const directory=fs.mkdtempSync(path.resolve(__dirname,'../../docs/.local-history/verification-runs/native-fresh-'));
    app.disableHardwareAcceleration();app.setPath('userData',path.join(directory,'profile'));
    let window,session;const errors=[],checks=[],sleep=ms=>new Promise(r=>setTimeout(r,ms));
    const timer=setTimeout(()=>{fs.writeFileSync(path.join(directory,'timeout.json'),JSON.stringify({checks,errors}));app.exit(1);},60000);
    const evaluate=code=>window.webContents.executeJavaScript(code);
    const until=async code=>{for(let n=0;n<400;n++){if(await evaluate(code))return;await sleep(30);}throw Error('Timeout '+code);};
    app.whenReady().then(async()=>{
        const saves=path.join(directory,'saves'),old=createProfiles(saves);assert.ok(old.save(base.create({name:'Retired',self:'I',player:'you'},'en')).ok);
        assert.ok(old.create(base.create({name:'Also retired',self:'I',player:'you'},'en')).ok);
        // Old corrupt pointers must not stop the new title from being usable.
        fs.writeFileSync(path.join(saves,'native-active-character.json'),'{retired invalid');
        session=createSession({store:createCurrentProfiles(saves),responder:{cancel(){},dispose(){},async reply(){throw Error('No model call expected');}}});
        window=require('./native_window').openWindow(session,{show:false});window.webContents.on('console-message',(_e,level,message)=>{if(level>=3)errors.push(message);});
        await until('document.getElementById("logo") && !document.getElementById("logo").hidden');
        await evaluate('document.getElementById("logo").click()');
        await until('!document.getElementById("title-menu").hidden');
        assert.ok(await evaluate('document.getElementById("continue-game").hidden && !document.getElementById("new-game").hidden'));
        assert.deepEqual(session.characters().characters,[]);checks.push('all retired profiles excluded; fresh title without continue');
        await evaluate('new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))');await sleep(250);
        fs.writeFileSync(path.join(directory,'fresh-title.png'),(await window.webContents.capturePage()).toPNG());
        await evaluate('document.getElementById("new-game").click()');await until('!document.getElementById("questions").hidden');
        for(let n=0;n<7;n++)await evaluate('document.querySelector("#question-choices button").click()');
        assert.ok(await evaluate('!document.getElementById("setup").hidden'));checks.push('new game traverses all seven questions into character setup');
        const created=await evaluate('window.nativeMemory.create({name:"New",self:"I",player:"you"},"en",[0,0,0,0,0,0,0])');assert.ok(created.ok);assert.equal(created.state.turns.length,0);assert.equal(created.state.character.name,'New');
        const reloaded=createCurrentProfiles(saves).load();assert.ok(reloaded.ok);assert.equal(reloaded.value.character.name,'New');assert.deepEqual(createCurrentProfiles(saves).list().characters,[{id:'original',name:'New'}]);checks.push('newly created progress persists and never reimports retired characters');
        assert.deepEqual(errors,[]);fs.writeFileSync(path.join(directory,'summary.json'),JSON.stringify({ok:true,checks,errors},null,2));console.log(JSON.stringify({ok:true,directory,checks,errors}));clearTimeout(timer);window.destroy();app.quit();
    }).catch(error=>{errors.push(error.stack||String(error));fs.writeFileSync(path.join(directory,'summary.json'),JSON.stringify({ok:false,checks,errors},null,2));console.error(directory,error.stack);clearTimeout(timer);app.exit(1);});
}
