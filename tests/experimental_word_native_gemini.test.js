'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {randomBytes}=require('node:crypto');
const {createGeminiFactory}=require('../services/native-browser/gemini'),{createPrivateStore}=require('../services/native-browser/private_store');
function harness(t,extra={}){
    const directory=fs.mkdtempSync(path.join(os.tmpdir(),'word-gemini-')),key=randomBytes(32),apiKey='synthetic-secret-key-never-a-real-key';let now=1000000,posts=0,gets=0,mode='complete',body=null;
    const options={directory,key,apiKey,freeProjectConfirmed:true,clock:()=>now,sleep:async ms=>{now+=ms;},pollBudget:60000,fetcher:async(url,opt)=>{
        assert.equal(new URL(url).origin,'https://generativelanguage.googleapis.com');assert.equal(opt.headers['x-goog-api-key'],apiKey);assert.equal(opt.redirect,'error');
        if(opt.method==='POST'){posts++;body=JSON.parse(opt.body);assert.equal(body.model,'gemini-3.8-flash');assert.equal(body.background,true);assert.equal(body.store,true);assert.equal(body.tools,undefined);assert.ok(!body.input.includes(apiKey));
            if(mode==='lost')throw Error('untrusted diagnostic '+apiKey);if(mode==='429'||mode==='401')return new Response('{}',{status:Number(mode)});return Response.json({id:mode==='reflect'?apiKey:mode==='dot'?'..':'private-provider-'+posts,status:'in_progress'});}
        gets++;if(mode==='disconnect')throw Error('network');if(mode==='pending')return Response.json({id:'private-provider-'+posts,status:'in_progress'});
        if(mode==='failed')return Response.json({id:'private-provider-'+posts,status:'failed',errors:[{code:'quota_exceeded'}]});
        if(mode==='404')return new Response('{}',{status:404});
        return Response.json({id:'private-provider-'+posts,status:'completed',steps:mode==='tool'?[{type:'function_call',name:'read_file'}]:[{type:'model_output',content:[{type:'text',text:mode==='output-reflect'?apiKey:JSON.stringify({answer:'candidate'})}]}]});
    },...extra};
    const factories=[];const make=()=>{const f=createGeminiFactory(options);factories.push(f);return f;};
    t.after(async()=>{for(const f of factories)await f.close();fs.rmSync(directory,{recursive:true,force:true});});
    return {options,make,advance:ms=>now+=ms,setMode:v=>mode=v,get posts(){return posts;},get gets(){return gets;},get body(){return body;}};
}
const protocol={valid:p=>typeof p?.id==='string',maxLength:2000,prompt:p=>JSON.stringify(p),decode:s=>{try{return {proposal:JSON.parse(s)};}catch(_){return null;}}};
test('explicit free configuration never changes Pro default or uses voice credentials',t=>{
    const {configuration}=require('../services/native-browser/configuration'),h=harness(t),env={BROWSER_DIRECTORY:h.options.directory,BROWSER_STORAGE_KEY:h.options.key.toString('base64'),BROWSER_ORIGIN:'https://example.test',BROWSER_OWNER_EMAILS:'a@example.test',BROWSER_PRO_BINARY:'official',BROWSER_PRO_SHA512:'hash',WORD_GEMINI_TTS_KEY:'voice-only'};
    assert.equal(configuration(env).provider,'pro');assert.equal(configuration(env).apiKey,'');
    assert.throws(()=>configuration({...env,BROWSER_PROVIDER:'gemini-free-api'}));
    const selected=configuration({...env,BROWSER_PROVIDER:'gemini-free-api',BROWSER_GEMINI_FREE_PROJECT_CONFIRMED:'true',BROWSER_GEMINI_KEY:h.options.apiKey});
    assert.equal(selected.apiKey,h.options.apiKey);assert.notEqual(selected.voiceKey,selected.apiKey);assert.equal(h.posts,0);
});
test('write ahead, duplicate suppression, private outputs, account scopes and restart recover without POST',async t=>{
    const h=harness(t),f=h.make(),r=f(protocol,'world-one'),p={id:'one',character:{name:'Original'},speechStyle:'original style'};
    assert.ok(r.prepare().ok);assert.equal(h.posts,0);assert.ok((await r.reply(p)).ok);assert.equal(h.posts,1);assert.equal(h.gets,1);
    assert.ok((await r.reply(p)).ok);assert.equal(h.posts,1);assert.equal(h.gets,1);
    for(const name of fs.readdirSync(h.options.directory)){
        const bytes=fs.readFileSync(path.join(h.options.directory,name));for(const secret of [h.options.apiKey,'private-provider','candidate','Original'])assert.ok(!bytes.includes(Buffer.from(secret)),name);
    }
    await f.close();const restored=h.make(),rr=restored(protocol,'world-one');assert.ok((await rr.recover(p)).ok);assert.equal(h.posts,1);
    assert.equal((await restored(protocol,'other-world').recover(p)).ok,false);assert.equal(h.posts,1);
    h.advance(60000);assert.ok((await restored(protocol,'other-world').reply(p)).ok);assert.equal(h.posts,2);
});
test('unknown create never replays, including changed packet, account and next day',async t=>{
    const h=harness(t);h.setMode('lost');const f=h.make(),r=f(protocol);const first=await r.reply({id:'one'});assert.equal(first.pending,true);assert.ok(!JSON.stringify(first).includes(h.options.apiKey));
    await f.close();h.advance(2*86400000);const after=h.make();await after(protocol).reply({id:'different'});await after(protocol,'other').reply({id:'one'});await after.recover();assert.equal(h.posts,1);assert.equal(h.gets,0);
});
test('ID persisted before GET, disconnect/reload and explicit recovery retain same result',async t=>{
    const h=harness(t);h.setMode('disconnect');const f=h.make(),r=f(protocol);assert.equal((await r.reply({id:'one'})).pending,true);
    const ledger=createPrivateStore(path.join(h.options.directory,'gemini-requests.bin'),h.options.key).load();assert.equal(Object.values(ledger.requests)[0].provider,'private-provider-1');
    await f.close();h.setMode('complete');const second=h.make();assert.ok((await second.recover()).ok);assert.ok((await second(protocol).recover({id:'one'})).ok);assert.equal(h.posts,1);
});
test('no dispatch when initial persistence fails; completed result survives metadata save failure',async t=>{
    let fail=true;const h=harness(t,{diskFactory:(file,key,opts)=>{const store=createPrivateStore(file,key,opts);return {...store,save(value){if(file.endsWith('gemini-requests.bin')&&(fail||Object.values(value.requests).some(r=>r.status==='completed')))throw Error('save');store.save(value);}};}});
    const f=h.make();assert.equal((await f(protocol).reply({id:'one'})).error,'save');assert.equal(h.posts,0);fail=false;
    assert.equal((await f(protocol).reply({id:'one'})).error,'save');assert.equal(h.posts,1);assert.ok(fs.readdirSync(h.options.directory).some(n=>n.startsWith('gemini-result-')));
    assert.equal((await f(protocol).recover({id:'one'})).ok,false);assert.equal(h.posts,1);
});
test('quota stops, unsafe ID/output and tools fail closed, expired linked results never regenerate',async t=>{
    for(const mode of ['429','401','reflect','dot','output-reflect','tool','failed','404']){
        const h=harness(t);h.setMode(mode);const f=h.make(),r=f(protocol);const result=await r.reply({id:mode});assert.equal(result.ok,false,mode);
        await r.recover({id:mode});assert.equal(h.posts,1,mode);assert.ok(!JSON.stringify(result).includes(h.options.apiKey));
        if(mode==='401')assert.equal(result.error,'failed');
        if(mode==='429'){h.advance(60000);assert.equal((await r.reply({id:'another'})).error,'quota');assert.equal(h.posts,1);}
    }
    const h=harness(t);h.setMode('pending');const f=h.make(),r=f(protocol);assert.equal((await r.reply({id:'one'})).pending,true);h.advance(86400000);await r.recover({id:'one'});assert.equal(h.posts,1);
});
test('one host claim blocks competing process-style factories and concurrent requests',async t=>{
    const h=harness(t),first=h.make();assert.ok((await first(protocol).reply({id:'one'})).ok);
    const other=h.make();assert.equal((await other(protocol).reply({id:'two'})).ok,false);assert.equal(h.posts,1);
    const r=first(protocol);h.advance(60000);const a=r.reply({id:'two'}),b=r.reply({id:'three'});assert.equal((await b).error,'busy');assert.ok((await a).ok);assert.equal(h.posts,2);
});
test('result payload expires with its backup, permanent receipt keeps duplicate tombstone',async t=>{
    const h=harness(t),f=h.make(),r=f(protocol),p={id:'one'};assert.ok((await r.reply(p)).ok);
    const result=fs.readdirSync(h.options.directory).find(n=>/^gemini-result-.*\.bin$/.test(n));fs.copyFileSync(path.join(h.options.directory,result),path.join(h.options.directory,result+'.backup'));
    h.advance(86400000);assert.equal((await r.recover(p)).ok,false);assert.ok(!fs.readdirSync(h.options.directory).some(n=>n.startsWith('gemini-result-')));assert.equal(h.posts,1);
});

