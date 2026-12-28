'use strict';
const fs=require('node:fs'),path=require('node:path');
if(!process.versions.electron){const env={...process.env};delete env.ELECTRON_RUN_AS_NODE;const child=require('node:child_process').spawn(require('electron'),[__filename,...process.argv.slice(2)],{env,stdio:'inherit',windowsHide:true});child.on('exit',code=>process.exitCode=code??1);}
else{
    const {app,BrowserWindow}=require('electron'),assert=require('node:assert/strict');
    const directory=fs.mkdtempSync(path.resolve(__dirname,'../../docs/.local-history/verification-runs/native-phone-mic-'));
    app.disableHardwareAcceleration();app.setPath('userData',path.join(directory,'profile'));app.commandLine.appendSwitch('use-fake-device-for-media-stream');
    let window,phone,server,invite,phoneMic;const checks=[],errors=[],requests=[],voiceCalls=[];let modelCalls=0;
    const enroll=process.argv.includes('--enroll');
    const sleep=ms=>new Promise(r=>setTimeout(r,ms));const evaluate=code=>window.webContents.executeJavaScript(code,true),mobile=code=>phone.webContents.executeJavaScript(code,true);
    const until=async(code,run=evaluate)=>{for(let i=0;i<600;i++){if(await run(code))return;await sleep(50);}throw Error('Timed out: '+code);};
    const files=['experimental_word_llm_native_phone_mic_ui.js','experimental_word_llm_native_own_voice_ui.js','experimental_word_phone_mic_peer.js','experimental_word_llm_native_voice_ui.js','experimental_word_llm_native_island.html','experimental_word_llm_native.css','scripts/experimental/native_phone_mic.js','scripts/experimental/native_voice_replication.js','scripts/experimental/native_voice.js','scripts/experimental/native_preload.js','scripts/experimental/native_window.js','scripts/experimental/smoke_native_phone_mic.js','scripts/phone-mic/worker.mjs','scripts/phone-mic/site/client.js','scripts/phone-mic/site/peer.js','scripts/phone-mic/site/index.html','scripts/phone-mic/site/catalog.json','localization_catalog.js'];
    const hashes=Object.fromEntries(files.map(f=>[f,require('node:crypto').createHash('sha256').update(fs.readFileSync(path.resolve(__dirname,'../..',f))).digest('hex')]));
    function save(ok,error){fs.writeFileSync(path.join(directory,'summary.json'),JSON.stringify({ok,error,checks,errors,requests,hashes,modelCalls,voiceCalls,realApiCalls:0,physicalMicrophone:false,environment:'Windows Electron + second Chromium window; generated fake microphone; loopback HTTP secure-context; in-process Worker adapter; optional mocked voice creation/TTS, no Cloudflare deployment or Safari'},null,2));}
    const watchdog=setTimeout(()=>{save(false,'timeout');app.exit(1);},240000);
    app.whenReady().then(async()=>{
        const {default:worker,PhoneRooms}=await import('../phone-mic/worker.mjs');const broker=new PhoneRooms();
        const env={PROVIDER_TOKEN:'synthetic-provider-token',PHONE_ROOMS:{idFromName:v=>v,get:()=>broker},ASSETS:{fetch:async request=>{const file=new URL(request.url).pathname;const mime=file.endsWith('.js')?'text/javascript':file.endsWith('.json')?'application/json':'text/html';return new Response(fs.readFileSync(path.join(__dirname,'../phone-mic/site',file==='/'?'index.html':file.slice(1))),{headers:{'Content-Type':mime}});}}};
        const relay=async(url,options={})=>{requests.push({path:new URL(url).pathname,method:options.method||'GET'});return worker.fetch(new Request(url,options),env);};
        server=require('node:http').createServer(async(req,res)=>{try{const parts=[];for await(const p of req)parts.push(p);const body=Buffer.concat(parts);const response=await relay('https://phone.example'+req.url,{method:req.method,headers:req.headers,...(body.length?{body}:{})});
            res.writeHead(response.status,Object.fromEntries(response.headers));res.end(Buffer.from(await response.arrayBuffer()));}catch(_){res.writeHead(500);res.end();}});
        await new Promise(r=>server.listen(0,'127.0.0.1',r));const base='http://localhost:'+server.address().port;
        const service=require('./native_phone_mic').createPhoneMic({origin:'https://phone.example',providerToken:'synthetic-provider-token',fetcher:relay});
        phoneMic={dispose:()=>service.dispose(),async invoke(...args){const result=await service.invoke(...args);if(args[0]==='start'&&result.ok)invite=result.url;return result;}};
        const core=require('../../experimental_word_llm_native_runtime'),{createCurrentProfiles,createSession}=require('./native_store'),store=createCurrentProfiles(path.join(directory,'game'));
        assert.ok(store.save(core.create({name:'Fixture',self:'I',player:'you'},'ja',[0,0,0,0,0,0,0],require('./native_island').createIsland())).ok);
        const session=createSession({store,responder:{cancel(){},dispose(){},async reply(){modelCalls++;throw Error('No model calls');}}});
        const voiceDir=path.join(directory,'voice');
        const voiceFetch=async(url,options)=>{
            const body=JSON.parse(options.body);voiceCalls.push({kind:body.voice?.type||'tts',sourceBytes:body.voice?Buffer.from(body.voice.replicated.source_audio.data,'base64').length:0,consentBytes:body.voice?Buffer.from(body.voice.replicated.consent_audio.data,'base64').length:0});
            if(url.endsWith('/voices'))return new Response(JSON.stringify({id:'voice_phone_fixture',type:'replicated'}));
            const wav=Buffer.alloc(4844);wav.write('RIFF');wav.writeUInt32LE(wav.length-8,4);wav.write('WAVEfmt ',8);wav.writeUInt32LE(16,16);wav.writeUInt16LE(1,20);wav.writeUInt16LE(1,22);wav.writeUInt32LE(24000,24);wav.writeUInt32LE(48000,28);wav.writeUInt16LE(2,32);wav.writeUInt16LE(16,34);wav.write('data',36);wav.writeUInt32LE(4800,40);
            return new Response(JSON.stringify({output_audio:{data:wav.toString('base64')}}));
        };
        const voice=enroll?require('./native_voice').createVoice({directory:voiceDir,session,key:()=> 'synthetic-phone-voice-key',fetcher:voiceFetch}):{load:()=>({ok:true,value:require('../../experimental_word_llm_native_voice').fresh(),designs:[]}),cancel(){},dispose(){},async generate(){modelCalls++;throw Error('No TTS');}};
        window=require('./native_window').openWindow(session,{show:false,voice,phoneMic});window.webContents.setBackgroundThrottling(false);window.webContents.setAudioMuted(true);
        window.webContents.on('console-message',(_e,level,message)=>{if(level===3)errors.push(message);});
        await new Promise(r=>window.webContents.once('did-finish-load',r));await evaluate('NativeVoiceUI.ready');await evaluate('nativeMemory.voiceSetup([0,1,1,0,0,0,0])');
        phone=new BrowserWindow({show:false,width:390,height:844,webPreferences:{partition:'phone-mic-smoke',contextIsolation:true,nodeIntegration:false,sandbox:true}});
        phone.webContents.setBackgroundThrottling(false);phone.webContents.setAudioMuted(true);
        const media=phone.webContents.session;
        media.setPermissionCheckHandler((wc,permission,_origin,details)=>wc===phone.webContents&&permission==='media'&&details.mediaType==='audio'&&details.isMainFrame&&new URL(details.requestingUrl).origin===base);
        media.setPermissionRequestHandler((wc,permission,callback,details)=>callback(wc===phone.webContents&&permission==='media'&&details.isMainFrame&&details.mediaTypes?.length===1&&details.mediaTypes[0]==='audio'&&new URL(details.requestingUrl).origin===base));
        phone.webContents.on('console-message',(_e,level,message)=>{if(level===3)errors.push(message);});
        for(const locale of (process.argv.includes('--quick')?['ja']:core.locales)){
            const catalog=require('../../locales/'+locale+'.json');
            await evaluate(`GameI18n.setLanguage(${JSON.stringify(locale)});document.body.classList.remove('entry-active');document.getElementById('entry').hidden=true;document.getElementById('setup').hidden=false;NativeVoiceUI.mount(document.getElementById('setup-voice'),'robot',${JSON.stringify(locale)});document.getElementById('phone-mic').open=true;true`);
            assert.equal(await evaluate('document.querySelector("#phone-mic summary").textContent'),catalog['iPhoneをマイクにする']);
            assert.equal(await evaluate('document.getElementById("phone-mic-replay").textContent'),catalog['iPhoneの録音を聞く']);assert.ok(await evaluate('document.getElementById("phone-mic-replay").disabled'));
            assert.equal(await evaluate('document.getElementById("phone-mic-use-source").textContent'),catalog['声の見本に使う']);assert.equal(await evaluate('document.getElementById("phone-mic-use-consent").textContent'),catalog['同意文に使う']);
            for(const width of [1160,380]){window.setContentSize(width,1100);await sleep(60);await evaluate('document.getElementById("phone-mic").scrollIntoView()');assert.ok(await evaluate('document.documentElement.scrollWidth<=innerWidth+2'));fs.writeFileSync(path.join(directory,'pc-'+locale+'-'+width+'.png'),(await window.webContents.capturePage()).toPNG());}
            await phone.loadURL('about:blank');await phone.loadURL(base+'/#locale='+locale);await until('document.getElementById("title").textContent.length>0',mobile);
            assert.equal(await mobile('document.getElementById("title").textContent'),catalog['iPhoneをマイクにする']);assert.ok(await mobile('document.documentElement.scrollWidth<=innerWidth+2'));
            fs.writeFileSync(path.join(directory,'phone-'+locale+'.png'),(await phone.webContents.capturePage()).toPNG());
        }
        checks.push((process.argv.includes('--quick')?'Japanese':'seven languages')+': real game at two widths and phone Chromium at 390px; localized labels and no horizontal overflow');
        await evaluate("GameI18n.setLanguage('ja');NativeVoiceUI.mount(document.getElementById('setup-voice'),'robot','ja');document.getElementById('phone-mic').open=true;true");
        const instrumentation="globalThis.__pcs=[];globalThis.__contexts=[];globalThis.__clips=[];globalThis.MediaRecorder=class extends MediaRecorder{constructor(...a){super(...a);const parts=[];__clips.push(parts);this.addEventListener('dataavailable',e=>parts.push(e.data));}};globalThis.RTCPeerConnection=class extends RTCPeerConnection{constructor(...a){super(...a);__pcs.push(this);}};globalThis.AudioContext=class extends AudioContext{constructor(...a){super(...a);__contexts.push(this);}};true";
        await evaluate(instrumentation);
        const original=JSON.stringify(store.load());await evaluate('document.getElementById("phone-mic-connect").click();true');await until('!document.getElementById("phone-mic-qr").hidden');assert.ok(invite);
        assert.equal(await evaluate('document.getElementById("phone-mic-record").disabled'),true);
        await phone.loadURL('about:blank');await phone.loadURL(base+'/'+new URL(invite).hash);await until('!document.getElementById("connect").disabled',mobile);
        assert.equal(await mobile('location.hash'),'');await mobile(instrumentation);await mobile('document.getElementById("connect").click();true');await until('!document.getElementById("phone-mic-record").disabled');
        await until('document.getElementById("status").textContent.includes("PC")',mobile);await until('document.getElementById("phone-mic-level").value>0');
        checks.push('real RTCPeerConnection with empty ICE servers carries a generated microphone to the actual game; invitation fragment cleared and local audio meter moves');
        await evaluate('globalThis.__bgm=new Audio();__bgm.volume=0.37;audioManager.currentAudio=__bgm;true');
        await evaluate('document.getElementById("phone-mic-record").click();true');await until('NativeVoiceUI.recording');await sleep(2200);await evaluate('document.getElementById("phone-mic-finish").click();true');await until('!NativeVoiceUI.recording&&!document.getElementById("phone-mic-playback").hidden');
        assert.ok(await evaluate('!document.getElementById("phone-mic-replay").disabled&&document.getElementById("phone-mic-replay").getBoundingClientRect().height>20'));
        await evaluate('document.getElementById("phone-mic-replay").click();true');await until('document.getElementById("phone-mic-playback").currentTime>0.1');
        assert.equal(await evaluate('__bgm.muted'),true);
        await evaluate('globalThis.__replay=document.getElementById("phone-mic-playback");__replay.pause();true');await until('!__bgm.muted');
        await evaluate('__bgm.muted=true;void __replay.play();true');await until('!__replay.paused');await evaluate('__replay.pause();true');await sleep(60);assert.equal(await evaluate('__bgm.muted'),true);
        await evaluate('__bgm.muted=false;__replay.currentTime=0;void __replay.play();true');await until('__bgm.muted');await until('__replay.ended&&!__bgm.muted');
        await evaluate('void __replay.play();true');await until('__bgm.muted');
        await evaluate('Object.defineProperty(__replay,"error",{configurable:true,get:()=>({code:3})});__replay.dispatchEvent(new Event("error"));true');await until('!__bgm.muted');
        await evaluate('delete __replay.error;__replay.pause();true');assert.equal(await evaluate('__bgm.volume'),0.37);
        checks.push('explicit phone replay and native audio controls mute BGM; pause, natural end and injected playback-error state restore prior mute and preserve volume');
        const recordedPeak=await evaluate("(async()=>{const context=new OfflineAudioContext(1,1,24000),b=await context.decodeAudioData(await new Blob(__clips[0]).arrayBuffer());return b.getChannelData(0).reduce((peak,v)=>Math.max(peak,Math.abs(v)),0);})()");assert.ok(recordedPeak>0.001);
        assert.equal(JSON.stringify(store.load()),original);assert.equal(modelCalls,0);checks.push('game MediaRecorder captures remote audio, explicit local playback advances, game save unchanged and zero model/TTS calls');
        if(enroll){
            await evaluate('document.getElementById("phone-mic-use-source").click();true');await until('!NativeVoiceUI.recording');
            assert.ok(await evaluate('!document.getElementById("own-voice-source").nextElementSibling.getAttribute("src")'));
            await evaluate('document.getElementById("phone-mic-use-consent").click();true');await until('!NativeVoiceUI.recording');
            assert.ok(await evaluate('!!document.getElementById("own-voice-consent").nextElementSibling.getAttribute("src")'));
            assert.ok(await evaluate('document.getElementById("phone-mic-use-source").disabled'));
            await evaluate('document.getElementById("phone-mic-end").click();true');
            assert.ok(await evaluate('!document.getElementById("own-voice-consent").nextElementSibling.getAttribute("src")'));
            await evaluate('document.getElementById("phone-mic-connect").click();true');await until('!document.getElementById("phone-mic-qr").hidden');
            await phone.loadURL('about:blank');await phone.loadURL(base+'/'+new URL(invite).hash);await until('!document.getElementById("connect").disabled',mobile);
            await mobile('document.getElementById("connect").click();true');await until('!document.getElementById("phone-mic-record").disabled');
            await until('document.getElementById("phone-mic-level").value>0');
            await evaluate('document.getElementById("phone-mic-record").click();true');await until('NativeVoiceUI.recording');await sleep(2200);
            await evaluate('document.getElementById("phone-mic-finish").click();true');await until('!NativeVoiceUI.recording');
            await evaluate('document.getElementById("phone-mic-use-consent").click();true');await until('!NativeVoiceUI.recording');
            await evaluate('document.getElementById("phone-mic-record").click();true');await until('NativeVoiceUI.recording');await sleep(11200);
            await evaluate('document.getElementById("phone-mic-finish").click();true');await until('!NativeVoiceUI.recording');
            await evaluate('document.getElementById("phone-mic-use-source").click();true');await until('!NativeVoiceUI.recording');
            assert.ok(await evaluate('!!document.getElementById("own-voice-source").nextElementSibling.getAttribute("src")&&!!document.getElementById("own-voice-consent").nextElementSibling.getAttribute("src")'));
            assert.ok(await evaluate('document.getElementById("phone-mic-use-consent").disabled'));
            assert.ok(await evaluate('document.getElementById("own-voice-create").disabled'));assert.equal(voiceCalls.length,0);
            checks.push('short phone sample rejected; consent retained across next recording; phone assignment converts bounded PCM and sends nothing before consent');
            await evaluate('globalThis.__assigned=document.getElementById("own-voice-consent").nextElementSibling;void __assigned.play();void __replay.play();true');await until('!__assigned.paused&&!__replay.paused&&__bgm.muted');
            await evaluate('__replay.pause();true');await sleep(60);assert.equal(await evaluate('__bgm.muted'),true);
            await evaluate('__assigned.pause();true');await until('!__bgm.muted');
            await evaluate('void __assigned.play();true');await until('__bgm.muted');await evaluate('document.getElementById("own-voice").open=false;true');await until('!__bgm.muted');
            await evaluate('document.getElementById("own-voice").open=true;true');
            checks.push('overlapping phone and assigned playback keep BGM muted until the last pause; closing the own-voice panel restores BGM');
        }
        for(const language of (process.argv.includes('--quick')?['ja']:core.locales)){
            await evaluate(`GameI18n.setLanguage(${JSON.stringify(language)});document.getElementById('phone-mic-replay').textContent=GameI18n.translate('iPhoneの録音を聞く');true`);
            for(const width of [1160,380]){window.setContentSize(width,1100);await evaluate('document.getElementById("phone-mic-replay").scrollIntoView({block:"center"});true');await sleep(40);assert.ok(await evaluate('document.documentElement.scrollWidth<=innerWidth+2'));fs.writeFileSync(path.join(directory,'recorded-'+language+'-'+width+'.png'),(await window.webContents.capturePage()).toPNG());}
        }
        if(enroll){
            await evaluate("GameI18n.setLanguage('ja');document.getElementById('own-voice-approval').click();document.getElementById('own-voice-create').click();true");
            await until('!NativeVoiceUI.pending');assert.equal(voiceCalls.length,1);assert.equal(voiceCalls[0].kind,'replicated');assert.ok(voiceCalls[0].sourceBytes>=480044);assert.ok(voiceCalls[0].consentBytes>=48044);
            assert.deepEqual(voice.load().value.voices,{});assert.equal(await evaluate('document.getElementById("own-voice-approval").checked'),false);
            await evaluate('document.getElementById("voice-listen").click();true');await until('!NativeVoiceUI.pending');assert.equal(voiceCalls.length,2);
            await evaluate('document.getElementById("voice-apply").click();true');await until('document.getElementById("voice-status").textContent.length>0');
            const chosen=voice.load().value.voices.robot;assert.ok(chosen?.startsWith('design:'));
            assert.equal(require('./native_voice').createVoice({directory:voiceDir,session,key:()=> 'synthetic-phone-voice-key',fetcher:voiceFetch}).load().value.voices.robot,chosen);
            assert.equal(JSON.stringify(store.load()),original);checks.push('explicit adult consent uploads two phone recordings once through actual replication validation; candidate is not auto-selected; explicit mock TTS and apply persist without changing the game save');
        }
        await evaluate("GameI18n.setLanguage('ja');NativeVoiceUI.stop();true");
        assert.ok(await evaluate('document.getElementById("phone-mic-playback").hidden&&document.getElementById("phone-mic-replay").disabled'));
        if(!enroll)assert.match(await evaluate('document.getElementById("phone-mic-status").textContent'),/録音は残っていません/);
        assert.ok(await evaluate('!document.getElementById("own-voice-source").nextElementSibling.getAttribute("src")&&!document.getElementById("own-voice-consent").nextElementSibling.getAttribute("src")'));
        checks.push('visible replay button in seven catalogs and two widths; explicit click plays; clearing a recording on stop removes stale success and disables replay');
        await evaluate('document.getElementById("logo").click();true');await until('!document.getElementById("continue-game").hidden');
        await evaluate('document.getElementById("continue-game").click();true');await until('!document.getElementById("play").hidden');
        assert.equal(await evaluate('document.querySelector("#play #voice-menu")'),null);
        await evaluate('document.getElementById("back-title").click();true');await until('!document.getElementById("title-menu").hidden');
        await evaluate('document.getElementById("new-game").click();for(const i of [0,1,1,0,0,0,0])document.querySelectorAll("#question-choices button")[i].click();true');await until('!document.getElementById("voice-choice").disabled');
        await evaluate('document.getElementById("phone-mic").open=true;document.getElementById("phone-mic-connect").click();true');await until('!document.getElementById("phone-mic-qr").hidden');
        await phone.loadURL('about:blank');await phone.loadURL(base+'/'+new URL(invite).hash);await until('!document.getElementById("connect").disabled',mobile);await mobile('document.getElementById("connect").click();true');await until('!document.getElementById("phone-mic-record").disabled');
        const pulses=[],pulse=session.pulse;session.pulse=paused=>{pulses.push(paused);return pulse(paused);};
        const elapsedBeforeRecording=session.load().state.game.elapsed;
        await evaluate('document.getElementById("phone-mic-record").click();true');await until('NativeVoiceUI.recording');await sleep(400);pulses.length=0;await sleep(400);
        assert.ok(pulses.every(Boolean),'paused pulse flags: '+JSON.stringify(pulses));assert.equal(session.load().state.game.elapsed,elapsedBeforeRecording);
        await mobile('document.getElementById("stop").click();true');await until('!NativeVoiceUI.recording&&document.getElementById("phone-mic-playback").hidden&&document.getElementById("phone-mic-record").disabled');
        checks.push('real title resume, world pulse paused while recording; phone disconnect cancels recording, clears playback and requires explicit new pairing');
        assert.equal(modelCalls,0);assert.deepEqual(errors,[]);save(true,null);console.log(JSON.stringify({ok:true,directory,checks}));clearTimeout(watchdog);phone.close();window.close();server.close();app.quit();
    }).catch(async error=>{try{const debug="(async()=>({contexts:globalThis.__contexts?.map(c=>c.state),peers:await Promise.all((globalThis.__pcs||[]).map(async p=>({state:p.connectionState,tracks:p.getSenders().map(s=>s.track&&({enabled:s.track.enabled,muted:s.track.muted,state:s.track.readyState})),stats:[...(await p.getStats()).values()].filter(s=>['inbound-rtp','outbound-rtp','media-source'].includes(s.type)).map(s=>Object.fromEntries(['type','kind','bytesSent','bytesReceived','packetsReceived','audioLevel','totalAudioEnergy','totalSamplesReceived'].filter(k=>s[k]!==undefined).map(k=>[k,s[k]])))})))}))()";
            fs.writeFileSync(path.join(directory,'failure-diagnostics.json'),JSON.stringify({pc:await evaluate(debug),phone:await mobile(debug)},null,2));if(window)fs.writeFileSync(path.join(directory,'failure.png'),(await window.webContents.capturePage()).toPNG());}catch(_){}save(false,error.stack);console.error(error.stack,directory);clearTimeout(watchdog);phone?.close();window?.close();server?.close();app.exit(1);});
}
