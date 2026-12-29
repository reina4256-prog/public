'use strict';
// Account-bound public snapshots and lobby. Credentials never leave main memory.
const {randomUUID}=require('node:crypto');
const {DATABASE,API_KEY}=require('./native_shared_directory');
const cards=require('./native_shared_cards');
const ROOT='native_shared_v1',copy=x=>structuredClone(x);
const text=(v,n)=>typeof v==='string'&&v.trim()&&v.length<=n&&!/[\u0000-\u001f\u007f]/u.test(v);
const id=v=>typeof v==='string'&&/^[a-zA-Z0-9_-]{1,128}$/.test(v);
function publication(v){
    if(!v||!id(v.id)||!id(v.author)||!text(v.name,100)||!text(v.title,80)||typeof v.description!=='string'||v.description.length>400||!Number.isFinite(v.created))throw Error('input');
    cards.readRule(v.rule);return {id:v.id,author:v.author,name:v.name,title:v.title,description:v.description,created:v.created,rule:copy(v.rule)};
}
function lobby(v){
    if(!v||!id(v.id)||!id(v.host)||v.guest!==undefined&&!id(v.guest)||!text(v.name,100)||!text(v.title,80)||!['waiting','playing','closed'].includes(v.status)||!Number.isFinite(v.created)||!Number.isFinite(v.expires))throw Error('input');
    cards.readRule(v.rule);return copy(v);
}
function createCatalog({fetcher=fetch,clock=()=>Date.now()}={}){
    let account=null;
    async function json(url,options={}){let response;try{response=await fetcher(url,{...options,redirect:'error',signal:AbortSignal.timeout(15000)});}catch(_){throw Error('connection');}
        const raw=await response.text();if(raw.length>1024*1024)throw Error('capacity');let value;try{value=JSON.parse(raw);}catch(_){throw Error('connection');}
        if(!response.ok)throw Error(response.status===412?'stale':response.status===401||response.status===403?'online-permission':'connection');
        return {value,etag:response.headers.get('etag')};}
    async function login(email,password){if(!text(email,254)||typeof password!=='string'||!password||password.length>512)throw Error('input');
        let value;try{({value}=await json('https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key='+API_KEY,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email,password,returnSecureToken:true})}));}catch(_){throw Error('account');}
        if(!id(value.localId)||!value.idToken||!value.refreshToken)throw Error('account');
        account={uid:value.localId,token:value.idToken,refresh:value.refreshToken,expires:clock()+Number(value.expiresIn)*1000-60000};return {uid:account.uid};}
    async function credential(){if(!account)throw Error('account');if(clock()>=account.expires){const {value}=await json('https://securetoken.googleapis.com/v1/token?key='+API_KEY,{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({grant_type:'refresh_token',refresh_token:account.refresh}).toString()});
        if(value.user_id!==account.uid||!value.id_token)throw Error('account');account={uid:account.uid,token:value.id_token,refresh:value.refresh_token,expires:clock()+Number(value.expires_in)*1000-60000};}return account;}
    async function request(route,method='GET',body,etag,query=''){if(!/^[a-zA-Z0-9_/-]+$/.test(route))throw Error('input');const a=await credential();
        return json(DATABASE+'/'+ROOT+'/'+route+'.json?auth='+encodeURIComponent(a.token)+query,{method,headers:{'Content-Type':'application/json',...(method==='GET'&&!query?{'X-Firebase-ETag':'true'}:{}),...(etag?{'if-match':etag}:{})},...(body!==undefined?{body:JSON.stringify(body)}:{})});}
    async function list(kind){if(!['rules','lobbies'].includes(kind))throw Error('input');const {value}=await request(kind,'GET',undefined,undefined,'&orderBy=%22created%22&limitToLast=100');
        return Object.values(value||{}).flatMap(v=>{try{return [kind==='rules'?publication(v):lobby(v)];}catch(_){return [];}}).filter(v=>kind==='rules'||v.status==='waiting'&&v.expires>clock()).sort((a,b)=>b.created-a.created||a.id.localeCompare(b.id));}
    async function publish(rule,{name,title,description=''}){const a=await credential(),v=publication({id:randomUUID(),author:a.uid,name,title,description,created:clock(),rule});await request('rules/'+v.id,'PUT',v,'null_etag');return v;}
    async function getRule(key){if(!id(key))throw Error('input');return publication((await request('rules/'+key)).value);}
    async function create(rule,{name,title}){const a=await credential(),v=lobby({id:randomUUID(),host:a.uid,name,title,rule:cards.readRule(rule),status:'waiting',created:clock(),expires:clock()+86400000});await request('lobbies/'+v.id,'PUT',v,'null_etag');return v;}
    async function read(key){if(!id(key))throw Error('input');return lobby((await request('lobbies/'+key)).value);}
    async function join(key){const a=await credential();if(!id(key))throw Error('input');const r=await request('lobbies/'+key),v=lobby(r.value);
        if(v.host===a.uid||v.guest||v.status!=='waiting'||v.expires<=clock())throw Error('stale');v.guest=a.uid;await request('lobbies/'+key,'PUT',v,r.etag);return v;}
    async function member(key){const a=await credential(),v=await read(key);if(![v.host,v.guest].includes(a.uid)||v.status==='closed')throw Error('online-permission');return {a,v};}
    async function status(key){const {a,v}=await member(key),prep=(await request('preparations/'+key)).value||{};return {lobby:v,uid:a.uid,ready:Object.fromEntries([v.host,v.guest].filter(Boolean).map(uid=>[uid,{ready:prep[uid]?.ready===true,start:prep[uid]?.start===true}]))};}
    async function ready(key,start=false){const {a,v}=await member(key);if(v.status!=='waiting'||v.expires<=clock())throw Error('stale');if(start){const s=await status(key);if(!v.guest||![v.host,v.guest].every(uid=>s.ready[uid]?.ready))throw Error('busy');}
        await request('preparations/'+key+'/'+a.uid,'PUT',{ready:true,start});return status(key);}
    async function connection(key,code){const {a,v}=await member(key),s=await status(key);if(!v.guest||![v.host,v.guest].every(uid=>s.ready[uid]?.start))throw Error('busy');
        if(code!==undefined){if(a.uid!==v.host||!/^([A-HJ-NP-Z2-9]{6})-([a-f0-9]{64})$/.test(code))throw Error('input');await request('connections/'+key,'PUT',{code},'null_etag');return;}
        return (await request('connections/'+key)).value?.code||null;}
    async function setStatus(key,status){const a=await credential(),v=await read(key);if(![v.host,v.guest].includes(a.uid))throw Error('online-permission');if(v.status===status)return;const r=await request('lobbies/'+key);await request('lobbies/'+key,'PUT',{...r.value,status},r.etag);}
    return {login,list,publish,getRule,create,join,read,status,ready,connection,close:key=>setStatus(key,'closed'),playing:key=>setStatus(key,'playing'),identity:()=>account?{uid:account.uid}:null,logout(){account=null;}};
}
module.exports={createCatalog,publication,lobby,ROOT};
