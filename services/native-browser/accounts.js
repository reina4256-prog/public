'use strict';
const path=require('node:path');
const {randomBytes,createHash,createHmac}=require('node:crypto');
const {createPrivateStore}=require('./private_store');
const {createCatalog}=require('../../scripts/experimental/native_shared_catalog');
const hash=v=>createHash('sha256').update(v).digest('hex');
// The same Firebase accounts as Native; worlds live in a NEW server namespace.
// Never read Electron's profile, OS vault, CLI login, or any PC save here.
function createAccounts({directory,key,origin,clock=()=>Date.now(),catalogFactory=createCatalog,maxSessions=32,allowedEmails=null}){
    const url=new URL(origin);
    if(url.origin!==origin||url.protocol!=='https:'&&!(url.protocol==='http:'&&url.hostname==='127.0.0.1'))throw Error('configuration');
    const secure=url.protocol==='https:',cookieName=secure?'__Host-word_browser':'word_browser_test';
    const sessions=createPrivateStore(path.join(directory,'browser-sessions.bin'),key);
    const entries=sessions.load()||{};const catalogs=new Map();let authBusy=false;
    const world=uid=>path.join(directory,'worlds',hash(uid));
    function vault(uid){const disk=createPrivateStore(path.join(world(uid),'browser-account.bin'),key);return {
        load(){const value=disk.load();if(value&&(value.version!==1||value.uid!==uid||typeof value.refresh!=='string'||!value.refresh))throw Error('save');return value;},
        save(value){if(value.uid!==uid||!value.refresh)throw Error('account');disk.save({version:1,uid,refresh:value.refresh});},
        clear(){disk.save(null);}
    };}
    function cookie(value,age){return cookieName+'='+value+'; Path=/; HttpOnly; SameSite=Strict; Max-Age='+age+(secure?'; Secure':'');}
    function csrf(token){return createHmac('sha256',key).update('browser-csrf:'+token).digest('hex');}
    async function login(email,password,register=false){
        if(allowedEmails&&(!Array.isArray(allowedEmails)||!allowedEmails.some(v=>typeof email==='string'&&v.toLowerCase()===email.toLowerCase())))throw Error('account');
        if(authBusy)throw Error('busy');authBusy=true;
        try{
            if(Object.keys(entries).length>=maxSessions)throw Error('capacity');
            let credentials;const pending=catalogFactory({vault:{load:()=>null,save:v=>{credentials=v;},clear(){}}});
            const signed=await pending[register?'register':'login'](email,password);
            if(!credentials||credentials.uid!==signed.uid)throw Error('account');
            const store=vault(signed.uid);store.save(credentials);
            const catalog=catalogFactory({vault:store});const restored=await catalog.restore();
            if(!restored.ok||restored.account.uid!==signed.uid)throw Error('account');
            const token=randomBytes(32).toString('hex'),id=hash(token),record={uid:signed.uid,expires:clock()+30*86400000,...(allowedEmails?{owner:hash(email.toLowerCase())}:{})};
            const next={...entries,[id]:record};sessions.save(next);Object.assign(entries,next);catalogs.set(signed.uid,catalog);
            return {cookie:cookie(token,30*86400),csrf:csrf(token),uid:signed.uid};
        }finally{authBusy=false;}
    }
    async function authenticate(headers,{write=false}={}){
        if(write&&headers.origin!==origin)throw Error('account');
        const pairs=String(headers.cookie||'').split(';').map(v=>v.trim().split('='));
        const token=pairs.find(v=>v[0]===cookieName)?.[1];
        if(!token||!/^[a-f0-9]{64}$/.test(token))throw Error('account');
        const entry=entries[hash(token)];if(!entry||entry.expires<=clock())throw Error('account');
        if(allowedEmails&&!allowedEmails.some(email=>hash(email.toLowerCase())===entry.owner))throw Error('account');
        if(write&&headers['x-word-csrf']!==csrf(token))throw Error('account');
        let catalog=catalogs.get(entry.uid);if(!catalog){catalog=catalogFactory({vault:vault(entry.uid)});catalogs.set(entry.uid,catalog);}
        const restored=await catalog.restore();if(!restored.ok||restored.account.uid!==entry.uid)throw Error(restored.error==='connection'?'connection':'account');
        return {uid:entry.uid,directory:world(entry.uid),catalog,csrf:csrf(token)};
    }
    function logout(headers){const token=String(headers.cookie||'').split(';').map(v=>v.trim().split('=')).find(v=>v[0]===cookieName)?.[1];
        const id=token&&hash(token);if(id&&entries[id]){const next={...entries};delete next[id];sessions.save(next);delete entries[id];}return cookie('',0);}
    return {login,authenticate,logout,world};
}
module.exports={createAccounts};
