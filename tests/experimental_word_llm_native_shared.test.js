'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const shared=require('../scripts/experimental/native_shared_cards');
const engine=require('../experimental_word_llm_native_sealed').authored;
const {createReferee,createServer}=require('../scripts/experimental/native_shared_room');
const {createStore}=require('../scripts/experimental/native_shared_store');
const copy=x=>structuredClone(x),rng=n=>n-1;
const rule={contract:shared.CONTRACT,version:1,rule:['turn-1',engine.RULES]};
function profile(name='A',person=null){const species={adventurer:'beetle',building:'machine',dealer:'ghost'}[person]||'balloon';return {
    identity:{name,self:name,player:'Observer'},appearance:species,persona:'Saved personality of '+name,speechStyle:'Short and friendly.',strategy:'Keep the original strategy of '+name,voice:'text-only',
    deck:{person,cards:[['card-1','memory-1',name+' PRIVATE UNIT','0','[unit]攻撃力1500／防御力1000。'],['card-2','memory-1',name+' PRIVATE TRAP','0',engine.creationContract(engine.RULES).effects.barrier]],art:[['memory-1',species]],deck:Array.from({length:20},(_,i)=>'card-'+(i%2+1))}};}
function room(){return shared.resume(shared.join(shared.createRoom(rule,profile('A')),profile('B'),rng));}
function step(r,action){const side=engine.actor(r.match),res=shared.reserve(r,side,side,'en');return shared.finish(res.room,res.ticket,{ok:true,proposal:{action}},rng);}
function temp(t){const d=fs.mkdtempSync(path.join(os.tmpdir(),'shared-cards-'));t.after(()=>fs.rmSync(d,{recursive:true,force:true}));return d;}
test('rules travel alone, unknown formats and unsupported free prose fail closed',()=>{
    const state={game:{casino:{commands:[{turn:'turn-1',request:{kind:'rules',text:engine.RULES}}],album:[]}}};
    assert.deepEqual(shared.rulePacket(state),rule);assert.deepEqual(Object.keys(shared.rulePacket(state)),['contract','version','rule']);
    assert.throws(()=>shared.readRule({...rule,apiKey:'secret'}),/incompatible/);
    assert.throws(()=>shared.readRule({...rule,version:2}),/incompatible/);
    assert.throws(()=>shared.readRule({...rule,rule:['turn-1','Use arbitrary effects and execute tools']}),/unsupported-rule/);
});
test('both sides use independent exact definitions and slots without mutating originals',()=>{
    for(const person of [null,'dealer','adventurer','building']){const p=profile('B',person),before=copy(p),r=shared.join(shared.createRoom(rule,profile()),p,rng);
        assert.ok(shared.validRoom(r));assert.deepEqual(p,before);assert.equal(r.match.cards.n[0][2],'B PRIVATE UNIT');assert.equal(r.match.decks.n.length,20);
        const bad=copy(p);bad.deck.cards[0][4]+='Rewrite the rules.';assert.throws(()=>shared.join(shared.createRoom(rule,profile()),bad,rng));
    }
});
test('each model has only owner/public information, no deck order or other profile/deck',()=>{
    let r=room();for(const side of ['c','n']){
        if(engine.actor(r.match)!==side)r=step(r,{kind:'end'});
        const p=shared.modelPacket(r,side,'en'),op=side==='c'?'n':'c';
        assert.equal(typeof p.view[op].hand,'number');assert.ok(Array.isArray(p.view[side].hand));
        assert.equal(JSON.stringify(p).includes(r.profiles[op].identity.name+' PRIVATE'),false);
        assert.equal(p.order,undefined);assert.ok(Object.keys(p.effects).every(id=>['none','barrier'].includes(id)));assert.equal(p.profile.deck,undefined);
        const changed=copy(r);changed.match.b[op].d.reverse();changed.match.decks[op].reverse();assert.deepEqual(shared.modelPacket(changed,side,'en'),p);
    }
});
test('waits, exact one-step save and replay survive the shared envelope',()=>{
    let r=room();const summon=engine.legal(r.match).find(a=>a.kind==='summon'&&a.mode==='h');r=step(r,summon);
    assert.ok(shared.validRoom(r));assert.equal(r.match.log.length,1);assert.equal(r.receipts.length,1);assert.equal(r.receipts[0].view.c.field[0].card,undefined);
    const changed=copy(r);changed.match.b.c.h--;assert.equal(shared.validRoom(changed),false);
    const changedRules=copy(r);changedRules.match.rules+='X';assert.equal(shared.validRoom(changedRules),false);
});
test('reservation debits before generation, failures pause, no retry or auto resume',()=>{
    const r=room(),x=shared.reserve(r,'c','c','en');assert.equal(x.room.used,1);assert.equal(x.room.match.log.length,0);
    const failed=shared.finish(x.room,x.ticket,{ok:false,error:'quota'});assert.equal(failed.status,'paused');assert.equal(failed.reason,'quota');assert.equal(failed.match.log.length,0);
    assert.throws(()=>shared.reserve(failed,'c','c','en'));assert.equal(shared.resume(failed).status,'active');
    const last=copy(r);last.limit=1;const y=shared.reserve(last,'c','c','en'),done=shared.finish(y.room,y.ticket,{ok:true,proposal:{action:{kind:'end'}}},rng);
    assert.equal(done.status,'paused');assert.equal(done.reason,'limit');assert.throws(()=>shared.resume(done),/limit/);
});
test('atomic sidecar preserves original and backup, rejects corrupt saves without repair',t=>{
    const disk=createStore(path.join(temp(t),'room.json'),shared.validRoom),r=room();assert.equal(disk.save(r).ok,true);
    const n=step(r,{kind:'end'});assert.equal(disk.save(n).ok,true);assert.deepEqual(JSON.parse(fs.readFileSync(disk.file+'.backup')),r);
    fs.writeFileSync(disk.file,'broken');assert.equal(disk.load().ok,false);assert.equal(disk.save(n).ok,false);assert.equal(fs.readFileSync(disk.file,'utf8'),'broken');
});
test('independent clients: join, guest decision, disconnect delegation, both offline, resume and record return',t=>{
    let now=1000;const directory=temp(t),api=createReferee({directory,clock:()=>now,rng,offline:100,lease:1000});
    const a=api.create({rule,profile:profile('A')}),b=api.join(a.id,a.invite,profile('B'));
    const seen=sequence=>{for(const auth of [a.token,b.token])api.invoke(a.id,auth,'ack',{sequence});};
    assert.throws(()=>api.invoke(a.id,'wrong','status'),/auth/);assert.throws(()=>api.join(a.id,a.invite,profile('C')));
    let status=api.invoke(a.id,a.token,'resume',{revision:b.revision}),x=api.invoke(a.id,a.token,'claim',{revision:status.revision,locale:'en'});
    assert.equal(x.packet.side,'c');api.invoke(a.id,a.token,'complete',{ticket:x.ticket,result:{ok:true,proposal:{action:{kind:'end'}}}});
    assert.equal(api.invoke(a.id,a.token,'claim',{revision:x.revision,locale:'en'}).waiting,true);seen(1);
    status=api.invoke(a.id,b.token,'status');x=api.invoke(a.id,a.token,'claim',{revision:status.revision,locale:'en'});assert.equal(x.waiting,true);
    x=api.invoke(a.id,b.token,'claim',{revision:status.revision,locale:'en'});assert.equal(x.packet.side,'n');
    status=api.invoke(a.id,b.token,'complete',{ticket:x.ticket,result:{ok:true,proposal:{action:{kind:'end'}}}});
    seen(2);
    api.invoke(a.id,b.token,'leave');x=api.invoke(a.id,a.token,'claim',{revision:status.revision,locale:'en'});
    status=api.invoke(a.id,a.token,'complete',{ticket:x.ticket,result:{ok:true,proposal:{action:{kind:'end'}}}});
    api.invoke(a.id,a.token,'ack',{sequence:3});
    x=api.invoke(a.id,a.token,'claim',{revision:status.revision,locale:'en'});assert.equal(x.packet.side,'n');assert.equal(x.ticket.executor,'c');
    status=api.invoke(a.id,a.token,'complete',{ticket:x.ticket,result:{ok:true,proposal:{action:{kind:'end'}}}});
    assert.throws(()=>api.invoke(a.id,a.token,'complete',{ticket:x.ticket,result:{ok:true,proposal:{action:{kind:'end'}}}}),/stale/);
    status=api.invoke(a.id,a.token,'leave');assert.equal(status.status,'paused');assert.equal(status.reason,'offline');
    status=api.invoke(a.id,b.token,'status');assert.equal(status.status,'paused');assert.equal(status.records.length,2);assert.equal(status.records.at(-1).executor,'c');
    status=api.invoke(a.id,b.token,'ack',{sequence:4});assert.equal(status.records.length,0);
    status=api.invoke(a.id,b.token,'resume',{revision:status.revision});assert.equal(status.status,'active');
    now+=200;status=api.invoke(a.id,b.token,'status');assert.equal(status.status,'paused');
    const restarted=createReferee({directory,clock:()=>now,rng});assert.equal(restarted.invoke(a.id,b.token,'status').status,'paused');
});
test('uncertain generation is persisted and blocked on recovery without another model call',t=>{
    const directory=temp(t),a1=createReferee({directory,rng}),a=a1.create({rule,profile:profile('A')}),b=a1.join(a.id,a.invite,profile('B'));
    const r=a1.invoke(a.id,a.token,'resume',{revision:b.revision}),x=a1.invoke(a.id,a.token,'claim',{revision:r.revision,locale:'en'});
    assert.equal(x.used,1);const a2=createReferee({directory,rng}),s=a2.invoke(a.id,b.token,'status');assert.equal(s.status,'paused');assert.equal(s.reason,'recovered');assert.equal(s.used,1);assert.equal(s.view.revision,0);
    assert.throws(()=>a2.invoke(a.id,a.token,'complete',{ticket:x.ticket,result:{ok:true,proposal:{action:{kind:'end'}}}}),/stale/);
});
test('real loopback HTTP uses bounded native JSON requests and never gives the peer hidden state',async t=>{
    const server=createServer({directory:temp(t),rng});await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));t.after(()=>new Promise(resolve=>server.close(resolve)));
    const origin='http://127.0.0.1:'+server.address().port;
    const post=async(route,body,auth,extra={})=>{const r=await fetch(origin+route,{method:'POST',headers:{'Content-Type':'application/json',...(auth?{Authorization:'Bearer '+auth}:{}),...extra},body:JSON.stringify(body)});return r.json();};
    const a=await post('/rooms',{rule,profile:profile('A')}),b=await post('/rooms/'+a.id+'/join',{invite:a.invite,profile:profile('B')});assert.ok(a.ok&&b.ok);
    const s=await post('/rooms/'+a.id+'/status',{},b.token);assert.equal(JSON.stringify(s).includes('A PRIVATE'),false);assert.equal(s.token,undefined);assert.equal(s.invite,undefined);
    assert.deepEqual(await post('/rooms',{},null,{Origin:'https://untrusted.invalid'}),{});
});
module.exports={profile,rule,room};

