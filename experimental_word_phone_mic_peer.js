'use strict';
// Shared by the PC and Safari. No STUN/TURN, media relay, transcription or storage.
(function(root){
    const encoder=new TextEncoder();
    const hex=bytes=>Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('');
    async function key(secret){if(!/^[a-f0-9]{64}$/.test(secret))throw Error('pair');return crypto.subtle.importKey('raw',encoder.encode(secret),{name:'HMAC',hash:'SHA-256'},false,['sign','verify']);}
    async function sign(secret,type,sdp){return {type,sdp,mac:hex(new Uint8Array(await crypto.subtle.sign('HMAC',await key(secret),encoder.encode(type+'\n'+sdp))))};}
    async function verify(secret,value,type){
        if(!value||value.type!==type||typeof value.sdp!=='string'||value.sdp.length>20000||!/^[a-f0-9]{64}$/.test(value.mac))throw Error('signal');
        const mac=Uint8Array.from(value.mac.match(/../g),s=>parseInt(s,16));
        if(!await crypto.subtle.verify('HMAC',await key(secret),mac,encoder.encode(type+'\n'+value.sdp)))throw Error('pair');
        return {type,sdp:value.sdp};
    }
    function gather(pc,ms=12000){return new Promise((resolve,reject)=>{
        if(pc.iceGatheringState==='complete'){resolve();return;}
        const finish=ok=>{clearTimeout(timer);pc.removeEventListener('icegatheringstatechange',change);ok?resolve():reject(Error('ice'));};
        const change=()=>{if(pc.iceGatheringState==='complete')finish(true);};
        const timer=setTimeout(()=>finish(false),ms);pc.addEventListener('icegatheringstatechange',change);change();
    });}
    root.PhoneMicPeer={sign,verify,gather};
})(typeof window==='object'?window:globalThis);
