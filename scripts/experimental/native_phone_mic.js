'use strict';
const {randomBytes}=require('node:crypto');
const token=()=>randomBytes(32).toString('hex');
function createPhoneMic({origin='',providerToken='',fetcher=fetch}={}){
    let current=null,epoch=0,starting=false;
    try{const url=new URL(origin);if(url.protocol!=='https:'||url.origin!==origin||url.username||url.password)origin='';}catch(_){origin='';}
    const valid=value=>typeof value==='string'&&/^[a-f0-9]{64}$/.test(value);
    async function request(route,auth,method='GET',body,signal){
        const response=await fetcher(origin+route,{method,headers:{Authorization:'Bearer '+auth,...(body?{'Content-Type':'application/json'}:{})},body:body?JSON.stringify(body):undefined,
            signal:signal?AbortSignal.any([signal,AbortSignal.timeout(12000)]):AbortSignal.timeout(12000),redirect:'error',cache:'no-store'});
        if(response.status===202)return {waiting:true};if(!response.ok)throw Error('connection');
        const text=await response.text();if(text.length>24000)throw Error('size');return JSON.parse(text);
    }
    function stop(){epoch++;const prior=current;current=null;prior?.controller.abort();if(prior)void request('/rooms/'+prior.id,prior.host,'DELETE').catch(()=>{});return {ok:true};}
    async function invoke(operation,value){
        if(operation==='stop')return stop();
        if(operation==='start'){
            if(!origin||!providerToken)return {ok:false,error:'unconfigured'};
            if(starting||current)return {ok:false,error:'busy'};starting=true;const ticket=epoch;
            try{const room=await request('/rooms',providerToken,'POST');
                if(!valid(room.id)||!valid(room.host)||!valid(room.phone)||new Set([room.id,room.host,room.phone]).size!==3||[room.id,room.host,room.phone].includes(providerToken)||!Number.isFinite(room.expiresAt))throw Error('room');
                if(ticket!==epoch){void request('/rooms/'+room.id,room.host,'DELETE').catch(()=>{});return {ok:false,error:'cancelled'};}
                const pair=token(),controller=new AbortController();current={id:room.id,host:room.host,controller,expiresAt:Math.min(room.expiresAt,Date.now()+600000)};
                const locale=['ja','en','zh-CN','ru','es-ES','pt-BR','de'].includes(value)?value:'ja';
                const url=origin+'/#'+new URLSearchParams({id:room.id,phone:room.phone,pair,locale});
                const qr=require('qrcode-generator')(0,'M');qr.addData(url);qr.make();
                const matrix=Array.from({length:qr.getModuleCount()},(_,r)=>Array.from({length:qr.getModuleCount()},(_,c)=>qr.isDark(r,c)));
                return {ok:true,pair,url,matrix};
            }catch(_){if(ticket===epoch)stop();return {ok:false,error:'connection'};}finally{starting=false;}
        }
        const room=current;if(!room||Date.now()>room.expiresAt){stop();return {ok:false,error:'expired'};}
        if(!['offer','answer'].includes(operation))return {ok:false,error:'input'};
        if(operation==='offer'&&(!value||Object.keys(value).sort().join(',')!=='mac,sdp,type'||value.type!=='offer'||typeof value.sdp!=='string'||value.sdp.length>20000||!valid(value.mac)))return {ok:false,error:'input'};
        try{const result=await request('/rooms/'+room.id+'/'+operation,room.host,operation==='offer'?'POST':'GET',operation==='offer'?value:undefined,room.controller.signal);
            if(current!==room)return {ok:false,error:'cancelled'};
            if(operation==='offer')return {ok:true};if(result.waiting===true)return {ok:true,waiting:true};
            if(Object.keys(result).sort().join(',')!=='mac,sdp,type'||result.type!=='answer'||typeof result.sdp!=='string'||result.sdp.length>20000||result.sdp.includes(providerToken)||!valid(result.mac)||result.mac===providerToken)throw Error('signal');
            return {ok:true,type:'answer',sdp:result.sdp,mac:result.mac};
        }catch(_){if(current===room)stop();return {ok:false,error:'connection'};}
    }
    return {invoke,dispose:stop};
}
module.exports={createPhoneMic};
