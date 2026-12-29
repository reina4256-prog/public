'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const root=path.resolve(__dirname,'..'),file=path.join(__dirname,'experimental_word_llm_native_shared.test.js'),req=require('node:module').createRequire(file),mod={exports:{}};
new Function('require','module','__dirname',fs.readFileSync(file,'utf8'))(id=>id==='node:test'?{test(){}}:req(id),mod,__dirname);
const {rule,profile}=mod.exports,{createPeer,parse,hash}=require('../scripts/experimental/native_shared_steam'),{APP_ID,initialize}=require('../services/native-steam/sdk');
function network(){let next=10;const lobbies=new Map(),sent=[];const ids=['76561198000000001','76561198000000002','76561198000000003'];
    function factory(index){return ()=>{let other=null,live=false,mid=null,onMessage=()=>{},onClose=()=>{},peer=null;const self={id:ids[index],async host(expected){mid=String(++next);peer=expected||null;lobbies.set(mid,self);return mid;},async join(id,host){const owner=lobbies.get(id);if(!owner||owner.id!==host||owner.peer&&owner.peer!==self.id)throw Error('auth');other=owner;owner.other=self;owner.setPeer(self.id);peer=owner.id;live=true;owner.setLive(true);mid=id;},setPeer(id){peer=id;},setLive(v){live=v;},get other(){return other;},set other(v){other=v;},send(v){if(!live||!other)throw Error('connection');sent.push({from:self.id,value:structuredClone(v)});const target=other;queueMicrotask(()=>target.deliver(structuredClone(v)));},deliver(v){onMessage(v);},close(){live=false;if(other){const o=other;other=null;o.other=null;o.setLive(false);queueMicrotask(()=>o.end());}},end(){onClose();},onMessage(fn){onMessage=fn;},onClose(fn){onClose=fn;},invite(){},get connected(){return live;},get peer(){return peer;}};return self;};}
    return {factory,sent};
}
function harness(t,person=null){const directory=fs.mkdtempSync(path.join(os.tmpdir(),'steam-mock-'));t.after(()=>fs.rmSync(directory,{recursive:true,force:true}));const net=network(),make=(index,extra={})=>createPeer({directory:path.join(directory,String(index)),wireFactory:net.factory(index),timeout:1500,...extra});let a=make(0),b=make(1);t.after(()=>{a.close();b.close();});return {net,directory,make,get a(){return a;},get b(){return b;},reload(){a.close();b.close();a=make(0);b=make(1);},async join(){const x=await a.create({rule,profile:profile('A',person)});const received=await b.connect(x.code);const y=await b.request('join',{profile:profile('B',person)});return {x,y,received};}};}
test('SDK initialization requires the product App ID and a local entitlement; legacy ID is not changed',()=>{
    const client={utils:{getAppId:()=>APP_ID},apps:{isSubscribed:()=>true,isSubscribedApp:()=>true},localplayer:{getSteamId:()=>({steamId64:76561198000000001n})},networkingSockets:{initAuthentication(){}},networkingUtils:{initRelayNetworkAccess(){}}};
    assert.equal(initialize(()=>client).id,76561198000000001n);client.utils.getAppId=()=>480;assert.throws(()=>initialize(()=>client),/account/);client.utils.getAppId=()=>APP_ID;client.apps.isSubscribed=()=>false;assert.throws(()=>initialize(()=>client),/account/);
    assert.throws(()=>parse('S1577027-1-76561198000000001-'+'a'.repeat(64)));assert.throws(()=>parse('S480-1-76561198000000001-'+'a'.repeat(64)));
});
test('receipt sends rules only; forged rules and a different account cannot occupy the pinned seat',async t=>{
    const h=harness(t),x=await h.a.create({rule,profile:profile('A')});const r=await h.b.connect(x.code);assert.equal(r.provenance.author,parse(x.code).host);assert.equal(r.provenance.hash,hash(rule));
    await h.a.request('status',{},x.token);assert.ok(!JSON.stringify(h.net.sent).includes('PRIVATE'));assert.equal(JSON.parse(fs.readFileSync(path.join(h.directory,'1/steam-room-v1.json'))).checkpoint,null);
    const c=h.make(2);t.after(()=>c.close());await assert.rejects(c.create({rule:{...rule,password:'injected'},profile:profile('C')}),/incompatible/);await assert.rejects(c.connect(x.code),/auth/);assert.ok(!JSON.stringify(h.net.sent).includes('password'));
});
for(const person of ['dealer','adventurer','building'])test('durable Steam room, owner-only packets, explicit resume and original '+person+' definitions',async t=>{
    const h=harness(t,person),{x,y}=await h.join();const first=JSON.parse(fs.readFileSync(path.join(h.directory,'0/steam-room-v1.json'))).checkpoint;const duplicate=await h.b.request('join',{profile:profile('B',person)});assert.equal(duplicate.token,y.token);assert.deepEqual(JSON.parse(fs.readFileSync(path.join(h.directory,'0/steam-room-v1.json'))).checkpoint,first);let s=await h.a.request('status',{},x.token);s=await h.a.request('resume',{revision:s.revision},x.token);assert.equal(s.status,'paused');s=await h.b.request('resume',{revision:s.revision},y.token);
    const a=JSON.parse(fs.readFileSync(path.join(h.directory,'0/steam-room-v1.json'))),b=JSON.parse(fs.readFileSync(path.join(h.directory,'1/steam-room-v1.json')));assert.deepEqual(a.checkpoint,b.checkpoint);assert.deepEqual(a.checkpoint.value.room.profiles.n,profile('B',person));
    const actor=require('../experimental_word_llm_native_sealed').authored.actor(a.checkpoint.value.room.match),api=actor==='c'?h.a:h.b,token=actor==='c'?x.token:y.token;
    const ticket=await api.request('claim',{revision:s.revision,locale:'en'},token);assert.ok(ticket.ticket);assert.ok(!JSON.stringify(ticket.packet).includes((actor==='c'?'B':'A')+' PRIVATE TRAP'));
    await api.request('complete',{ticket:ticket.ticket,result:{ok:true,proposal:{action:{kind:'end'}}}},token);
    await assert.rejects(h.b.request('join',{profile:profile('C',person)}),/joined/);
    h.reload();await assert.rejects(h.a.request('status',{},x.token),/connection/);const reconnect=await h.a.reconnect();await h.b.reconnect(reconnect.code);
    const restored=await h.b.request('status',{},y.token);assert.equal(restored.status,'paused');assert.ok(!restored.ticket);assert.equal(restored.records.length,1);assert.ok(!JSON.stringify(restored).includes('A PRIVATE TRAP'));
});
test('disconnect freezes mutation, and new-lobby reconnect rejects a different host or capability',async t=>{
    const h=harness(t),{x}=await h.join();h.b.close();await new Promise(r=>setImmediate(r));await assert.rejects(h.a.request('claim',{revision:1,locale:'en'},x.token),/connection/);
    const r=await h.a.reconnect();await assert.rejects(h.b.reconnect(r.code.replace('76561198000000001','76561198000000003')),/auth/);await h.b.reconnect(r.code);assert.equal((await h.a.request('status',{},x.token)).status,'paused');
});
test('saved Steam room refuses a different local Steam account after reload',async t=>{
    const h=harness(t);await h.join();h.b.close();const other=createPeer({directory:path.join(h.directory,'1'),wireFactory:h.net.factory(2),timeout:100});t.after(()=>other.close());await assert.rejects(other.reconnect(),/auth/);
});
test('Steam selection refuses legacy invite and HTTPS transport without contacting a fallback',async t=>{
    const directory=fs.mkdtempSync(path.join(os.tmpdir(),'steam-client-'));t.after(()=>fs.rmSync(directory,{recursive:true,force:true}));let requests=0;const state=mod.exports.savedWorld('dealer'),calls=[],net=network();
    const client=require('../scripts/experimental/native_shared_client').createClient({getState:()=>state,getFile:()=>path.join(directory,'main.json'),peerTransport:'steam',peerFactory:({directory})=>createPeer({directory,wireFactory:net.factory(0)}),responder:mod.exports.generatedModel(calls),fetcher:async()=>{requests++;throw Error('Unexpected fallback');}});t.after(()=>client.dispose());
    assert.ok((await client.invoke('import',{rule})).ok);await mod.exports.generateApproved(client);const preview=await client.invoke('preview');const denied=await client.invoke('create',{approval:preview.approval,origin:'https://example.invalid'});assert.equal(denied.ok,false);assert.equal(denied.error,'connection');
    assert.equal((await client.invoke('peer-receive',{code:'ABCDEF-'+'a'.repeat(64)})).ok,false);assert.equal(requests,0);assert.equal(calls.length,1);
});
test('guest save failure never returns a successful operation; staged state survives reload',async t=>{
    const h=harness(t),x=await h.a.create({rule,profile:profile('A')});h.b.close();let reject=false;
    const b=h.make(1,{storeFactory:(file,valid)=>{const store=require('../scripts/experimental/native_shared_store').createStore(file,valid);return {...store,save(v){return reject&&v.stage?{ok:false,error:'save'}:store.save(v);}};}});t.after(()=>b.close());await b.connect(x.code);reject=true;
    await assert.rejects(b.request('join',{profile:profile('B')}),/save/);assert.ok(JSON.parse(fs.readFileSync(path.join(h.directory,'0/steam-room-v1.json'))).stage);
    reject=false;b.close();h.a.close();const a=h.make(0),guest=h.make(1);t.after(()=>{a.close();guest.close();});const r=await a.reconnect();await guest.reconnect(r.code);
    // Join is explicitly retried with the identical approved profile, no generation.
    const y=await guest.request('join',{profile:profile('B')});assert.ok(y.token);assert.equal((await guest.request('status',{},y.token)).status,'paused');
});
module.exports={network,harness};

