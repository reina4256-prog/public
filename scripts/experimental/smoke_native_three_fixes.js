'use strict';
const fs=require('node:fs'),path=require('node:path');
if(!process.versions.electron){const env={...process.env};delete env.ELECTRON_RUN_AS_NODE;let output='';
    const child=require('node:child_process').spawn(require('electron'),[__filename],{env,stdio:['ignore','pipe','pipe'],windowsHide:true});
    child.stdout.on('data',b=>{output+=b;process.stdout.write(b);});child.stderr.on('data',b=>process.stderr.write(b));child.on('exit',c=>process.exitCode=c===0&&output.includes('"ok":true,"directory":')?0:1);
}else{
    const {app}=require('electron'),assert=require('node:assert/strict'),core=require('../../experimental_word_llm_native_runtime'),pr=core.game.practice;
    const sourceFiles=['scripts/experimental/native_store.js','scripts/experimental/native_practice.js','scripts/experimental/native_voice.js','scripts/experimental/native_window.js','scripts/experimental/native_preload.js','scripts/experimental/smoke_native_three_fixes.js','experimental_word_llm_native_storage.js','experimental_word_llm_native_practice.js','experimental_word_llm_native_compass.js','experimental_word_llm_native_island_ui.js','experimental_word_llm_native_mentor_ui.js','experimental_word_llm_native_island.css','experimental_word_llm_native_island.html'];
    const sourceHashes=Object.fromEntries(sourceFiles.map(f=>[f,require('node:crypto').createHash('sha256').update(fs.readFileSync(f)).digest('hex')]));
    const directory=fs.mkdtempSync(path.resolve(__dirname,'../../docs/.local-history/verification-runs/native-three-fixes-'));
    app.disableHardwareAcceleration();app.setPath('userData',path.join(directory,'profile'));
    let window,session;const checks=[],errors=[],packets=[],voices=[],style='Japanese, Kansai dialect',sleep=ms=>new Promise(r=>setTimeout(r,ms));
    const timer=setTimeout(()=>{fs.writeFileSync(path.join(directory,'timeout.json'),JSON.stringify({checks,errors}));app.exit(1);},600000);
    const evaluate=code=>window.webContents.executeJavaScript(code),until=async code=>{for(let n=0;n<6000;n++){if(await evaluate(code))return;await sleep(30);}throw Error('Timeout '+code);};
    const wav=()=>{const b=Buffer.alloc(4844);b.write('RIFF');b.writeUInt32LE(b.length-8,4);b.write('WAVEfmt ',8);b.writeUInt32LE(16,16);b.writeUInt16LE(1,20);b.writeUInt16LE(1,22);b.writeUInt32LE(24000,24);b.writeUInt32LE(48000,28);b.writeUInt16LE(2,32);b.writeUInt16LE(16,34);b.write('data',36);b.writeUInt32LE(4800,40);return b;};
    app.whenReady().then(async()=>{
        let s=core.create({name:'Fixture',self:'I',player:'you'},'en',[0,0,0,0,0,0,0],require('./native_island').createIsland());core.game.walk.roam(s.game,Date.now());const target=s.game.walk.roaming.target;assert.ok(target);
        for(const [input,fields]of [['Which?',{focus:{targetId:target,quote:'Which?'}}],['Yes',{confirmation:{targetId:target,quote:'Yes'}}]]){const b=core.begin(s,input,'en');s=core.finish(b.state,b.packet.id,b.state.revision,{reply:'Ready.',interpretation:{kind:'request',summary:'Received.'},memories:[],references:[],terms:[],action:null,focus:null,confirmation:null,...fields});}
        const {createProfiles,createSession}=require('./native_store'),store=createProfiles(path.join(directory,'save'));assert.ok(store.save(s).ok);
        let fixtureClock=0;
        session=createSession({store,handCapacity:true,speechStyle:()=>style,clock:()=>fixtureClock,
            responder:{cancel(){},dispose(){},async reply(p){packets.push(p);assert.ok(core.validPacket(p));return {ok:true,proposal:{reply:'I will do that.',interpretation:{kind:'request',summary:'Received.'},memories:[],references:[],terms:[],focus:null,confirmation:null,action:p.input==='walk there'?{kind:'walk',targetId:target,quote:p.input}:null,inventoryView:p.input==='Open inventory'?{kind:'open',quote:p.input}:null}};}},
            practiceResponder:{cancel(){},dispose(){},async reply(p){packets.push(p);assert.ok(require('./native_practice').protocol.valid(p));const r={text:'Actual '+p.stage,choice:null};if(p.stage==='decision')r.choice='accept';if(p.stage==='feedback'){r.text='Take my spare compass and exchange contacts.';r.linkOffer={quote:r.text};}if(p.stage==='receive'){r.text='I will receive your compass.';r.choice='accept';r.linkAccept={quote:'receive your compass'};}return {ok:true,proposal:r};}}});
        // Hidden-window frames can be slow. Advance only the fixture clock, honoring
        // every renderer pause/audio/page gate, never bypassing game movement.
        const pulse=session.pulse;session.pulse=paused=>{let r;for(let n=0;n<8;n++){fixtureClock+=100;r=pulse(paused);}return r;};
        const voice=require('./native_voice').createVoice({directory:path.join(directory,'voice'),session,key:()=> 'fixture',fetcher:async(_url,o)=>{voices.push(JSON.parse(o.body));return new Response(JSON.stringify({steps:[{type:'model_output',content:[{type:'audio',data:wav().toString('base64')}]}]}));}});
        window=require('./native_window').openWindow(session,{show:false,voice});window.webContents.setBackgroundThrottling(false);window.webContents.on('console-message',(_e,level,message)=>{if(level===3)errors.push(message);});
        await new Promise(r=>window.webContents.once('did-finish-load',r));await until('!document.getElementById("entry").hidden');await evaluate('document.getElementById("logo").click()');await until('!document.getElementById("continue-game").hidden');await evaluate('document.getElementById("continue-game").click()');await until('!document.getElementById("play").hidden');
        const submit=async input=>{await evaluate('document.getElementById("input").value='+JSON.stringify(input)+';document.getElementById("compose").requestSubmit()');await until('!document.getElementById("send").disabled');};
        await submit('walk there');await until('document.getElementById("word-master-dialog").open');
        if(await evaluate('!document.getElementById("word-master-skip").hidden'))await evaluate('document.getElementById("word-master-skip").click()');
        await until('document.getElementById("practice-conversation")?.textContent.includes("I will receive your compass")');await until('!NativePracticeUI.pending');
        const current=session.load().state,p=pr.current(current.game);assert.equal(p.phase,'done');assert.equal(pr.compass.received(current.game),true);assert.deepEqual(p.lines.map(l=>l.slot),['offer','decision','observe1','observe2','report','feedback','receive']);
        assert.equal(packets.filter(p=>p.stage).length,7);assert.ok(packets.every(p=>p.speechStyle===style));assert.equal(voices.filter(v=>p.lines.some(l=>l.text===v.input[0].content[0].text)).length,7);assert.ok(core.validState(current));checks.push('actual renderer automatically runs seven saved dialogue slots and seven voices through personal compass acceptance; every outbound generation carries companion speech style');
        await evaluate('document.getElementById("mentor-close").click()');await until('!document.getElementById("word-master-dialog").open');await submit('Open inventory');
        await until('document.querySelectorAll("#inventory-items figure").length===4');assert.equal(await evaluate('document.getElementById("inventory-items").textContent.includes("×")'),false);
        assert.equal(await evaluate('getComputedStyle(document.getElementById("inventory-items")).gridTemplateColumns.split(" ").length'),4);assert.equal(await evaluate('getComputedStyle(document.getElementById("inventory-items")).gridTemplateRows.split(" ").length'),3);
        const ids=await evaluate('[...document.querySelectorAll("#inventory-items figure")].map(e=>e.dataset.itemId)');assert.equal(new Set(ids).size,4);assert.ok(pr.storage.valid(session.load().state.game));
        await evaluate('new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))');await sleep(250);fs.writeFileSync(path.join(directory,'hand-grid.png'),(await window.webContents.capturePage()).toPNG());
        const before=session.load().state.game.storage,wood=pr.storage.owned(session.load().state.game).find(i=>['wood','stone'].includes(i.type)&&pr.storage.rotate(structuredClone(session.load().state.game),i.id));assert.ok(wood);
        const rotation=await evaluate('nativeMemory.storageRotate('+JSON.stringify(wood.id)+')');assert.ok(rotation.ok);assert.notDeepEqual(rotation.state.game.storage.locations[wood.id],before.locations[wood.id]);
        checks.push('real four-by-three hand shows four separate item IDs with original artwork, no quantity stacks, and an IPC rotation saves a changed orientation');
        const saved=store.load();assert.ok(saved.ok);assert.deepEqual(saved.value.game.storage,session.load().state.game.storage);assert.ok(core.validState(saved.value));checks.push('individual placements, source items, bottle and compass survive main atomic save and reload');assert.deepEqual(errors,[]);
        const hashes=sourceHashes;
        fs.writeFileSync(path.join(directory,'summary.json'),JSON.stringify({ok:true,directory,checks,errors,hashes,packets,voices},null,2));console.log(JSON.stringify({ok:true,directory,checks,errors}));clearTimeout(timer);window.close();app.quit();
    }).catch(async e=>{try{fs.writeFileSync(path.join(directory,'failure.png'),(await window.webContents.capturePage()).toPNG());}catch(_){}errors.push(e.stack||String(e));fs.writeFileSync(path.join(directory,'summary.json'),JSON.stringify({ok:false,directory,checks,errors,packets,voices},null,2));console.error(e.stack);clearTimeout(timer);app.exit(1);});
}
