'use strict';
const fs=require('node:fs'),path=require('node:path');
if(!process.versions.electron){const env={...process.env};delete env.ELECTRON_RUN_AS_NODE;const child=require('node:child_process').spawn(require('electron'),[__filename],{env,stdio:'inherit',windowsHide:true});child.on('exit',c=>process.exitCode=c??1);}
else{
    const {app}=require('electron'),assert=require('node:assert/strict'),crypto=require('node:crypto'),core=require('../../experimental_word_llm_native_runtime');
    const {createProfiles,createSession}=require('./native_store'),{createVoice}=require('./native_voice'),{openWindow}=require('./native_window');
    const root=path.resolve(__dirname,'../..'),directory=fs.mkdtempSync(path.join(root,'docs/.local-history/verification-runs/title-settings-')),checks=[],errors=[];
    const files=['experimental_word_llm_native_island.html','experimental_word_llm_native_island_ui.js','experimental_word_llm_native_island.css','experimental_word_llm_native_voice_ui.js','scripts/experimental/native_voice.js','scripts/experimental/native_window.js','scripts/experimental/smoke_native_title_settings.js','tests/experimental_word_llm_native.test.js','tests/experimental_word_llm_native_sealed.test.js','experimental_word_llm_native_sealed_ui.js'];
    const hashes=Object.fromEntries(files.map(f=>[f,crypto.createHash('sha256').update(fs.readFileSync(path.join(root,f))).digest('hex')]));
    app.disableHardwareAcceleration();app.setPath('userData',path.join(directory,'profile'));app.on('window-all-closed',()=>{});
    let window,models=0,tts=0;const sleep=ms=>new Promise(r=>setTimeout(r,ms)),evaluate=s=>window.webContents.executeJavaScript(s,true);
    async function until(fn){for(let i=0;i<600;i++){if(await fn())return;await sleep(40);}throw Error('Timeout');}
    const timer=setTimeout(()=>{fs.writeFileSync(path.join(directory,'timeout.json'),JSON.stringify({checks,errors}));app.exit(1);},240000);
    app.whenReady().then(async()=>{
        const file=path.join(root,'tests/experimental_word_llm_native_sealed.test.js'),req=require('node:module').createRequire(file),mod={exports:{}};
        new Function('require','module','__dirname',fs.readFileSync(file,'utf8')+'\nmodule.exports={connectionState,connectionPending};')(n=>n==='node:test'?{test(){}}:req(n),mod,path.dirname(file));
        for(const phase of ['room','duel'])for(const person of ['dealer','adventurer','building']){
            const state=mod.exports[phase==='duel'?'connectionPending':'connectionState'](person);if(state.game.walk.encounter)state.game.walk.encounter.phase='done';
            const commands=JSON.stringify(state.game.casino.commands),store=createProfiles(path.join(directory,phase,person,'save'));assert.ok(store.save(state).ok);
            const session=createSession({store,clock:()=>0,wallClock:()=>state.game.casino.now+10,responder:{cancel(){},dispose(){},async reply(){models++;throw Error('No model expected');}}});
            const voice=createVoice({directory:path.join(directory,phase,person,'voice'),session,fetcher:async()=>{tts++;throw Error('No TTS expected');}});
            assert.ok(voice.save({version:1,enabled:true,voices:{'mentor-adventurer':'Kore'}}).ok);
            window=openWindow(session,{show:false,voice});window.webContents.setBackgroundThrottling(false);window.webContents.on('console-message',event=>{if(event.level==='error')errors.push(event.message);});
            await until(()=>evaluate('!!window.NativeVoiceUI&&!document.getElementById("entry").hidden'));
            await evaluate('document.getElementById("logo").click();true');await until(()=>evaluate('!document.getElementById("continue-game").hidden&&!document.getElementById("voice-menu").hidden'));
            await evaluate('document.getElementById("voice-menu").open=true;document.getElementById("calendar-menu").open=true;true');
            assert.equal(await evaluate('document.getElementById("voice-panel").parentElement.id'),'title-voice');
            const parent=await evaluate('NativeVoiceUI.mount(document.createElement("div"),"mentor-adventurer","ja");document.getElementById("voice-panel").parentElement.id');assert.equal(parent,'title-voice');
            await evaluate('document.getElementById("calendar-zone").value="UTC";document.getElementById("calendar-zone").dispatchEvent(new Event("change"));true');await until(()=>session.load().state.game.calendarSettings?.zone==='UTC');
            await evaluate('document.getElementById("calendar-hemisphere").value="south";document.getElementById("calendar-hemisphere").dispatchEvent(new Event("change"));true');await until(()=>session.load().state.game.calendarSettings?.hemisphere==='south');
            await evaluate('document.getElementById("voice-choice").value="Puck";document.getElementById("voice-apply").click();true');await until(()=>voice.load().value.voices[state.game.origin.appearance]==='Puck');
            assert.equal(voice.load().value.voices['mentor-adventurer'],'Kore');
            assert.equal(await evaluate('(async()=>{const p=await nativeMemory.voiceLoad();p.value.voices["mentor-adventurer"]="Leda";return (await nativeMemory.voiceSave(p.value)).ok;})()'),false);
            assert.equal(await evaluate('(async()=> (await nativeMemory.voiceGenerate({kind:"design",species:"mentor-adventurer",locale:"ja",settings:NativeVoiceRules.design.fresh()})).ok)()'),false);
            await evaluate('document.getElementById("continue-game").click();true');await until(()=>evaluate('!document.getElementById("play").hidden'));
            await evaluate('Object.defineProperty(document,"hidden",{configurable:true,get:()=>false});true');
            for(const locale of core.locales){
                await evaluate('document.getElementById("locale").value='+JSON.stringify(locale)+';document.getElementById("locale").dispatchEvent(new Event("change"));true');await until(async()=>session.load().state.locale===locale&&await evaluate('!document.getElementById("calendar-zone").disabled'));
                await evaluate('NativeVoiceUI.sealed("unavailable-test-turn",0,0)');
                assert.equal(await evaluate('document.getElementById("voice-status").textContent'),require('../../locales/'+locale+'.json')['今は声が出せないみたい。文字でお話ししよう。']);
                for(const width of [1200,720]){window.setSize(width,850);assert.equal(await evaluate('document.querySelectorAll("#play #voice-menu,#play #calendar-menu,#mentor-voice-menu").length'),0);assert.ok(await evaluate('document.getElementById("voice-menu").getBoundingClientRect().height===0&&document.getElementById("calendar-menu").getBoundingClientRect().height===0&&document.getElementById("voice-status").parentElement.id==="chat-view"&&document.getElementById("voice-status").getBoundingClientRect().height>0'));checks.push({person,phase,locale,width});}
            }
            assert.equal(JSON.stringify(session.load().state.game.casino.commands),commands);assert.equal(voice.load().value.voices['mentor-adventurer'],'Kore');assert.deepEqual(session.load().state.game.calendarSettings,{zone:'UTC',hemisphere:'south'});
            const persisted=store.load();assert.ok(persisted.ok);assert.deepEqual(persisted.value.game.calendarSettings,{zone:'UTC',hemisphere:'south'});assert.deepEqual(persisted.value.game.casino.sealed,state.game.casino.sealed);
            window.destroy();session.dispose();
        }
        assert.equal(models,0);assert.equal(tts,0);assert.deepEqual(errors,[]);fs.writeFileSync(path.join(directory,'summary.json'),JSON.stringify({checks,errors,hashes,models,tts,environment:'Hidden real native renderer/IPC, isolated temporary saves and historical voice preferences; no real model/TTS/personal save'},null,2));console.log(JSON.stringify({directory,checks:checks.length,errors,models,tts}));clearTimeout(timer);app.exit(0);
    }).catch(error=>{errors.push(error.stack);fs.writeFileSync(path.join(directory,'summary.json'),JSON.stringify({checks,errors,hashes},null,2));console.error(directory,error);clearTimeout(timer);app.exit(1);});
}
