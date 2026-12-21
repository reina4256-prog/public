'use strict';
// Provider-only, one-shot connectivity probe. Never shipped or imported by the game.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const ENDPOINT='https://generativelanguage.googleapis.com/v1beta/interactions';
const ROOT=path.resolve(__dirname,'../../docs/.local-history/free-api-probe');
const LIMIT=8*1024*1024;
// Credentials are opaque. This is only a local transport/memory guard, not a Google key format.
const KEY_INPUT_LIMIT=8192;
function validKeyInput(key){
    return typeof key==='string'&&key.length>0&&key.length<=KEY_INPUT_LIMIT
        &&/^[\x21-\x7e]+$/.test(key)&&!/["']/.test(key);
}
const OPTIONS=Object.freeze({conversation:{model:'gemini-3.8-flash'},
    'conversation-authenticated':{model:'gemini-3.8-flash'},
    'conversation-diagnostic':{model:'gemini-3.8-flash'},
    'conversation-envelope':{model:'gemini-3.8-flash'},
    adventurer:{model:'gemini-3.8-flash-tts',voice:'Leda'},
    builder:{model:'gemini-3.8-flash-tts',voice:'Charon'},
    dealer:{model:'gemini-3.8-flash-tts',voice:'Kore'}});
function requestBody(kind){
    const option=Object.hasOwn(OPTIONS,kind)&&OPTIONS[kind];
    if(!option)throw new Error('invalid_probe');
    return option.voice?{model:option.model,store:false,input:[{type:'user_input',content:[{type:'text',text:'接続を確認しました。'}]}],
        response_format:{type:'audio'},generation_config:{speech_config:[{voice:option.voice}]}}
        :{model:option.model,store:false,input:'This is a synthetic connectivity test. Reply with exactly CONNECTION_OK.',
            generation_config:{max_output_tokens:256}};
}
async function boundedJson(response,limit=LIMIT){
    if(Number(response.headers.get('content-length'))>limit){await response.body?.cancel();throw new Error('response_size');}
    const reader=response.body.getReader(),chunks=[];let length=0;
    try{while(true){const {done,value}=await reader.read();if(done)break;length+=value.length;
        if(length>limit){await reader.cancel();throw new Error('response_size');}chunks.push(Buffer.from(value));}
    }finally{reader.releaseLock();}
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}
function inspect(kind,value){
    if(Array.isArray(value))value=value.length===1?value[0]:null;
    const parts=(Array.isArray(value?.steps)?value.steps:[]).filter(s=>s.type==='model_output').flatMap(s=>Array.isArray(s.content)?s.content:[]);
    if(!OPTIONS[kind]?.voice){
        const text=parts.filter(p=>p.type==='text'&&typeof p.text==='string').map(p=>p.text).join('');
        return {formatValid:text.trim()==='CONNECTION_OK',textCharacters:text.length};
    }
    const part=parts.filter(p=>p.type==='audio').at(-1);
    if(!part||typeof part.data!=='string'||!/^[A-Za-z0-9+/]+={0,2}$/.test(part.data))return {formatValid:false};
    const audio=Buffer.from(part.data,'base64');
    // Use the existing native WAV validator without creating a voice service or reading preferences.
    const valid=require('../experimental/native_voice').validWav(audio);
    return {formatValid:valid,audioBytes:audio.length,audioSha256:crypto.createHash('sha256').update(audio).digest('hex')};
}
function writeReport(file,report){
    fs.writeFileSync(file+'.tmp',JSON.stringify(report,null,2)+'\n',{encoding:'utf8',flush:true,mode:0o600});
    fs.renameSync(file+'.tmp',file);
}
function diagnosticTrace(timeoutMs){
    const started=performance.now();
    const data={version:1,timeoutMs,phase:'reserved',elapsedMs:0,deadlineExpired:false,phases:[]};
    const elapsed=()=>Math.max(0,Math.round(performance.now()-started));
    return {data,phase(phase){data.phase=phase;data.phases.push({phase,elapsedMs:elapsed()});},
        failure(error,signal){
            const allowed=['ECONNRESET','ETIMEDOUT','ENOTFOUND','EAI_AGAIN','ECONNREFUSED',
                'UND_ERR_CONNECT_TIMEOUT','UND_ERR_HEADERS_TIMEOUT','UND_ERR_BODY_TIMEOUT','UND_ERR_SOCKET',
                'ERR_TLS_CERT_ALTNAME_INVALID','CERT_HAS_EXPIRED','DEPTH_ZERO_SELF_SIGNED_CERT'];
            const code=[error?.code,error?.cause?.code].find(value=>allowed.includes(value));
            // Never store exception text, stack, URL, headers, cause objects or arbitrary codes.
            const kind=signal.aborted?'deadline':error?.message==='response_size'?'response_size':
                error instanceof SyntaxError?'invalid_json':error?.name==='AbortError'?'aborted':code?'transport':'other';
            data.failure={kind,phase:data.phase};if(code)data.failure.networkCode=code;
        },finish(signal){data.elapsedMs=elapsed();data.deadlineExpired=signal.aborted;}};
}
function errorSummary(value,key){
    const envelope=Array.isArray(value)?(value.length===1?value[0]:null):value;
    const error=envelope?.error,statuses=['INVALID_ARGUMENT','UNAUTHENTICATED','PERMISSION_DENIED','RESOURCE_EXHAUSTED','FAILED_PRECONDITION','NOT_FOUND','INTERNAL','UNAVAILABLE','DEADLINE_EXCEEDED'];
    const allowed=['API_KEY_INVALID','API_KEY_EXPIRED','API_KEY_SERVICE_BLOCKED','API_KEY_HTTP_REFERRER_BLOCKED','API_KEY_IP_ADDRESS_BLOCKED',
        'ACCESS_DENIED','SERVICE_DISABLED','CONSUMER_INVALID','BILLING_DISABLED','BILLING_NOT_ACTIVE','RATE_LIMIT_EXCEEDED','QUOTA_EXCEEDED'];
    const summary={errorBodyState:'parsed',errorEnvelope:Array.isArray(value)?(value.length===1?'single_array':'other_array'):'object'};
    const codes=['invalid_request','failed_precondition','out_of_range','parameter_unknown','authentication','payment_required',
        'permission_denied','not_found','model_not_found','already_exists','aborted','rate_limit_exceeded','quota_exceeded',
        'too_many_requests','cancelled','api_error','unimplemented','service_unavailable','deadline_exceeded',
        'safety','recitation','language','prohibited_content','spii','blocklist','content_blocked'];
    if(codes.includes(error?.code))summary.providerCode=error.code;
    if(statuses.includes(error?.status))summary.providerStatus=error.status;
    const reasons=(Array.isArray(error?.details)?error.details:[]).map(d=>d?.reason).filter(r=>allowed.includes(r));
    if(reasons.length)summary.providerReasons=[...new Set(reasons)];
    // Message-derived flags are hints, not a diagnosis. No provider-controlled strings leave this function.
    let message=typeof error?.message==='string'?error.message:'';
    if(key)message=message.split(key).join('');
    for(const kind of Object.keys(OPTIONS)){
        const body=requestBody(kind),text=typeof body.input==='string'?body.input:body.input[0].content[0].text;
        message=message.split(text).join('');
    }
    summary.messageHints=Object.entries({api_key:/\bapi[_ -]?key\b/i,api_revision:/\bapi[-_ ]?revision\b|\brevision header\b/i,
        model:/\bmodel\b/i,request_field:/\bunknown (?:name|field)\b|\bunrecognized field\b|\bmax_output_tokens\b|\bgeneration_config\b/i,
        billing:/\bbilling\b/i,location:/\blocation\b|\bregion\b/i,quota:/\bquota\b|\brate limit\b/i})
        .filter(([,pattern])=>pattern.test(message)).map(([name])=>name);
    return summary;
}
function diagnosticPredecessor(kind,directory){
    if(kind==='conversation-authenticated'){
        const prior=fs.readdirSync(directory).filter(name=>/^key-check-[a-f0-9-]+\.json$/.test(name))
            .map(name=>{const raw=fs.readFileSync(path.join(directory,name));return {raw,report:JSON.parse(raw)};})
            .filter(({report:r})=>r.kind==='key-check'&&r.state==='authenticated'&&r.httpStatus===200
                &&r.generationAttempts===0&&r.freeProjectConfirmedByOperator===true)
            .sort((a,b)=>String(b.report.finishedAt).localeCompare(String(a.report.finishedAt)))[0];
        if(!prior)throw new Error('authenticated_key_check_required');
        return crypto.createHash('sha256').update(prior.raw).digest('hex');
    }
    if(!['conversation-diagnostic','conversation-envelope'].includes(kind))return null;
    const previous=kind==='conversation-diagnostic'?'conversation':'conversation-diagnostic';
    const file=path.join(directory,previous+'.json'),raw=fs.readFileSync(file),prior=JSON.parse(raw);
    if(prior.kind!==previous||prior.state!=='http_rejected'||prior.httpStatus!==400||prior.attempts!==1)throw new Error('diagnostic_requires_explicit_400');
    return crypto.createHash('sha256').update(raw).digest('hex');
}
async function probe({kind,key,directory=ROOT,fetcher=fetch,timeout=60000}){
    const body=requestBody(kind);
    if(!validKeyInput(key))throw new Error('invalid_key');
    fs.mkdirSync(directory,{recursive:true});
    const predecessorSha256=diagnosticPredecessor(kind,directory),file=path.join(directory,kind+'.json');
    const trace=diagnosticTrace(timeout);
    const report={version:1,kind,model:OPTIONS[kind].model,voice:OPTIONS[kind].voice||null,diagnostics:trace.data,
        sourceSha256:crypto.createHash('sha256').update(fs.readFileSync(__filename)).digest('hex'),
        startedAt:new Date().toISOString(),freeProjectConfirmedByOperator:true,
        billingStateVerifiedByApi:false,state:'reserved',attempts:0,syntheticInput:true,
        providerResponseStored:false,audioStored:false};
    if(predecessorSha256)report.predecessorSha256=predecessorSha256;
    // Exclusive creation refuses a second process and later reruns, including uncertain dispatches.
    const fd=fs.openSync(file,'wx',0o600);
    try{fs.writeFileSync(fd,JSON.stringify(report,null,2)+'\n');fs.fsyncSync(fd);}finally{fs.closeSync(fd);}
    const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),timeout);
    let dispatched=false;
    try{
        if(['conversation-envelope','conversation-authenticated'].includes(kind)){
            // Read-only authentication/model access check; never generates text or audio.
            report.state='preflight';trace.phase('authentication_headers');writeReport(file,report);
            const preflight=await fetcher('https://generativelanguage.googleapis.com/v1beta/models/gemini-3.8-flash',
                {method:'GET',redirect:'error',signal:controller.signal,headers:{'x-goog-api-key':key}});
            report.preflightHttpStatus=preflight.status;
            trace.phase('authentication_body');writeReport(file,report);
            if(!preflight.ok){
                report.state='preflight_rejected';
                try{Object.assign(report,errorSummary(await boundedJson(preflight,16384),key));}
                catch(error){report.errorBodyState='unavailable';trace.failure(error,controller.signal);}
                return report;
            }
            await preflight.body?.cancel();
        }
        controller.signal.throwIfAborted();
        report.state='dispatched';report.attempts=1;trace.phase('generation_headers');writeReport(file,report);dispatched=true;
        const response=await fetcher(ENDPOINT,{method:'POST',redirect:'error',signal:controller.signal,
            headers:{'Content-Type':'application/json','Api-Revision':'2026-05-20','x-goog-api-key':key},body:JSON.stringify(body)});
        report.httpStatus=response.status;
        trace.phase('generation_body');writeReport(file,report);
        if(!response.ok){
            report.state='http_rejected';
            // Read at most 16 KiB, retaining only fixed enums and boolean-derived hints.
            // A body-read failure must not erase the already received HTTP rejection.
            try{Object.assign(report,errorSummary(await boundedJson(response,16384),key));}
            catch(error){report.errorBodyState='unavailable';trace.failure(error,controller.signal);}
        }else{
            const value=await boundedJson(response);trace.phase('output_validation');
            Object.assign(report,inspect(kind,value));
            report.state=report.formatValid?'completed':'output_rejected';
        }
    }catch(error){trace.failure(error,controller.signal);report.state=dispatched?'unknown':'not_dispatched';}
    finally{clearTimeout(timer);trace.finish(controller.signal);report.finishedAt=new Date().toISOString();writeReport(file,report);}
    return report;
}
function readSecret(input=process.stdin,output=process.stdout){
    if(!input.isTTY||!output.isTTY||typeof input.setRawMode!=='function')return Promise.reject(new Error('interactive_terminal_required'));
    return new Promise((resolve,reject)=>{
        let key='',escape='',invalid=false,pasting=false;const previousRaw=!!input.isRaw;
        output.write('Paste the EXISTING FREE-project API key (hidden), then Enter. Ctrl+C cancels: ');
        input.setRawMode(true);input.setEncoding('utf8');input.resume();
        function finish(error){input.removeListener('data',onData);input.setRawMode(previousRaw);input.pause();output.write('\n');
            const result=key;key='';if(error)reject(new Error('cancelled'));else if(invalid||escape)reject(new Error('invalid_input'));else resolve(result);}
        function onData(text){for(const char of text){if(char==='\u0003'){finish(true);return;}
            if(escape||char==='\u001b'){
                escape+=char;
                if(escape==='\u001b[200~'){pasting=true;escape='';}
                else if(escape==='\u001b[201~'){pasting=false;escape='';}
                else if(!['\u001b[200~','\u001b[201~'].some(marker=>marker.startsWith(escape))){invalid=true;escape='';}
                continue;
            }
            if(char==='\r'||char==='\n'){if(pasting){invalid=true;continue;}finish(false);return;}
            if(char==='\u007f'||char==='\b'){key=key.slice(0,-1);continue;}
            // Preserve the entered value exactly; never silently remove quotes, spaces or paste markers into digits.
            if(key.length>=KEY_INPUT_LIMIT){invalid=true;continue;}key+=char;}}
        input.on('data',onData);
    });
}
async function checkKey({key,directory=ROOT,fetcher=fetch,timeout=15000}){
    if(!validKeyInput(key))throw new Error('invalid_key_input');
    fs.mkdirSync(directory,{recursive:true});
    const file=path.join(directory,'key-check-'+crypto.randomUUID()+'.json');
    const trace=diagnosticTrace(timeout),signal=AbortSignal.timeout(timeout);
    const report={version:1,kind:'key-check',startedAt:new Date().toISOString(),diagnostics:trace.data,
        sourceSha256:crypto.createHash('sha256').update(fs.readFileSync(__filename)).digest('hex'),
        freeProjectConfirmedByOperator:true,billingStateVerifiedByApi:false,generationAttempts:0,
        state:'checking',reportFile:path.basename(file)};
    writeReport(file,report);
    try{
        trace.phase('authentication_headers');writeReport(file,report);
        const response=await fetcher('https://generativelanguage.googleapis.com/v1beta/models/gemini-3.8-flash',
            {method:'GET',redirect:'error',signal,headers:{'x-goog-api-key':key}});
        report.httpStatus=response.status;report.state=response.ok?'authenticated':'rejected';
        trace.phase('authentication_body');writeReport(file,report);
        if(response.ok)await response.body?.cancel();
        else try{Object.assign(report,errorSummary(await boundedJson(response,16384),key));}
            catch(error){report.errorBodyState='unavailable';trace.failure(error,signal);}
    }catch(error){trace.failure(error,signal);report.state='unknown';}
    finally{trace.finish(signal);report.finishedAt=new Date().toISOString();writeReport(file,report);}
    return report;
}
async function readKeyPipe(input=process.stdin){
    if(input.isTTY)throw new Error('private_pipe_required');
    const chunks=[];let size=0;
    for await(const chunk of input){const bytes=Buffer.from(chunk);size+=bytes.length;
        if(size>KEY_INPUT_LIMIT){input.destroy();throw new Error('invalid_key_input');}chunks.push(bytes);}
    const key=Buffer.concat(chunks).toString('utf8');
    if(!validKeyInput(key))throw new Error('invalid_key_input');
    return key;
}
async function main(args){
    if(args.length===2&&['--check-key','--check-key-stdin'].includes(args[0])&&args[1]==='--free-project-confirmed'){
        let key=args[0]==='--check-key-stdin'?await readKeyPipe():await readSecret();
        try{const result=await checkKey({key});process.stdout.write(JSON.stringify(result,null,2)+'\n');if(result.state!=='authenticated')process.exitCode=1;}
        finally{key='';}return;
    }
    if(args.length!==3||!['--live','--live-stdin'].includes(args[0])||!Object.hasOwn(OPTIONS,args[1])||args[2]!=='--free-project-confirmed'){
        process.stdout.write('Provider only: node scripts/verification/free_api_probe.js --live conversation --free-project-confirmed\n');
        process.stdout.write('Read-only authentication only: --check-key --free-project-confirmed (never generates).\n');
        process.stdout.write('After an authenticated key check: Windows check_free_api_key.ps1 -FreeProjectConfirmed -Probe conversation-authenticated (one fixed conversation, no audio).\n');
        process.stdout.write('Other single probes: adventurer, builder, dealer; conversation-diagnostic after the first recorded HTTP 400; conversation-envelope after diagnostic HTTP 400, with read-only key preflight. No automatic retries, fallback, key storage or billing changes.\n');return;
    }
    // Refuse before dispatch, and before a TTY prompt, if already reserved or attempted.
    if(fs.existsSync(path.join(ROOT,args[1]+'.json')))throw new Error('probe_already_recorded');
    diagnosticPredecessor(args[1],ROOT);
    let key=args[0]==='--live-stdin'?await readKeyPipe():await readSecret();
    try{const result=await probe({kind:args[1],key});process.stdout.write(JSON.stringify(result,null,2)+'\n');
        if(result.state!=='completed')process.exitCode=1;
    }finally{key='';}
}
if(require.main===module)main(process.argv.slice(2)).catch(error=>{
    process.stderr.write(['invalid_key','invalid_key_input','invalid_input'].includes(error?.message)
        ?'Input rejected locally. No API request sent. Copy the full API key without quotes.\n'
        :'Probe stopped. No automatic retry. Review the local report or terminal requirements.\n');process.exitCode=1;
});
module.exports={requestBody,inspect,probe,readSecret,readKeyPipe,checkKey,errorSummary,OPTIONS,ENDPOINT,LIMIT,KEY_INPUT_LIMIT,
    validKeyInput,boundedJson,writeReport,diagnosticTrace,diagnosticPredecessor};
