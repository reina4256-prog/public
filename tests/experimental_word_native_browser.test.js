'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {randomBytes}=require('node:crypto');
const {createPrivateStore}=require('../services/native-browser/private_store');
const {createAccounts}=require('../services/native-browser/accounts');
function temp(t){const d=fs.mkdtempSync(path.join(os.tmpdir(),'word-browser-'));t.after(()=>fs.rmSync(d,{recursive:true,force:true}));return d;}
function factory({vault}){let uid=null;return {
    async login(email,password){if(password!=='password')throw Error('account');uid=email;vault.save({uid,refresh:'private-refresh-'+uid});return {uid};},
    async register(email,password){return this.login(email,password);},
    async restore(){const saved=vault.load();return saved?{ok:true,account:{uid:saved.uid}}:{ok:false,error:'account'};}
};}
test('browser uses existing account identity while keeping independent server worlds, protected credentials and reload restoration',async t=>{
    const directory=temp(t),key=randomBytes(32),origin='https://game.example';const options={directory,key,origin,catalogFactory:factory};
    const a=createAccounts(options),signed=await a.login('same-native-user','password');
    assert.match(signed.cookie,/HttpOnly; SameSite=Strict; Max-Age=2592000; Secure$/);assert.match(signed.cookie,/^__Host-/);
    assert.equal(signed.uid,'same-native-user');assert.ok(!JSON.stringify(signed).includes('refresh'));
    const headers={cookie:signed.cookie.split(';')[0],origin,'x-word-csrf':signed.csrf};
    const restored=await createAccounts(options).authenticate(headers,{write:true});assert.equal(restored.uid,signed.uid);
    assert.ok(restored.directory.startsWith(path.join(directory,'worlds')));assert.ok(!restored.directory.includes('same-native-user'));
    const other=await a.login('other-user','password'),second=await a.authenticate({cookie:other.cookie.split(';')[0]});
    assert.notEqual(restored.directory,second.directory);
    for(const file of ['browser-sessions.bin',path.relative(directory,path.join(restored.directory,'browser-account.bin'))]){
        const bytes=fs.readFileSync(path.join(directory,file));assert.ok(!bytes.includes(Buffer.from('private-refresh')));assert.ok(!bytes.includes(Buffer.from('same-native-user')));
    }
    await assert.rejects(()=>a.authenticate({...headers,origin:'https://other.example'},{write:true}),/account/);
    await assert.rejects(()=>a.authenticate({...headers,'x-word-csrf':'wrong'},{write:true}),/account/);
    await assert.rejects(()=>a.authenticate({cookie:''}),/account/);
    a.logout(headers);await assert.rejects(()=>createAccounts(options).authenticate(headers),/account/);
});
test('browser private store fails closed on tampering, missing current save with backup, wrong key and capacity',t=>{
    const directory=temp(t),key=randomBytes(32),file=path.join(directory,'secret.bin'),store=createPrivateStore(file,key,{limit:100});
    store.save({secret:'one'});store.save({secret:'two'});assert.deepEqual(store.load(),{secret:'two'});
    assert.throws(()=>store.save({x:'x'.repeat(101)}),/save/);assert.deepEqual(store.load(),{secret:'two'});
    assert.throws(()=>createPrivateStore(file,randomBytes(32)).load(),/save/);
    const bytes=fs.readFileSync(file);bytes[bytes.length-1]^=1;fs.writeFileSync(file,bytes);assert.throws(()=>store.load(),/save/);assert.throws(()=>store.save({}),/save/);
    fs.unlinkSync(file);assert.throws(()=>createPrivateStore(file,key).load(),/save/);
});
test('expired browser sessions and unprotected deployment origins cannot restore an account',async t=>{
    const directory=temp(t),key=randomBytes(32);let now=0;
    const a=createAccounts({directory,key,origin:'https://game.example',clock:()=>now,catalogFactory:factory});
    const signed=await a.login('user','password');now=31*86400000;
    await assert.rejects(()=>a.authenticate({cookie:signed.cookie.split(';')[0]}),/account/);
    assert.throws(()=>createAccounts({directory,key,origin:'http://192.0.2.1',catalogFactory:factory}),/configuration/);
});
test('browser operation receipts survive reload and never replay duplicate, changed or interrupted instructions',async t=>{
    const {createOperations}=require('../services/native-browser/operations');
    const {randomUUID}=require('node:crypto'),directory=temp(t),key=randomBytes(32),file=path.join(directory,'operations.bin');
    const operations=createOperations(file,key);let count=0,release;
    const id=randomUUID(),work=()=>{count++;return new Promise(r=>{release=()=>r({ok:true,candidate:'retained'});});};
    const first=operations.invoke(id,'generate',{approval:'one'},work),second=operations.invoke(id,'generate',{approval:'one'},work);
    assert.equal(count,1);release();assert.deepEqual(await first,await second);
    const restarted=createOperations(file,key);assert.deepEqual(await restarted.invoke(id,'generate',{approval:'one'},work),{ok:true,candidate:'retained'});assert.equal(count,1);
    assert.equal((await restarted.invoke(id,'generate',{approval:'different'},work)).error,'stale');
    const uncertain=randomUUID(),pending=operations.invoke(uncertain,'submit',['text'],work);
    const afterCrash=createOperations(file,key);assert.equal((await afterCrash.invoke(uncertain,'submit',['text'],work)).error,'stale');assert.equal(count,2);release();await pending;
    const failingFile=path.join(directory,'cannot-save','operations.bin');fs.writeFileSync(path.dirname(failingFile),'occupied');
    const failing=createOperations(failingFile,key);assert.equal((await failing.invoke(randomUUID(),'generate',[],work)).error,'save');assert.equal(count,2);
    const completionFile=path.join(directory,'completion.bin'),completion=createOperations(completionFile,key),completionId=randomUUID();
    const completed=await completion.invoke(completionId,'generate',[],async()=>{count++;fs.mkdirSync(completionFile+'.tmp');return {ok:true,candidate:'keep in runtime'};});
    assert.equal(completed.error,'save');assert.equal((await createOperations(completionFile,key).invoke(completionId,'generate',[],work)).error,'stale');assert.equal(count,3);
});
test('browser HTTP authenticates before constructing a runtime and never exposes private paths or a general command endpoint',async t=>{
    const {createServer}=require('../services/native-browser/http');
    const origin='http://127.0.0.1',directory=temp(t),key=randomBytes(32);let constructed=0,invoked=0,disconnected=0;
    const accounts={async login(){return {uid:'Player',csrf:'csrf',cookie:'test=session; HttpOnly'};},async authenticate(headers,{write=false}={}){
        if(headers.cookie!=='test=session'||write&&(headers.origin!==origin||headers['x-word-csrf']!=='csrf'))throw Error('account');return {uid:'Player',directory};},logout:()=> 'test=; Max-Age=0'};
    const server=createServer({directory,key,origin,accounts,runtimeFactory:async()=>{constructed++;return {
        invoke:async(_id,method)=>{invoked++;return {ok:true,method};},disconnect:()=>{disconnected++;}
    };}});
    await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});t.after(()=>new Promise(r=>server.close(r)));
    const url='http://127.0.0.1:'+server.address().port;
    const request=(route,method,headers,body)=>new Promise((resolve,reject)=>{
        const req=require('node:http').request(url+route,{method,headers:{host:'127.0.0.1',...headers}},res=>{let raw='';res.setEncoding('utf8');res.on('data',v=>raw+=v);res.on('end',()=>resolve({status:res.statusCode,headers:{get:n=>res.headers[n]?.toString()},text:async()=>raw}));});req.on('error',reject);req.end(body);
    });
    const post=(route,input,headers={})=>request(route,'POST',{origin,'Content-Type':'application/json',...headers},JSON.stringify(input));
    assert.equal((await post('/api/game',{id:'one',method:'load',args:[]})).status,401);assert.equal(constructed,0);
    const login=await post('/api/login',{email:'player',password:'password'});assert.equal(login.status,200);assert.equal(login.headers.get('set-cookie'),'test=session; HttpOnly');assert.equal(constructed,0);
    const headers={cookie:'test=session','x-word-csrf':'csrf'};
    assert.equal((await post('/api/game',{id:'one',method:'load',args:[]},headers)).status,200);assert.equal(constructed,1);assert.equal(invoked,1);
    assert.equal((await post('/api/game',{id:'two',method:'exec',args:['private command']},headers)).status,400);assert.equal(invoked,1);
    assert.equal((await post('/api/game',{id:'two',method:'submit',args:[]},{...headers,origin:'https://elsewhere.example'})).status,403);
    assert.equal((await post('/api/game',{id:'two',method:'submit',args:[]},{...headers,'x-word-csrf':'wrong'})).status,401);
    const privateRead=await request('/browser-sessions.bin','GET',{});assert.equal(privateRead.status,403);assert.ok(!(await privateRead.text()).includes(directory));
    await post('/api/logout',{},headers);assert.equal(disconnected,1);
});
function sharedFixtures(){const file=path.resolve(__dirname,'experimental_word_llm_native_shared.test.js'),req=require('node:module').createRequire(file),mod={exports:{}};
    new Function('require','module','__dirname',fs.readFileSync(file,'utf8'))(id=>id==='node:test'?{test(){}}:req(id),mod,__dirname);return mod.exports;}

