'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),cp=require('node:child_process');
const {run,requestBody,publicSummary,FILE,MAX_READS}=require('./free_api_background_probe');
const base=fs.mkdtempSync(path.resolve('docs/.local-history/verification-runs/background-probe-tests-'));
const key='SYNTHETIC.AUTH.credential+/==',id='SYNTHETIC_PRIVATE_ID/with?punctuation';
function options(name){
    const authDirectory=path.join(base,name+'-auth');fs.mkdirSync(authDirectory);
    fs.writeFileSync(path.join(authDirectory,'key-check-00000000-0000-0000-0000-000000000000.json'),JSON.stringify({
        kind:'key-check',state:'authenticated',httpStatus:200,generationAttempts:0,freeProjectConfirmedByOperator:true}));
    return {action:'create',key,freeProjectConfirmed:true,storedSyntheticConsent:true,authDirectory,
        directory:path.join(base,name),maxReads:1};
}
const created=()=>Response.json({id,status:'in_progress'});
const completed=()=>Response.json({id,status:'completed',steps:[{type:'model_output',content:[{type:'text',text:'CONNECTION_OK'}]}]});
function privateRecord(o){return JSON.parse(fs.readFileSync(path.join(o.directory,FILE),'utf8'));}
function editRecord(o,fields){fs.writeFileSync(path.join(o.directory,FILE),JSON.stringify({...privateRecord(o),...fields}));}
function checkNoDisclosure(summary){for(const secret of [key,id,'CONNECTION_OK',requestBody().input])assert.equal(JSON.stringify(summary).includes(secret),false);}