test('durable consumer acknowledgement removes intermediate payload and backup without permitting regeneration',async t=>{
    const h=harness(t),f=h.make(),r=f(protocol),p={id:'ack'};assert.ok((await r.reply(p)).ok);
    const file=fs.readdirSync(h.options.directory).find(n=>/^gemini-result-.*\.bin$/.test(n));fs.copyFileSync(path.join(h.options.directory,file),path.join(h.options.directory,file+'.backup'));
    assert.equal(r.ack(p),true);assert.equal(fs.readdirSync(h.options.directory).some(n=>n.startsWith('gemini-result-')),false);
    assert.equal((await r.reply(p)).ok,false);assert.equal(h.posts,1);await f.close();assert.equal((await h.make()(protocol).recover(p)).ok,false);assert.equal(h.posts,1);
});

test('all runtime flows acknowledge only their own successfully saved receipt',async t=>{
    const h=harness(t),f=h.make(),api=f(protocol),p={id:'receipt'};
    await f.withReceipt(async()=>{assert.ok((await api.reply(p)).ok);return {ok:false,error:'save'};});
    assert.ok(fs.readdirSync(h.options.directory).some(n=>n.startsWith('gemini-result-')));
    await f.withReceipt(async()=>({ok:true}));assert.ok(fs.readdirSync(h.options.directory).some(n=>n.startsWith('gemini-result-')));
    await f.withReceipt(async()=>api.recover(p));assert.equal(fs.readdirSync(h.options.directory).some(n=>n.startsWith('gemini-result-')),false);assert.equal(h.posts,1);
});