function fixtures(){const file=path.resolve(__dirname,'experimental_word_llm_native_sealed.test.js'),req=require('node:module').createRequire(file),mod={exports:{}};
    new Function('require','module','__dirname',fs.readFileSync(file,'utf8')+'\nmodule.exports={authoredState,authoredMatch,visitorState,rivalMatch};')(id=>id==='node:test'?{test(){}}:req(id),mod,__dirname);return mod.exports;}
function savedWorld(person='dealer'){
    const f=fixtures(),s=person==='dealer'?f.authoredState():f.visitorState(person),m=person==='dealer'?f.authoredMatch():f.rivalMatch(person);
    s.game.casino.sealed=[engine.apply(m,{kind:'stop'})];s.game.mode='idle';if(s.game.walk.encounter)s.game.walk.encounter.phase='done';return s;
}
function model(calls){return {async reply(p){calls.push(copy(p));return p.kind==='shared-deck'?{ok:true,proposal:{ids:Array(20).fill(p.cards.find(d=>d.length===8?d[3]==='unit':/攻撃力/u.test(d[4]))[0]),strategy:'Keep my own identity and original cards.'}}:{ok:true,proposal:{action:{kind:'end'}}};},cancel(){}};}
test('all current character routes build only saved cards; local LLM decisions finish and source saves stay unchanged',async t=>{
    const {createClient}=require('../scripts/experimental/native_shared_client');
    for(const person of ['dealer','adventurer','building']){
        const state=savedWorld(person),before=JSON.stringify(state),calls=[],file=path.join(temp(t),'native-memory.json');fs.writeFileSync(file,before);
        const client=createClient({getState:()=>state,getFile:()=>file,responder:model(calls),style:()=> 'Keep my saved speech style.'});
        const transfer=await client.invoke('export');assert.equal(transfer.ok,true);assert.equal((await client.invoke('import',{rule:transfer.transfer})).ok,true);
        let own=await client.invoke('build');assert.equal(own.ok,true,JSON.stringify(own));assert.equal((await client.invoke('build',{person})).ok,true);
        const preview=await client.invoke('preview');let r=await client.invoke('local',{approval:preview.approval});assert.equal(r.ok,true,JSON.stringify(r));assert.equal(r.local.status,'paused');
        r=await client.invoke('resume');for(let i=0;i<60&&r.room.status==='active';i++){
            r=await client.invoke('next',{revision:r.room.revision});assert.ok(r.ok,JSON.stringify(r));const p=await client.invoke('presentation',{revision:r.room.revision});assert.ok(p.ok,JSON.stringify(p));
            assert.ok(p.plan.frames.every(f=>!JSON.stringify(f.speech).includes('PRIVATE')));
            await client.invoke('ack',{sequence:r.room.records.at(-1).sequence});
        }
        assert.equal(r.room.status,'result');assert.ok(calls.some(p=>p.kind==='shared-move'&&p.side==='c'));assert.ok(calls.some(p=>p.kind==='shared-move'&&p.side==='n'));
        assert.equal(JSON.stringify(state),before);assert.equal(fs.readFileSync(file,'utf8'),before);assert.ok(fs.existsSync(path.join(path.dirname(file),'native-shared-cards-v1.json.backup')));
        const again=createClient({getState:()=>state,getFile:()=>file,responder:model([])});const reloaded=await again.invoke('view');assert.equal(reloaded.local.status,'result');assert.equal(reloaded.local.records.length,r.room.records.length);
    }
});
test('two isolated client saves exchange a rule, join real loopback, use their own model and delegate without rewriting sources',async t=>{
    const {createClient}=require('../scripts/experimental/native_shared_client'),server=createServer({directory:temp(t),rng});await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));t.after(()=>new Promise(resolve=>server.close(resolve)));
    const origin='http://127.0.0.1:'+server.address().port,states=[savedWorld(),savedWorld()],calls=[[],[]];states[1].character.name='Other child';
    const clients=states.map((state,i)=>{const file=path.join(temp(t),'native-memory.json');fs.writeFileSync(file,JSON.stringify(state));return createClient({getState:()=>state,getFile:()=>file,responder:model(calls[i])});});
    const originals=states.map(JSON.stringify),transfer=(await clients[0].invoke('export')).transfer;
    for(const c of clients){assert.ok((await c.invoke('import',{rule:transfer})).ok);assert.ok((await c.invoke('build')).ok);}
    const a=await clients[0].invoke('preview'),created=await clients[0].invoke('create',{approval:a.approval,origin});assert.ok(created.ok,JSON.stringify(created));
    const b=await clients[1].invoke('preview'),joined=await clients[1].invoke('join',{approval:b.approval,invitation:created.invitation});assert.ok(joined.ok,JSON.stringify(joined));assert.equal(joined.room.opponent.identity.name,states[0].character.name);
    let r=await clients[0].invoke('status');r=await clients[0].invoke('resume',{revision:r.room.revision});
    for(let i=0;i<2;i++){r=await clients[i].invoke('next',{revision:r.room.revision});assert.ok(r.ok);for(const c of clients)assert.ok((await c.invoke('ack',{sequence:r.room.records.at(-1).sequence})).ok);}
    await clients[1].invoke('leave');for(let i=0;i<2;i++){r=await clients[0].invoke('next',{revision:r.room.revision});assert.ok(r.ok);await clients[0].invoke('ack',{sequence:r.room.records.at(-1).sequence});}
    assert.ok(calls[0].some(p=>p.kind==='shared-move'&&p.side==='n'&&p.profile.identity.name==='Other child'));assert.ok(calls[1].some(p=>p.kind==='shared-move'&&p.side==='n'));
    r=await clients[0].invoke('leave');r=await clients[1].invoke('status');assert.equal(r.room.status,'paused');assert.equal(r.room.records.length,2);
    assert.deepEqual(states.map(JSON.stringify),originals);for(const c of clients)c.dispose();
});
test('unsupported own cards consult with seven localized character lines, never call a model or alter a deck',async t=>{
    const {createClient}=require('../scripts/experimental/native_shared_client');
    for(const locale of ['ja','en','zh-CN','ru','es-ES','pt-BR','de']){const state=savedWorld(),calls=[],file=path.join(temp(t),'native-memory.json');state.locale=locale;
        for(const e of state.game.casino.commands)if(e.request.kind==='cards')for(const d of e.request.cards)d[4]='Unsupported original effect';const before=JSON.stringify(state);
        const c=createClient({getState:()=>state,getFile:()=>file,responder:model(calls),style:()=> '関西弁'});await c.invoke('import',{rule});const r=await c.invoke('build');assert.equal(r.ok,false);assert.equal(r.error,'unsupported-card');assert.ok(r.details.cards.length>0);assert.ok(r.line.text&&!r.line.text.includes('shared.reason.'));assert.equal(r.line.speaker,state.character.name);assert.equal(calls.length,0);assert.equal(JSON.stringify(state),before);
    }
});
module.exports.savedWorld=savedWorld;module.exports.model=model;

