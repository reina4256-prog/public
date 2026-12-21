'use strict';
// Provider-only synthetic audio/access experiment. Never imported by the game or packaged.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const shared=require('./free_api_probe');
const {validWav}=require('../experimental/native_voice');
const rules=require('../../experimental_word_llm_native_voice');
const {createPreferences}=require('../experimental/native_voice');
const {createDesigns,cloudId}=require('../experimental/native_voice_designs');
const ROOT=path.resolve(__dirname,'../../docs/.local-history/free-api-voices');
const AUTH=path.resolve(__dirname,'../../docs/.local-history/free-api-probe');
const FILE='cast-synthetic.json',GAP=21000;
const CAST=Object.freeze(['adventurer','builder','dealer']);
function selectedDesigns(directory){
    // Read only the two voice registries. No credential, save, backup or CLI files.
    const p=createPreferences(directory).load(),d=createDesigns(directory).load();
    if(!p.ok||!d.ok)throw Error('voice_registry_invalid');
    const selected=Object.entries(p.value.voices).filter(([,id])=>rules.design.validId(id));
    if(selected.length>2)throw Error('voice_plan_exceeds_reviewed_scope');
    return selected.map(([subject,id])=>{
        const entry=d.entries.find(e=>e.id===id&&e.species===subject);
        if(!entry||!cloudId(entry.cloudId))throw Error('voice_registry_invalid');
        return {subject,providerId:entry.cloudId};
    });
}
function audioResult(value,key){
    if(Array.isArray(value))value=value.length===1?value[0]:null;
    if(value?.status!=='completed')return null;
    const parts=(Array.isArray(value.steps)?value.steps:[]).filter(s=>s.type==='model_output')
        .flatMap(s=>Array.isArray(s.content)?s.content:[]).filter(p=>p.type==='audio');
    if(parts.length!==1||typeof parts[0].data!=='string'||!/^[A-Za-z0-9+/]+={0,2}$/.test(parts[0].data))return null;
    const bytes=Buffer.from(parts[0].data,'base64');
    // Reject credential echoes even in a structurally valid WAV; never save response envelopes.
    if(!validWav(bytes)||[Buffer.from(key),Buffer.from(key,'utf16le'),Buffer.from(encodeURIComponent(key))]
        .some(secret=>bytes.includes(secret)))return null;
    return bytes;
}
async function run({key,freeProjectConfirmed=false,directory=ROOT,authDirectory=AUTH,designs=[],
    fetcher=fetch,clock=Date.now,sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms)),timeout=60000}){
    if(!freeProjectConfirmed||!shared.validKeyInput(key))throw Error('free_project_and_key_required');
    if(!Array.isArray(designs)||designs.length>2||designs.some(d=>!rules.subjects.includes(d.subject)||!cloudId(d.providerId)))throw Error('voice_plan_invalid');
    const predecessorSha256=shared.diagnosticPredecessor('conversation-authenticated',authDirectory);
    fs.mkdirSync(directory,{recursive:true});const file=path.join(directory,FILE);
    const report={version:1,kind:'cast-synthetic',state:'reserved',startedAt:new Date(clock()).toISOString(),
        sourceSha256:crypto.createHash('sha256').update(fs.readFileSync(__filename)).digest('hex'),predecessorSha256,
        freeProjectConfirmedByOperator:true,billingStateVerifiedByApi:false,syntheticInput:true,
        store:false,generationAttempts:0,readAttempts:0,gapMs:GAP,checks:[],audioStored:false};
    // The whole batch is one-shot, including unknown/partial outcomes and process loss.
    const fd=fs.openSync(file,'wx',0o600);
    try{fs.writeFileSync(fd,JSON.stringify(report,null,2)+'\n');fs.fsyncSync(fd);}finally{fs.closeSync(fd);}
    let nextAt=0;
    const persist=()=>shared.writeReport(file,report);
    const jobs=[...designs.map((d,i)=>({kind:'custom-access',subject:d.subject,index:i,providerId:d.providerId})),
        ...CAST.map(subject=>({kind:'tts',subject}))];
    try{
        for(const job of jobs){
            if(nextAt>clock())await sleep(nextAt-clock());
            const trace=shared.diagnosticTrace(job.kind==='tts'?timeout:15000);
            const check={kind:job.kind,subject:job.subject,state:'dispatch_intent',diagnostics:trace.data};
            if(job.kind==='tts'){check.voice=shared.OPTIONS[job.subject].voice;report.generationAttempts++;}
            else report.readAttempts++;
            report.checks.push(check);report.state='running';persist();
            const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),job.kind==='tts'?timeout:15000);
            nextAt=clock()+GAP;
            try{
                trace.phase(job.kind==='tts'?'generation_headers':'authentication_headers');persist();
                const args={method:job.kind==='tts'?'POST':'GET',redirect:'error',signal:controller.signal,
                    headers:{'x-goog-api-key':key,'Content-Type':'application/json','Api-Revision':'2026-05-20'}};
                if(job.kind==='tts')args.body=JSON.stringify(shared.requestBody(job.subject));
                const url=job.kind==='tts'?shared.ENDPOINT:'https://generativelanguage.googleapis.com/v1beta/voices/'+encodeURIComponent(job.providerId);
                const response=await fetcher(url,args);check.httpStatus=response.status;
                trace.phase(job.kind==='tts'?'generation_body':'authentication_body');persist();
                if(!response.ok){
                    check.state='http_rejected';
                    try{Object.assign(check,shared.errorSummary(await shared.boundedJson(response,16384),key));}
                    catch(error){check.errorBodyState='unavailable';trace.failure(error,controller.signal);}
                }else{
                    let value=await shared.boundedJson(response);
                    if(Array.isArray(value))value=value.length===1?value[0]:null;
                    trace.phase('output_validation');
                    if(job.kind==='custom-access'){
                        check.state=value?.id===job.providerId?'accessible':'output_rejected';
                        // Do not retain descriptions, sample_audio, names or voice IDs.
                    }else{
                        const audio=audioResult(value,key);
                        if(!audio)check.state='output_rejected';
                        else{
                            const name=job.subject+'.wav';
                            fs.writeFileSync(path.join(directory,name),audio,{flag:'wx',mode:0o600,flush:true});
                            report.audioStored=true;
                            Object.assign(check,{state:'completed',formatValid:true,audioBytes:audio.length,
                                audioSha256:crypto.createHash('sha256').update(audio).digest('hex'),audioFile:name});
                        }
                    }
                }
            }catch(error){trace.failure(error,controller.signal);check.state='unknown';}
            finally{clearTimeout(timer);trace.finish(controller.signal);check.finishedAt=new Date(clock()).toISOString();persist();}
            // A custom 404 is evidence of inaccessible existing voices, not a reason to change them.
            // Continue to measure the independent built-in voices, but stop all other failures.
            if(!['completed','accessible'].includes(check.state)&&!(job.kind==='custom-access'&&check.httpStatus===404)){
                report.state='stopped';break;
            }
        }
        if(report.state==='running')report.state=report.checks.some(c=>c.state!=='completed'&&c.state!=='accessible')?'partial':'completed';
    }finally{report.finishedAt=new Date(clock()).toISOString();persist();}
    return report;
}
async function main(args){
    if(args.length!==2||args[0]!=='--run-stdin'||args[1]!=='--free-project-confirmed')throw Error('explicit_mode_required');
    // Refuse before asking for a key if this experiment has already started.
    if(fs.existsSync(path.join(ROOT,FILE)))throw Error('probe_already_recorded');
    const designs=selectedDesigns(path.join(process.env.APPDATA,'AIPetGame-WordLearning-LLMNative'));
    let key=await shared.readKeyPipe();
    try{const result=await run({key,freeProjectConfirmed:true,designs});
        process.stdout.write(JSON.stringify(result,null,2)+'\n');if(result.state!=='completed')process.exitCode=1;
    }finally{key='';}
}
if(require.main===module)main(process.argv.slice(2)).catch(()=>{
    process.stderr.write('Voice check stopped. No automatic retry. Review the private report; never paste a key into chat.\n');process.exitCode=1;
});
module.exports={run,selectedDesigns,audioResult,ROOT,FILE,CAST,GAP};