test('cancel fences application but preserves linked result; minute and daily quotas persist across restart',async t=>{
    const h=harness(t),f=h.make(),r=f(protocol);let cancelled=false;
    assert.ok((await r.reply({id:'one'})).ok);assert.equal((await r.reply({id:'too-soon'})).error,'quota');assert.equal(h.posts,1);
    for(let i=2;i<=20;i++){h.advance(60000);assert.ok((await r.reply({id:'daily-'+i})).ok);}
    h.advance(60000);assert.equal((await r.reply({id:'over-daily'})).error,'quota');assert.equal(h.posts,20);
    await f.close();assert.equal((await h.make()(protocol).reply({id:'still-over'})).error,'quota');assert.equal(h.posts,20);
    const second=harness(t,{fetcher:async(_url,opt)=>{if(opt.method==='POST'){cancelled=true;api.cancel();return Response.json({id:'cancelled-result',status:'in_progress'});}return Response.json({id:'cancelled-result',status:'completed',steps:[{type:'model_output',content:[{type:'text',text:'{"answer":"retained"}'}]}]});}}),api=second.make()(protocol);
    const result=await api.reply({id:'cancel'});assert.equal(cancelled,true);assert.equal(result.error,'cancelled');assert.ok((await api.recover({id:'cancel'})).ok);
});

test('room recovery never creates a second deck and retains the candidate through a failed sidecar save',async t=>{
    const f=fixtures('experimental_word_llm_native_shared.test.js');let packet,connected=false,creates=0,failAt=null;
    const h=harness(t,{fetcher:async(_url,opt)=>{if(opt.method==='POST'){creates++;return Response.json({id:'room-recover',status:'in_progress'});}if(!connected)throw Error('offline');
        const result=await f.generatedModel([]).reply(packet);if(failAt)fs.mkdirSync(failAt);return Response.json({id:'room-recover',status:'completed',steps:[{type:'model_output',content:[{type:'text',text:JSON.stringify(result.proposal)}]}]});}});
    const state=f.cardlessWorld(),file=path.join(h.options.directory,'world','native-memory.json');fs.mkdirSync(path.dirname(file),{recursive:true});
    const factory=h.make(),api=factory(require('../scripts/experimental/native_shared_cards').protocol),responder={...api,reply:p=>{packet=p;return api.reply(p);}},createClient=require('../scripts/experimental/native_shared_client').createClient;
    let client=createClient({getState:()=>state,getFile:()=>file,responder});assert.ok((await client.invoke('import',{rule:f.rule})).ok);assert.equal((await client.invoke('generate',{})).ok,false);client.dispose();
    assert.equal(creates,1);connected=true;client=createClient({getState:()=>state,getFile:()=>file,responder});
    failAt=path.join(path.dirname(file),'native-shared-cards-v1.json.tmp');const result=await client.invoke('generate',{});assert.equal(result.error,'save');assert.equal(creates,1);
    assert.equal((await client.invoke('view')).profile,null);assert.equal((await client.invoke('view')).candidates.length,1);fs.rmdirSync(failAt);failAt=null;
    const candidate=await client.invoke('candidate',{});assert.ok(candidate.ok);assert.ok((await client.invoke('approve-candidate',{approval:candidate.approval})).ok);assert.equal(creates,1);client.dispose();
});

