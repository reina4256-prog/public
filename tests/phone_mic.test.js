'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),{webcrypto}=require('node:crypto');
const {createPhoneMic}=require('../scripts/experimental/native_phone_mic');
const root='https://phone.example';
const config=require('../scripts/experimental/native_phone_mic_config'),path=require('node:path');
const fakeSafeStorage={isEncryptionAvailable:()=>true,encryptString:key=>Buffer.from('fixture:'+Buffer.from(key).toString('base64')),decryptString:bytes=>{
    if(!bytes.toString().startsWith('fixture:'))throw Error('corrupt fixture');return Buffer.from(bytes.toString().slice(8),'base64').toString();
}};
test('provider configuration survives a new main process without placing credentials in game saves',()=>{
    const directory=fs.mkdtempSync(path.resolve(__dirname,'../docs/.local-history/verification-runs/phone-config-')),key='ab'.repeat(32);
    assert.equal(config.load(directory,fakeSafeStorage).providerToken,'');
    assert.deepEqual(config.save(directory,fakeSafeStorage,key),{ok:true});
    assert.deepEqual(fs.readdirSync(directory),[config.FILE]);
    assert.equal(fs.readFileSync(path.join(directory,config.FILE)).includes(Buffer.from(key)),false);
    assert.deepEqual(config.load(directory,fakeSafeStorage),{origin:config.ORIGIN,providerToken:key});
    assert.deepEqual(config.save(directory,fakeSafeStorage,'invalid'),{ok:false,error:'format'});
    assert.equal(config.save(directory,{isEncryptionAvailable:()=>false},key).error,'encryption');
    assert.equal(config.load(directory,fakeSafeStorage).providerToken,key);
});
test('phone credentials are consumed before child processes and never combined with a different relay',()=>{
    const key='cd'.repeat(32),env={WORD_PHONE_MIC_ORIGIN:config.ORIGIN,WORD_PHONE_MIC_PROVIDER_TOKEN:key,OTHER:'preserve'};
    const supplied=config.takeEnvironment(env);assert.deepEqual(env,{OTHER:'preserve'});
    assert.deepEqual(config.load('',null,supplied),{origin:config.ORIGIN,providerToken:key});
    assert.deepEqual(config.load('',null,{...supplied,origin:'https://other.example'}),{origin:'',providerToken:''});
    assert.deepEqual(config.load('',null,config.takeEnvironment({WORD_PHONE_MIC_ORIGIN:config.ORIGIN})),{origin:'',providerToken:''});
    assert.equal(config.takeEnvironment({}),null);
});
test('unreadable, oversized and corrupt provider configuration fails closed',()=>{
    const directory=fs.mkdtempSync(path.resolve(__dirname,'../docs/.local-history/verification-runs/phone-config-')),file=path.join(directory,config.FILE);
    for(const data of [Buffer.from('not-encrypted'),fakeSafeStorage.encryptString('invalid'),Buffer.alloc(4097)]){
        fs.writeFileSync(file,data);assert.deepEqual(config.load(directory,fakeSafeStorage),{origin:'',providerToken:''});
    }
    assert.deepEqual(config.load(directory,{isEncryptionAvailable:()=>false}),{origin:'',providerToken:''});
});
async function service(){const module=await import('../scripts/phone-mic/worker.mjs');const broker=new module.PhoneRooms();
    const env={PROVIDER_TOKEN:'test-provider-secret',PHONE_ROOMS:{idFromName:v=>v,get:()=>broker},ASSETS:{fetch:()=>new Response('asset')}};
    const calls=[];return {broker,calls,fetcher:async(url,options={})=>{calls.push({path:new URL(url).pathname,method:options.method||'GET'});return module.default.fetch(new Request(url,options),env);}};}