test('browser owner binding rejects other accounts before login and active referee secrets never enter the response',async t=>{
    const directory=temp(t),key=randomBytes(32);let touched=0;
    const options={directory,key,origin:'https://game.example',allowedEmails:['owner@example.test'],catalogFactory:o=>{touched++;return factory(o);}};
    const accounts=createAccounts(options);await assert.rejects(()=>accounts.login('other@example.test','password'));assert.equal(touched,0);
    const signed=await accounts.login('OWNER@example.test','password'),headers={cookie:signed.cookie.split(';')[0]};assert.ok(await accounts.authenticate(headers));
    await assert.rejects(()=>createAccounts({...options,allowedEmails:['changed@example.test']}).authenticate(headers));
    const sealed=require('../experimental_word_llm_native_sealed'),{projectState}=require('../services/native-browser/projection');
    const m=sealed.create(1,n=>n-1),state={game:{casino:{sealed:[m]}}},projected=projectState(state).game.casino.sealed[0];
    assert.deepEqual(projected.browserView,sealed.view(m,'c'));assert.equal(projected.cards,undefined);assert.equal(projected.order,undefined);assert.equal(projected.decks,undefined);assert.equal(projected.b.n.a,undefined);assert.equal(projected.b.c.d,undefined);
    assert.deepEqual(state.game.casino.sealed[0],m);assert.ok(m.decks.n.length);
    for(const person of ['dealer','adventurer','building']){
        const old=sharedFixtures().savedWorld(person).game.casino.sealed.at(-1),active=sealed.authored.create(old.id,n=>n-1,old.source),view=projectState({game:{casino:{sealed:[active]}}}).game.casino.sealed[0];
        assert.deepEqual(view.browserView,sealed.view(active,'c'));assert.equal(view.cards,undefined);assert.equal(view.order,undefined);assert.equal(view.source.rival.person,person);assert.equal(view.b.n.a,undefined);
    }
});

