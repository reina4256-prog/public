'use strict';
// Reuse the legacy TCG project's anonymous matchmaking and six-character RTDB
// namespace. Only signaling and a fencing checkpoint digest go to Firebase.
// Protocol 2 is rejected by the legacy fixed-TCG client (protocol 1).
const {randomBytes}=require('node:crypto');
const DATABASE='https://ai-pet-game-default-rtdb.asia-southeast1.firebasedatabase.app';
const API_KEY='AIzaSyBRumWspj5cJVyAMGqeZOtptQntL1oJasE'; // public Firebase application identifier, as in cloud_manager.js
const ROOT='tcg_p2p_rooms',PROTOCOL=2,LEASE=20000;
const alphabet='ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const randomCode=()=>Array.from(randomBytes(6),v=>alphabet[v%alphabet.length]).join('');
const codeOK=x=>typeof x==='string'&&/^[A-HJ-NP-Z2-9]{6}$/.test(x);
function createDirectory({fetcher=fetch}={}){
    let credential=null,refresh=null,expires=0,diagnostic=null;
    async function json(url,options={}){const r=await fetcher(url,{...options,redirect:'error',signal:AbortSignal.timeout(15000)});const raw=await r.text();if(raw.length>256*1024)throw Error('capacity');let value;try{value=JSON.parse(raw);}catch(_){throw Error('connection');}return {response:r,value};}
    async function auth(){if(credential&&Date.now()<expires)return credential;
        // Authentication happens only after an explicit peer operation. Never
        // signs the normal game account in/out or uploads a game save.
        const renewed=!!refresh,{response,value}=await json((renewed?'https://securetoken.googleapis.com/v1/token?key=':'https://identitytoolkit.googleapis.com/v1/accounts:signUp?key=')+API_KEY,{method:'POST',headers:{'Content-Type':renewed?'application/x-www-form-urlencoded':'application/json'},body:renewed?new URLSearchParams({grant_type:'refresh_token',refresh_token:refresh}).toString():JSON.stringify({returnSecureToken:true})});
        const next=renewed?value.id_token:value.idToken,seconds=Number(renewed?value.expires_in:value.expiresIn);if(!response.ok||typeof next!=='string'||!Number.isFinite(seconds)||seconds<60){const reason=String(value.error?.message||'').split(' : ')[0];diagnostic=['OPERATION_NOT_ALLOWED','API_KEY_INVALID','CONFIGURATION_NOT_FOUND','PROJECT_NOT_FOUND','TOO_MANY_ATTEMPTS_TRY_LATER','QUOTA_EXCEEDED'].includes(reason)?reason:'authentication';throw Error('connection');}credential=next;refresh=(renewed?value.refresh_token:value.refreshToken)||null;expires=Date.now()+seconds*1000-60000;return credential;}
    async function request(code,suffix='',method='GET',value,etag){if(!codeOK(code)||!/^([a-zA-Z0-9_/-]*)$/.test(suffix))throw Error('input');
        const key=await auth(),headers={'Content-Type':'application/json',...(method==='GET'?{'X-Firebase-ETag':'true'}:{}),...(etag?{'if-match':etag}:{})};
        const result=await json(DATABASE+'/'+ROOT+'/'+code+(suffix?'/'+suffix:'')+'.json?auth='+encodeURIComponent(key),{method,headers,...(value!==undefined?{body:JSON.stringify(value)}:{})});
        if(result.response.status===412)throw Error('stale');if(!result.response.ok){diagnostic=/permission.denied/i.test(String(result.value?.error))?'permission':'connection';throw Error('connection');}
        const now=Date.parse(result.response.headers.get('date')),version=result.response.headers.get('etag');if(!Number.isFinite(now)||method==='GET'&&!version)throw Error('connection');return {value:result.value,etag:version,now};}
    async function create(){const code=randomCode(),old=await request(code);if(old.value!==null)throw Error('stale');
        await request(code,'','PUT',{meta:{protocol:PROTOCOL,mode:'single',hostPeerId:'c',status:'lobby',createdAt:old.now,expiresAt:old.now+86400000,nativeShared:1,witness:{holder:'c',epoch:1,until:0,number:0,hash:''}}},old.etag);return code;}
    async function read(code){const r=await request(code,'meta');const m=r.value;
        const w=m?.witness;if(!m||m.protocol!==PROTOCOL||m.nativeShared!==1||m.mode!=='single'||!w||!['c','n'].includes(w.holder)||!Number.isSafeInteger(w.epoch)||w.epoch<1||!Number.isFinite(w.until)||w.until<0||!Number.isSafeInteger(w.number)||w.number<0||!(w.number===0&&w.hash===''||/^[a-f0-9]{64}$/.test(w.hash)))throw Error('incompatible');return {...r,meta:m};}
    async function fence(code,side,hash,number,{take=false,nextHash=hash,nextNumber=number}={}){const r=await read(code),w=r.meta.witness;
        if(w.hash!==hash||w.number!==number)throw Error('stale');
        if(w.holder!==side&&(!take||w.until+2000>=r.now))throw Error('connection');
        const epoch=w.epoch+(w.holder===side?0:1),meta={...r.meta,witness:{holder:side,epoch,until:r.now+LEASE,hash:nextHash,number:nextNumber}};
        await request(code,'meta','PUT',meta,r.etag);return meta.witness;}
    return {create,read,fence,request,diagnostic:()=>diagnostic,close(){credential=null;refresh=null;expires=0;}};
}
module.exports={createDirectory,DATABASE,API_KEY,ROOT,PROTOCOL,LEASE,codeOK};