test('phone microphone relay gates allocation, authenticates roles and separates simultaneous rooms',async()=>{
    const {fetcher,broker}=await service();assert.equal((await fetcher(root+'/rooms',{method:'POST'})).status,403);assert.equal(broker.rooms.size,0);
    const a=await(await fetcher(root+'/rooms',{method:'POST',headers:{Authorization:'Bearer test-provider-secret'}})).json();
    const b=await(await fetcher(root+'/rooms',{method:'POST',headers:{Authorization:'Bearer test-provider-secret'}})).json();
    const call=(id,auth,suffix,method='GET',value)=>fetcher(root+'/rooms/'+id+suffix,{method,headers:{Authorization:'Bearer '+auth},body:value?JSON.stringify(value):undefined});
    const offer={type:'offer',sdp:'synthetic-sdp',mac:'a'.repeat(64)};
    assert.equal((await call(a.id,a.host,'/offer','POST',offer)).status,200);
    assert.equal((await call(a.id,b.phone,'/offer')).status,404);assert.equal((await call(b.id,b.phone,'/offer')).status,202);
    assert.equal((await call(a.id,a.phone,'/offer','POST',offer)).status,403);
    assert.deepEqual(await(await call(a.id,a.phone,'/offer')).json(),offer);
    assert.equal((await call(a.id,a.host,'/offer','POST',offer)).status,200);
    assert.equal((await call(a.id,a.host,'/offer','POST',{...offer,sdp:'different'})).status,409);
    assert.equal((await call(a.id,a.host,'/offer','POST',{...offer,sdp:'x'.repeat(25000)})).status,413);
    assert.equal((await call(a.id,a.phone,'','DELETE')).status,405);
    assert.equal((await call(a.id,a.host,'','DELETE')).status,200);assert.equal((await call(a.id,a.phone,'/offer')).status,404);
    broker.rooms.get(b.id).expiresAt=0;assert.equal((await call(b.id,b.phone,'/offer')).status,404);
});
test('phone microphone provider service never exposes provider credentials, and closes cancelled rooms',async()=>{
    const {fetcher,calls}=await service();const pc=createPhoneMic({origin:root,providerToken:'test-provider-secret',fetcher});
    const r=await pc.invoke('start','ja');assert.ok(r.ok);assert.ok(r.matrix.length>20);assert.equal(JSON.stringify(r).includes('test-provider-secret'),false);
    const fragment=new URLSearchParams(new URL(r.url).hash.slice(1));assert.equal(fragment.get('pair'),r.pair);assert.equal(r.url.includes('?'),false);
    assert.equal((await pc.invoke('start')).error,'busy');assert.equal((await pc.invoke('offer',{type:'offer',sdp:'x',mac:'a'.repeat(64),url:'evil'})).error,'input');
    assert.ok((await pc.invoke('offer',{type:'offer',sdp:'x',mac:'a'.repeat(64)})).ok);assert.equal((await pc.invoke('answer')).waiting,true);
    const answer={type:'answer',sdp:'synthetic-answer',mac:'b'.repeat(64)};
    await fetcher(root+'/rooms/'+fragment.get('id')+'/answer',{method:'POST',headers:{Authorization:'Bearer '+fragment.get('phone')},body:JSON.stringify(answer)});
    assert.deepEqual(await pc.invoke('answer'),{ok:true,...answer});
    pc.dispose();await new Promise(r=>setImmediate(r));assert.equal((await pc.invoke('answer')).error,'expired');
    assert.ok(calls.every(c=>c.path==='/rooms'||/^\/rooms\/[a-f0-9]{64}(\/(offer|answer))?$/.test(c.path)));
    assert.equal((await createPhoneMic({origin:'http://192.168.1.2',providerToken:'x',fetcher}).invoke('start')).error,'unconfigured');
    let release;const delayed=createPhoneMic({origin:root,providerToken:'test-provider-secret',fetcher:async(...args)=>{const r=await fetcher(...args);if(args[0].endsWith('/rooms'))await new Promise(r=>release=r);return r;}});
    const waiting=delayed.invoke('start');while(!release)await new Promise(r=>setImmediate(r));delayed.dispose();release();assert.equal((await waiting).error,'cancelled');
    const privateToken='d'.repeat(64),reflected=createPhoneMic({origin:root,providerToken:privateToken,fetcher:async()=>new Response(JSON.stringify({id:privateToken,host:'a'.repeat(64),phone:'b'.repeat(64),expiresAt:Date.now()+120000}))});
    assert.equal((await reflected.invoke('start')).ok,false);
});
test('pairing authenticates both SDP directions and the hosted peer matches the game source',async()=>{
    const source=fs.readFileSync(require.resolve('../experimental_word_phone_mic_peer.js'),'utf8'),scope={crypto:webcrypto,TextEncoder,Uint8Array,setTimeout,clearTimeout};vm.runInNewContext(source,scope);
    const peer=scope.PhoneMicPeer,key='b'.repeat(64),signed=await peer.sign(key,'offer','test-sdp');
    assert.equal((await peer.verify(key,signed,'offer')).sdp,'test-sdp');await assert.rejects(peer.verify('c'.repeat(64),signed,'offer'));await assert.rejects(peer.verify(key,{...signed,sdp:'altered'},'offer'));await assert.rejects(peer.verify(key,signed,'answer'));
    assert.equal(fs.readFileSync(require.resolve('../scripts/phone-mic/site/peer.js'),'utf8'),source);
});
test('private relay bounds allocation and per-room traffic; assets have no third-party permissions',async()=>{
    const {fetcher,broker}=await service();for(let i=0;i<4;i++)assert.equal((await fetcher(root+'/rooms',{method:'POST',headers:{Authorization:'Bearer test-provider-secret'}})).status,200);
    assert.equal((await fetcher(root+'/rooms',{method:'POST',headers:{Authorization:'Bearer test-provider-secret'}})).status,429);
    const [id,room]=[...broker.rooms][0];room.requests=300;assert.equal((await fetcher(root+'/rooms/'+id+'/offer',{headers:{Authorization:'Bearer '+room.phone}})).status,429);assert.equal(broker.rooms.has(id),false);
    const response=await fetcher(root+'/');assert.match(response.headers.get('Content-Security-Policy'),/frame-ancestors 'none'/);assert.match(response.headers.get('Permissions-Policy'),/camera=\(\)/);
});
