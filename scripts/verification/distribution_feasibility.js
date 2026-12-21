'use strict';
// Synthetic, local-only feasibility experiment. Not a game adapter or deployable relay.
// No API keys, player files, Cloudflare account, or real model/audio requests are used.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {createHash}=require('node:crypto');
const ROOT=path.resolve(__dirname,'../..');
const RUNTIME_VERSION='5.20261216.0';
const MAX_AUDIO=5760044,CHUNK=1024*1024;
const quota=Object.freeze({observed:'2026-12-21',source:'AI Studio free-project dashboard',
    conversation:{model:'gemini-3.8-flash',rpm:5,tpm:250000,rpd:20},
    speech:{model:'gemini-3.8-flash-tts',rpm:3,tpm:10000,rpd:10},
    fallback:{model:'gemini-3.8-flash-lite-tts',rpm:3,tpm:10000,rpd:10}});
function workload(testers,chatPerTester,threeLineVisitsPerTester){
    const calls=testers*(chatPerTester+3*threeLineVisitsPerTester);
    return {testers,chatPerTester,threeLineVisitsPerTester,conversationCalls:calls,speechCalls:calls,
        fitsConversation:calls<=quota.conversation.rpd,fitsPrimarySpeech:calls<=quota.speech.rpd,
        fitsConditionalTwoModelCeiling:calls<=quota.speech.rpd+quota.fallback.rpd};
}
// This intentionally has synthetic header identities, not production authentication.
// It demonstrates SQL partitioning/claim mechanics only. Do not expose this fixture.
async function fixtureFetch(request,env){
    if(new URL(request.url).hostname!=='distribution-probe.invalid')return new Response(null,{status:403});
    if(request.method!=='POST')return new Response(null,{status:405});
    const tenant=request.headers.get('x-synthetic-tenant');
    if(!['synthetic-a','synthetic-b'].includes(tenant))return new Response(null,{status:403});
    const p=await request.json();
    if(!/^probe-[a-z0-9-]{1,40}$/.test(p.id)||!['generate','status'].includes(p.mode)
        ||typeof p.payload!=='string'||p.payload.length>1000)return new Response(null,{status:400});
    const db=env.DB.withSession('first-primary');
    if(p.mode==='generate')await db.prepare('INSERT OR IGNORE INTO requests(tenant,id,payload,state) VALUES(?,?,?,?)')
        .bind(tenant,p.id,p.payload,'reserved').run();
    let row=await db.prepare('SELECT payload,state,result FROM requests WHERE tenant=? AND id=?').bind(tenant,p.id).first();
    if(!row)return Response.json({error:'not_found'},{status:404});
    if(row.payload!==p.payload)return Response.json({error:'conflict'},{status:409});
    if(p.mode==='status'||row.state!=='reserved')return Response.json({state:row.state==='dispatched'?'unknown':row.state,result:row.result});
    let claim;
    try{claim=await db.prepare("UPDATE requests SET state='dispatched' WHERE tenant=? AND id=? AND state='reserved' RETURNING id")
        .bind(tenant,p.id).first();}
    catch(_){return Response.json({error:'quota_or_storage'},{status:429});}
    if(!claim)return Response.json({state:'already_claimed'});
    // Persisted dispatch precedes the provider call. Any ambiguous result stays non-retriable.
    if(p.fault==='before-provider')return Response.json({error:'injected_stop'},{status:503});
    let result;
    try{
        const response=await fetch('https://provider-probe.invalid/generate',{method:'POST',body:JSON.stringify({tenant,id:p.id})});
        if(!response.ok)return Response.json({error:'provider'},{status:503});
        result=await response.text();
    }catch(_){return Response.json({error:'unknown'},{status:503});}
    if(p.fault==='after-provider')return Response.json({error:'injected_lost_result'},{status:503});
    await db.prepare("UPDATE requests SET state='completed',result=? WHERE tenant=? AND id=? AND state='dispatched'")
        .bind(result,tenant,p.id).run();
    return Response.json({state:'completed',result});
}
const schema=[
    'CREATE TABLE budget(id INTEGER PRIMARY KEY CHECK(id=1),used INTEGER NOT NULL CHECK(used BETWEEN 0 AND 4))',
    'INSERT INTO budget VALUES(1,0)',
    'CREATE TABLE requests(tenant TEXT NOT NULL,id TEXT NOT NULL,payload TEXT NOT NULL,state TEXT NOT NULL,result TEXT,PRIMARY KEY(tenant,id))',
    "CREATE TRIGGER claim_budget BEFORE UPDATE OF state ON requests WHEN OLD.state='reserved' AND NEW.state='dispatched' BEGIN UPDATE budget SET used=used+1 WHERE id=1; END",
    'CREATE TABLE audio_chunks(tenant TEXT NOT NULL,id TEXT NOT NULL,n INTEGER NOT NULL,body BLOB NOT NULL CHECK(length(body)<=1048576),PRIMARY KEY(tenant,id,n))',
    'CREATE TABLE audio_manifest(tenant TEXT NOT NULL,id TEXT NOT NULL,bytes INTEGER NOT NULL,digest TEXT NOT NULL,PRIMARY KEY(tenant,id))'
];
const digest=value=>createHash('sha256').update(value).digest('hex');
async function run(options={}){
    const runtime=path.resolve(options.runtime||path.join(ROOT,'docs/.local-history/distribution-runtime-20261221/node_modules/miniflare'));
    assert.equal(require(path.join(runtime,'package.json')).version,RUNTIME_VERSION,'Use the recorded runtime version');
    const {Miniflare,convertV4MiniflareOptions}=require(runtime);
    const logRoot=path.join(ROOT,'docs/.local-history/verification-runs');fs.mkdirSync(logRoot,{recursive:true});
    const directory=fs.mkdtempSync(path.join(logRoot,'distribution-feasibility-'));
    const report={version:1,started:new Date().toISOString(),status:'running',sourceSha256:digest(fs.readFileSync(__filename)),
        runtime:{miniflare:RUNTIME_VERSION,node:process.version,platform:process.platform},
        scope:'local Cloudflare workerd/D1; synthetic identities and provider; no deployment or real generation',
        realModelCalls:0,realTtsCalls:0,syntheticProviderCalls:0,quota,
        workloads:[workload(1,5,1),workload(2,5,1),workload(2,10,1)],checks:[],
        unverified:['production authentication','public Worker CPU time and enforced free limits','actual free API and Voices access',
            'existing custom voice continuity','game/renderer/save integration','clean Windows distribution']};
    let mf;const calls=[];
    const save=()=>fs.writeFileSync(path.join(directory,'summary.json'),JSON.stringify({...report,syntheticProviderCalls:calls.length},null,2));save();
    const start=async()=>{
        const next=new Miniflare(convertV4MiniflareOptions({host:'127.0.0.1',port:0,cf:false,telemetry:{enabled:false},modules:true,
            compatibilityDate:'2026-12-16',resourcePersistencePath:path.join(directory,'state'),
            script:'export default {fetch:'+fixtureFetch.toString()+'}',d1Databases:{DB:'synthetic-distribution-probe'},
            outboundService:async request=>{
                // Every worker outbound is intercepted here. Never delegate to native fetch.
                if(request.url!=='https://provider-probe.invalid/generate'||request.method!=='POST')throw Error('Unexpected outbound');
                const body=await request.json();calls.push(body);
                return new Response(JSON.stringify({reply:'Synthetic result for '+body.tenant,id:body.id}));
            }}));
        try{await next.ready;return next;}catch(error){await next.dispose();throw error;}
    };
    const check=async(name,body)=>{
        const began=performance.now();try{const detail=await body();report.checks.push({name,status:'passed',wallMs:performance.now()-began,...(detail||{})});}
        catch(error){report.checks.push({name,status:'failed',wallMs:performance.now()-began,error:error.message});throw error;}finally{save();}
    };
    const send=async(tenant,id,payload='synthetic',extra={})=>{
        const response=await mf.dispatchFetch('http://distribution-probe.invalid/',{method:'POST',headers:{'x-synthetic-tenant':tenant},
            body:JSON.stringify({id,payload,mode:'generate',...extra})});
        return {status:response.status,body:response.status===403?null:await response.json()};
    };
    try{
        mf=await start();let db=await mf.getD1Database('DB');
        await check('D1 schema and transactional claim budget',async()=>{for(const sql of schema)await db.prepare(sql).run();});
        await check('16 concurrent identical submissions dispatch once',async()=>{
            const result=await Promise.all(Array.from({length:16},()=>send('synthetic-a','probe-shared')));
            assert.ok(result.every(r=>r.status===200));assert.equal(calls.length,1);
        });
        await check('same request ID partitions results by synthetic tenant',async()=>{
            const b=await send('synthetic-b','probe-shared');assert.equal(b.status,200);
            assert.match(b.body.result,/synthetic-b/);assert.doesNotMatch(b.body.result,/synthetic-a/);
            const a=await send('synthetic-a','probe-shared','synthetic',{mode:'status'});assert.match(a.body.result,/synthetic-a/);
            assert.equal(calls.length,2);
        });
        await check('unknown tenant, other tenant lookup and changed payload do not generate',async()=>{
            assert.equal((await send('synthetic-c','probe-shared')).status,403);
            assert.equal((await send('synthetic-b','probe-not-owned','synthetic',{mode:'status'})).status,404);
            assert.equal((await send('synthetic-a','probe-shared','different')).status,409);assert.equal(calls.length,2);
        });
        await check('lost provider result and pre-provider stop remain non-retriable',async()=>{
            assert.equal((await send('synthetic-a','probe-lost','synthetic',{fault:'after-provider'})).status,503);
            assert.equal((await send('synthetic-a','probe-before','synthetic',{fault:'before-provider'})).status,503);
            assert.equal(calls.length,3);
            assert.equal((await send('synthetic-a','probe-lost')).body.state,'unknown');
            assert.equal((await send('synthetic-a','probe-before')).body.state,'unknown');assert.equal(calls.length,3);
        });
        await check('global budget includes ambiguous dispatches and rolls back refused claims',async()=>{
            const r=await send('synthetic-b','probe-over');assert.equal(r.status,429);assert.equal(calls.length,3);
            assert.equal((await db.prepare('SELECT used FROM budget WHERE id=1').first()).used,4);
            assert.equal((await db.prepare("SELECT state FROM requests WHERE tenant='synthetic-b' AND id='probe-over'").first()).state,'reserved');
        });
        const audio=Buffer.alloc(MAX_AUDIO);for(let i=0;i<audio.length;i++)audio[i]=i%251;
        const sha=digest(audio),chunks=[];for(let at=0;at<audio.length;at+=CHUNK)chunks.push(audio.subarray(at,at+CHUNK));
        await check('maximum existing audio bytes fit six bounded D1 chunks atomically',async()=>{
            const statements=chunks.map((c,n)=>db.prepare('INSERT INTO audio_chunks VALUES(?,?,?,?)').bind('synthetic-a','audio-max',n,c));
            statements.push(db.prepare('INSERT INTO audio_manifest VALUES(?,?,?,?)').bind('synthetic-a','audio-max',MAX_AUDIO,sha));
            await db.batch(statements);return {bytes:MAX_AUDIO,chunks:chunks.length,maxChunk:CHUNK,note:'synthetic bytes, not generated/playable audio'};
        });
        await check('partial chunk batch failure does not publish a manifest or partial chunks',async()=>{
            await assert.rejects(()=>db.batch([
                db.prepare('INSERT INTO audio_chunks VALUES(?,?,?,?)').bind('synthetic-a','audio-failed',0,chunks[0]),
                db.prepare('INSERT INTO audio_chunks VALUES(?,?,?,?)').bind('synthetic-a','audio-failed',1,Buffer.alloc(CHUNK+1)),
                db.prepare('INSERT INTO audio_manifest VALUES(?,?,?,?)').bind('synthetic-a','audio-failed',1,'synthetic')
            ]));
            assert.equal((await db.prepare("SELECT count(*) AS n FROM audio_chunks WHERE id='audio-failed'").first()).n,0);
            assert.equal((await db.prepare("SELECT count(*) AS n FROM audio_manifest WHERE id='audio-failed'").first()).n,0);
        });
        await check('runtime restart retains completed and unknown requests without a new dispatch',async()=>{
            await mf.dispose();mf=null;mf=await start();db=await mf.getD1Database('DB');
            assert.equal((await send('synthetic-a','probe-shared')).body.state,'completed');
            assert.equal((await send('synthetic-a','probe-lost')).body.state,'unknown');
            assert.equal((await send('synthetic-a','probe-before')).body.state,'unknown');assert.equal(calls.length,3);
        });
        await check('maximum audio survives restart byte-for-byte, with tenant partitioning',async()=>{
            const m=await db.prepare('SELECT bytes,digest FROM audio_manifest WHERE tenant=? AND id=?').bind('synthetic-a','audio-max').first();
            const rows=await db.prepare('SELECT body FROM audio_chunks WHERE tenant=? AND id=? ORDER BY n').bind('synthetic-a','audio-max').all();
            const restored=Buffer.concat(rows.results.map(r=>Buffer.from(r.body)));
            assert.equal(restored.length,m.bytes);assert.equal(digest(restored),m.digest);assert.equal(m.digest,sha);
            assert.equal((await db.prepare('SELECT count(*) AS n FROM audio_chunks WHERE tenant=?').bind('synthetic-b').first()).n,0);
        });
        await check('observed free quota is a shared bottleneck, not a per-player allocation',async()=>{
            assert.equal(report.workloads[0].fitsPrimarySpeech,true);assert.equal(report.workloads[1].fitsPrimarySpeech,false);
            assert.equal(report.workloads[2].fitsConversation,false);assert.equal(report.workloads[2].fitsConditionalTwoModelCeiling,false);
            return {minimumSingleModelSpeechSpacingMs:Math.floor(60000/quota.speech.rpm)+1,
                existingSpacingMs:6100,conditionalCombinedSpeechRpd:20,
                note:'RPD ceiling is conditional, not a fallback implementation/access guarantee; TPM and latency can reduce it'};
        });
        report.status='passed';
    }catch(error){report.status='failed';report.error=error.message;process.exitCode=1;}
    finally{try{await mf?.dispose();}catch(error){report.status='failed';report.teardownError=error.message;process.exitCode=1;}
        report.finished=new Date().toISOString();save();}
    return {status:report.status,directory,checks:report.checks.length,syntheticProviderCalls:calls.length,realModelCalls:0,realTtsCalls:0};
}
if(require.main===module)run().then(result=>console.log(JSON.stringify(result))).catch(()=>{console.error('Feasibility runtime could not start. No real provider request was made.');process.exitCode=1;});
module.exports={run,workload,quota};
