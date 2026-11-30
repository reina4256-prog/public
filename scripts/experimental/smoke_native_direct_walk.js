'use strict';
const fs=require('node:fs'),path=require('node:path');
if(!process.versions.electron){
    const env={...process.env};delete env.ELECTRON_RUN_AS_NODE;
    const child=require('node:child_process').spawn(require('electron'),[__filename],{env,stdio:'inherit',windowsHide:true});
    child.on('exit',c=>process.exitCode=c??1);child.on('error',e=>{console.error(e);process.exitCode=1;});
}else{
    const assert=require('node:assert/strict'),{app}=require('electron'),core=require('../../experimental_word_llm_native_runtime');
    const directory=fs.mkdtempSync(path.resolve(__dirname,'../../docs/.local-history/verification-runs/native-direct-walk-'));
    app.disableHardwareAcceleration();app.setPath('userData',path.join(directory,'profile'));app.on('window-all-closed',()=>{});
    const hashes=Object.fromEntries(['experimental_word_llm_native_runtime.js','experimental_word_llm_native_walk.js','experimental_word_llm_native_perception.js','experimental_word_llm_native_island_ui.js','scripts/experimental/native_store.js','tests/experimental_word_llm_native_game.test.js',path.relative(path.resolve(__dirname,'../..'),__filename)].map(f=>[f,require('node:crypto').createHash('sha256').update(fs.readFileSync(path.resolve(__dirname,'../..',f))).digest('hex')]));
    const checks=[],errors=[],packets=[],voices=[],sleep=ms=>new Promise(r=>setTimeout(r,ms));let window,session;
    const timer=setTimeout(()=>app.exit(1),180000);
    const evaluate=s=>window.webContents.executeJavaScript(s,true);
    const until=async predicate=>{for(let n=0;n<1000;n++){if(await predicate())return;await sleep(30);}throw Error('Timeout');};
    function wav(){const b=Buffer.alloc(4844);b.write('RIFF');b.writeUInt32LE(b.length-8,4);b.write('WAVEfmt ',8);b.writeUInt32LE(16,16);b.writeUInt16LE(1,20);b.writeUInt16LE(1,22);b.writeUInt32LE(24000,24);b.writeUInt32LE(48000,28);b.writeUInt16LE(2,32);b.writeUInt16LE(16,34);b.write('data',36);b.writeUInt32LE(4800,40);return b;}
    app.whenReady().then(async()=>{
        // Synthetic progression only; never load a player profile or log as a fixture.
        const file=path.resolve(__dirname,'../../tests/experimental_word_llm_native_game.test.js'),req=require('node:module').createRequire(file),mod={exports:{}};
        new Function('require','module',fs.readFileSync(file,'utf8')+'\nmodule.exports={gatheringState,compassFixture,directed,finishLine,searchConversation,introduceFixture};')(name=>name==='node:test'?{test(){}}:req(name),mod);
        const fixtures=mod.exports;
        const art=require('./native_island').createIsland().assets;
        const paint=g=>{for(const [id,a]of Object.entries(g.island.assets)){
            const prefix=id.startsWith('ground_')?'ground_':id.startsWith('palms_')?'palms_':'mountain_';
            const sample=Object.entries(art).find(([key,item])=>prefix==='ground_'?item.type==='ground':key.startsWith(prefix))?.[1];
            if(sample){const height=a.sh*a.scale;Object.assign(a,{img:sample.img,sx:sample.sx,sy:sample.sy,sw:sample.sw,sh:sample.sh,scale:height/sample.sh});}
        }};
        for(const [index,input]of ['そこに歩いて行って','近くの森にいって','バールの好きな場所に移動してみて','受信した場所へ歩いて','じゃあ、近い順に森や山を歩いて探してみて','近い順に森を探してみて'].entries()){
            let s=index===3?fixtures.compassFixture():index===5?fixtures.introduceFixture():fixtures.gatheringState();
            if(index===5)s.game.walk.encounter.phase='done'; // The synthetic introduction conversation has been closed.
            if(index===3){
                for(let x=700;x<=1300;x+=50)s.game.island.assets['ground_'+x]={dx:x-10,dy:190,sx:0,sy:0,sw:20,sh:20,scale:1,img:'fixture',type:'ground'};
                s.game.island.assets.palms_far={...s.game.island.assets.palms_gift,dx:1220};s.game.walk.roaming.target='chip:palms_far';
                paint(s.game);s=fixtures.directed(s,'Call with the compass',{compass:{kind:'call',contact:'adventurer',purpose:'location',quote:'Call with the compass'}});fixtures.finishLine(s.game,'offer',{agree:false});fixtures.finishLine(s.game,'decision',{agree:false});
            }
            else paint(s.game);
            if(index>=4){s.game.x=(index===5?100:300)/800;s.game.y=200/480;s=fixtures.searchConversation(s,index===5?'建築士さんに会いにいって':'冒険家さんに会いにいって',index===5?'建築士さんを近い順に森を歩いて探してみよか？':'冒険家さんを近い順に森や山を歩いて探してみよか？');}
            const target=index===3?core.game.supply(s.game).reported.id:'chip:palms_gift';
            if(index===0)s=fixtures.directed(s,'森に丸をつけて',{focus:{targetId:target,quote:'森に丸をつけて'}});
            const start={x:s.game.x,y:s.game.y},{createProfiles,createSession}=require('./native_store'),store=createProfiles(path.join(directory,'save-'+index));assert.ok(store.save(s).ok);
            let clock=0;
            session=createSession({store,clock:()=>clock,wallClock:()=>Date.now(),responder:{cancel(){},dispose(){},async reply(p){packets.push(p);assert.equal(p.input,input);assert.ok(core.validPacket(p));return {ok:true,proposal:{reply:'ここから歩いて行ってみるで。',interpretation:{kind:'request',summary:'A clear movement request.'},memories:[],references:[],terms:[],...(index>=4?{action:null,search:{quote:p.input}}:{action:{kind:'walk',targetId:target,quote:p.input}}),focus:null,confirmation:null}};}},practiceResponder:{cancel(){},dispose(){},async reply(){throw Error('Unexpected meeting');}}});
            const pulse=session.pulse;session.pulse=paused=>{clock+=20;return pulse(paused);};
            const voice=require('./native_voice').createVoice({directory:path.join(directory,'voice-'+index),session,key:()=> 'fixture',fetcher:async(_url,o)=>{voices.push(JSON.parse(o.body));return new Response(JSON.stringify({steps:[{type:'model_output',content:[{type:'audio',data:wav().toString('base64')}]}]}));}});
            window=require('./native_window').openWindow(session,{show:false,voice});window.webContents.setBackgroundThrottling(false);window.webContents.on('console-message',(_e,level,message)=>{if(level===3)errors.push(message);});
            await new Promise(r=>window.webContents.once('did-finish-load',r));await until(()=>evaluate('!document.getElementById("entry").hidden'));
            await evaluate('document.getElementById("logo").click()');await until(()=>evaluate('!document.getElementById("continue-game").hidden'));await evaluate('document.getElementById("continue-game").click()');await until(()=>evaluate('!document.getElementById("play").hidden'));
            await until(()=>evaluate('!document.getElementById("send").disabled'));await evaluate('document.getElementById("input").value='+JSON.stringify(input)+';document.getElementById("compose").requestSubmit();true');
            await until(()=>session.load().state.game.receipts.some(r=>r.kind==='walk_start'&&r.cause===session.load().state.turns.at(-1).id));
            await until(()=>session.load().state.game.x!==start.x||session.load().state.game.y!==start.y);
            await until(()=>evaluate('!window.NativeVoiceUI.pending'));
            const moved=session.load().state;assert.equal(moved.turns.at(-1).input,input);assert.equal(moved.turns.at(-1).actionCheck.accepted,true);assert.deepEqual(moved.game.walk.confirmed,index>=4?null:s.game.walk.confirmed);assert.ok(core.validState(moved));
            if(index>=4)assert.equal(moved.game.walk.search.npc,index===5?'building':'adventurer');
            assert.ok(await evaluate('!document.getElementById("play").hidden'));
            const [width,height]=window.getSize();window.setSize(width+1,height);window.setSize(width,height);
            await evaluate('new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))');await sleep(200);
            fs.writeFileSync(path.join(directory,'walk-'+index+'.png'),(await window.webContents.capturePage()).toPNG());
            const saved=session.load().state;window.destroy();session.dispose();
            const reopened=createSession({store,responder:{cancel(){},dispose(){},async reply(){throw Error('No replay');}}}),restored=reopened.load();assert.ok(restored.ok);assert.equal(restored.state.game.mode,index>=4?'idle':saved.game.mode);assert.equal(restored.state.game.x,saved.game.x);assert.equal(restored.state.game.y,saved.game.y);assert.deepEqual(restored.state.game.route,index>=4?[]:saved.game.route);assert.ok(core.validState(restored.state));assert.deepEqual(restored.state.turns,saved.turns);assert.ok(fs.existsSync(path.join(directory,'save-'+index,'native-memory.json.backup')));if(index>=4)assert.equal(restored.state.game.walk.search.phase,'stopped');reopened.dispose();
            checks.push(input+': one request and voice, actual renderer walking, atomic backup and '+(index>=4?'stopped search on fresh-session resume without replay':'preserved fresh-session route without replay'));
        }
        assert.equal(packets.length,6);assert.equal(voices.length,6);assert.deepEqual(errors,[]);
        fs.writeFileSync(path.join(directory,'summary.json'),JSON.stringify({ok:true,checks,errors,hashes,packets,voices},null,2));console.log(JSON.stringify({ok:true,directory,checks,errors}));clearTimeout(timer);app.exit(0);
    }).catch(e=>{errors.push(e.stack||String(e));fs.writeFileSync(path.join(directory,'summary.json'),JSON.stringify({ok:false,checks,errors,hashes,packets,voices},null,2));console.error(e.stack);clearTimeout(timer);app.exit(1);});
}
