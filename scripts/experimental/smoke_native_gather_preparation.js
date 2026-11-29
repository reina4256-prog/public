'use strict';
const fs=require('node:fs'),path=require('node:path');
if(!process.versions.electron){const env={...process.env};delete env.ELECTRON_RUN_AS_NODE;let output='';
    const child=require('node:child_process').spawn(require('electron'),[__filename],{env,stdio:['ignore','pipe','pipe'],windowsHide:true});
    child.stdout.on('data',b=>{output+=b;process.stdout.write(b);});child.stderr.on('data',b=>process.stderr.write(b));child.on('exit',c=>process.exitCode=c===0&&output.includes('"ok":true,"directory":')?0:1);
}else{
    const {app}=require('electron'),assert=require('node:assert/strict'),core=require('../../experimental_word_llm_native_runtime'),pr=core.game.practice;
    const files=['scripts/experimental/smoke_native_gather_preparation.js','scripts/experimental/native_store.js','scripts/experimental/native_practice.js','scripts/experimental/gemini_reply.js','experimental_word_llm_native_ground.js','experimental_word_llm_native_storage.js','experimental_word_llm_native_practice.js','experimental_word_llm_native_runtime.js','experimental_word_llm_native_game.js','experimental_word_llm_native_scene.js','experimental_word_llm_native_island_ui.js','experimental_word_llm_native_island.html','localization_catalog.js'];
    const hashes=Object.fromEntries(files.map(f=>[f,require('node:crypto').createHash('sha256').update(fs.readFileSync(f)).digest('hex')]));
    const directory=fs.mkdtempSync(path.resolve(__dirname,'../../docs/.local-history/verification-runs/native-gather-preparation-'));
    app.disableHardwareAcceleration();app.setPath('userData',path.join(directory,'profile'));
    let window,session,releaseVoice;const checks=[],errors=[],packets=[],voices=[],sleep=ms=>new Promise(r=>setTimeout(r,ms));
    const timer=setTimeout(()=>{fs.writeFileSync(path.join(directory,'timeout.json'),JSON.stringify({checks,errors}));app.exit(1);},300000);
    const evaluate=code=>window.webContents.executeJavaScript(code,true),until=async code=>{for(let n=0;n<3000;n++){if(await evaluate(code))return;await sleep(30);}throw Error('Timeout '+code);};
    const wav=()=>{const b=Buffer.alloc(4844);b.write('RIFF');b.writeUInt32LE(b.length-8,4);b.write('WAVEfmt ',8);b.writeUInt32LE(16,16);b.writeUInt16LE(1,20);b.writeUInt16LE(1,22);b.writeUInt32LE(24000,24);b.writeUInt32LE(48000,28);b.writeUInt16LE(2,32);b.writeUInt16LE(16,34);b.write('data',36);b.writeUInt32LE(4800,40);return b;};
    app.whenReady().then(async()=>{
        let s=core.create({name:'Fixture',self:'I',player:'you'},'en',[0,0,0,0,0,0,0],require('./native_island').createIsland());
        const epoch=Date.now();pr.absence.install(s.game,epoch);s.game.storage=pr.storage.migrationPlan(s.game).storage;
        for(let trip=0;trip<3;trip++){pr.absence.advance(s.game,epoch+trip*2*pr.absence.HOUR);const target=pr.targets(s.game).find(t=>t.types.includes('wood')&&t.reachable),input='Collect wood',b=core.begin(s,input,'en');assert.ok(target);
            s=core.finish(b.state,b.packet.id,b.state.revision,{reply:'Ready.',interpretation:{kind:'request',summary:'Received.'},memories:[],references:[],terms:[],action:null,focus:null,confirmation:null,gather:{targetId:target.id,type:'wood',quote:input}});
            for(let n=0;n<10000&&pr.active(s.game);n++){const p=pr.current(s.game),slot=pr.due(p);if(slot){p.attempts[slot]='pending';pr.finish(s.game,slot,{text:'Actual '+slot,choice:null});}core.game.tick(s.game,.1);}}
        assert.equal(pr.possessions(s.game).wood,6);assert.equal(pr.possessions(s.game).capacity.stone,false);assert.ok(core.validState(s));const ids=s.game.inventory.items.map(i=>i.id),pose={x:s.game.x,y:s.game.y};
        const {createProfiles,createSession}=require('./native_store'),store=createProfiles(path.join(directory,'save'));assert.ok(store.save(s).ok);let fixtureClock=0;
        const announcement='木を1つここに置いてから、近くの山で石を集めに行ってみるな！';
        session=createSession({store,handCapacity:true,clock:()=>fixtureClock,wallClock:()=>s.game.absence.now,
            responder:{cancel(){},dispose(){},async reply(p){packets.push(p);assert.ok(core.validPacket(p));const target=p.inventory.targets.find(t=>t.types.includes('stone')&&t.reachable);assert.ok(p.inventory.handling.prepare.some(a=>JSON.stringify(a)==='[1,0,1]'));
                return {ok:true,proposal:{reply:announcement,interpretation:{kind:'request',summary:'Received.'},memories:[],references:[],terms:[],action:null,focus:null,confirmation:null,handlingChoice:{kind:'drop',type:'wood',count:1,quote:'木を1つここに置いてから'},gather:{targetId:target.id,type:'stone',quote:p.input}}};}},
            practiceResponder:{cancel(){},dispose(){},async reply(p){packets.push(p);assert.ok(require('./native_practice').protocol.valid(p));return {ok:true,proposal:{text:'Actual '+p.stage,choice:null}};}}});
        const pulse=session.pulse;session.pulse=paused=>{let r;for(let n=0;n<8;n++){fixtureClock+=100;r=pulse(paused);}return r;};
        const voice=require('./native_voice').createVoice({directory:path.join(directory,'voice'),session,key:()=> 'fixture',fetcher:async(_url,o)=>{voices.push(JSON.parse(o.body));if(voices.length===1)await new Promise(r=>releaseVoice=r);return new Response(JSON.stringify({steps:[{type:'model_output',content:[{type:'audio',data:wav().toString('base64')}]}]}));}});
        window=require('./native_window').openWindow(session,{show:false,voice});window.webContents.setBackgroundThrottling(false);window.webContents.on('console-message',(_e,level,message)=>{if(level===3)errors.push(message);});
        await new Promise(r=>window.webContents.once('did-finish-load',r));await until('!document.getElementById("entry").hidden');await evaluate('document.getElementById("logo").click()');await until('!document.getElementById("continue-game").hidden');await evaluate('document.getElementById("continue-game").click()');await until('!document.getElementById("play").hidden');
        await evaluate('window.__groundDrawCount=0;const actualDraw=NativeGroundArt.draw;NativeGroundArt.draw=function(context,...args){const draw=context.drawImage;let n=0;context.drawImage=function(...a){n++;return draw.apply(this,a);};try{return actualDraw.call(this,context,...args);}finally{context.drawImage=draw;window.__groundDrawCount=n;}};document.getElementById("input").value="Collect stone";document.getElementById("compose").requestSubmit();true');
        for(let n=0;n<500&&!releaseVoice;n++)await sleep(30);assert.ok(releaseVoice);await sleep(1000);
        let state=session.load().state;assert.equal(pr.possessions(state.game).wood,5);assert.equal(state.game.storage.locations[ids[0]].where,'ground');assert.deepEqual({x:state.game.x,y:state.game.y},pose);assert.equal(packets.length,1);assert.equal(voices.length,1);assert.equal(voices[0].input[0].content[0].text,announcement);
        checks.push('one real request chooses and announces one original material, atomically places it before departure, and audio waiting freezes movement');
        await until('window.__groundDrawCount===1');fs.writeFileSync(path.join(directory,'preparation.png'),(await window.webContents.capturePage()).toPNG());
        window.setSize(420,900);
        await evaluate('document.getElementById("world-stage").scrollIntoView();new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))');await sleep(500);fs.writeFileSync(path.join(directory,'preparation-narrow.png'),(await window.webContents.capturePage()).toPNG());
        assert.deepEqual({x:session.load().state.game.x,y:session.load().state.game.y},pose);assert.equal(packets.length,1);assert.equal(voices.length,1);
        releaseVoice();await until('!window.NativeVoiceUI.pending');await until('!document.getElementById("send").disabled');
        for(let n=0;n<4000&&pr.active(session.load().state.game);n++)await sleep(30);
        state=session.load().state;assert.equal(pr.current(state.game).phase,'done');assert.equal(pr.possessions(state.game).stone,2);assert.equal(pr.possessions(state.game).wood,5);assert.equal(pr.ground.history(state.game).length,1);assert.equal(packets.length,3);assert.equal(voices.length,3);assert.deepEqual(state.game.inventory.items.slice(0,6).map(i=>i.id),ids);assert.ok(core.validState(state));
        checks.push('after the same reply/audio, real routes collect two stones and return with exactly two existing observation calls and voices');
        for(const locale of ['ja','en','zh-CN','ru','es-ES','pt-BR','de'])for(const width of [1160,420]){window.setSize(width,900);await evaluate('document.getElementById("locale").value='+JSON.stringify(locale)+';document.getElementById("locale").dispatchEvent(new Event("change"))');await sleep(30);assert.ok(await evaluate('document.documentElement.scrollWidth<=innerWidth+1'));}
        assert.equal(packets.length,3);assert.equal(voices.length,3);checks.push('seven languages at two widths redraw without overflow, replay, extra generation or voice');
        const loaded=store.load();assert.ok(loaded.ok);assert.ok(core.validState(loaded.value));assert.equal(pr.ground.history(loaded.value.game).length,1);assert.equal(loaded.value.game.storage.locations[ids[0]].where,'ground');
        const reopened=createSession({store,handCapacity:true,responder:{cancel(){},dispose(){},async reply(){throw Error('no replay');}}});assert.ok(reopened.load().ok);assert.equal(pr.ground.history(reopened.load().state.game).length,1);reopened.dispose();checks.push('atomic disk save and session reopen retain original IDs and placement proof without replaying preparation or gathering');assert.deepEqual(errors,[]);
        fs.writeFileSync(path.join(directory,'summary.json'),JSON.stringify({ok:true,directory,checks,errors,hashes,packets,voices},null,2));console.log(JSON.stringify({ok:true,directory,checks,errors}));clearTimeout(timer);window.destroy();app.exit(0);
    }).catch(async e=>{try{fs.writeFileSync(path.join(directory,'failure.png'),(await window.webContents.capturePage()).toPNG());}catch(_){}errors.push(e.stack||String(e));fs.writeFileSync(path.join(directory,'summary.json'),JSON.stringify({ok:false,directory,checks,errors,hashes,packets,voices},null,2));console.error(e.stack);clearTimeout(timer);app.exit(1);});
}