test('background request is a new fixed synthetic experiment, with explicit storage and no tools or player input',()=>{
    const body=requestBody();assert.equal(body.model,'gemini-3.8-flash');assert.equal(body.background,true);
    assert.equal(body.store,true);assert.equal(body.stream,false);assert.equal(body.generation_config.max_output_tokens,256);
    assert.equal(body.previous_interaction_id,undefined);assert.equal(body.tools,undefined);assert.equal(body.input.includes('synthetic text only'),true);
    assert.equal(Object.hasOwn(publicSummary({providerId:id}),'providerId'),false);
});
test('both consent flags and a prior authenticated record are required before any provider dispatch',async()=>{
    const o=options('consent');let calls=0;const fetcher=async()=>{calls++;return created();};
    for(const field of ['freeProjectConfirmed','storedSyntheticConsent'])await assert.rejects(run({...o,[field]:false,fetcher}));
    fs.writeFileSync(path.join(o.authDirectory,'conversation-authenticated.json'),'OLD_UNKNOWN_EVIDENCE');
    fs.unlinkSync(path.join(o.authDirectory,'key-check-00000000-0000-0000-0000-000000000000.json'));
    await assert.rejects(run({...o,fetcher}),/authenticated_key_check_required/);assert.equal(calls,0);
    assert.equal(fs.existsSync(path.join(o.directory,FILE)),false);
    assert.equal(fs.readFileSync(path.join(o.authDirectory,'conversation-authenticated.json'),'utf8'),'OLD_UNKNOWN_EVIDENCE');
});
test('one POST flushes a private ID, then fixed-origin encoded GET validates completion without exposing output or secrets',async()=>{
    const o=options('complete');let post=0,get=0;
    const result=await run({...o,playerInput:'DO_NOT_SEND_THIS',fetcher:async(url,args)=>{
        assert.equal(args.redirect,'error');assert.equal(args.headers['x-goog-api-key'],key);
        if(args.method==='POST'){post++;assert.equal(url,'https://generativelanguage.googleapis.com/v1beta/interactions');
            assert.deepEqual(JSON.parse(args.body),requestBody());return created();}
        get++;assert.equal(privateRecord(o).providerId,id);assert.equal(privateRecord(o).readAttempts,1);
        assert.equal(url,'https://generativelanguage.googleapis.com/v1beta/interactions/'+encodeURIComponent(id));return completed();}});
    assert.equal(post,1);assert.equal(get,1);assert.equal(result.state,'completed');assert.equal(result.formatValid,true);checkNoDisclosure(result);
    const raw=fs.readFileSync(path.join(o.directory,FILE),'utf8');assert.equal(raw.includes(key),false);
    assert.equal(raw.includes(requestBody().input),false);assert.equal(raw.includes('CONNECTION_OK'),false);
    await assert.rejects(run({...o,fetcher:async()=>{throw new Error('must_not_dispatch');}}),/create_already_recorded/);
    const cached=await run({...o,action:'status',fetcher:async()=>{throw new Error('must_not_dispatch');}});
    assert.equal(cached.state,'completed');assert.equal(cached.readAttempts,1);checkNoDisclosure(cached);
});
test('create timeout or missing/unsafe ID stays non-retriable and status never creates again',async()=>{
    for(const [name,fetcher] of [['transport',async()=>{throw new Error(key);}],
        ['missing-id',async()=>Response.json({status:'in_progress'})],['key-as-id',async()=>Response.json({id:key,status:'in_progress'})]]){
        const o=options(name);let calls=0;const wrapped=async(...args)=>{calls++;return fetcher(...args);};
        const result=await run({...o,fetcher:wrapped});assert.equal(result.state,'unknown');assert.equal(result.createAttempts,1);
        await assert.rejects(run({...o,fetcher:wrapped}),/create_already_recorded/);
        const resumed=await run({...o,action:'status',fetcher:wrapped});assert.equal(resumed.state,'unknown');assert.equal(calls,1);
        checkNoDisclosure(result);assert.equal(fs.readFileSync(path.join(o.directory,FILE),'utf8').includes(key),false);
    }
});
test('known create HTTP refusal is terminal without GET, automatic retry or raw error persistence',async()=>{
    const o=options('create-rejected');let calls=0;
    const fetcher=async()=>{calls++;return Response.json({error:{status:'INVALID_ARGUMENT',message:key,details:[{reason:'API_KEY_INVALID'}]}},{status:400});};
    const result=await run({...o,fetcher});assert.equal(result.state,'create_rejected');assert.equal(result.createHttpStatus,400);
    assert.deepEqual(result.providerErrors[0].providerReasons,['API_KEY_INVALID']);checkNoDisclosure(result);
    await run({...o,action:'status',fetcher});assert.equal(calls,1);
});
test('after a failed GET the persisted ID survives, and a later invocation performs only GET',async()=>{
    const o=options('recover');let post=0,get=0;
    const first=await run({...o,fetcher:async(_url,{method})=>{
        if(method==='POST'){post++;return created();}get++;throw new Error(key,{cause:{code:'ECONNRESET'}});}});
    assert.equal(first.state,'provider_linked');assert.equal(first.problem,'read_unavailable');checkNoDisclosure(first);
    assert.equal(privateRecord(o).providerId,id);editRecord(o,{nextReadAt:0});
    const next=await run({...o,action:'status',fetcher:async(_url,{method})=>{assert.equal(method,'GET');get++;return completed();}});
    assert.equal(next.state,'completed');assert.equal(post,1);assert.equal(get,2);assert.equal(next.readAttempts,2);checkNoDisclosure(next);
});
test('a real child exits during GET, releasing its OS lock; restart loads the saved ID without POST',async()=>{
    const o=options('process-restart');
    // The key is synthetic; the child provider is completely mocked, never Google.
    const script=`const {run}=require(${JSON.stringify(path.join(__dirname,'free_api_background_probe.js'))});`+
        `run({...${JSON.stringify(o)},fetcher:async(_url,{method})=>{if(method==='GET')process.exit(17);return Response.json({id:${JSON.stringify(id)},status:'in_progress'});}})`+
        `.then(r=>console.log(JSON.stringify(r))).catch(()=>process.exitCode=1);`;
    const child=cp.spawnSync(process.execPath,['-e',script],{encoding:'utf8',timeout:10000});
    assert.equal(child.error,undefined);assert.equal(child.status,17);assert.equal(child.stdout,'');
    assert.equal(privateRecord(o).providerId,id);assert.equal(privateRecord(o).readAttempts,1);
    // Fast-forward only the synthetic fixture's pacing clock; its reserved read count remains intact.
    editRecord(o,{nextReadAt:0});
    let get=0;const result=await run({...o,action:'status',fetcher:async(_url,{method})=>{assert.equal(method,'GET');get++;return completed();}});
    assert.equal(get,1);assert.equal(result.state,'completed');assert.equal(result.readAttempts,2);checkNoDisclosure(result);
});
test('concurrent invocations cannot enter the same local operation and never dispatch a second create',async()=>{
    const o=options('concurrent');let post=0,unblock,entered;
    const started=new Promise(resolve=>entered=resolve);
    const first=run({...o,maxReads:0,fetcher:async()=>{post++;entered();return new Promise(resolve=>unblock=resolve);}});
    await started;await assert.rejects(run({...o,maxReads:0,fetcher:async()=>{post++;return created();}}),/probe_busy/);
    unblock(created());const result=await first;assert.equal(post,1);assert.equal(result.state,'provider_linked');
});
test('HTTP200 background failure, incomplete and requires_action are never success or fallback',async()=>{
    for(const state of ['failed','incomplete','requires_action','cancelled']){
        const o=options('terminal-'+state);let calls=0;
        const result=await run({...o,fetcher:async(_url,{method})=>{calls++;
            return method==='POST'?created():Response.json({id,status:state,errors:[{code:'RESOURCE_EXHAUSTED',message:key}]});}});
        assert.equal(result.lastGetHttpStatus,200);assert.equal(result.state,state);assert.equal(result.formatValid,undefined);
        assert.equal(result.providerErrors[0].providerStatus,'RESOURCE_EXHAUSTED');checkNoDisclosure(result);
        await run({...o,action:'status',fetcher:async()=>{calls++;return completed();}});assert.equal(calls,2);
    }
});
test('poll budget, durable interval, read limit and expiry preserve the create count',async()=>{
    const o=options('bounds');let calls=0;
    const fetcher=async(_url,{method})=>{calls++;return method==='POST'?created():Response.json({id,status:'in_progress'});};
    const first=await run({...o,fetcher});assert.equal(first.state,'provider_linked');assert.equal(calls,2);
    const paced=await run({...o,action:'status',fetcher,readBudget:1});assert.equal(calls,2);assert.equal(paced.readAttempts,1);
    editRecord(o,{readAttempts:MAX_READS,nextReadAt:0});const limited=await run({...o,action:'status',fetcher});
    assert.equal(limited.problem,'read_limit');assert.equal(calls,2);
    editRecord(o,{startedAt:new Date(Date.now()-86400001).toISOString()});
    const expired=await run({...o,action:'status',fetcher});assert.equal(expired.state,'expired');assert.equal(calls,2);
    await assert.rejects(run({...o,fetcher}),/create_already_recorded/);
});
test('GET quota errors and mismatched identities keep the private ID without creating or leaking anything',async()=>{
    for(const status of [429,404,200]){
        const o=options('read-error-'+status);let calls=0;
        const fetcher=async(_url,{method})=>{calls++;return method==='POST'?created():status===200?
            Response.json({id:'OTHER_TENANT_ID',status:'completed',steps:[{type:'model_output',content:[{type:'text',text:key}]}]}):
            Response.json({error:{status:'RESOURCE_EXHAUSTED',message:key}},{status});};
        const result=await run({...o,fetcher});assert.equal(result.state,status===404?'expired':'provider_linked');
        assert.equal(result.formatValid,undefined);assert.equal(calls,2);checkNoDisclosure(result);
        if(status===429){await run({...o,action:'status',readBudget:1,fetcher});assert.equal(calls,2);}
    }
});
test('Windows wrapper requires stored-text consent before input and passes both background modes through a private pipe',
    {skip:process.platform!=='win32'},()=>{
        const dir=path.join(base,'windows-wrapper');fs.mkdirSync(dir);
        const wrapper=path.join(dir,'check_free_api_key.ps1');fs.copyFileSync(path.join(__dirname,'check_free_api_key.ps1'),wrapper);
        fs.writeFileSync(path.join(dir,'free_api_background_probe.js'),
            `const assert=require('node:assert/strict');const {readKeyPipe}=require(${JSON.stringify(path.join(__dirname,'free_api_probe.js'))});`+
            `(async()=>{const key=await readKeyPipe();assert.equal(key,${JSON.stringify(key)});`+
            `assert.equal(process.argv[3],'--free-project-confirmed');assert.equal(process.argv[4],'--stored-synthetic-consent');`+
            `assert.ok(['--create-stdin','--status-stdin'].includes(process.argv[2]));console.log('SYNTHETIC_BACKGROUND_PIPE_OK');})().catch(()=>process.exitCode=1);`);
        const invoke=(mode,consent)=>cp.spawnSync('powershell.exe',['-NoProfile','-Command',
            `function global:Read-Host { param([string]$Prompt,[switch]$AsSecureString) ConvertTo-SecureString '${key}' -AsPlainText -Force }; & '${wrapper.replaceAll("'","''")}' -FreeProjectConfirmed -Probe ${mode} ${consent?'-StoredSyntheticConsent':''}; exit $LASTEXITCODE`],
            {encoding:'utf8',timeout:15000});
        const refused=invoke('background-create',false);assert.equal(refused.status,2);
        assert.equal((refused.stdout+refused.stderr).includes('SYNTHETIC_BACKGROUND_PIPE_OK'),false);
        for(const mode of ['background-create','background-status']){
            const result=invoke(mode,true);assert.equal(result.error,undefined);assert.equal(result.status,0);
            assert.equal(result.stdout.trim(),'SYNTHETIC_BACKGROUND_PIPE_OK');assert.equal((result.stdout+result.stderr).includes(key),false);
        }
});
