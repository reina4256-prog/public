'use strict';
// Provider-PC only. Recordings exist in memory, never in the registry or diagnostics.
const fs=require('node:fs'),path=require('node:path'),{createHash,randomUUID}=require('node:crypto');
const rules=require('../../experimental_word_llm_native_voice');
const {cloudId}=require('./native_voice_designs');
const MAX_WAV=1440044,MAX_RESPONSE=8*1024*1024;
function recording(value,minSeconds){
    if(!(value instanceof Uint8Array)||value.byteLength<44||value.byteLength>MAX_WAV)return null;
    const b=Buffer.from(value);
    // Accept only our canonical, bounded PCM encoding. No paths, URLs or arbitrary formats enter main.
    if(b.toString('ascii',0,4)!=='RIFF'||b.readUInt32LE(4)!==b.length-8||b.toString('ascii',8,16)!=='WAVEfmt '||b.readUInt32LE(16)!==16||b.readUInt16LE(20)!==1||b.readUInt16LE(22)!==1||b.readUInt32LE(24)!==24000||b.readUInt32LE(28)!==48000||b.readUInt16LE(32)!==2||b.readUInt16LE(34)!==16||b.toString('ascii',36,40)!=='data'||b.readUInt32LE(40)!==b.length-44||b.length%2)return null;
    const seconds=(b.length-44)/48000;if(seconds<minSeconds||seconds>30)return null;
    let peak=0;for(let i=44;i<b.length;i+=2)peak=Math.max(peak,Math.abs(b.readInt16LE(i)));
    return peak>=33?b:null;
}
function createReplication({directory,designs,fetcher=globalThis.fetch,timeout=60000}){
    async function create(request,{secret,signal}={}){
        if(!request||Object.keys(request).sort().join(',')!=='approval,consent,kind,locale,source,species'||request.kind!=='replicate'||request.approval!=='own-adult-paid-google-profile-v1'||request.species==='dealer'||!rules.subjects.includes(request.species)||!Object.hasOwn(rules.samples,request.locale))return {ok:false,error:'input'};
        const source=recording(request.source,10),consent=recording(request.consent,1);
        if(!source||!consent)return {ok:false,error:'recording'};
        if(typeof secret!=='string'||!secret.trim()||secret.length>512)return {ok:false,error:'missing'};
        const prior=designs.load();if(!prior.ok)return prior;
        const digest=createHash('sha256').update(source).update(consent).digest('hex');
        const folder=path.join(directory,'native-voice-enrollments-v1'),file=path.join(folder,digest+'.json');
        const register=job=>{
            const entries=designs.load();if(!entries.ok)return entries;
            const existing=entries.entries.find(e=>e.type==='replicated'&&e.cloudId===job.voice&&e.species===request.species);
            const added=existing?{ok:true,entry:existing}:designs.add({voice:job.voice,species:request.species,locale:request.locale,settings:rules.design.fresh(),type:'replicated'});
            return added.ok?{ok:true,design:{id:added.entry.id,species:added.entry.species,locale:added.entry.locale,settings:added.entry.settings,type:'replicated'}}:added;
        };
        try{
            if(fs.existsSync(file)){
                if(fs.statSync(file).size>1024)return {ok:false,error:'save'};
                const job=JSON.parse(fs.readFileSync(file,'utf8'));
                if(!job||job.version!==1||!['unknown','failed','done'].includes(job.status)||Object.keys(job).sort().join(',')!==(job.status==='done'?'status,version,voice':'status,version'))return {ok:false,error:'save'};
                return job.status==='done'&&cloudId(job.voice)?register(job):{ok:false,error:job.status==='failed'?'enrollment_failed':'enrollment_unknown'};
            }
            if(prior.entries.length>=200)return {ok:false,error:'limit'};
            if(signal?.aborted)return {ok:false,error:'cancelled'};
            fs.mkdirSync(folder,{recursive:true});
            // Reserve before dispatch. A crash, cancellation or lost reply must not repeat creation.
            fs.writeFileSync(file,JSON.stringify({version:1,status:'unknown'}),{flag:'wx',flush:true});
        }catch(_){return {ok:false,error:'save'};}
        const persist=job=>{const tmp=file+'.'+randomUUID()+'.tmp';fs.writeFileSync(tmp,JSON.stringify(job),{flag:'wx',flush:true});fs.renameSync(tmp,file);};
        const controller=new AbortController(),abort=()=>controller.abort();signal?.addEventListener('abort',abort,{once:true});
        const timer=setTimeout(abort,timeout);
        try{
            if(signal?.aborted)return {ok:false,error:'enrollment_unknown'};
            const response=await fetcher('https://generativelanguage.googleapis.com/v1beta/voices',{method:'POST',redirect:'error',signal:controller.signal,headers:{'Content-Type':'application/json','x-goog-api-key':secret},body:JSON.stringify({store:true,voice:{model:rules.model,type:'replicated',display_name:'Personal character voice',replicated:{source_audio:{mime_type:'audio/wav',data:source.toString('base64')},consent_audio:{mime_type:'audio/wav',data:consent.toString('base64')}}}})});
            // Never log a provider body: it can contain recordings or credentials, even on errors.
            if(!response.ok){await response.body?.cancel();persist({version:1,status:'failed'});return {ok:false,error:'enrollment_failed'};}
            const reader=response.body.getReader(),parts=[];let size=0;
            try{while(true){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>MAX_RESPONSE){await reader.cancel();return {ok:false,error:'enrollment_unknown'};}parts.push(Buffer.from(value));}}finally{reader.releaseLock();}
            const data=JSON.parse(Buffer.concat(parts).toString('utf8'));
            if(data?.type!=='replicated'||!cloudId(data.id)||data.id.includes(secret))return {ok:false,error:'enrollment_unknown'};
            const job={version:1,status:'done',voice:data.id};persist(job);
            // Preserve the returned ID even when the window was closed. Never auto-apply or synthesize.
            const result=register(job);return controller.signal.aborted?{ok:false,error:'enrollment_unknown'}:result;
        }catch(_){return {ok:false,error:'enrollment_unknown'};}
        finally{clearTimeout(timer);signal?.removeEventListener('abort',abort);source.fill(0);consent.fill(0);}
    }
    return {create};
}
module.exports={createReplication,recording,MAX_WAV};
