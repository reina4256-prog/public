'use strict';
// Provider-only, explicitly consented synthetic experiment. Never a game adapter or distributable.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),net=require('node:net');
const {validKeyInput,readKeyPipe,boundedJson,writeReport,diagnosticTrace,diagnosticPredecessor,
    errorSummary,inspect,ENDPOINT}=require('./free_api_probe');
const ROOT=path.resolve(__dirname,'../../docs/.local-history/free-api-background');
const AUTH=path.resolve(__dirname,'../../docs/.local-history/free-api-probe');
const FILE='background-synthetic.json',MAX_READS=120,INTERVAL=20000,RETENTION=86400000;
const statuses=['in_progress','completed','failed','cancelled','incomplete','requires_action'];
const terminal=['completed','failed','cancelled','incomplete','requires_action','output_rejected','expired','create_rejected'];
function requestBody(){return {model:'gemini-3.8-flash',store:true,background:true,stream:false,
    input:'This is a new, independent stored-background connectivity experiment using synthetic text only. Reply with exactly CONNECTION_OK.',
    generation_config:{max_output_tokens:256}};}
const digest=bytes=>crypto.createHash('sha256').update(bytes).digest('hex');
function resource(value){return Array.isArray(value)?(value.length===1?value[0]:null):value;}
function safeId(id,key){return typeof id==='string'&&id.length>0&&id.length<=4096
    &&/^[\x21-\x7e]+$/.test(id)&&!id.includes(key)&&!id.includes(encodeURIComponent(key));}
function publicSummary(report){
    // providerId is private recovery data; never console output, game renderer or diagnostics.
    const fields=['version','kind','sourceSha256','startedAt','finishedAt','state','createAttempts','readAttempts',
        'createHttpStatus','lastGetHttpStatus','providerStatus','formatValid','textCharacters','problem','providerErrors','diagnostics'];
    return {...Object.fromEntries(fields.filter(k=>Object.hasOwn(report,k)).map(k=>[k,report[k]])),
        providerLinked:typeof report.providerId==='string',billingStateVerifiedByApi:false};
}
async function localLock(directory){
    // OS releases this lock on process exit/crash: no stale lock file or secret-bearing protocol.
    // A port collision fails closed; never select a different port to bypass an occupied lock.
    const identity=fs.realpathSync(directory),normalized=process.platform==='win32'?identity.toLowerCase():identity;
    const port=30000+parseInt(digest(normalized).slice(0,8),16)%10000;
    const server=net.createServer(socket=>socket.destroy());
    await new Promise((resolve,reject)=>{server.once('error',()=>reject(new Error('probe_busy')));
        server.listen({host:'127.0.0.1',port,exclusive:true},resolve);});
    return ()=>new Promise(resolve=>server.close(resolve));
}
function failureEntries(errors,key){return (Array.isArray(errors)?errors:[]).slice(0,10).map(e=>
    errorSummary({error:{code:e?.code,status:e?.status||e?.code,message:e?.message,details:e?.details}},key));}
