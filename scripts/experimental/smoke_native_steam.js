'use strict';
const fs=require('node:fs'),path=require('node:path');
if(!process.versions.electron){const env={...process.env};delete env.ELECTRON_RUN_AS_NODE;require('node:child_process').spawn(require('electron'),[__filename],{env,stdio:'inherit',windowsHide:true}).on('exit',c=>process.exitCode=c??1);}
else{
    const {app}=require('electron'),assert=require('node:assert/strict'),root=path.resolve(__dirname,'../..'),crypto=require('node:crypto');
    const directory=fs.mkdtempSync(path.join(root,'docs/.local-history/verification-runs/steam-renderer-')),checks=[],errors=[];
    const files=['scripts/experimental/native_shared_steam.js','services/native-steam/sdk.js','services/native-steam/wire.js','scripts/experimental/native_shared_client.js','experimental_word_llm_native_shared_ui.js','experimental_word_llm_native_shared_labels.js','localization_catalog.js'];
    const hashes=()=>Object.fromEntries(files.map(f=>[f,crypto.createHash('sha256').update(fs.readFileSync(path.join(root,f))).digest('hex')])),initial=hashes();
    app.disableHardwareAcceleration();app.setPath('userData',path.join(directory,'profile'));app.on('window-all-closed',()=>{});
    let window;const sleep=ms=>new Promise(r=>setTimeout(r,ms)),evaluate=s=>window.webContents.executeJavaScript(s,true);
    const timer=setTimeout(()=>{fs.writeFileSync(path.join(directory,'timeout.json'),JSON.stringify({checks,errors}));app.exit(1);},600000);
    function fixture(name){const file=path.join(root,'tests',name),req=require('node:module').createRequire(file),mod={exports:{}};new Function('require','module','__dirname',fs.readFileSync(file,'utf8'))(id=>id==='node:test'?{test(){}}:req(id),mod,path.dirname(file));return mod.exports;}
    async function until(fn){for(let i=0;i<1000;i++){if(await fn())return;await sleep(20);}throw Error('Timeout');}
    app.whenReady().then(async()=>{
        const f=fixture('experimental_word_llm_native_shared.test.js'),{network}=fixture('experimental_word_native_steam.test.js');
        for(const person of ['dealer','adventurer','building']){
            const net=network(),calls=[[],[]],sessions=[],clients=[];
            for(const side of [0,1]){
                const original=f.savedWorld(person),store=require('./native_store').createProfiles(path.join(directory,person,String(side)));assert.ok(store.save(original).ok);
                const session=require('./native_store').createSession({store,clock:()=>0,wallClock:()=>original.game.casino.now+10,responder:{cancel(){},dispose(){},reply(){throw Error('Unexpected normal generation');}}});sessions.push(session);
                const shared=require('./native_shared_client').createClient({getState:()=>session.load().state,getFile:()=>store.file,responder:f.generatedModel(calls[side]),peerTransport:'steam',peerFactory:({directory})=>require('./native_shared_steam').createPeer({directory,wireFactory:net.factory(side)}),adoptRule:r=>session.adoptSharedRule(r)});clients.push(shared);session.sharedLine=id=>shared.line(id);session.sharedPlaybackLine=(id,index)=>shared.playbackLine(id,index);
            }
            const [host,guest]=clients;assert.ok((await host.invoke('import',{rule:f.rule})).ok);await f.generateApproved(host);let p=await host.invoke('preview');const created=await host.invoke('peer-create',{approval:p.approval});assert.ok(created.ok,JSON.stringify(created));
            assert.ok((await guest.invoke('peer-receive',{code:created.code})).ok);assert.equal(calls[1].length,0);assert.ok(!JSON.stringify(net.sent).includes('PRIVATE TRAP'));
            const session=sessions[1];window=require('./native_window').openWindow(session,{show:false,shared:guest});window.webContents.setBackgroundThrottling(false);window.webContents.on('console-message',(_e,level,message)=>{if(level>=3)errors.push(message);});
            await until(()=>evaluate('!!window.NativeSharedUI&&document.readyState==="complete"'));await evaluate('document.getElementById("logo").click();true');await until(()=>evaluate('!document.getElementById("continue-game").hidden'));await evaluate('document.getElementById("continue-game").click();true');await until(()=>evaluate('!document.getElementById("play").hidden'));
            for(const locale of ['ja','en','zh-CN','ru','es-ES','pt-BR','de']){
                session.setLocale(locale);const c=require('../../locales/'+locale+'.json');await evaluate('GameI18n.setLanguage('+JSON.stringify(locale)+');NativeSharedUI.open('+JSON.stringify(session.load().state)+',()=>{}).then(()=>true)');
                const click=key=>evaluate('[...document.querySelectorAll("#native-shared-cards button")].find(b=>b.textContent==='+JSON.stringify(c[key])+').click();true');
                assert.ok(await evaluate('document.querySelector(".shared-setup").textContent.includes('+JSON.stringify(c['shared.steam.info'])+')'));await click('shared.steam.reviewRule');await until(()=>evaluate('document.querySelector(".shared-output").textContent.includes('+JSON.stringify(f.rule.rule[1])+')'));
                if(locale==='ja'){await click('shared.steam.saveRule');await until(()=>evaluate('document.querySelector(".shared-output").textContent.includes('+JSON.stringify(c['shared.adopted'])+')'));}
                assert.equal(calls[1].length,0);window.setSize(420,700);assert.ok(await evaluate('document.documentElement.scrollHeight<=innerHeight+1'));checks.push({person,locale,ruleReceiptNoGeneration:true,translatedSteamControls:true});
                if(locale==='ja'){await evaluate('document.querySelector(".shared-setup").open=true;true');await sleep(100);fs.writeFileSync(path.join(directory,person+'.png'),(await window.webContents.capturePage()).toPNG());}
                await evaluate('NativeSharedUI.close().then(()=>true)');
            }
            await f.generateApproved(guest);p=await guest.invoke('preview');const joined=await guest.invoke('peer-join',{approval:p.approval});assert.ok(joined.ok,JSON.stringify(joined));let s=await host.invoke('status');s=await host.invoke('resume',{revision:s.room.revision});assert.equal(s.room.status,'paused');s=await guest.invoke('resume',{revision:s.room.revision});assert.equal(s.room.status,'active');await host.invoke('pause');assert.equal(calls[1].length,1);assert.equal(calls[0].length,1);checks.push({person,approvedIndependentProfile:true,bothStartConsent:true,noMoveGeneration:true});
            await window.loadURL('about:blank');window.destroy();for(const c of clients)c.dispose();for(const s of sessions)s.dispose();
        }
        assert.deepEqual(errors,[]);assert.deepEqual(hashes(),initial);fs.writeFileSync(path.join(directory,'summary.json'),JSON.stringify({checks,errors,hashes:initial,environment:'Hidden real Electron renderer; real Steam peer/client/save modules with a synthetic authenticated wire; synthetic generation; no Steam init, external network, real model, or TTS'},null,2));console.log(JSON.stringify({directory,checks:checks.length,errors}));clearTimeout(timer);app.exit(0);
    }).catch(error=>{fs.writeFileSync(path.join(directory,'summary.json'),JSON.stringify({checks,errors,error:error.stack},null,2));console.error(directory,error);clearTimeout(timer);app.exit(1);});
}
