'use strict';
const fs=require('node:fs'),path=require('node:path');
if(!process.versions.electron){const env={...process.env};delete env.ELECTRON_RUN_AS_NODE;const child=require('node:child_process').spawn(require('electron'),[__filename],{env,stdio:'inherit',windowsHide:true});child.on('exit',c=>process.exitCode=c??1);}
else{
    const {app}=require('electron'),assert=require('node:assert/strict'),crypto=require('node:crypto'),core=require('../../experimental_word_llm_native_runtime');
    const {createProfiles,createSession}=require('./native_store'),{createVoice}=require('./native_voice'),{openWindow}=require('./native_window');
    const root=path.resolve(__dirname,'../..'),directory=fs.mkdtempSync(path.join(root,'docs/.local-history/verification-runs/title-settings-')),checks=[],errors=[];
    const files=['experimental_word_llm_native_island.html','experimental_word_llm_native_island_ui.js','experimental_word_llm_native_island.css','experimental_word_llm_native_voice_ui.js','experimental_word_llm_native_casino_ui.js','scripts/experimental/native_store.js','scripts/experimental/native_window.js','scripts/experimental/native_preload.js','scripts/experimental/smoke_native_title_settings.js'];
    const hash=()=>Object.fromEntries(files.map(f=>[f,crypto.createHash('sha256').update(fs.readFileSync(path.join(root,f))).digest('hex')])),hashes=hash();
    app.disableHardwareAcceleration();app.setPath('userData',path.join(directory,'profile'));app.on('window-all-closed',()=>{});
    let window,models=0,tts=0;const sleep=ms=>new Promise(r=>setTimeout(r,ms)),evaluate=s=>window.webContents.executeJavaScript(s,true);
    async function until(fn){for(let i=0;i<600;i++){if(await fn())return;await sleep(40);}throw Error('Timeout');}
    const report=()=>({checks,errors,hashes,endHashes:hash(),models,tts,environment:'Hidden native renderer/IPC; isolated copied legal saves, no real model/TTS/personal save'});
    const timer=setTimeout(()=>{fs.writeFileSync(path.join(directory,'timeout.json'),JSON.stringify(report()));app.exit(1);},600000);
    async function noPageScroll(){assert.ok(await evaluate('document.documentElement.scrollHeight<=innerHeight+1&&document.documentElement.scrollWidth<=innerWidth+1'));await evaluate('scrollTo(0,10000);true');assert.equal(await evaluate('scrollY'),0);}
    app.whenReady().then(async()=>{
        const file=path.join(root,'tests/experimental_word_llm_native_sealed.test.js'),req=require('node:module').createRequire(file),mod={exports:{}};
        new Function('require','module','__dirname',fs.readFileSync(file,'utf8')+'\nmodule.exports={connectionState,connectionPending};')(n=>n==='node:test'?{test(){}}:req(n),mod,path.dirname(file));
        for(const phase of ['room','duel'])for(const person of ['dealer','adventurer','building']){
            const state=mod.exports[phase==='duel'?'connectionPending':'connectionState'](person);if(state.game.walk.encounter)state.game.walk.encounter.phase='done';
            state.game.calendarSettings={zone:'UTC',hemisphere:'south'};
            const commands=JSON.stringify(state.game.casino.commands),store=createProfiles(path.join(directory,phase,person,'save'));assert.ok(store.save(state).ok);
            const session=createSession({store,clock:()=>0,wallClock:()=>state.game.casino.now+10,responder:{cancel(){},dispose(){},async reply(){models++;throw Error('No model expected');}}});
            const voice=createVoice({directory:path.join(directory,phase,person,'voice'),session,fetcher:async()=>{tts++;throw Error('No TTS expected');}});
            assert.ok(voice.save({version:1,enabled:true,voices:{'mentor-adventurer':'Kore',balloon:'Puck',robot:'Leda'}}).ok);const prior=voice.load().value;
            window=openWindow(session,{show:false,voice});window.webContents.setBackgroundThrottling(false);window.webContents.on('console-message',event=>{if(event.level==='error')errors.push(event.message);});
            await until(()=>evaluate('!!window.NativeVoiceUI&&!document.getElementById("entry").hidden'));
            await evaluate('document.getElementById("logo").click();true');await until(()=>evaluate('!document.getElementById("continue-game").hidden'));
            assert.equal(await evaluate('document.querySelectorAll("#voice-menu,#title-voice,#calendar-menu,#calendar-zone,#calendar-hemisphere").length'),0);
            assert.equal(await evaluate('typeof nativeMemory.calendarSettings'),'undefined');assert.equal(session.calendarSettings({zone:'Asia/Tokyo',hemisphere:'north'}).ok,false);
            assert.equal(await evaluate('(async()=> (await nativeMemory.voiceSave((await nativeMemory.voiceLoad()).value)).ok)()'),false);
            for(const kind of ['preview','design','replicate'])assert.equal(await evaluate('(async()=> (await nativeMemory.voiceGenerate({kind:'+JSON.stringify(kind)+',voice:"Puck",species:"robot",locale:"ja"})).ok)()'),false);
            await noPageScroll();
            if(phase==='room'){
                await evaluate('document.getElementById("new-game").click();true');await until(()=>evaluate('!document.getElementById("questions").hidden'));
                for(let i=0;i<7;i++)await evaluate('document.querySelector("#question-choices button").click();true');
                await until(()=>evaluate('!document.getElementById("setup").hidden&&!document.getElementById("voice-choice").disabled'));
                assert.equal(await evaluate('document.getElementById("voice-panel").parentElement.id'),'setup-voice');
                await evaluate('NativeVoiceUI.mount(document.createElement("div"),"robot","ja");true');assert.equal(await evaluate('document.getElementById("voice-panel").parentElement.id'),'setup-voice');
                await evaluate('document.getElementById("voice-choice").value="Charon";document.getElementById("voice-apply").click();true');
                const species=require('../../experimental_word_start_questions').resolve([0,0,0,0,0,0,0]).appearance;
                await until(()=>voice.load().value.voices[species]==='Charon');
                for(const [id,value]of Object.entries(prior.voices))if(id!==species)assert.equal(voice.load().value.voices[id],value);
                await noPageScroll();await evaluate('document.getElementById("back-title").click();true');await until(()=>evaluate('!document.getElementById("entry").hidden'));
                assert.equal(await evaluate('(async()=> (await nativeMemory.voiceSave((await nativeMemory.voiceLoad()).value)).ok)()'),false);
                checks.push({person,phase:'new-setup-only',species});
            }
            const selected=voice.load().value;
            await evaluate('document.getElementById("continue-game").click();true');await until(()=>evaluate('!document.getElementById("play").hidden'));
            await evaluate('Object.defineProperty(document,"hidden",{configurable:true,get:()=>false});true');
            assert.equal(await evaluate('document.getElementById("casino-panel")'),null);
            for(const locale of core.locales){
                await evaluate('document.getElementById("locale").value='+JSON.stringify(locale)+';document.getElementById("locale").dispatchEvent(new Event("change"));true');await until(()=>session.load().state.locale===locale);
                await until(async()=>await evaluate('document.getElementById("native-card-generation-note").textContent')===require('../../locales/'+locale+'.json')['shared.worldCost']);
                await evaluate('NativeVoiceUI.sealed("unavailable-test-turn",0,0)');
                assert.equal(await evaluate('document.getElementById("voice-status").textContent'),require('../../locales/'+locale+'.json')['今は声が出せないみたい。文字でお話ししよう。']);
                for(const [width,height]of [[1200,850],[720,850],[420,560]]){
                    window.setSize(width,height);await until(()=>evaluate('innerWidth<='+width+'&&innerWidth>='+Math.max(360,width-50)));await noPageScroll();
                    const geometry=await evaluate('(()=>{const r=id=>{const a=document.getElementById(id).getBoundingClientRect();return {x:a.x,y:a.y,w:a.width,h:a.height,b:a.bottom,r:a.right};};return {height:innerHeight,width:innerWidth,chat:r("chat-view"),compose:r("compose"),send:r("send"),world:r("terrarium"),input:r("input"),voice:r("voice-status")};})()');
                    for(const id of ['chat','compose','send','world','input']){assert.ok(geometry[id].h>20,JSON.stringify({id,geometry}));assert.ok(geometry[id].y>=-1&&geometry[id].b<=geometry.height+1&&geometry[id].r<=geometry.width+1,JSON.stringify({id,geometry}));}
                    assert.ok(geometry.send.b<=geometry.chat.b-3&&geometry.compose.b<=geometry.chat.b-3,JSON.stringify(geometry));
                    assert.ok(geometry.voice.h>0);checks.push({person,phase,locale,width,height,geometry});
                }
                assert.deepEqual(session.load().state.game.calendarSettings,{zone:'UTC',hemisphere:'south'});
            }
            if(phase==='room'&&person==='dealer'){fs.writeFileSync(path.join(directory,'room-narrow.png'),(await window.webContents.capturePage()).toPNG());
                for(const id of ['tab-diary','tab-stars']){await evaluate('document.getElementById('+JSON.stringify(id)+').click();true');await noPageScroll();assert.ok(await evaluate('document.getElementById("workspace").getBoundingClientRect().height>100'));}
                await evaluate('document.getElementById("tab-chat").click();true');
                await evaluate('document.getElementById("input").value="今できることを教えて";document.getElementById("compose").requestSubmit();true');await until(()=>evaluate('NativeReferenceUI.opened'));await noPageScroll();assert.ok(await evaluate('(()=>{const b=document.getElementById("send").getBoundingClientRect(),c=document.getElementById("chat-view").getBoundingClientRect();return b.bottom<=innerHeight&&b.bottom<=c.bottom-3;})()'));await evaluate('NativeReferenceUI.close();true');await noPageScroll();}
            assert.equal(await evaluate('(async()=> (await nativeMemory.voiceSave((await nativeMemory.voiceLoad()).value)).ok)()'),false);
            assert.deepEqual(voice.load().value,selected);assert.equal(JSON.stringify(session.load().state.game.casino.commands),commands);
            const persisted=store.load();assert.ok(persisted.ok);assert.deepEqual(persisted.value.game.calendarSettings,{zone:'UTC',hemisphere:'south'});assert.deepEqual(persisted.value.game.casino.sealed,state.game.casino.sealed);
            window.destroy();session.dispose();
        }
        assert.equal(models,0);assert.equal(tts,0);assert.deepEqual(errors,[]);assert.deepEqual(hash(),hashes);fs.writeFileSync(path.join(directory,'summary.json'),JSON.stringify(report(),null,2));console.log(JSON.stringify({directory,checks:checks.length,errors,models,tts}));clearTimeout(timer);app.exit(0);
    }).catch(error=>{errors.push(error.stack);fs.writeFileSync(path.join(directory,'summary.json'),JSON.stringify(report(),null,2));console.error(directory,error);clearTimeout(timer);app.exit(1);});
}