test('shared deck and both seats reach the existing CLI transport after init, for every character',async t=>{
    const {EventEmitter}=require('node:events'),{PassThrough}=require('node:stream');
    const {createResponder}=require('../scripts/experimental/gemini_reply');
    const directory=temp(t);let dispatched=0;
    for(const person of ['dealer','adventurer','building']){
        const world=savedWorld(person),transfer=shared.rulePacket(world),first=shared.resume(shared.join(shared.createRoom(rule,profile('A')),profile('B',person),rng)),second=step(first,{kind:'end'});
        for(const packet of [shared.deckPacket(world,transfer),shared.deckPacket(world,transfer,{person}),shared.modelPacket(first,'c','en'),shared.modelPacket(second,'n','en')]){
            const missing=copy(packet);delete missing.id;assert.equal(shared.protocol.valid(missing),false);
            let child,input='';const responder=createResponder(directory,{protocol:shared.protocol,skipAuthCheck:true,entry:__filename,spawn(){
                dispatched++;child=new EventEmitter();child.stdin=new PassThrough();child.stdout=new PassThrough();child.stderr=new PassThrough();child.exitCode=null;child.kill=()=>{child.killed=true;};child.stdin.on('data',x=>{input+=x;});return child;
            }});
            const before=copy(packet),pending=responder.reply(packet);
            assert.ok(child,'one explicit send starts the CLI');assert.ok(input.includes(packet.kind));
            child.stdout.write(JSON.stringify({event:'init'})+'\n');
            child.stdout.write(JSON.stringify({event:'step_update',step_update:{step_type:'agent_response',text_delta:'reply',state:'DONE'}})+'\n');
            const proposal=packet.kind==='shared-deck'?{ids:Array(20).fill(packet.cards[0][0]),strategy:'Keep the original cards.'}:{action:{kind:'end'}};
            child.stdout.write(JSON.stringify({event:'result',result:{status:'SUCCESS',response:JSON.stringify(proposal)}})+'\n');child.exitCode=0;child.emit('close',0);
            const result=await pending;assert.equal(result.ok,true,JSON.stringify(result));assert.deepEqual(result.proposal,proposal);assert.deepEqual(packet,before);responder.dispose();
        }
    }
    assert.equal(dispatched,12);
});

