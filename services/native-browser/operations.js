'use strict';
const {createHash}=require('node:crypto');
const {createPrivateStore}=require('./private_store');
// Write-ahead receipts prevent a lost HTTP response from dispatching paid work
// twice, including after restart. An uncertain operation is NEVER replayed.
function createOperations(file,key,{limit=1000}={}){
    const disk=createPrivateStore(file,key,{limit:16*1024*1024});const records=disk.load()||{};
    const running=new Map();
    async function invoke(id,operation,args,execute){
        if(typeof id!=='string'||!/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(id))return {ok:false,error:'input'};
        const fingerprint=createHash('sha256').update(JSON.stringify([operation,args])).digest('hex');
        if(records[id]){
            if(records[id].fingerprint!==fingerprint)return {ok:false,error:'stale'};
            if(running.has(id))return running.get(id);
            return records[id].status==='complete'?structuredClone(records[id].result):{ok:false,error:'stale'};
        }
        if(Object.keys(records).length>=limit)return {ok:false,error:'capacity'};
        const started={fingerprint,status:'pending'};
        try{disk.save({...records,[id]:started});records[id]=started;}catch(_){return {ok:false,error:'save'};}
        const promise=(async()=>{
            let result;try{result=await execute();}catch(_){result={ok:false,error:'failed'};}
            const complete={fingerprint,status:'complete',result};
            try{disk.save({...records,[id]:complete});records[id]=complete;return structuredClone(result);}catch(_){return {ok:false,error:'save'};}
        })();
        running.set(id,promise);try{return await promise;}finally{running.delete(id);}
    }
    return {invoke};
}
module.exports={createOperations};
