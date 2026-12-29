'use strict';
const fs=require('node:fs'),path=require('node:path');
if(!process.versions.electron){const env={...process.env};delete env.ELECTRON_RUN_AS_NODE;const child=require('node:child_process').spawn(require('electron'),[__filename],{env,stdio:'inherit',windowsHide:true});child.on('exit',c=>process.exitCode=c??1);}
else{
    const {app}=require('electron'),assert=require('node:assert/strict'),crypto=require('node:crypto');
    const root=path.resolve(__dirname,'../..'),directory=fs.mkdtempSync(path.join(root,'docs/.local-history/verification-runs/shared-renderer-')),checks=[],errors=[];
    const files=['experimental_word_llm_native_authored.js','experimental_word_llm_native_shared_ui.js','experimental_word_llm_native_island_ui.js','experimental_word_llm_native_island.css','experimental_word_llm_native_island.html','scripts/experimental/native_shared_cards.js','scripts/experimental/native_shared_client.js','scripts/experimental/native_shared_store.js','scripts/experimental/native_shared_room.js','scripts/experimental/native_sealed_presentation.js','scripts/experimental/native_voice.js','scripts/experimental/native_window.js','scripts/experimental/native_preload.js','localization_catalog.js'];
    files.push('experimental_word_llm_native_shared_labels.js');
    files.push('experimental_word_llm_native_sealed_ui.js');
    const hashes=()=>Object.fromEntries(files.map(f=>[f,crypto.createHash('sha256').update(fs.readFileSync(path.join(root,f))).digest('hex')])),initial=hashes();
    app.disableHardwareAcceleration();app.setPath('userData',path.join(directory,'profile'));app.on('window-all-closed',()=>{});
    let window,models=0,tts=0;const sleep=ms=>new Promise(r=>setTimeout(r,ms)),evaluate=s=>window.webContents.executeJavaScript(s,true);
    async function until(fn){for(let i=0;i<1000;i++){if(await fn())return;await sleep(20);}throw Error('Timeout');}
    const timer=setTimeout(()=>{fs.writeFileSync(path.join(directory,'timeout.json'),JSON.stringify({checks,errors}));app.exit(1);},600000);
    app.whenReady().then(async()=>{
        const file=path.join(root,'tests/experimental_word_llm_native_shared.test.js'),req=require('node:module').createRequire(file),mod={exports:{}};
        new Function('require','module','__dirname',fs.readFileSync(file,'utf8'))(id=>id==='node:test'?{test(){}}:req(id),mod,path.dirname(file));
        for(const person of ['dealer','adventurer','building']){
            const original=mod.exports.savedWorld(person),store=require('./native_store').createProfiles(path.join(directory,person,'save'));assert.ok(store.save(original).ok,'valid fixture '+person);
            const session=require('./native_store').createSession({store,clock:()=>0,wallClock:()=>original.game.casino.now+10,responder:{cancel(){},dispose(){},reply(){throw Error('Unexpected normal model');}}});
            const calls=[],basic=mod.exports.generatedModel(calls);let acted=false,forceSummon=false;
            const catalogService=mod.exports.catalogService(),onlineCatalog=require('./native_shared_catalog').createCatalog({fetcher:catalogService.fetcher});await onlineCatalog.login('Renderer@example.test','fixture');await onlineCatalog.publish(mod.exports.rule,{name:'Rule author',title:'Published fixed rule'});
            const responder={cancel:()=>basic.cancel(),reply:async packet=>{if(packet.kind==='shared-move'&&(!acted||forceSummon)){acted=true;forceSummon=false;calls.push(structuredClone(packet));return {ok:true,proposal:{action:{kind:'summon',id:packet.view[packet.side].hand.find(i=>i.card[3]==='unit').id,mode:'h',release:[]}}};}return basic.reply(packet);}},shared=require('./native_shared_client').createClient({getState:()=>session.load().state,getFile:()=>store.file,responder,style:()=> 'Keep the saved speech style.',catalog:onlineCatalog,adoptRule:r=>session.adoptSharedRule(r)});
            session.sharedLine=id=>shared.line(id);session.sharedPlaybackLine=(id,index)=>shared.playbackLine(id,index);
            const voice=require('./native_voice').createVoice({directory:path.join(directory,person,'voice'),session,key:()=>'',fetcher:async()=>{tts++;throw Error('Unexpected TTS');}});
            const transfer=await shared.invoke('export');assert.ok(transfer.ok,JSON.stringify(transfer));assert.ok((await shared.invoke('import',{rule:transfer.transfer})).ok);
            window=require('./native_window').openWindow(session,{voice,shared,show:false});window.webContents.setBackgroundThrottling(false);window.webContents.on('console-message',(_e,level,message)=>{if(level>=3)errors.push(message);});
            await until(()=>evaluate('!!window.NativeSharedUI&&!!window.NativeVoiceUI&&document.readyState==="complete"'));
            await evaluate('document.getElementById("logo").click();true');await until(()=>evaluate('!document.getElementById("continue-game").hidden'));await evaluate('document.getElementById("continue-game").click();true');await until(()=>evaluate('!document.getElementById("play").hidden'));
            for(const locale of ['ja','en','zh-CN','ru','es-ES','pt-BR','de']){
                assert.ok(session.setLocale(locale).ok);const state=session.load().state,catalog=require('../../locales/'+locale+'.json');
                await evaluate('GameI18n.setLanguage('+JSON.stringify(locale)+');NativeSharedUI.open('+JSON.stringify(state)+',()=>{}).then(()=>true)');
                const click=key=>evaluate('[...document.querySelectorAll("#native-shared-cards button")].find(b=>b.textContent==='+JSON.stringify(catalog[key])+').click();true');
                if(locale==='ja'){await click('shared.generate');await until(async()=>((await shared.invoke('view')).candidates||[]).length===1);}
                const count=calls.length;await click('shared.candidate');await until(()=>evaluate('!!document.querySelector(".shared-journey article")'));
                assert.equal(calls.length,count);assert.equal((await shared.invoke('view')).profile,null);assert.ok(await evaluate('document.querySelector(".shared-output").textContent.includes('+JSON.stringify(catalog['shared.candidateReview'])+')'));
                checks.push({person,locale,event:'unapproved candidate review without generation or sharing'});
                if(locale==='de'){await click('shared.approveCandidate');await until(async()=>!!(await shared.invoke('view')).profile);}
                await evaluate('NativeSharedUI.close().then(()=>true)');
            }
            await mod.exports.generateApproved(shared,person);const p=await shared.invoke('preview');assert.ok((await shared.invoke('local',{approval:p.approval})).ok);
            const before=JSON.stringify(session.load().state.game.casino.commands),own=JSON.stringify(session.load().state.game.casino.sealed);
            for(const locale of ['ja','en','zh-CN','ru','es-ES','pt-BR','de'])for(const [width,height]of [[1200,850],[755,810],[420,560]]){
                window.setSize(width,height);assert.ok(session.setLocale(locale).ok);const state=session.load().state;
                await evaluate('GameI18n.setLanguage('+JSON.stringify(locale)+');NativeSharedUI.open('+JSON.stringify(state)+',()=>{}).then(()=>true)');
                const geometry=await evaluate('(()=>{const h=document.getElementById("native-shared-cards"),r=h.getBoundingClientRect(),b=h.querySelector("[data-shared-board]"),v=b.getBoundingClientRect(),enemy=b.querySelector(".sealed-hud[data-side=n]"),own=b.querySelector(".sealed-hud[data-side=c]");return {visible:!h.hidden,title:h.querySelector("h2").textContent,stage:h.dataset.sharedStage,setupClosed:!h.querySelector(".shared-setup").open,inside:r.top>=0&&r.left>=0&&r.bottom<=innerHeight&&r.right<=innerWidth,boardInside:v.left>=r.left&&v.right<=r.right&&v.bottom<=r.bottom&&v.height>140,document:document.documentElement.scrollHeight<=innerHeight+1,facing:enemy.getBoundingClientRect().top<own.getBoundingClientRect().top,ownHand:!!b.querySelector(".sealed-table-dock [data-zone=hand]"),trap:document.querySelector("main").firstElementChild.inert,raw:h.textContent.includes("shared.reason."),cards:b.querySelectorAll("[data-instance]").length};})()');
                assert.ok(geometry.visible&&geometry.stage==='battle'&&geometry.setupClosed&&geometry.inside&&geometry.boardInside&&geometry.document&&geometry.facing&&geometry.ownHand&&geometry.trap&&!geometry.raw&&geometry.cards>0,JSON.stringify({person,locale,width,geometry}));
                assert.equal(geometry.title,require('../../locales/'+locale+'.json')['sealed.board']);
                for(const key of ['shared.peer.create','shared.peer.copy','shared.peer.receive','shared.peer.reconnect'])assert.ok(await evaluate('[...document.querySelectorAll("#native-shared-cards button")].some(b=>b.textContent==='+JSON.stringify(require('../../locales/'+locale+'.json')[key])+')'),key+' '+person+' '+locale);
                const range=await evaluate('(()=>{const h=document.getElementById("native-shared-cards"),setup=h.querySelector(".shared-setup"),b=h.querySelector(".shared-sidebar");setup.open=true;b.scrollTop=b.scrollHeight;const ok=b.scrollTop>0;setup.open=false;b.scrollTop=0;return ok;})()');assert.ok(range);
                checks.push({person,locale,width,height,geometry});if(locale==='ja'){await evaluate('new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))');window.webContents.invalidate();await sleep(200);await window.webContents.capturePage();window.webContents.invalidate();await sleep(150);fs.writeFileSync(path.join(directory,person+'-'+width+'.png'),await window.webContents.capturePage().then(x=>x.toPNG()));}
                await evaluate('NativeSharedUI.close().then(()=>true)');assert.equal(await evaluate('NativeSharedUI.opened'),false);
                const originalViewInvoke=shared.invoke;shared.invoke=async(op,arg)=>{const r=await originalViewInvoke(op,arg);return op==='view'&&r.ok?{...r,local:null,connected:false}:r;};
                await evaluate('NativeSharedUI.open('+JSON.stringify(state)+',()=>{}).then(()=>true)');const setupGeometry=await evaluate('(()=>{const h=document.getElementById("native-shared-cards");return {stage:h.dataset.sharedStage,setupOpen:h.querySelector(".shared-setup").open,boardHidden:h.querySelector("[data-shared-board]").hidden,choices:[...h.querySelectorAll(".shared-journey button")].filter(b=>b.getClientRects().length).length,document:document.documentElement.scrollHeight<=innerHeight+1};})()');assert.ok(setupGeometry.stage==='setup'&&!setupGeometry.setupOpen&&setupGeometry.boardHidden&&setupGeometry.choices===2&&setupGeometry.document,JSON.stringify(setupGeometry));checks.push({person,locale,width,height,setupGeometry});
                const startCalls=calls.length;await evaluate('[...document.querySelectorAll(".shared-journey button")].find(b=>b.textContent==='+JSON.stringify(require('../../locales/'+locale+'.json')['shared.find'])+').click();true');await until(()=>evaluate('document.querySelector(".shared-journey").textContent.includes("Published fixed rule")'));assert.equal(calls.length,startCalls);checks.push({person,locale,width,event:'account published rule discovery, no generation'});await evaluate('NativeSharedUI.close().then(()=>true)');shared.invoke=originalViewInvoke;
            }
            // A real network status request may overlap the explicit Resume click.
            // Hold that request at IPC: the click must run once after it settles,
            // while Stop or closing the modal must cancel a waiting click.
            const baseInvoke=shared.invoke,catalog=require('../../locales/de.json');
            for(const cancel of [null,'stop','close']){
                let releaseStatus,held=false,resumes=0;const barrier=new Promise(resolve=>releaseStatus=resolve),moveCount=calls.filter(p=>p.kind==='shared-move').length;
                shared.invoke=async(op,arg)=>{if(op==='resume')resumes++;if(op==='status'&&!held){held=true;await barrier;}return baseInvoke(op,arg);};
                await evaluate('NativeSharedUI.open('+JSON.stringify(session.load().state)+',()=>{}).then(()=>true)');await until(()=>held);
                await evaluate('[...document.querySelectorAll("#native-shared-cards button")].find(b=>b.textContent==='+JSON.stringify(catalog['shared.resume'])+').click();true');
                if(cancel==='stop')await evaluate('[...document.querySelectorAll("#native-shared-cards button")].find(b=>b.textContent==='+JSON.stringify(catalog['shared.pause'])+').click();true');
                if(cancel==='close')await evaluate('NativeSharedUI.close().then(()=>true)');
                assert.equal(resumes,0);assert.equal(calls.filter(p=>p.kind==='shared-move').length,moveCount);releaseStatus();
                if(!cancel){await until(()=>resumes===1);await until(async()=>(await baseInvoke('status')).room.status==='active');await evaluate('[...document.querySelectorAll("#native-shared-cards button")].find(b=>b.textContent==='+JSON.stringify(catalog['shared.pause'])+').click();true');}
                else await sleep(1700);
                await until(async()=>(await baseInvoke('status')).room.status==='paused');assert.equal(resumes,cancel?0:1);assert.equal(calls.filter(p=>p.kind==='shared-move').length,moveCount);
                await evaluate('NativeSharedUI.close().then(()=>true)');shared.invoke=baseInvoke;checks.push({person,event:'explicit resume during slow status',cancel:cancel||'runs once'});
            }
            // A retained remote connection can open before explicit reconnect.
            // Resume must fetch its saved room after reconnect, even when the
            // initial status failed and the renderer has no room object yet.
            let reconnected=false,transportReady=false,reconnectResumes=0;
            const reconnectCalls=calls.length;
            shared.invoke=async(op,arg)=>{if(op==='peer-reconnect'){reconnected=true;return {ok:true};}if(op==='peer-status')return {ok:true,connected:transportReady};if(op==='resume')reconnectResumes++;const r=await baseInvoke(op,arg);if(op==='view'&&r.ok)return {...r,connected:true,local:null};if(op==='status'&&!reconnected)return {ok:false,error:'connection'};return r;};
            await evaluate('NativeSharedUI.open('+JSON.stringify(session.load().state)+',()=>{}).then(()=>true)');
            await evaluate('[...document.querySelectorAll("#native-shared-cards button")].find(b=>b.textContent==='+JSON.stringify(catalog['shared.peer.reconnect'])+').click();true');await until(()=>reconnected);
            await sleep(1800);assert.equal(calls.length,reconnectCalls);assert.equal(reconnectResumes,0);
            assert.ok(await evaluate('[...document.querySelectorAll("#native-shared-cards button")].find(b=>b.textContent==='+JSON.stringify(catalog['shared.resume'])+').disabled'));
            transportReady=true;await until(()=>evaluate('document.querySelector("#native-shared-cards .shared-output").textContent==='+JSON.stringify(catalog['shared.peer.connected'])));
            assert.equal(calls.length,reconnectCalls);assert.equal((await baseInvoke('status')).room.status,'paused');assert.equal(reconnectResumes,0);
            await evaluate('[...document.querySelectorAll("#native-shared-cards button")].find(b=>b.textContent==='+JSON.stringify(catalog['shared.resume'])+').click();true');await until(()=>reconnectResumes===1);await until(async()=>(await baseInvoke('status')).room.status==='active');
            await evaluate('[...document.querySelectorAll("#native-shared-cards button")].find(b=>b.textContent==='+JSON.stringify(catalog['shared.pause'])+').click();true');await until(async()=>(await baseInvoke('status')).room.status==='paused');await evaluate('NativeSharedUI.close().then(()=>true)');shared.invoke=baseInvoke;checks.push({person,event:'explicit reconnect then resume refreshes retained room after failed opening status'});
            await evaluate('NativeSharedUI.open('+JSON.stringify(session.load().state)+',()=>{}).then(()=>true)');
            const manualCalls=calls.length;await evaluate('[...document.querySelectorAll("#native-shared-cards button")].find(b=>b.textContent==='+JSON.stringify(catalog['shared.resume'])+').click();true');await until(async()=>(await shared.invoke('status')).room.status==='active');await sleep(1700);assert.equal(calls.length,manualCalls);checks.push({person,event:'manual instruction wait does not dispatch a paid move'});
            await evaluate('[...document.querySelectorAll("#native-shared-cards button")].find(b=>b.textContent==='+JSON.stringify(catalog['shared.auto'])+').click();true');await sleep(1700);assert.equal(calls.length,manualCalls);assert.equal((await shared.invoke('status')).room.status,'active');checks.push({person,event:'active manual-to-auto switch requires explicit resume before any paid move'});
            await evaluate('[...document.querySelectorAll("#native-shared-cards button")].find(b=>b.textContent==='+JSON.stringify(catalog['shared.pause'])+').click();true');await until(async()=>(await shared.invoke('status')).room.status==='paused');await evaluate('NativeSharedUI.close().then(()=>true)');await evaluate('NativeSharedUI.open('+JSON.stringify(session.load().state)+',()=>{}).then(()=>true)');
            await evaluate('[...document.querySelectorAll("#native-shared-cards button")].find(b=>b.textContent==='+JSON.stringify(catalog['shared.auto'])+').click();true');await sleep(1700);assert.equal(calls.length,manualCalls);
            // Hold the first speech after the real missing-voice fallback. A screenshot
            // can outlast the fallback's short display interval on a busy machine.
            await evaluate('(()=>{const voice=NativeVoiceUI.shared,stop=NativeVoiceUI.stop;let epoch=0;NativeVoiceUI.shared=async(...a)=>{const token=epoch,r=await voice(...a);if(token!==epoch)return r;if(window.sharedSmokeHold!==false){window.sharedSmokeVoiceHeld=true;await new Promise(resolve=>window.sharedSmokeRelease=resolve);window.sharedSmokeVoiceHeld=false;}return r;};NativeVoiceUI.stop=()=>{epoch++;stop();window.sharedSmokeRelease?.();};})()');
            await evaluate('[...document.querySelectorAll("#native-shared-cards button")].find(b=>b.textContent==='+JSON.stringify(catalog['shared.resume'])+').click();true');
            await until(()=>evaluate('document.getElementById("native-shared-cards").dataset.sharedEvent==="declaration"'));
            const committed=await shared.invoke('status');assert.equal(committed.room.view.revision,1);assert.equal(calls.filter(p=>p.kind==='shared-move').length,1);fs.writeFileSync(path.join(directory,person+'-saved-declaration.png'),await window.webContents.capturePage().then(x=>x.toPNG()));
            await evaluate('[...document.querySelectorAll("#native-shared-cards button")].find(b=>b.textContent==='+JSON.stringify(catalog['shared.pause'])+').click();true');await until(async()=>{const r=await shared.invoke('status');return r.room?.status==='paused';});
            assert.equal((await shared.invoke('status')).room.view.revision,1);checks.push({person,event:'saved step before public declaration; stop during presentation; no second model decision'});await evaluate('NativeSharedUI.close().then(()=>true)');
            // Simulate the transport's fenced handoff interval at the existing
            // IPC boundary. Timed renderer polling must not spend a model call
            // until the real referee reports that authority is ready.
            const originalInvoke=shared.invoke;let authorityReady=false;
            shared.invoke=async(op,arg)=>{const r=await originalInvoke(op,arg);if(op==='status'&&r.ok&&r.room)r.room.waitingForAuthority=!authorityReady;return r;};
            await evaluate('NativeSharedUI.open('+JSON.stringify(session.load().state)+',()=>{}).then(()=>true)');
            await evaluate('[...document.querySelectorAll("#native-shared-cards button")].find(b=>b.textContent==='+JSON.stringify(catalog['shared.resume'])+').click();true');
            await sleep(3500);assert.equal(calls.filter(p=>p.kind==='shared-move').length,1);assert.ok(await evaluate('document.getElementById("native-shared-cards").textContent.includes('+JSON.stringify(catalog['shared.peer.handoff'])+')'));
            authorityReady=true;await evaluate('[...document.querySelectorAll("#native-shared-cards button")].find(b=>b.textContent==='+JSON.stringify(catalog['shared.resume'])+').click();true');await until(()=>calls.filter(p=>p.kind==='shared-move').length===2);
            await evaluate('[...document.querySelectorAll("#native-shared-cards button")].find(b=>b.textContent==='+JSON.stringify(catalog['shared.pause'])+').click();true');await until(async()=>{const r=await shared.invoke('status');return r.room?.status==='paused';});
            await evaluate('NativeSharedUI.close().then(()=>true)');shared.invoke=originalInvoke;checks.push({person,event:'fenced authority wait does not generate; explicit resume after stable handoff permits one saved next decision'});
            // Reproduce slow remote heartbeats while the saved speech is playing.
            // Completion must wait for the sole heartbeat, never hit main's busy
            // guard or reserve another model decision before acknowledgment.
            forceSummon=true;let releaseHeartbeat,heartbeatHeld=false,heartbeatReleased=false,heartbeats=0,ackAttempts=0,ackCompleted=false,presented=false;
            const heartbeatBarrier=new Promise(resolve=>releaseHeartbeat=()=>{heartbeatReleased=true;resolve();});
            shared.invoke=async(op,arg)=>{if(op==='status'&&presented&&!heartbeatReleased){heartbeats++;if(heartbeatHeld)return {ok:false,error:'busy'};heartbeatHeld=true;await heartbeatBarrier;}if(op==='ack'&&presented){ackAttempts++;if(!heartbeatReleased)return {ok:false,error:'busy'};}const r=await originalInvoke(op,arg);if(op==='presentation'&&r.ok)presented=true;if(op==='ack'&&presented&&r.ok)ackCompleted=true;return r;};
            await evaluate('window.sharedSmokeHold=true;NativeSharedUI.open('+JSON.stringify(session.load().state)+',()=>{}).then(()=>true)');
            await evaluate('[...document.querySelectorAll("#native-shared-cards button")].find(b=>b.textContent==='+JSON.stringify(catalog['shared.resume'])+').click();true');await until(()=>heartbeatHeld);
            await sleep(1700);assert.equal(heartbeats,1,'one heartbeat in flight');assert.equal(ackAttempts,0);assert.equal(calls.filter(p=>p.kind==='shared-move').length,3);
            await evaluate('window.sharedSmokeHold=false;window.sharedSmokeRelease?.();true');await sleep(1800);assert.equal(ackAttempts,0,'presentation acknowledgment waits for slow heartbeat');releaseHeartbeat();await until(()=>ackCompleted);assert.equal(ackAttempts,1);
            await evaluate('[...document.querySelectorAll("#native-shared-cards button")].find(b=>b.textContent==='+JSON.stringify(catalog['shared.pause'])+').click();true');await until(async()=>(await originalInvoke('status')).room.status==='paused');assert.equal(calls.filter(p=>p.kind==='shared-move').length,3);await evaluate('NativeSharedUI.close().then(()=>true)');shared.invoke=originalInvoke;checks.push({person,event:'one presentation heartbeat; completion waits for its response before ack; saved step is not generated twice'});
            assert.equal(JSON.stringify(session.load().state.game.casino.commands),before);assert.equal(JSON.stringify(session.load().state.game.casino.sealed),own);models+=calls.length;
            window.destroy();session.dispose();shared.dispose();voice.dispose();
        }
        assert.deepEqual(errors,[]);assert.equal(tts,0);assert.deepEqual(hashes(),initial);fs.writeFileSync(path.join(directory,'summary.json'),JSON.stringify({checks,errors,models,tts,hashes:initial,environment:'Hidden native Electron, independent temporary saves, synthetic model decisions; no real model/TTS or external HTTPS'},null,2));console.log(JSON.stringify({directory,checks:checks.length,errors,models,tts}));clearTimeout(timer);app.exit(0);
    }).catch(error=>{errors.push(error.stack);fs.writeFileSync(path.join(directory,'summary.json'),JSON.stringify({checks,errors,models,tts},null,2));console.error(directory,error);clearTimeout(timer);app.exit(1);});
}