function socketSDK(){let lobby=null,listener=null;const ids=[76561198000000001n,76561198000000002n],sockets=[],callbacks=[new Map(),new Map()];
    const endpoints=ids.map((id,i)=>({id,client:{utils:{getAppId:()=>APP_ID},apps:{isSubscribed:()=>true},callback:{SteamCallback:{SteamServersDisconnected:2,SteamServerConnectFailure:3},register(kind,fn){callbacks[i].set(kind,fn);return {disconnect(){callbacks[i].delete(kind);}};}},networkingUtils:{NetworkingAvailability:{Current:3}},networkingSockets:{getAuthenticationStatus:()=>3,createListenSocketP2P(){listener={events:[],tryReceiveEvent(){return this.events.shift()||null;},close(){}};return listener;},connectP2P(peer){let live=false;const queues=[[],[]];const ends=[0,1].map(n=>({getInfo:()=>({state:live?3:2,steamId64:n?ids[1]:ids[0]}),send(data){queues[1-n].push(Buffer.from(data));},receive:()=>queues[n].splice(0,32),close(){live=false;return true;}}));
                listener.events.push({kind:0,steamId64:id,accept(){live=true;listener.events.push({kind:1,steamId64:id,takeConnection:()=>ends[1]});},reject(){}});sockets.push(ends);return ends[0];}},matchmaking:{async createLobby(){lobby={id:123n,data:{},users:[ids[0]],getData(k){return this.data[k];},setData(k,v){this.data[k]=v;return true;},getMembers(){return this.users.map(steamId64=>({steamId64}));},getOwner(){return {steamId64:ids[0]};},leave(){},openInviteDialog(){}};return lobby;},async joinLobby(){lobby.users=[...new Set([...lobby.users,id])];return lobby;}}}}));
    return {endpoints,sockets,callbacks,get lobby(){return lobby;},get listener(){return listener;}};
}
test('modern SDK socket path authenticates SDK identities, chunks data, rejects a different App and revocation',async t=>{
    const {createWire}=require('../services/native-steam/wire'),net=socketSDK(),a=createWire({sdk:net.endpoints[0],interval:1}),b=createWire({sdk:net.endpoints[1],interval:1});t.after(()=>{a.close();b.close();});
    await a.host();await b.join('123',String(net.endpoints[0].id));
    async function until(fn){for(let i=0;i<200;i++){if(fn())return;await new Promise(r=>setTimeout(r,5));}throw Error('timeout');}
    await until(()=>a.connected&&b.connected);let got=null;a.onMessage(v=>got=v);const data={rule:'x'.repeat(90000)};b.send(data);await until(()=>got);assert.deepEqual(got,data);
    let rejected=false;net.listener.events.push({kind:0,steamId64:76561198000000003n,reject(){rejected=true;},accept(){assert.fail('stranger accepted');}});await until(()=>rejected);
    let stopped=false;a.onClose(()=>stopped=true);net.endpoints[0].client.utils.getAppId=()=>480;await until(()=>stopped);assert.equal(a.connected,false);
    net.callbacks[1].get(2)();assert.equal(b.connected,false);
});
test('different App lobby is rejected by the real wire adapter',async t=>{
    const {createWire}=require('../services/native-steam/wire'),net=socketSDK(),a=createWire({sdk:net.endpoints[0],interval:1}),b=createWire({sdk:net.endpoints[1],interval:1});t.after(()=>{a.close();b.close();});await a.host();net.lobby.data.app='480';await assert.rejects(b.join('123',String(net.endpoints[0].id)),/auth/);
});
test('malformed frames close the authenticated wire without delivering payloads',async t=>{
    const {createWire}=require('../services/native-steam/wire'),net=socketSDK(),a=createWire({sdk:net.endpoints[0],interval:1}),b=createWire({sdk:net.endpoints[1],interval:1});t.after(()=>{a.close();b.close();});await a.host();await b.join('123',String(net.endpoints[0].id));
    for(let i=0;i<100&&!a.connected;i++)await new Promise(r=>setTimeout(r,5));assert.ok(a.connected);let delivered=false,stopped=false;a.onMessage(()=>delivered=true);a.onClose(()=>stopped=true);net.sockets[0][0].send(Buffer.from('{"p":"other-app","a":480}'));
    for(let i=0;i<100&&!stopped;i++)await new Promise(r=>setTimeout(r,5));assert.equal(stopped,true);assert.equal(delivered,false);
});
