'use strict';
const path=require('node:path'),{randomBytes,randomUUID,createHash,createHmac,timingSafeEqual}=require('node:crypto');
const cards=require('./native_shared_cards'),{createReferee,validSnapshot}=require('./native_shared_room'),{createStore}=require('./native_shared_store');
const {createDirectory,codeOK}=require('./native_shared_directory');
const copy=x=>structuredClone(x),other=s=>s==='c'?'n':'c';
const digest=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
const parse=text=>{const m=typeof text==='string'&&/^([A-HJ-NP-Z2-9]{6})-([a-f0-9]{64})$/.exec(text.trim());if(!m)throw Error('input');return {code:m[1],secret:m[2]};};
function validConfig(v){return v?.version===1&&codeOK(v.code)&&/^[a-f0-9]{64}$/.test(v.secret)&&['c','n'].includes(v.side)&&/^[a-f0-9-]{36}$/.test(v.id);}
function validCheckpoint(v){try{return Number.isSafeInteger(v.number)&&v.number>=0&&v.hash===digest(v.value)&&validSnapshot(v.value);}catch(_){return false;}}
function createPeer({directory,matchmaking=createDirectory(),rtcFactory=require('./native_shared_peer_rtc').createRTC,clock=()=>Date.now(),signalInterval=700}={}){
    const configStore=createStore(path.join(directory,'peer-connection-v1.json'),validConfig),checkpointStore=createStore(path.join(directory,'peer-checkpoint-v1.json'),validCheckpoint),stageStore=createStore(path.join(directory,'peer-stage-v1.json'),validCheckpoint);
    const referee=createReferee({directory:path.join(directory,'referee'),clock});
    let config=null,committed=null,stage=null,rtc=null,rtcGeneration=0,connected=false,authenticated=false,everAuthenticated=false,pollTimer=null,sessionId=null,remoteSession=null,started=false,stopped=true,seenCandidates=new Set(),signalBusy=false,description=false,pendingCandidates=[],rpc=new Map(),queue=Promise.resolve(),rpcSequence=0,lastError=null,recovering=true;
    function readStore(store){const r=store.load();if(!r.ok)throw Error('save');return r.value;}
    function save(store,value){if(!store.save(value).ok)throw Error('save');}
    function load(){if(!config){config=readStore(configStore);committed=readStore(checkpointStore);stage=readStore(stageStore);}if(!config)throw Error('connection');return config;}
    function promote(value){if(!validCheckpoint(value)||value.value.room.id!==config.id)throw Error('save');save(checkpointStore,value);committed=copy(value);referee.install(value.value);}
    function serialized(run){const next=queue.then(run);queue=next.catch(()=>{});return next;}
    const proof=(side,local,remote)=>createHmac('sha256',config.secret).update(side+':'+local+':'+remote).digest('hex');
    const mac=(kind,from,to,payload)=>createHmac('sha256',config.secret).update(kind+':'+from+':'+to+':'+payload).digest('hex');
    function verifiedSignal(value,kind){if(!value||value.from!==remoteSession||value.to!==sessionId)return null;
        if(typeof value.payload!=='string'||value.payload.length>64*1024||typeof value.mac!=='string'||!/^[a-f0-9]{64}$/.test(value.mac)||!timingSafeEqual(Buffer.from(mac(kind,value.from,value.to,value.payload),'hex'),Buffer.from(value.mac,'hex')))throw Error('auth');return JSON.parse(value.payload);}
    function wire(value){rtc.send({...value,generation:rtcGeneration});}
    function send(value){if(!rtc||!connected)throw Error('connection');const raw=JSON.stringify(value);if(Buffer.byteLength(raw)>17*1024*1024)throw Error('capacity');wire({kind:'send',raw});}
    function ask(method,arg={}){if(!authenticated)return Promise.reject(Error('connection'));const id=String(++rpcSequence);return new Promise((resolve,reject)=>{const timer=setTimeout(()=>{rpc.delete(id);reject(Error('connection'));},15000);rpc.set(id,{resolve,reject,timer});try{send({type:'rpc',id,method,arg});}catch(error){clearTimeout(timer);rpc.delete(id);reject(error);}});}
    function fail(){lastError='connection';connected=false;authenticated=false;stopped=!everAuthenticated;clearInterval(pollTimer);for(const item of rpc.values()){clearTimeout(item.timer);item.reject(Error('connection'));}rpc.clear();}
    async function align(w){if(committed?.hash===w.hash&&committed.number===w.number){referee.install(committed.value);return;}
        if(stage?.hash===w.hash&&stage.number===w.number){promote(stage);return;}
        if(authenticated){const value=await ask('sync',{hash:w.hash,number:w.number});if(value.hash!==w.hash||value.number!==w.number)throw Error('stale');promote(value);return;}throw Error('stale');}
    async function transact(route,body,token){load();if(stopped)throw Error('connection');let read=await matchmaking.read(config.code),w=read.meta.witness;
        if(w.holder!==config.side&&w.until+2000>=read.now){if(!authenticated){if(route==='status'&&everAuthenticated){await align(w);return {...referee.inspect(config.id,token),waitingForAuthority:true};}throw Error('connection');}
            try{return await ask('invoke',{route,body,token});}catch(error){
                // SCTP may report the other app's exit after an RPC timeout.
                // Status can wait for the fenced witness without retrying an
                // operation or dispatching another model request.
                if(route!=='status'||error.message!=='connection'||!everAuthenticated)throw error;
                fail();const latest=await matchmaking.read(config.code);await align(latest.meta.witness);return {...referee.inspect(config.id,token),waitingForAuthority:true};
            }}
        await align(w);const taking=w.holder!==config.side;
        // Acquire/renew a server-time lease BEFORE touching the local referee.
        await matchmaking.fence(config.code,config.side,committed.hash,committed.number,{take:taking});
        const before=copy(committed);let result;
        try{
            if(taking||recovering){const v=referee.snapshot(config.id);if(v.room.pending)v.room=cards.pause(v.room,'generation');else if(recovering&&v.room.status==='active')v.room=cards.pause(v.room,'recovered');if(taking)v.seen[config.side==='c'?1:0]=0;v.seen[config.side==='c'?0:1]=clock();referee.install(v);}
            if(route==='join')result=referee.join(config.id,referee.snapshot(config.id).invite,body.profile);
            else result=referee.invoke(config.id,token,route,body);
            const next={number:before.number+1,value:referee.snapshot(config.id)};next.hash=digest(next.value);if(Buffer.byteLength(JSON.stringify(next))+128*1024>cards.MAX_BYTES)throw Error('capacity');
            save(stageStore,next);stage=copy(next);
            // A peer fsyncs the candidate before the witness publishes its hash.
            // If it vanishes here, the witness still identifies a recoverable
            // checkpoint; no uncertain model reservation is automatically sent.
            if(authenticated)await ask('checkpoint',next);
            await matchmaking.fence(config.code,config.side,before.hash,before.number,{nextHash:next.hash,nextNumber:next.number});
            promote(next);recovering=false;if(authenticated){try{await ask('commit',{hash:next.hash,number:next.number});}catch(_){/* Already durable + fenced. Never retry the operation. */}}
            return {...result,allResultsSeen:next.value.room.resultSeen.c&&next.value.room.resultSeen.n};
        }catch(error){referee.install(before.value);throw error;}
    }
    async function receive(value){if(!value||typeof value!=='object')throw Error('input');
        if(value.type==='hello'){const expected=proof(other(config.side),remoteSession,sessionId);if(value.side!==other(config.side)||value.session!==remoteSession||typeof value.proof!=='string'||!/^[a-f0-9]{64}$/.test(value.proof)||!timingSafeEqual(Buffer.from(expected,'hex'),Buffer.from(value.proof,'hex')))throw Error('auth');if(config.side==='n'&&config.id==='00000000-0000-0000-0000-000000000000'){if(!/^[a-f0-9-]{36}$/.test(value.room))throw Error('input');config.id=value.room;save(configStore,config);}authenticated=true;everAuthenticated=true;return;}
        if(!authenticated)throw Error('auth');
        if(value.type==='response'){const item=rpc.get(value.id);if(!item)return;clearTimeout(item.timer);rpc.delete(value.id);value.ok?item.resolve(value.result):item.reject(Error(['save','stale','capacity','limit','generation','incompatible'].includes(value.error)?value.error:'connection'));return;}
        if(value.type!=='rpc'||typeof value.id!=='string'||value.id.length>80)throw Error('input');
        try{let result;const arg=value.arg;
            if(value.method==='rules'){const v=committed?.value;if(!v)throw Error('connection');result={rule:copy(v.room.rule),id:v.room.id};}
            else if(value.method==='sync'){const read=await matchmaking.read(config.code);if(read.meta.witness.hash!==arg.hash||read.meta.witness.number!==arg.number)throw Error('stale');const c=[committed,stage].find(x=>x?.hash===arg.hash&&x.number===arg.number);if(!c)throw Error('stale');result=copy(c);}
            else if(value.method==='checkpoint'){const r=await matchmaking.read(config.code);if(r.meta.witness.holder!==other(config.side)||arg.number!==r.meta.witness.number+1||!validCheckpoint(arg)||arg.value.room.id!==config.id)throw Error('stale');save(stageStore,arg);stage=copy(arg);result={saved:true};}
            else if(value.method==='commit'){const r=await matchmaking.read(config.code);if(r.meta.witness.hash!==arg.hash||r.meta.witness.number!==arg.number||stage?.hash!==arg.hash)throw Error('stale');promote(stage);result={saved:true};}
            else if(value.method==='invoke'){if(JSON.stringify(arg).length>128*1024)throw Error('capacity');result=await serialized(async()=>{const r=await matchmaking.read(config.code);if(r.meta.witness.holder!==config.side)throw Error('stale');await align(r.meta.witness);
                if(arg.route!=='join'&&arg.token!==committed.value.auth[other(config.side)]||arg.route==='join'&&other(config.side)!=='n')throw Error('auth');return transact(arg.route,arg.body,arg.token);});}
            else throw Error('input');send({type:'response',id:value.id,ok:true,result});
        }catch(error){send({type:'response',id:value.id,ok:false,error:error.message});}
    }
    async function onEvent(event){try{
        if(event.kind!=='ready'&&event.generation!==rtcGeneration)return;
        if(event.kind==='ready'){rtcGeneration++;wire({kind:'start',offer:false});started=true;}
        else if(event.kind==='offer'||event.kind==='answer'||event.kind==='candidate'){
            if(!remoteSession)throw Error('connection');const kind=event.kind==='candidate'?'candidates/'+randomUUID():event.kind;
            const payload=JSON.stringify(event.value);await matchmaking.request(config.code,'signals/'+other(config.side)+'/'+config.side+'/'+kind,'PUT',{payload,from:sessionId,to:remoteSession,mac:mac(event.kind,sessionId,remoteSession,payload)});}
        else if(event.kind==='open'){connected=true;send({type:'hello',side:config.side,room:config.id,session:sessionId,proof:proof(config.side,sessionId,remoteSession)});}
        else if(event.kind==='message'){if(typeof event.raw!=='string'||event.raw.length>17*1024*1024)throw Error('capacity');await receive(JSON.parse(event.raw));}
        else if(['closed','failed'].includes(event.kind))fail();
    }catch(_){fail();}}
    async function signal(){if(stopped||authenticated||signalBusy||!started)return;signalBusy=true;try{
        const members=(await matchmaking.request(config.code,'members')).value||{},peer=members[other(config.side)];if(!peer?.connection||peer.connection===remoteSession&&description){/* still collect ICE below */}
        if(!peer?.connection)return;if(remoteSession&&remoteSession!==peer.connection){description=false;seenCandidates=new Set();pendingCandidates=[];if(config.side==='n'){rtcGeneration++;wire({kind:'start',offer:false});}}remoteSession=peer.connection;
        if(config.side==='c'&&!description){description=true;rtcGeneration++;wire({kind:'start',offer:true});}
        const signals=(await matchmaking.request(config.code,'signals/'+config.side+'/'+other(config.side))).value||{};
        const type=config.side==='c'?'answer':'offer',s=signals[type];if(s&&!seenCandidates.has(type)){const value=verifiedSignal(s,type);if(value){seenCandidates.add(type);wire({kind:type,value});description=true;}}
        for(const [id,c]of Object.entries(signals.candidates||{})){if(!seenCandidates.has(id)){const value=verifiedSignal(c,'candidate');if(value){seenCandidates.add(id);pendingCandidates.push(value);}}}
        if(seenCandidates.has(type)){for(const candidate of pendingCandidates.splice(0))wire({kind:'candidate',value:candidate});}
    }catch(_){fail();}finally{signalBusy=false;}}
    async function start(){load();closeTransport();lastError=null;stopped=false;everAuthenticated=false;sessionId=randomUUID();remoteSession=null;started=false;description=false;seenCandidates=new Set();pendingCandidates=[];
        await matchmaking.read(config.code);await matchmaking.request(config.code,'members/'+config.side,'PUT',{name:'Native shared '+config.side,joinedAt:clock(),protocol:1,connection:sessionId});
        const expected=sessionId;rtc=rtcFactory(event=>{if(sessionId===expected&&!stopped)void onEvent(event);});pollTimer=setInterval(()=>void signal(),signalInterval);pollTimer.unref?.();
        const timeout=setTimeout(()=>{if(sessionId===expected&&!authenticated)fail();},120000);timeout.unref?.();}
    function closeTransport(){stopped=true;sessionId=null;clearInterval(pollTimer);rtc?.close();rtc=null;connected=false;authenticated=false;for(const item of rpc.values()){clearTimeout(item.timer);item.reject(Error('connection'));}rpc.clear();}
    async function waitConnected(){const start=clock();while(!authenticated){if(stopped||clock()-start>30000)throw Error('connection');await new Promise(r=>setTimeout(r,25));}}
    async function create({rule,profile,limit}){closeTransport();recovering=false;const code=await matchmaking.create(),result=referee.create({rule,profile,limit});config={version:1,code,secret:randomBytes(32).toString('hex'),side:'c',id:result.id};save(configStore,config);
        const next={number:1,value:referee.snapshot(result.id)};next.hash=digest(next.value);save(stageStore,next);stage=next;await matchmaking.fence(code,'c','',0,{nextHash:next.hash,nextNumber:1});promote(next);await start();return {...result,code:code+'-'+config.secret};}
    async function connect(text){closeTransport();const p=parse(text),read=await matchmaking.read(p.code);if(read.meta.nativeShared!==1)throw Error('incompatible');
        config={version:1,...p,side:'n',id:'00000000-0000-0000-0000-000000000000'};committed=null;stage=null;recovering=false;await start();await waitConnected();const r=await ask('rules');cards.readRule(r.rule);config.id=r.id;save(configStore,config);return r;}
    async function reconnect(){load();await start();return {connecting:true};}
    async function request(route,body={},token){return serialized(()=>transact(route,body,token));}
    return {create,connect,reconnect,request,code(){load();return config.code+'-'+config.secret;},close(){closeTransport();matchmaking.close();},get connected(){return authenticated;},get error(){return lastError;}};
}
module.exports={createPeer,digest,parse,validCheckpoint};