test('browser page entry and restored absence facts do not dispatch a paid greeting',async t=>{
    const f=sharedFixtures(),directory=temp(t),saved=f.savedWorld(),store=require('../scripts/experimental/native_store').createCurrentProfiles(directory);assert.ok(store.save(saved).ok);let calls=0;
    const runtime=require('../services/native-browser/runtime').createRuntime({directory,key:randomBytes(32),catalog:{},responderFactory:()=>({cancel(){},dispose(){},reply(){calls++;throw Error('Unexpected generation');}}),sessionOptions:{clock:()=>0,wallClock:()=>saved.game.casino.now+10}});
    const {randomUUID}=require('node:crypto'),page=randomUUID();runtime.attach(page);
    assert.ok((await runtime.invoke(randomUUID(),'enter',[],page)).ok);assert.ok((await runtime.invoke(randomUUID(),'resumeReport',[],page)).ok);assert.equal(calls,0);runtime.dispose();
});
test('browser runtime preserves all current people and seven locales; approved candidates survive reload without generation or sharing',async t=>{
    const f=sharedFixtures(),{createRuntime}=require('../services/native-browser/runtime'),{createCurrentProfiles}=require('../scripts/experimental/native_store'),{createCatalog}=require('../scripts/experimental/native_shared_catalog'),{randomUUID}=require('node:crypto');
    for(const person of ['dealer','adventurer','building'])for(const locale of ['ja','en','zh-CN','ru','es-ES','pt-BR','de']){
        const directory=temp(t),key=randomBytes(32),saved=f.savedWorld(person);saved.locale=locale;
        const store=createCurrentProfiles(directory);assert.ok(store.save(saved).ok);const service=f.catalogService(),catalog=createCatalog({fetcher:service.fetcher});await catalog.login('Host@example.test','fixture');
        const calls=[],options={directory,key,catalog,responderFactory:()=>f.generatedModel(calls),sessionOptions:{clock:()=>0,wallClock:()=>saved.game.casino.now+10}};
        let runtime=createRuntime(options);const page=randomUUID();runtime.attach(page);let invoke=(method,args=[],id=randomUUID())=>runtime.invoke(id,method,args,page);
        assert.ok((await invoke('load')).ok);const before=fs.readFileSync(store.file);
        const words=require('../locales/'+locale+'.json');
        const listing=await invoke('sharedCards',['talk',{input:words['talk.command.publish']}]);assert.ok(listing.items.length);assert.equal(service.data.rules,undefined);
        await invoke('sharedCards',['talk',{input:words['shared.refresh']}]);
        const confirm=await invoke('sharedCards',['talk',{input:words['talk.choose']+' 1'}]);assert.ok(confirm.message.includes(words['talk.publishConfirm'].split('{{0}}')[0]));assert.equal(service.data.rules,undefined);
        assert.ok((await invoke('sharedCards',['talk',{input:words['talk.yes']}])).ok);assert.equal(Object.keys(service.data.rules).length,1);assert.equal(calls.length,0);
        await invoke('sharedCards',['talk',{input:words['talk.yes']}]);assert.equal(Object.keys(service.data.rules).length,1);
        const rules=await invoke('sharedCards',['world-rules']);assert.ok(rules.ok);
        assert.ok((await invoke('sharedCards',['lobby-create',{turn:rules.items.at(-1).rule[0],title:'Room'}])).ok);assert.equal(calls.length,0);
        const generationId=randomUUID(),generated=await invoke('sharedCards',['generate'],generationId);assert.ok(generated.ok,JSON.stringify(generated));assert.equal(calls.length,1);
        assert.ok((await invoke('sharedCards',['generate'],generationId)).ok);assert.equal(calls.length,1);
        assert.equal((await invoke('sharedCards',['view'])).profile,null);assert.equal(service.data.preparations,undefined);
        runtime.dispose();runtime=createRuntime(options);runtime.attach(page);
        assert.equal((await invoke('sharedCards',['view'])).profile,null);assert.equal(calls.length,1);
        const candidate=await invoke('sharedCards',['candidate']);assert.ok(candidate.ok);assert.ok((await invoke('sharedCards',['approve-candidate',{approval:candidate.approval}])).ok);
        assert.ok((await invoke('sharedCards',['view'])).profile);assert.equal(calls.length,1);assert.equal(service.data.preparations,undefined);
        assert.deepEqual(fs.readFileSync(store.file),before);assert.equal((await invoke('sharedCards',['create',{origin:'https://127.0.0.1'}])).error,'input');
        const stale=await runtime.invoke(randomUUID(),'load',[],randomUUID());assert.equal(stale.error,'stale');runtime.dispose();
    }
});
test('confirmed publication recovers its fixed version after local receipt failure without a second publication',async t=>{
    const f=sharedFixtures(),{createClient}=require('../scripts/experimental/native_shared_client'),{createCatalog}=require('../scripts/experimental/native_shared_catalog'),directory=temp(t),state=f.savedWorld(),file=path.join(directory,'native-memory.json'),service=f.catalogService();
    const obstruction=path.join(directory,'native-shared-cards-v1.json.tmp');let block=true;
    const catalog=createCatalog({fetcher:async(url,opt)=>{const result=await service.fetcher(url,opt);if(block&&opt?.method==='PUT'&&new URL(url).pathname.startsWith('/native_shared_v1/rules/'))fs.mkdirSync(obstruction);return result;}});await catalog.login('Host@example.test','fixture');
    const calls=[],client=createClient({getState:()=>state,getFile:()=>file,catalog,responder:f.generatedModel(calls)});t.after(()=>client.dispose());
    const rule=(await client.invoke('world-rules')).items[0],args={turn:rule.rule[0],title:'Reviewed fixed rule'};
    const first=await client.invoke('publish-rule',args);assert.equal(first.error,'save');assert.equal(first.line.source,'host-fallback');assert.equal(Object.keys(service.data.rules).length,1);
    block=false;fs.rmdirSync(obstruction);const next=await client.invoke('publish-rule',args);assert.ok(next.ok,JSON.stringify(next));assert.equal(next.publication.id,first.publication.id);assert.equal(Object.keys(service.data.rules).length,1);assert.equal(calls.length,0);
});
