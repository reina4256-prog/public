'use strict';
const fs=require('node:fs'),path=require('node:path');
if(!process.versions.electron){
    const env={...process.env};delete env.ELECTRON_RUN_AS_NODE;
    const child=require('node:child_process').spawn(require('electron'),[__filename],{env,stdio:'inherit',windowsHide:true});child.on('exit',code=>process.exitCode=code??1);child.on('error',()=>process.exitCode=1);
}else{
    const {app}=require('electron'),assert=require('node:assert/strict');
    const directory=fs.mkdtempSync(path.resolve(__dirname,'../../docs/.local-history/verification-runs/native-own-voice-'));
    app.disableHardwareAcceleration();app.setPath('userData',path.join(directory,'profile'));
    // Chromium-generated audio only; never open the user's physical microphone.
    app.commandLine.appendSwitch('use-fake-device-for-media-stream');
    const checks=[],errors=[],calls=[];let window,voice;const sleep=ms=>new Promise(r=>setTimeout(r,ms));
    const evaluate=code=>window.webContents.executeJavaScript(code,true);
    const until=async code=>{for(let i=0;i<500;i++){if(await evaluate(code))return;await sleep(30);}throw Error('Timed out: '+code);};
    const sourceFiles=['experimental_word_llm_native_own_voice_ui.js','experimental_word_llm_native_voice_ui.js','experimental_word_llm_native_island_ui.js','experimental_word_llm_native_island.html','experimental_word_llm_native.css','scripts/experimental/native_voice.js','scripts/experimental/native_voice_replication.js','scripts/experimental/native_voice_designs.js','scripts/experimental/native_window.js','scripts/experimental/smoke_native_own_voice.js','localization_catalog.js',...['ja','en','zh-CN','ru','es-ES','pt-BR','de'].map(l=>'locales/'+l+'.json')];
    const hashes=Object.fromEntries(sourceFiles.map(f=>[f,require('node:crypto').createHash('sha256').update(fs.readFileSync(path.resolve(__dirname,'../..',f))).digest('hex')]));
    const save=(ok,error)=>fs.writeFileSync(path.join(directory,'summary.json'),JSON.stringify({ok,error,checks,errors,calls,hashes,realApiCalls:0,physicalMicrophone:false},null,2));
    const timer=setTimeout(()=>{save(false,'timeout');app.exit(1);},180000);
    app.whenReady().then(async()=>{
        const core=require('../../experimental_word_llm_native_runtime'),{createCurrentProfiles,createSession}=require('./native_store'),store=createCurrentProfiles(path.join(directory,'game'));
        const state=core.create({name:'Fixture',self:'I',player:'you'},'ja',[0,0,0,0,0,0,0],require('./native_island').createIsland());assert.ok(store.save(state).ok);
        const session=createSession({store,responder:{cancel(){},dispose(){},async reply(){throw Error('Conversation must not run');}}});
        const voiceDir=path.join(directory,'voice');
        const fetcher=async(url,options)=>{
            const body=JSON.parse(options.body);calls.push({kind:body.voice?.type||'tts',model:body.voice?.model||body.model,sourceBytes:body.voice?Buffer.from(body.voice.replicated.source_audio.data,'base64').length:0,consentBytes:body.voice?Buffer.from(body.voice.replicated.consent_audio.data,'base64').length:0});
            if(url.endsWith('/voices'))return new Response(JSON.stringify({id:'voice_smoke_personal',type:'replicated'}));
            const wav=Buffer.alloc(4844);wav.write('RIFF');wav.writeUInt32LE(wav.length-8,4);wav.write('WAVEfmt ',8);wav.writeUInt32LE(16,16);wav.writeUInt16LE(1,20);wav.writeUInt16LE(1,22);wav.writeUInt32LE(24000,24);wav.writeUInt32LE(48000,28);wav.writeUInt16LE(2,32);wav.writeUInt16LE(16,34);wav.write('data',36);wav.writeUInt32LE(4800,40);
            return new Response(JSON.stringify({output_audio:{data:wav.toString('base64')}}));
        };
        voice=require('./native_voice').createVoice({directory:voiceDir,session,key:()=> 'private-smoke-key',fetcher});
        window=require('./native_window').openWindow(session,{show:false,voice});window.webContents.setBackgroundThrottling(false);window.webContents.setAudioMuted(true);
        window.webContents.on('console-message',(_e,level,message)=>{if(level===3)errors.push(message);});
        await new Promise(r=>window.webContents.once('did-finish-load',r));await until('!!window.NativeVoiceUI&&!!document.getElementById("own-voice")');
        await evaluate('NativeVoiceUI.ready');await evaluate('nativeMemory.voiceSetup([0,1,1,0,0,0,0])');
        for(const locale of core.locales){
            const catalog=require('../../locales/'+locale+'.json');
            await evaluate(`GameI18n.setLanguage(${JSON.stringify(locale)});document.body.classList.remove('entry-active');document.getElementById('entry').hidden=true;document.getElementById('setup').hidden=false;NativeVoiceUI.mount(document.getElementById('setup-voice'),'robot',${JSON.stringify(locale)});document.getElementById('own-voice').open=true;true`);
            assert.equal(await evaluate('document.querySelector("#own-voice summary").textContent'),catalog['マイクで自分の声をつくる']);
            assert.ok(await evaluate('document.getElementById("own-voice-create").disabled'));
            for(const width of [1160,380]){window.setContentSize(width,1100);await sleep(80);await evaluate('document.getElementById("own-voice").scrollIntoView()');
                assert.ok(await evaluate('document.documentElement.scrollWidth<=innerWidth+2'));
                fs.writeFileSync(path.join(directory,locale+'-'+width+'.png'),(await window.webContents.capturePage()).toPNG());}
        }
        checks.push('seven locales at desktop and narrow widths: labels localized, no horizontal overflow, upload disabled');
        assert.equal(calls.length,0);
        // Opening the app performs its normal resume bookkeeping before voice operations.
        const original=JSON.stringify(store.load());
        await evaluate("GameI18n.setLanguage('ja');NativeVoiceUI.mount(document.getElementById('setup-voice'),'robot','ja');document.getElementById('own-voice').open=true;document.getElementById('own-voice-connect').click();true");
        await until('!document.getElementById("own-voice-connect").disabled');
        assert.ok(await evaluate('document.getElementById("own-voice-device").options.length>1'));
        assert.equal(await evaluate("navigator.mediaDevices.getUserMedia({video:true}).then(s=>{s.getTracks().forEach(t=>t.stop());return false;},()=>true)"),true);
        assert.equal(await evaluate("navigator.mediaDevices.getUserMedia({audio:{deviceId:{exact:'missing-fixture-device'}},video:false}).then(s=>{s.getTracks().forEach(t=>t.stop());return false;},()=>true)"),true);
        await evaluate('document.getElementById("own-voice-source").click();true');await until('!document.getElementById("own-voice-finish").disabled');
        await evaluate('NativeVoiceUI.stop();true');assert.ok(await evaluate('document.getElementById("own-voice-finish").disabled&&!NativeVoiceUI.pending'));
        checks.push('camera permission and missing microphone rejected; cancel closes active microphone without uploading');
        await evaluate('globalThis.__bgm=new Audio();__bgm.volume=0.37;audioManager.currentAudio=__bgm;true');
        for(const [id,ms]of [['source',11200],['consent',2200]]){
            await evaluate(`document.getElementById('own-voice-${id}').click();true`);await until('!document.getElementById("own-voice-finish").disabled');assert.equal(await evaluate('__bgm.muted'),true);await sleep(ms);
            await evaluate('document.getElementById("own-voice-finish").click();true');await until('!document.getElementById("own-voice-source").disabled');
            assert.equal(await evaluate('__bgm.muted'),false);
            assert.ok(await evaluate(`!!document.getElementById('own-voice-${id}').nextElementSibling.getAttribute('src')`));
        }
        await evaluate('globalThis.__sample=document.getElementById("own-voice-source").nextElementSibling;globalThis.__consent=document.getElementById("own-voice-consent").nextElementSibling;void __sample.play();true');await until('__sample.currentTime>0.1&&__bgm.muted');
        await evaluate('void __consent.play();true');await until('__sample.paused&&!__consent.paused&&__bgm.muted');
        await evaluate('__consent.pause();true');await until('!__bgm.muted');
        await evaluate('__bgm.muted=true;void __consent.play();true');await until('!__consent.paused');await evaluate('__consent.pause();true');await sleep(60);assert.equal(await evaluate('__bgm.muted'),true);
        await evaluate('__bgm.muted=false;void __consent.play();true');await until('__bgm.muted');await evaluate('__consent.currentTime=__consent.duration-0.05;true');await until('__consent.ended&&!__bgm.muted');
        assert.equal(await evaluate('__bgm.volume'),0.37);checks.push('recording and both real local players mute BGM; switching, pause and natural end restore prior mute without changing volume');
        assert.equal(calls.length,0);assert.ok(await evaluate('document.getElementById("own-voice-create").disabled'));checks.push('real Chromium MediaRecorder captures generated fake microphone audio into two local PCM clips without network');
        await evaluate('document.getElementById("own-voice-approval").click();document.getElementById("own-voice-create").click();true');await until('!NativeVoiceUI.pending');
        assert.equal(calls.length,1);assert.equal(calls[0].kind,'replicated');assert.deepEqual(voice.load().value.voices,{});
        assert.equal(await evaluate('document.getElementById("own-voice-approval").checked'),false);
        await evaluate('document.getElementById("voice-listen").click();true');await until('!NativeVoiceUI.pending');assert.equal(calls.length,2);
        await evaluate('document.getElementById("voice-apply").click();true');await until('document.getElementById("voice-status").textContent.length>0');
        const selected=voice.load().value.voices.robot;assert.ok(selected?.startsWith('design:'));
        assert.equal(require('./native_voice').createVoice({directory:voiceDir,session,key:()=> 'private-smoke-key',fetcher}).load().value.voices.robot,selected);
        assert.equal(JSON.stringify(store.load()),original);checks.push('explicit upload registers one candidate, explicit preview makes one TTS, explicit assignment persists across service restart; game save unchanged');
        // Resume through the actual title handler and verify that recording pauses world actions.
        await evaluate('document.getElementById("logo").click();true');await until('!document.getElementById("continue-game").hidden');
        await evaluate('document.getElementById("continue-game").click();true');await until('!document.getElementById("play").hidden');
        assert.equal(await evaluate('document.querySelector("#play #voice-menu")'),null);
        await evaluate('document.getElementById("back-title").click();true');await until('!document.getElementById("title-menu").hidden');
        await evaluate('document.getElementById("new-game").click();for(const i of [0,1,1,0,0,0,0])document.querySelectorAll("#question-choices button")[i].click();document.getElementById("own-voice").open=true;true');
        const elapsedBeforeRecording=session.load().state.game.elapsed;
        const pulses=[],pulse=session.pulse;session.pulse=paused=>{pulses.push(paused);return pulse(paused);};
        await evaluate('document.getElementById("own-voice-source").click();true');await until('!document.getElementById("own-voice-finish").disabled');
        pulses.length=0;await sleep(400);
        assert.ok(pulses.every(Boolean),'paused pulse flags: '+JSON.stringify(pulses));assert.equal(session.load().state.game.elapsed,elapsedBeforeRecording);
        await evaluate('document.getElementById("question-retry").click();true');await until('!NativeVoiceUI.recording&&!document.getElementById("questions").hidden');assert.equal(calls.length,2);checks.push('existing character resumes, new-setup-only microphone recording leaves world stopped; rewriting cancels recording without extra generation');
        assert.deepEqual(errors,[]);save(true,null);console.log(JSON.stringify({ok:true,directory,checks}));clearTimeout(timer);window.close();app.quit();
    }).catch(async error=>{try{fs.writeFileSync(path.join(directory,'failure.png'),(await window.webContents.capturePage()).toPNG());}catch(_){}save(false,error.stack);console.error(error.stack,directory);clearTimeout(timer);app.exit(1);});
}