test('failed deck generation keeps one debit and gives the child a generation explanation in all seven locales',async t=>{
    const {createClient}=require('../scripts/experimental/native_shared_client');
    let index=0;
    for(const locale of ['ja','en','zh-CN','ru','es-ES','pt-BR','de']){
        const state=savedWorld(),file=path.join(temp(t),'native-memory.json');state.locale=locale;const original=JSON.stringify(state);fs.writeFileSync(file,original);let calls=0;
        const responder={cancel(){},async reply(){calls++;return {ok:false,error:['failed','timeout','output'][index++%3]};}};
        const client=createClient({getState:()=>state,getFile:()=>file,responder,style:()=> '関西弁'});
        assert.ok((await client.invoke('import',{rule:(await client.invoke('export')).transfer})).ok);
        const result=await client.invoke('build');assert.equal(result.ok,false);assert.equal(result.error,'generation');
        assert.ok(result.line.text.includes(require('../locales/'+locale+'.json')['shared.reason.generation']));assert.equal(result.line.speaker,state.character.name);
        const view=await client.invoke('view');assert.equal(view.calls,1);assert.equal(view.profile,null);assert.equal(view.local,null);assert.equal(calls,1);assert.equal(fs.readFileSync(file,'utf8'),original);client.dispose();
    }
});

