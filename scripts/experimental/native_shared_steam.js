'use strict';
// Fixed authority, two durable replicas. No Firebase, HTTP, or transport fallback.
const path=require('node:path'),{randomBytes,randomUUID,createHash}=require('node:crypto');
const cards=require('./native_shared_cards'),{createStore}=require('./native_shared_store'),{createReferee,validSnapshot}=require('./native_shared_room');
const {APP_ID}=require('../../services/native-steam/sdk');
const copy=v=>structuredClone(v),hash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
function parse(code){const m=typeof code==='string'&&/^S6013530-([0-9]{1,20})-([0-9]{17})-([a-f0-9]{64})$/.exec(code);if(!m)throw Error('input');return {lobby:m[1],host:m[2],secret:m[3]};}
function checkpoint(v){try{return Number.isSafeInteger(v.number)&&v.number>=1&&validSnapshot(v.value)&&v.hash===hash(v.value);}catch(_){return false;}}
function valid(v){try{return v.version===1&&v.app===APP_ID&&['c','n'].includes(v.side)&&typeof v.host==='string'&&/^[0-9]{17}$/.test(v.host)&&/^[0-9]{17}$/.test(v.self)&&/^[a-f0-9]{64}$/.test(v.secret)&&!!cards.readRule(v.rule)&&v.ruleHash===hash(v.rule)&&typeof v.id==='string'&&/^[a-f0-9-]{36}$/.test(v.id)&&(v.lobby===null||/^[0-9]{1,20}$/.test(v.lobby))&&(!v.joinApproval||/^[a-f0-9]{64}$/.test(v.joinApproval))&&[v.checkpoint,v.stage].every(c=>!c||checkpoint(c)&&c.value.room.id===v.id&&hash(c.value.room.rule)===v.ruleHash)&&(!v.peer||/^[0-9]{17}$/.test(v.peer));}catch(_){return false;}}
function createPeer({directory,wireFactory=require('../../services/native-steam/wire').createWire,clock=Date.now,storeFactory=createStore,timeout=15000}={}){
    const disk=storeFactory(path.join(directory,'steam-room-v1.json'),valid),referee=createReferee({directory:path.join(directory,'referee'),clock});
    let current=null,loaded=false,wire=null,connected=false,approved=false,error=null,queue=Promise.resolve(),serial=0,heartbeat=null,epoch=null;
    const received=new Map();let synchronized=false,lastRequest=0,receivedBytes=0;
    const pending=new Map();
    function load(){if(!loaded){const r=disk.load();if(!r.ok)throw Error('save');current=r.value;loaded=true;}return current;}
    function save(v){if(!disk.save(v).ok)throw Error('save');current=copy(v);}
    function chain(fn){const p=queue.then(fn);queue=p.catch(()=>{});return p;}
    function code(){const v=load();if(!v?.lobby)throw Error('connection');return 'S'+APP_ID+'-'+v.lobby+'-'+v.host+'-'+v.secret;}
    function stop(){connected=false;approved=false;clearInterval(heartbeat);wire?.close();wire=null;for(const v of pending.values()){clearTimeout(v.timer);v.reject(Error('connection'));}pending.clear();}
    function fail(){error='connection';stop();}
    function send(v){if(!wire?.connected)throw Error('connection');wire.send({...v,app:APP_ID,secret:current.secret,room:current.id,epoch});}
    function ask(method,arg={}){const id=String(++serial);return new Promise((resolve,reject)=>{const timer=setTimeout(()=>{pending.delete(id);reject(Error('connection'));},timeout);pending.set(id,{resolve,reject,timer});try{send({type:'request',id,method,arg});}catch(e){clearTimeout(timer);pending.delete(id);reject(e);}});}
    async function wait(){const start=clock();while(!wire?.connected){if(error||clock()-start>timeout)throw Error('connection');await new Promise(r=>setTimeout(r,10));}}
    function install(c){if(!checkpoint(c)||c.value.room.id!==current.id||hash(c.value.room.rule)!==current.ruleHash)throw Error('save');referee.install(c.value);}
    async function replicate(value){const c={number:(current.checkpoint?.number||0)+1,value};c.hash=hash(value);const n=copy(current);n.stage=c;save(n);
        await ask('stage',c);const committed=copy(current);committed.checkpoint=c;committed.stage=null;save(committed);install(c);
        // The operation is never replayed after an uncertain response.
        await ask('commit',{number:c.number,hash:c.hash});return c;
    }
    async function sync(){let c=current.stage||current.checkpoint;if(!c)return;
        save({...copy(current),startConsent:{c:false,n:false}});
        // Reload/reconnect does not reserve a move or resume a match.
        install(c);const value=copy(c.value);if(value.room.pending||value.room.status==='active')value.room=cards.pause(value.room,'recovered');
        if(hash(value)!==c.hash){const n=copy(current);n.stage={number:c.number+1,value,hash:hash(value)};save(n);c=n.stage;}
        await ask('sync',c);const n=copy(current);n.checkpoint=c;n.stage=null;save(n);install(c);await ask('commit',{number:c.number,hash:c.hash});
    }
    async function hostInvoke(route,body,token){if(!connected||!synchronized)throw Error('connection');if(current.stage)throw Error('save');const before=current.checkpoint;install(before);
        // Receipt alone permits only rule transfer. Even a UI status poll must
        // not replicate the creator's private profile before approved joining.
        if(!before.value.auth.n&&route!=='join'){if(route==='status')return referee.inspect(current.id,token);throw Error('connection');}
        let result;
        try{if(route==='resume'){
                const side=['c','n'].find(s=>token&&before.value.auth[s]===token);if(!side)throw Error('auth');
                if(before.value.room.status!=='active'){
                    if(body.revision!==before.value.room.revision)throw Error('stale');
                    const n=copy(current);n.startConsent={...(n.startConsent||{c:false,n:false}),[side]:true};save(n);
                    if(!n.startConsent.c||!n.startConsent.n)return {...referee.inspect(current.id,token),waitingForPeer:true};
                }
            }
            if(route==='pause'||route==='leave')save({...copy(current),startConsent:{c:false,n:false}});
            if(route==='join'){
                if(current.peer!==wire.peer)throw Error('auth');
                // A lost join reply returns the same seat, never a second shuffle.
                if(before.value.auth.n){if(hash(before.value.room.profiles.n)!==hash(body.profile))throw Error('joined');return {...referee.inspect(current.id,before.value.auth.n),token:before.value.auth.n};}
                result=referee.join(current.id,before.value.invite,body.profile);
            }else result=referee.invoke(current.id,token,route,body);
            await replicate(referee.snapshot(current.id));return {...result,allResultsSeen:current.checkpoint.value.room.resultSeen.c&&current.checkpoint.value.room.resultSeen.n};
        }catch(e){if(before)referee.install(before.value);throw e;}
    }
    async function handle(method,arg){
        if(method==='hello'){
            if(current.side!=='c'||current.peer&&current.peer!==wire.peer||arg.host!==current.host||arg.ruleHash&&arg.ruleHash!==current.ruleHash)throw Error('auth');
            const n=copy(current);n.peer=wire.peer;save(n);connected=true;if(arg.recover){await chain(sync);synchronized=true;}return {id:n.id,rule:copy(n.rule),ruleHash:n.ruleHash,host:n.host};
        }
        if(!connected)throw Error('auth');
        if(method==='ping')return {ok:true};
        if(['stage','sync'].includes(method)){
            if(current.side!=='n'||!approved||!checkpoint(arg)||arg.value.room.id!==current.id||hash(arg.value.room.rule)!==current.ruleHash||current.joinApproval!==hash(arg.value.room.profiles.n))throw Error('auth');
            const old=current.stage||current.checkpoint;
            if(old&&(arg.number<old.number||arg.number===old.number&&arg.hash!==old.hash))throw Error('stale');
            if(method==='stage'&&old&&arg.number!==old.number+1)throw Error('stale');
            const n=copy(current);n.stage=copy(arg);save(n);return {saved:true};
        }
        if(method==='commit'){
            if(current.side!=='n'||!approved)throw Error('auth');const c=[current.stage,current.checkpoint].find(c=>c?.number===arg.number&&c.hash===arg.hash);if(!c)throw Error('stale');
            const n=copy(current);n.checkpoint=c;n.stage=null;save(n);install(c);return {saved:true};
        }
        if(method==='invoke'){
            if(current.side!=='c'||current.peer!==wire.peer||!arg||typeof arg.route!=='string')throw Error('auth');
            if(arg.route!=='join'&&arg.token!==current.checkpoint.value.auth.n)throw Error('auth');return chain(()=>hostInvoke(arg.route,arg.body||{},arg.token));
        }
        if(method==='recover'){
            if(current.side!=='c'||!current.checkpoint.value.auth.n)throw Error('auth');await chain(sync);return {synced:true};
        }
        throw Error('input');
    }
    async function receive(v,connectionEpoch){try{
        if(connectionEpoch!==epoch||!v||v.app!==APP_ID||v.secret!==current.secret||current.id&&v.room!==current.id&&!(v.type==='request'&&v.method==='hello'&&v.room===null)||typeof v.epoch!=='string')throw Error('auth');
        if(v.type==='response'){const p=pending.get(v.id);if(!p)return;clearTimeout(p.timer);pending.delete(v.id);v.ok?p.resolve(v.result):p.reject(Error(['save','stale','joined','auth','capacity','limit','generation','incompatible'].includes(v.error)?v.error:'connection'));return;}
        if(v.type!=='request'||typeof v.id!=='string'||!/^\d{1,12}$/.test(v.id))throw Error('input');
        const requestHash=hash(v);
        if(received.has(v.id)){const prior=received.get(v.id);if(prior.request!==requestHash)throw Error('auth');send(await prior.result);return;}
        if(Number(v.id)<=lastRequest)throw Error('stale');lastRequest=Number(v.id);
        if(!['stage','sync'].includes(v.method)&&Buffer.byteLength(JSON.stringify(v))>128*1024)throw Error('capacity');
        while(received.size>=64||receivedBytes>32*1024*1024){const first=received.keys().next().value;if(first===undefined)throw Error('capacity');const old=received.get(first);if(!old.bytes)throw Error('capacity');receivedBytes-=old.bytes;received.delete(first);}
        const result=(async()=>{try{return {type:'response',id:v.id,ok:true,result:await handle(v.method,v.arg)};}catch(e){return {type:'response',id:v.id,ok:false,error:e.message};}})();
        const entry={request:requestHash,result,bytes:0};received.set(v.id,entry);const response=await result;entry.bytes=Buffer.byteLength(JSON.stringify(response));receivedBytes+=entry.bytes;send(response);
    }catch(_){fail();}}
    function open(){stop();received.clear();lastRequest=0;receivedBytes=0;error=null;epoch=randomUUID();const active=epoch;wire=wireFactory();wire.onMessage(v=>void receive(v,active));wire.onClose(()=>{if(epoch===active)fail();});heartbeat=setInterval(()=>{if(connected)void ask('ping').catch(fail);},5000);heartbeat.unref?.();}
    async function create({rule,profile,limit}){if(load()?.checkpoint&&!current.checkpoint.value.room.resultSeen.n)throw Error('busy');cards.readRule(rule);cards.validateProfile(profile,rule);open();synchronized=true;
        const host=wire.id,r=referee.create({rule,profile,limit}),value=referee.snapshot(r.id),c={number:1,value,hash:hash(value)};
        save({version:1,app:APP_ID,side:'c',host,self:host,peer:null,secret:randomBytes(32).toString('hex'),id:r.id,lobby:null,rule:copy(rule),ruleHash:hash(rule),checkpoint:c,stage:null});
        const lobby=await wire.host();save({...copy(current),lobby});return {...r,code:code()};
    }
    async function connect(text){const p=parse(text),old=load();if(old?.checkpoint&&!old.checkpoint.value.room.resultSeen.n)throw Error('busy');open();
        // No profile, cards, deck, or checkpoint is sent by receipt alone.
        current={version:1,app:APP_ID,side:'n',host:p.host,self:wire.id,peer:p.host,secret:p.secret,lobby:p.lobby,id:null,rule:null,ruleHash:null,checkpoint:null,stage:null};
        await wire.join(p.lobby,p.host);await wait();connected=true;const r=await ask('hello',{host:p.host});cards.readRule(r.rule);
        if(r.host!==p.host||r.ruleHash!==hash(r.rule)||typeof r.id!=='string')throw Error('auth');
        current={...current,id:r.id,rule:r.rule,ruleHash:r.ruleHash};save(current);connected=true;return {rule:copy(r.rule),id:r.id,provenance:{kind:'steam-direct-v1',app:APP_ID,author:p.host,hash:r.ruleHash}};
    }
    async function reconnect(text){load();if(!current)throw Error('connection');if(text&&current.side==='n'){const p=parse(text);if(p.host!==current.host||p.secret!==current.secret)throw Error('auth');save({...copy(current),lobby:p.lobby});}open();if(wire.id!==current.self)throw Error('auth');approved=!!current.checkpoint||!!current.joinApproval;
        if(current.side==='c'){synchronized=!current.checkpoint?.value.auth.n;const lobby=await wire.host(current.peer);save({...copy(current),lobby});return {connecting:true,code:code(),id:current.id,token:current.checkpoint.value.auth.c};}
        await wire.join(current.lobby,current.host);await wait();connected=true;await ask('hello',{host:current.host,ruleHash:current.ruleHash,recover:approved});return {connecting:false,id:current.id,token:current.checkpoint?.value.auth.n||null,code:code()};
    }
    async function request(route,body={},token){load();if(!connected)throw Error('connection');if(route==='join'){if(current.side!=='n')throw Error('auth');cards.validateProfile(body.profile,current.rule);if(current.joinApproval&&current.joinApproval!==hash(body.profile))throw Error('joined');save({...copy(current),joinApproval:hash(body.profile)});approved=true;}
        return current.side==='c'?chain(()=>hostInvoke(route,body,token)):ask('invoke',{route,body,token});
    }
    const connecting=fn=>async(...args)=>{const before=epoch;try{return await fn(...args);}catch(e){if(epoch!==before)stop();throw e;}};
    return {create:connecting(create),connect:connecting(connect),reconnect:connecting(reconnect),request,code,invite(){wire?.invite();},close:stop,get connected(){return connected&&wire?.connected===true;},get error(){return error;}};
}
module.exports={createPeer,parse,hash,checkpoint,valid};
