'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const root=path.resolve(__dirname,'../..');
if(!process.versions.electron){
    const directory=fs.mkdtempSync(path.join(root,'docs/.local-history/verification-runs/native-phone-config-'));
    const env={...process.env};for(const name of ['ELECTRON_RUN_AS_NODE','WORD_PHONE_MIC_ORIGIN','WORD_PHONE_MIC_PROVIDER_TOKEN','WORD_GEMINI_TTS_KEY'])delete env[name];
    (async()=>{
        for(const phase of ['seed','launch'])await new Promise((resolve,reject)=>{
            const child=require('node:child_process').spawn(require('electron'),[__filename,directory,phase],{env,stdio:'inherit',windowsHide:true});
            child.on('error',reject);child.on('exit',code=>code===0?resolve():reject(Error('Fixture phase failed: '+phase)));
        });
        console.log(JSON.stringify({directory,...JSON.parse(fs.readFileSync(path.join(directory,'summary.json')))}));
    })().catch(error=>{console.error(error.message);process.exitCode=1;});
}else{
    const {app,safeStorage,BrowserWindow}=require('electron'),directory=process.argv[2],phase=process.argv[3];
    const appData=path.join(directory,'appdata'),profile=path.join(appData,'AIPetGame-WordLearning-LLMNative');
    fs.mkdirSync(appData,{recursive:true});app.disableHardwareAcceleration();app.setPath('appData',appData);app.setPath('userData',profile);
    const config=require('./native_phone_mic_config'),key='ab'.repeat(32),checks=[];let modelCalls=0,ttsCalls=0,starts=0;
    const hashes=Object.fromEntries(['scripts/experimental/native_electron.js','scripts/experimental/native_phone_mic_config.js','scripts/experimental/native_phone_mic.js','scripts/experimental/native_window.js','scripts/experimental/native_preload.js','experimental_word_llm_native_phone_mic_ui.js','scripts/experimental/smoke_native_phone_config.js'].map(file=>[file,require('node:crypto').createHash('sha256').update(fs.readFileSync(path.join(root,file))).digest('hex')]));
    const report=(ok,error)=>fs.writeFileSync(path.join(directory,'summary.json'),JSON.stringify({ok,error,checks,hashes,starts,modelCalls,ttsCalls,personalSaveRead:false,realNetwork:false,syntheticCredential:true},null,2));
    const watchdog=setTimeout(()=>{report(false,'timeout');app.exit(1);},120000);
    if(phase==='seed')app.whenReady().then(()=>{
        assert.ok(config.save(profile,safeStorage,key).ok);
        const core=require('../../experimental_word_llm_native_runtime');
        assert.ok(require('./native_store').createCurrentProfiles(profile).save(core.create({name:'Fixture',self:'I',player:'you'},'ja',[0,0,0,0,0,0,0],require('./native_island').createIsland())).ok);
        clearTimeout(watchdog);app.quit();
    }).catch(()=>app.exit(1));
    else{
        const mock=(name,exports)=>{const id=require.resolve(name);require.cache[id]={id,filename:id,loaded:true,exports};};
        mock('./native_voice_key',{loadKey:async()=>''});
        mock('./gemini_reply',{createResponder:()=>({prepare:()=>({ok:true}),cancel(){},dispose(){},async reply(){modelCalls++;return {ok:false,error:'disabled'};}})});
        const playtests=require('./playtest_store'),originalRecorder=playtests.createRecorder;
        playtests.createRecorder=options=>originalRecorder({...options,directory:path.join(directory,'playtests')});
        const voice=require('./native_voice'),originalVoice=voice.createVoice;
        voice.createVoice=options=>{const value=originalVoice(options);value.generate=async()=>{ttsCalls++;return {ok:false,error:'missing'};};return value;};
        const service=require('./native_phone_mic'),originalService=service.createPhoneMic;
        service.createPhoneMic=options=>{
            assert.equal(options.origin,config.ORIGIN);assert.equal(options.providerToken,key);
            assert.equal(process.env.WORD_PHONE_MIC_PROVIDER_TOKEN,undefined);checks.push('fresh normal entrypoint loads encrypted provider configuration without environment setup');
            let relay;
            const value=originalService({...options,fetcher:async(url,init)=>{
                if(!relay){const module=await import('../phone-mic/worker.mjs'),broker=new module.PhoneRooms();relay=(url,init)=>module.default.fetch(new Request(url,init),{PROVIDER_TOKEN:key,PHONE_ROOMS:{idFromName:v=>v,get:()=>broker}});}
                return relay(url,init);
            }});
            return {dispose:()=>value.dispose(),async invoke(...args){const result=await value.invoke(...args);if(args[0]==='start'&&result.ok)starts++;return result;}};
        };
        const windows=require('./native_window'),originalWindow=windows.openWindow;
        windows.openWindow=(session,options)=>originalWindow(session,{...options,show:false});
        app.on('browser-window-created',(_event,window)=>{window.webContents.setAudioMuted(true);window.webContents.setBackgroundThrottling(false);
            window.webContents.once('did-finish-load',async()=>{
                const run=code=>window.webContents.executeJavaScript(code,true),sleep=ms=>new Promise(r=>setTimeout(r,ms));
                const until=async code=>{for(let i=0;i<400;i++){if(await run(code))return;await sleep(50);}throw Error('Fixture UI timeout');};
                try{
                    await until('!!window.NativeVoiceUI');await run('NativeVoiceUI.ready');
                    await run('document.getElementById("logo").click();document.getElementById("new-game").click();true');
                    for(let i=0;i<7;i++)await run('document.querySelector("#question-choices button").click();true');
                    await until('!document.getElementById("setup").hidden');
                    const qr=async()=>{await run('document.getElementById("phone-mic").open=true;document.getElementById("phone-mic-connect").click();true');await until('!document.getElementById("phone-mic-qr").hidden');await run('document.getElementById("phone-mic-end").click();true');};
                    await qr();checks.push('actual New Game questions and setup create a QR through the normal main and IPC');
                    await run('document.getElementById("logo").click();document.getElementById("continue-game").click();true');
                    await until('!document.getElementById("play").hidden');await qr();
                    checks.push('actual Continue flow reuses the same configuration and creates another isolated QR');
                    assert.equal(starts,2);assert.equal(ttsCalls,0);
                    const state=require('./native_store').createCurrentProfiles(profile).load();assert.ok(state.ok);assert.equal(state.value.character.name,'Fixture');
                    checks.push('fixture character retained; personal storage and real model/TTS endpoints not used');
                    report(true);clearTimeout(watchdog);window.close();app.quit();
                }catch(error){report(false,error.message);clearTimeout(watchdog);app.exit(1);}
            });
        });
        require('./native_electron');
    }
}
