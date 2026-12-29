'use strict';
// A dedicated referee service. It must remain reachable when either player
// exits. No provider login/API key is accepted or stored here.
const http=require('node:http'),fs=require('node:fs'),path=require('node:path');
const {randomBytes,randomUUID}=require('node:crypto');
const game=require('./native_shared_cards'),engine=require('../../experimental_word_llm_native_sealed').authored;
const {createStore}=require('./native_shared_store');
const copy=x=>structuredClone(x),secret=()=>randomBytes(32).toString('hex');
const token=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
const idOK=v=>typeof v==='string'&&/^[a-f0-9-]{36}$/.test(v);
const LEASE=150000,OFFLINE=20000,RESERVE=128*1024;
function valid(value){return value?.version===1&&game.validRoom(value.room)&&token(value.invite)&&['c','n'].every(s=>value.auth[s]===null||token(value.auth[s]))&&Array.isArray(value.seen)&&value.seen.every(x=>Number.isFinite(x)&&x>=0)&&value.seen.length===2;}
function createReferee({directory,clock=()=>Date.now(),rng,lease=LEASE,offline=OFFLINE}={}){
    const rooms=new Map();fs.mkdirSync(directory,{recursive:true});
    function store(id){if(!idOK(id))throw Error('room');return createStore(path.join(directory,id+'.json'),valid);}
    function load(id){if(rooms.has(id))return rooms.get(id);const disk=store(id),r=disk.load();if(!r.ok||!r.value)throw Error('save');const v=r.value;
        // Recovery never resends an uncertain generation or resumes a match.
        if(v.room.status==='active'||v.room.pending){v.room=game.pause(v.room,'recovered');v.seen=[0,0];if(!disk.save(v).ok)throw Error('save');}
        rooms.set(id,v);return v;}
    function commit(value){if(!store(value.room.id).save(value).ok)throw Error('save');rooms.set(value.room.id,value);return value;}
    const index=s=>s==='c'?0:1,other=s=>s==='c'?'n':'c';
    function authenticate(v,auth){const s=['c','n'].find(s=>v.auth[s]&&v.auth[s]===auth);if(!s)throw Error('auth');return s;}
    function live(v,s){return v.seen[index(s)]>0&&(clock()-v.seen[index(s)]<offline||v.room.pending?.executor===s&&clock()-v.room.pending.started<lease);}
    function settle(v){let n=copy(v),changed=false;
        if(n.room.pending&&clock()-n.room.pending.started>=lease){n.room=game.pause(n.room,'generation');changed=true;}
        if(n.room.status==='active'&&!live(n,'c')&&!live(n,'n')){n.room=game.pause(n.room,'offline');changed=true;}
        return changed?commit(n):v;}
    function summary(v,s){const room=v.room;return {id:room.id,rule:copy(room.rule),side:s,decisionSide:room.match?engine.actor(room.match):null,revision:room.revision,status:room.status,reason:room.reason,used:room.used,limit:room.limit,acknowledged:room.ack[s],online:{c:live(v,'c'),n:live(v,'n')},view:room.match?game.observation(room,s):null,opponent:room.profiles[other(s)]?{identity:copy(room.profiles[other(s)].identity),appearance:room.profiles[other(s)].appearance}:null,records:copy(room.receipts.filter(r=>r.sequence>room.ack[s])),resultSeen:room.resultSeen[s]};}
    function create({rule,profile,limit=100}){
        if(fs.readdirSync(directory).filter(n=>n.endsWith('.json')).length>=100)throw Error('capacity');
        const room=game.createRoom(rule,profile,{id:randomUUID(),limit}),v={version:1,room,invite:secret(),auth:{c:secret(),n:null},seen:[clock(),0]};commit(v);
        return {token:v.auth.c,invite:v.invite,...summary(v,'c')};
    }
    function join(id,invite,profile){const v=load(id);if(v.invite!==invite||v.auth.n)throw Error('invite');const n=copy(v);n.room=game.join(v.room,profile,rng);n.auth.n=secret();n.seen[1]=clock();commit(n);return {token:n.auth.n,...summary(n,'n')};}
    function invoke(id,auth,op,body={}){
        let v=settle(load(id));const s=authenticate(v,auth);
        if(op==='status'){const n=copy(v);n.seen[index(s)]=clock();v=commit(n);return summary(v,s);}
        if(op==='presentation'){
            const last=v.room.receipts.at(-1);if(!last||body.revision!==v.room.revision||!['ja','en','zh-CN','ru','es-ES','pt-BR','de'].includes(body.locale))throw Error('stale');
            const plan=require('./native_sealed_presentation').build(v.room.match,last.from,{turnId:v.room.id+':'+v.room.revision,locale:body.locale,character:v.room.profiles.c.identity,opponentName:v.room.profiles.n.identity.name,perspective:s,sharedProfiles:v.room.profiles});return {plan};
        }
        if(op==='leave'){const n=copy(v);n.seen[index(s)]=0;
            if(n.room.pending?.executor===s||!live(n,other(s)))n.room=game.pause(n.room,'offline');commit(n);return summary(n,s);}
        if(op==='pause'){const n=copy(v);n.room=game.pause(n.room,'stopped');commit(n);return summary(n,s);}
        if(op==='resume'){
            // The other seat may have resumed this same saved match first.
            // Return its current view without repeating resume or reserving a move.
            if(v.room.status==='active')return summary(v,s);
            if(body.revision!==v.room.revision)throw Error('stale');const n=copy(v);n.seen[index(s)]=clock();n.room=game.resume(n.room);commit(n);return summary(n,s);
        }
        if(op==='allowance'){if(v.room.status!=='paused'||v.room.pending||body.revision!==v.room.revision||!Number.isSafeInteger(body.limit)||body.limit<v.room.used||body.limit<1||body.limit>1000)throw Error('limit');const n=copy(v);n.room.limit=body.limit;n.room.revision++;commit(n);return summary(n,s);}
        if(op==='claim'){
            if(v.room.status!=='active'||v.room.pending)return {waiting:true,...summary(v,s)};
            if(['c','n'].some(seat=>live(v,seat)&&v.room.ack[seat]<v.room.receipts.length))return {waiting:true,...summary(v,s)};
            const actor=engine.actor(v.room.match);if(actor!==s&&live(v,actor))return {waiting:true,...summary(v,s)};
            if(body.revision!==v.room.revision)throw Error('stale');
            if(Buffer.byteLength(JSON.stringify(v))+RESERVE>game.MAX_BYTES){const n=copy(v);n.room=game.pause(n.room,'capacity');commit(n);return summary(n,s);}
            const n=copy(v);let r;try{r=game.reserve(n.room,actor,s,body.locale,actor===s?body.instruction||'':'');}catch(error){if(!['packet-limit','limit'].includes(error.message))throw error;n.room=game.pause(n.room,error.message);commit(n);return summary(n,s);}n.room=r.room;n.room.pending.started=clock();n.seen[index(s)]=clock();commit(n);
            return {ticket:copy(n.room.pending),packet:r.packet,...summary(n,s)};
        }
        if(op==='complete'){
            if(v.room.pending?.executor!==s)throw Error('stale');const n=copy(v);
            try{n.room=game.finish(v.room,body.ticket,body.result,rng);}catch(error){if(error.message==='stale')throw error;n.room=game.pause(v.room,'generation');}
            n.seen[index(s)]=clock();commit(n);return summary(n,s);
        }
        if(op==='ack'){if(!Number.isSafeInteger(body.sequence)||body.sequence<v.room.ack[s]||body.sequence>v.room.receipts.length)throw Error('ack');const n=copy(v);n.room.ack[s]=body.sequence;if(body.result===true&&n.room.status==='result')n.room.resultSeen[s]=true;commit(n);return summary(n,s);}
        throw Error('input');
    }
    // Main-process replication only. Never exposed through the HTTP/renderer API.
    function snapshot(id){return copy(load(id));}
    function install(value){if(!valid(value))throw Error('save');return copy(commit(copy(value)));}
    function inspect(id,auth){const v=load(id);return summary(v,authenticate(v,auth));}
    return {create,join,invoke,snapshot,install,inspect};
}
function createServer(options){const referee=createReferee(options);
    return http.createServer(async(req,res)=>{res.setHeader('Cache-Control','no-store');res.setHeader('Content-Type','application/json; charset=utf-8');
        if(req.method==='GET'&&req.url==='/healthz'&&!req.headers.origin){res.end(JSON.stringify({ok:true,contract:game.CONTRACT}));return;}
        // No browser CORS API: only explicit native clients, never cookie auth.
        if(req.headers.origin||req.method!=='POST'||!/^application\/json(?:;|$)/i.test(req.headers['content-type']||'')){res.writeHead(403);res.end('{}');return;}
        try{let raw='';for await(const chunk of req){raw+=chunk;if(Buffer.byteLength(raw)>128*1024)throw Error('capacity');}const b=JSON.parse(raw||'{}');
            const routes=req.url.split('/').filter(Boolean);let result;
            if(req.url==='/rooms')result=referee.create(b);
            else if(routes.length===3&&routes[0]==='rooms')result=routes[2]==='join'?referee.join(routes[1],b.invite,b.profile):referee.invoke(routes[1],String(req.headers.authorization||'').replace(/^Bearer /,''),routes[2],b);
            else throw Error('input');res.end(JSON.stringify({ok:true,...result}));
        }catch(error){const allowed=['input','auth','invite','save','capacity','stale','joined','incompatible','unsupported-rule','profile','limit','resume','output'];res.writeHead(400);res.end(JSON.stringify({ok:false,error:allowed.includes(error.message)?error.message:'input'}));}
    });
}
if(require.main===module){
    const args=process.argv.slice(2),at=k=>args[args.indexOf(k)+1],directory=at('--directory');
    if(!args.includes('--directory')||!directory)throw Error('Explicit --directory required');
    const host=args.includes('--host')?at('--host'):'127.0.0.1',port=args.includes('--port')?Number(at('--port')):4188;
    const server=createServer({directory:path.resolve(directory)});server.listen(port,host,()=>console.log('Shared referee listening on '+host+':'+server.address().port));
}
module.exports={createReferee,createServer,validSnapshot:valid,LEASE,OFFLINE};