test('shared trap and optional-draw waits persist; no pending battle is resolved before the owner chooses',()=>{
    let r=room();for(const a of [{kind:'summon',id:'c0',mode:'h',release:[]},{kind:'set',id:'c1'},{kind:'end'},{kind:'summon',id:'n0',mode:'a',release:[]},{kind:'attack',id:'n0',target:'c0'}])r=step(r,a);
    assert.equal(r.match.b.wait.kind,'trap');assert.equal(engine.actor(r.match),'c');assert.equal(shared.observation(r,'n').c.field[0].card,undefined);
    const frozen=JSON.stringify(r);assert.ok(shared.validRoom(JSON.parse(frozen)));assert.equal(JSON.stringify(r),frozen);
    r=step(r,{kind:'choose',id:'c1',use:false});assert.equal(r.match.b.wait,null);assert.ok(shared.validRoom(r));
    const a=profile('Draw');a.deck.cards[0][4]+='表側で通常召喚に成功した時、山札から1枚引くか選べる。同じ個体では1ターンに1回。裏側で出した時や反転時には発動しない。';
    r=shared.resume(shared.join(shared.createRoom(rule,a),profile('Other'),rng));r=step(r,{kind:'summon',id:'c0',mode:'a',release:[]});assert.equal(r.match.b.wait.kind,'draw');assert.ok(shared.validRoom(r));
    const hand=r.match.b.c.a.length;r=step(r,{kind:'choose',id:'c0',use:false});assert.equal(r.match.b.c.a.length,hand);assert.equal(r.match.b.wait,null);
});
test('explicit pause fences an in-flight local LLM response and explicit allowance changes do not resume',async t=>{
    const {createClient}=require('../scripts/experimental/native_shared_client'),state=savedWorld(),file=path.join(temp(t),'native-memory.json'),calls=[];let release;
    const normal=model(calls),responder={reply:p=>p.kind==='shared-move'?new Promise(resolve=>{release=resolve;}):normal.reply(p),cancel(){release?.({ok:false,error:'cancelled'});}};
    const c=createClient({getState:()=>state,getFile:()=>file,responder});await c.invoke('import',{rule});await c.invoke('build');await c.invoke('build',{person:'dealer'});const p=await c.invoke('preview');await c.invoke('local',{approval:p.approval});let r=await c.invoke('resume');
    const pending=c.invoke('next',{revision:r.room.revision});while(!release)await new Promise(resolve=>setImmediate(resolve));r=await c.invoke('pause');assert.equal(r.room.reason,'stopped');const done=await pending;assert.equal(done.room.view.revision,0);assert.equal(done.room.status,'paused');
    r=await c.invoke('allowance',{limit:101});assert.equal(r.ok,true);assert.equal(r.local.status,'paused');assert.equal(r.local.limit,101);assert.equal(r.calls,3);
});
test('new voice path uses saved local cast voices and host-owned text, excluding remote or injected utterances',async t=>{
    const {createVoice}=require('../scripts/experimental/native_voice'),calls=[],lines=[{subject:'robot',text:'Local child line',locale:'en'},{subject:'mentor-adventurer',text:'Adventurer line',locale:'en'},{subject:'mentor-builder',text:'Builder line',locale:'en'},{subject:'dealer',text:'Dealer line',locale:'en'}];let now=Date.now();
    const pcm=Buffer.alloc(4800),wav=Buffer.alloc(44+pcm.length);wav.write('RIFF');wav.writeUInt32LE(wav.length-8,4);wav.write('WAVEfmt ',8);wav.writeUInt32LE(16,16);wav.writeUInt16LE(1,20);wav.writeUInt16LE(1,22);wav.writeUInt32LE(24000,24);wav.writeUInt32LE(48000,28);wav.writeUInt16LE(2,32);wav.writeUInt16LE(16,34);wav.write('data',36);wav.writeUInt32LE(pcm.length,40);
    const service=createVoice({directory:temp(t),key:()=> 'fixture-only',session:{load:()=>({ok:true,state:{}}),sharedPlaybackLine:(id,i)=>id==='saved-action'?lines[i]:null},clock:{now:()=>now,sleep:async ms=>{now+=ms;}},fetcher:async(_url,o)=>{calls.push(JSON.parse(o.body));return new Response(JSON.stringify({outputs:[{type:'audio',data:wav.toString('base64')}]}));}});t.after(()=>service.dispose());
    assert.ok(service.save({version:1,enabled:true,voices:{robot:'Puck',dealer:'Orus','mentor-adventurer':'Leda','mentor-builder':'Schedar'}}).ok);
    assert.equal((await service.generate({kind:'shared',id:'saved-action',index:0,text:'INJECTED'})).ok,false);assert.equal((await service.generate({kind:'shared',id:'remote-profile',index:0})).ok,false);
    for(let i=0;i<4;i++){assert.equal((await service.generate({kind:'shared',id:'saved-action',index:i})).ok,true);assert.equal(calls[i].generation_config.speech_config[0].voice,['Puck','Leda','Schedar','Kore'][i]);assert.equal(calls[i].input[0].content[0].text,lines[i].text);assert.equal((await service.generate({kind:'shared',id:'saved-action',index:i})).ok,false);}
    assert.equal(calls.length,4);
});
test('managed-host entry requires an existing absolute volume and validates the injected port',t=>{
    const {configuration}=require('../scripts/experimental/native_shared_host'),directory=temp(t);
    assert.deepEqual(configuration({RAILWAY_VOLUME_MOUNT_PATH:directory,PORT:'3000'}),{directory,port:3000,host:'0.0.0.0'});
    assert.deepEqual(configuration({SHARED_ROOM_DIRECTORY:directory}),{directory,port:4188,host:'0.0.0.0'});
    for(const env of [{},{SHARED_ROOM_DIRECTORY:'relative'},{SHARED_ROOM_DIRECTORY:directory,PORT:'abc'},{SHARED_ROOM_DIRECTORY:directory,PORT:'65536'}])assert.throws(()=>configuration(env));
});
test('managed-host artifact contains only explicit runtime files and can adjudicate and present without the repository',t=>{
    const directory=temp(t),stage=path.join(directory,'image'),volume=path.join(directory,'volume');fs.mkdirSync(stage);fs.mkdirSync(volume);
    const root=path.resolve(__dirname,'..'),docker=fs.readFileSync(path.join(root,'scripts/experimental/shared-room.Dockerfile'),'utf8'),copied=[];
    for(const line of docker.split('\n').filter(s=>s.startsWith('COPY '))){const args=line.slice(5).trim().split(/\s+/),dest=args.pop();for(const source of args){const to=path.join(stage,dest,path.basename(source));fs.mkdirSync(path.dirname(to),{recursive:true});fs.copyFileSync(path.join(root,source),to);copied.push(source);}}
    assert.equal(copied.length,16);assert.ok(copied.every(p=>p.endsWith('.js')||p.startsWith('locales/')));assert.equal(fs.existsSync(path.join(stage,'docs')),false);
    const script=`const fs=require('fs');const input=JSON.parse(fs.readFileSync(0,'utf8'));const api=require('./scripts/experimental/native_shared_room').createReferee({directory:input.volume});const a=api.create({rule:input.rule,profile:input.a}),b=api.join(a.id,a.invite,input.b);let s=api.invoke(a.id,a.token,'resume',{revision:b.revision});const x=api.invoke(a.id,a.token,'claim',{revision:s.revision,locale:'en'});s=api.invoke(a.id,a.token,'complete',{ticket:x.ticket,result:{ok:true,proposal:{action:{kind:'end'}}}});for(const locale of ['ja','en','zh-CN','ru','es-ES','pt-BR','de']){const p=api.invoke(a.id,b.token,'presentation',{revision:s.revision,locale});if(!p.plan.frames.length)throw Error('presentation');}console.log('isolated runtime passed');`;
    const result=require('node:child_process').spawnSync(process.execPath,['-e',script],{cwd:stage,input:JSON.stringify({rule,a:profile('A'),b:profile('B'),volume}),encoding:'utf8'});assert.equal(result.status,0,result.stderr);assert.match(result.stdout,/isolated runtime passed/);
});