function fixtures(name,extra=''){
    const file=path.resolve(__dirname,name),req=require('node:module').createRequire(file),mod={exports:{}};
    new Function('require','module','__dirname',fs.readFileSync(file,'utf8')+extra)(id=>id==='node:test'?{test(){}}:req(id),mod,__dirname);return mod.exports;
}
const locales=['ja','en','zh-CN','ru','es-ES','pt-BR','de'];
test('all people and seven locales use real API adapter for room generation, independent candidates, save approval and reload',async t=>{
    const f=fixtures('experimental_word_llm_native_shared.test.js');
    for(const person of ['dealer','adventurer','building'])for(const locale of locales){
        let packet,calls=[];const h=harness(t,{fetcher:async(_url,opt)=>{
            if(opt.method==='POST'){calls.push(JSON.parse(opt.body));return Response.json({id:'room',status:'in_progress'});}
            const model=f.generatedModel([]),result=await model.reply(packet);return Response.json({id:'room',status:'completed',steps:[{type:'model_output',content:[{type:'text',text:JSON.stringify(result.proposal)}]}]});
        }});
        const state=person==='dealer'?f.cardlessWorld():f.savedWorld(person);state.locale=locale;
        const api=h.make()(require('../scripts/experimental/native_shared_cards').protocol,'room-'+person),responder={...api,reply:p=>{packet=p;return api.reply(p);}};
        const file=path.join(h.options.directory,'world','native-memory.json');fs.mkdirSync(path.dirname(file),{recursive:true});
        const client=require('../scripts/experimental/native_shared_client').createClient({getState:()=>state,getFile:()=>file,responder});
        assert.ok((await client.invoke('import',{rule:f.rule})).ok);assert.equal(calls.length,0);
        const result=await client.invoke('generate',{person:person==='dealer'?null:person});assert.ok(result.ok,JSON.stringify({person,locale,result}));assert.equal(calls.length,1);
        const view=await client.invoke('view');assert.equal(view.candidates.length,1);assert.equal(view.profile,null);
        const saved=await client.invoke('approve-candidate',{approval:result.approval});assert.ok(saved.ok,JSON.stringify(saved));assert.equal(calls.length,1);client.dispose();
        const restored=require('../scripts/experimental/native_shared_client').createClient({getState:()=>state,getFile:()=>file,responder});assert.ok((await restored.invoke('view')).ok);assert.equal(calls.length,1);restored.dispose();
    }
});