function load(file,key){
    const r=JSON.parse(fs.readFileSync(file,'utf8'));
    if(r.version!==1||r.kind!=='background-synthetic'||r.storedSyntheticConsent!==true
        ||r.freeProjectConfirmedByOperator!==true||![0,1].includes(r.createAttempts)
        ||!Number.isInteger(r.readAttempts)||r.readAttempts<0||r.readAttempts>MAX_READS
        ||!Number.isFinite(Date.parse(r.startedAt))||!Number.isFinite(r.nextReadAt)
        ||(r.providerId!==undefined&&!safeId(r.providerId,key)))throw new Error('invalid_private_ledger');
    return r;
}
async function run({action,key,freeProjectConfirmed,storedSyntheticConsent,directory=ROOT,authDirectory=AUTH,
    fetcher=fetch,createTimeout=20000,readTimeout=15000,maxReads=3,readBudget=60000}){
    if(!['create','status'].includes(action)||!validKeyInput(key)||freeProjectConfirmed!==true
        ||storedSyntheticConsent!==true)throw new Error('explicit_synthetic_consent_required');
    fs.mkdirSync(directory,{recursive:true});
    const release=await localLock(directory);
    try{
        const file=path.join(directory,FILE);let report;
        if(action==='create'){
            if(fs.existsSync(file))throw new Error('create_already_recorded');
            const predecessorSha256=diagnosticPredecessor('conversation-authenticated',authDirectory);
            report={version:1,kind:'background-synthetic',sourceSha256:digest(fs.readFileSync(__filename)),
                startedAt:new Date().toISOString(),state:'reserved',createAttempts:0,readAttempts:0,nextReadAt:0,
                storedSyntheticConsent:true,freeProjectConfirmedByOperator:true,billingStateVerifiedByApi:false,
                predecessorSha256,requestBodySha256:digest(JSON.stringify(requestBody()))};
            const fd=fs.openSync(file,'wx',0o600);
            try{fs.writeFileSync(fd,JSON.stringify(report,null,2)+'\n');fs.fsyncSync(fd);}finally{fs.closeSync(fd);}
            const trace=diagnosticTrace(createTimeout),signal=AbortSignal.timeout(createTimeout);
            report.diagnostics=trace.data;report.state='creating';report.createAttempts=1;
            trace.phase('generation_headers');writeReport(file,report);
            try{
                const response=await fetcher(ENDPOINT,{method:'POST',redirect:'error',signal,
                    headers:{'Content-Type':'application/json','Api-Revision':'2026-05-20','x-goog-api-key':key},
                    body:JSON.stringify(requestBody())});
                report.createHttpStatus=response.status;trace.phase('generation_body');writeReport(file,report);
                if(!response.ok){
                    report.state='create_rejected';
                    try{report.providerErrors=[errorSummary(await boundedJson(response,16384),key)];}
                    catch(error){trace.failure(error,signal);}
                }else{
                    const r=resource(await boundedJson(response));
                    if(!safeId(r?.id,key)){report.state='unknown';report.problem='missing_or_unsafe_provider_id';}
                    else{
                        report.providerId=r.id;report.state='provider_linked';
                        // Flush the ID before any status GET, including when create already says completed.
                        writeReport(file,report);
                    }
                }
            }catch(error){trace.failure(error,signal);report.state='unknown';}
            finally{trace.finish(signal);report.finishedAt=new Date().toISOString();writeReport(file,report);}
        }else report=load(file,key);
        if(!report.providerId){
            if(['reserved','creating'].includes(report.state)){report.state='unknown';report.problem='create_interrupted';writeReport(file,report);}
            return publicSummary(report);
        }
        if(terminal.includes(report.state))return publicSummary(report);
        report.state='provider_linked';
        const deadline=Date.now()+readBudget;
        for(let count=0;count<maxReads;count++){
            if(Date.now()>=Date.parse(report.startedAt)+RETENTION){report.state='expired';break;}
            if(report.readAttempts>=MAX_READS){report.problem='read_limit';break;}
            const delay=Math.max(0,report.nextReadAt-Date.now());
            if(Date.now()+delay>=deadline)break;
            if(delay)await new Promise(resolve=>setTimeout(resolve,delay));
            const timeout=Math.min(readTimeout,deadline-Date.now());if(timeout<1)break;
            const trace=diagnosticTrace(timeout),signal=AbortSignal.timeout(timeout);
            report.diagnostics=trace.data;delete report.problem;delete report.providerErrors;
            report.readAttempts++;report.nextReadAt=Date.now()+INTERVAL;
            trace.phase('recovery_headers');writeReport(file,report);
            let keepReading=false;
            try{
                const response=await fetcher(ENDPOINT+'/'+encodeURIComponent(report.providerId),
                    {method:'GET',redirect:'error',signal,headers:{'x-goog-api-key':key,'Api-Revision':'2026-05-20'}});
                report.lastGetHttpStatus=response.status;trace.phase('recovery_body');writeReport(file,report);
                if(!response.ok){
                    report.problem='read_http_rejected';
                    if(response.status===404||response.status===410)report.state='expired';
                    report.nextReadAt=Date.now()+60000;
                    try{report.providerErrors=[errorSummary(await boundedJson(response,16384),key)];}
                    catch(error){trace.failure(error,signal);}
                }else{
                    const r=resource(await boundedJson(response));
                    if(r?.id!==report.providerId||!statuses.includes(r?.status))report.problem='read_identity_or_schema';
                    else{
                        report.providerStatus=r.status;
                        if(r.status==='in_progress'){report.state='provider_linked';keepReading=true;}
                        else if(r.status==='completed'){
                            trace.phase('output_validation');Object.assign(report,inspect('conversation',r));
                            report.state=report.formatValid?'completed':'output_rejected';
                        }else{report.state=r.status;report.providerErrors=failureEntries(r.errors,key);}
                    }
                }
            }catch(error){trace.failure(error,signal);report.problem='read_unavailable';}
            finally{trace.finish(signal);report.finishedAt=new Date().toISOString();writeReport(file,report);}
            if(!keepReading)break;
        }
        writeReport(file,report);return publicSummary(report);
    }finally{await release();}
}
async function main(args){
    if(args.length!==3||!['--create-stdin','--status-stdin'].includes(args[0])
        ||args[1]!=='--free-project-confirmed'||args[2]!=='--stored-synthetic-consent')throw new Error('explicit_synthetic_consent_required');
    let key=await readKeyPipe();
    try{const result=await run({action:args[0]==='--create-stdin'?'create':'status',key,
        freeProjectConfirmed:true,storedSyntheticConsent:true});
        process.stdout.write(JSON.stringify(result,null,2)+'\n');
        if(result.problem||!['completed','provider_linked'].includes(result.state))process.exitCode=1;
    }finally{key='';}
}
if(require.main===module)main(process.argv.slice(2)).catch(()=>{
    process.stderr.write('Stored synthetic check stopped. No create retry. Preserve the private ledger; never paste the key into chat.\n');process.exitCode=1;
});
module.exports={run,requestBody,publicSummary,FILE,MAX_READS};