test('ordinary API candidates recover after disconnect/reload, require save and preserve every person/locale',async t=>{
    const f=fixtures('experimental_word_llm_native_sealed.test.js','\nmodule.exports={authoredState,visitorState,rivalDesign,intent};');
    const {createStore}=require('../scripts/experimental/native_store'),{createSession}=require('../scripts/experimental/native_card_approval');
    const core=require('../experimental_word_llm_native_runtime'),casino=core.game.casino,apiProtocol=require('../scripts/experimental/native_sealed_chat').protocol(core.protocol);
    const commands={ja:'カードを作って',en:'Create cards','zh-CN':'创建卡牌',ru:'Создай карты','es-ES':'Crea cartas','pt-BR':'Crie cartas',de:'Erzeuge Karten'};
    for(const person of ['dealer','adventurer','building'])for(const locale of locales){
        let packet,connected=false,creates=0,reads=0;
        const h=harness(t,{fetcher:async(_url,opt)=>{
            if(opt.method==='POST'){creates++;return Response.json({id:'normal',status:'in_progress'});}
            reads++;if(!connected)throw Error('connection');
            const v=casino.unpackSupply(packet.casino)||packet.casino;
            const proposal={reply:'A candidate.',interpretation:{kind:'request',summary:'Cards.'},memories:[],references:[],terms:[],action:null,focus:null,confirmation:null,casino:{kind:'cards',quote:packet.input,cards:[['card-'+v.nextCard,v.album[0][0],'Independent recovered card','0','[unit]攻撃力1300／防御力1100。']]}};
            return Response.json({id:'normal',status:'completed',steps:[{type:'model_output',content:[{type:'text',text:JSON.stringify(proposal)}]}]});
        }});
        const state=person==='dealer'?f.authoredState():f.visitorState(person);state.locale=locale;
        const store=createStore(path.join(h.options.directory,'world'));assert.ok(store.save(state).ok);
        const factory=h.make(),api=factory(apiProtocol,'ordinary'),responder={...api,reply:p=>{packet=p;return api.reply(p);}};
        const options={store,responder,clock:()=>0,wallClock:()=>state.game.casino.now+10};let session=createSession(options);session.enter();
        const expected=()=>{const s=session.load().state,m=s.game.casino.sealed?.at(-1);return {match:m?.id||0,revision:m?.log.length||0,turn:s.turns.length};};
        const words=require('../locales/'+locale+'.json'),submit=input=>session.submit(input,locale,expected());
        assert.equal((await submit(commands[locale])).cardReview.phase,'fee');assert.equal(creates,0);
        const original=JSON.stringify(state.game.casino.commands);assert.equal((await submit(words['talk.yes'])).ok,false);assert.equal(creates,1);
        session.dispose();await factory.close();connected=true;
        const fresh=h.make()(apiProtocol,'ordinary');session=createSession({...options,responder:fresh});session.enter();
        assert.equal(session.load().cardReview.phase,'generating');const beforeReads=reads;assert.equal(creates,1);
        const recovered=await submit(words['talk.yes']);assert.equal(recovered.cardReview.phase,'candidate',JSON.stringify({person,locale,recovered}));assert.ok(reads>beforeReads);assert.equal(creates,1);
        assert.equal(JSON.stringify(session.load().state.game.casino.commands),original);
        assert.ok((await submit(words['talk.command.save'])).ok);assert.equal(creates,1);assert.ok(JSON.stringify(session.load().state.game.casino.commands).includes('Independent recovered card'));session.dispose();
    }
});

test('all visiting-person starts recover an independent design and await separate save/start approvals',async t=>{
    const f=fixtures('experimental_word_llm_native_sealed.test.js','\nmodule.exports={authoredState,visitorState,rivalDesign,intent};'),core=require('../experimental_word_llm_native_runtime'),casino=core.game.casino;
    const {createStore}=require('../scripts/experimental/native_store'),{createSession}=require('../scripts/experimental/native_card_approval'),p=require('../scripts/experimental/native_sealed_chat').protocol(core.protocol);
    for(const person of ['dealer','adventurer','building']){
        let packet,connected=false,creates=0;const h=harness(t,{fetcher:async(_url,opt)=>{if(opt.method==='POST'){creates++;return Response.json({id:'start',status:'in_progress'});}if(!connected)throw Error('offline');
            const result=f.intent({kind:'start',...(packet.table.design?{design:f.rivalDesign(person)}:{})});return Response.json({id:'start',status:'completed',steps:[{type:'model_output',content:[{type:'text',text:JSON.stringify(result.proposal)}]}]});}});
        const state=person==='dealer'?f.authoredState():f.visitorState(person),store=createStore(path.join(h.options.directory,'world'));assert.ok(store.save(state).ok);
        const api=h.make()(p,'start'),responder={...api,reply:value=>{packet=value;return api.reply(value);}},session=createSession({store,responder,clock:()=>0,wallClock:()=>state.game.casino.now+10});session.enter();
        const words=require('../locales/en.json'),expected=()=>{const s=session.load().state,m=s.game.casino.sealed?.at(-1);return {match:m?.id||0,revision:m?.log.length||0,turn:s.turns.length};},submit=input=>session.submit(input,'en',expected());
        assert.equal((await submit('Start a card match with '+words[casino.PEOPLE[person].name])).cardReview.phase,'fee');await submit(words['talk.yes']);connected=true;
        assert.equal((await submit(words['talk.yes'])).cardReview.phase,'candidate');assert.equal(session.load().state.game.casino.sealed?.length||0,0);
        assert.equal((await submit(words['talk.command.save'])).cardReview.phase,'saved');assert.equal(session.load().state.game.casino.sealed?.length||0,0);
        const started=await submit(words['cardApproval.startCommand']);assert.ok(started.ok,JSON.stringify(started));assert.equal(started.state.game.casino.sealed.length,1);assert.equal(creates,1);session.dispose();
    }
});
