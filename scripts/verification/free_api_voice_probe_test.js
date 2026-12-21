'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),cp=require('node:child_process'),crypto=require('node:crypto');
const {run,selectedDesigns,audioResult,FILE,GAP}=require('./free_api_voice_probe');
const {requestBody,OPTIONS}=require('./free_api_probe');
const rules=require('../../experimental_word_llm_native_voice');
const base=fs.mkdtempSync(path.resolve('docs/.local-history/verification-runs/voice-probe-tests-'));
const key='SYNTHETIC.AUTH.credential+/==',privateId='voice_SYNTHETIC_PRIVATE';
function wav(extra=Buffer.alloc(2)){
    if(extra.length%2)extra=Buffer.concat([extra,Buffer.alloc(1)]);
    const b=Buffer.alloc(44+extra.length);b.write('RIFF');b.writeUInt32LE(b.length-8,4);b.write('WAVE',8);
    b.write('fmt ',12);b.writeUInt32LE(16,16);b.writeUInt16LE(1,20);b.writeUInt16LE(1,22);
    b.writeUInt32LE(24000,24);b.writeUInt32LE(48000,28);b.writeUInt16LE(2,32);b.writeUInt16LE(16,34);
    b.write('data',36);b.writeUInt32LE(extra.length,40);extra.copy(b,44);return b;
}
const audio=(bytes=wav(),status='completed')=>({status,steps:[{type:'model_output',content:[{type:'audio',mime_type:'audio/wav',data:bytes.toString('base64')}]}]});
function options(name){
    const authDirectory=path.join(base,name+'-auth');fs.mkdirSync(authDirectory);
    fs.writeFileSync(path.join(authDirectory,'key-check-00000000-0000-0000-0000-000000000000.json'),JSON.stringify({
        kind:'key-check',state:'authenticated',httpStatus:200,generationAttempts:0,freeProjectConfirmedByOperator:true}));
    let now=100000;const waits=[];
    return {key,freeProjectConfirmed:true,authDirectory,directory:path.join(base,name),waits,
        clock:()=>now,sleep:async ms=>{waits.push(ms);now+=ms;}};
}
function checkPrivate(o,r){
    const text=JSON.stringify(r)+fs.readFileSync(path.join(o.directory,FILE),'utf8');
    for(const v of [key,privateId,'PRIVATE_DESCRIPTION','PRIVATE_ACCOUNT'])assert.equal(text.includes(v),false);
}
test('three fixed NPC voices retain actual defaults, store false, no arbitrary input, exact WAVs and paced dispatch',async()=>{
    const o=options('cast');let calls=0;
    const r=await run({...o,playerInput:'DO_NOT_SEND',fetcher:async(url,args)=>{
        const subject=['adventurer','builder','dealer'][calls++];
        assert.equal(args.method,'POST');assert.equal(url,'https://generativelanguage.googleapis.com/v1beta/interactions');
        assert.equal(args.redirect,'error');assert.equal(args.headers['x-goog-api-key'],key);
        assert.deepEqual(JSON.parse(args.body),requestBody(subject));
        assert.equal(OPTIONS[subject].voice,rules.defaults[subject==='dealer'?'dealer':'mentor-'+subject]);
        const ledger=JSON.parse(fs.readFileSync(path.join(o.directory,FILE)));assert.equal(ledger.generationAttempts,calls);
        assert.equal(ledger.checks.at(-1).state,'dispatch_intent');return Response.json(audio());}});
    assert.equal(r.state,'completed');assert.equal(calls,3);assert.equal(r.generationAttempts,3);assert.deepEqual(o.waits,[GAP,GAP]);
    for(const s of ['adventurer','builder','dealer'])assert.deepEqual(fs.readFileSync(path.join(o.directory,s+'.wav')),wav());
    assert.equal(r.audioStored,true);checkPrivate(o,r);
    await assert.rejects(run({...o,fetcher:async()=>{calls++;return Response.json(audio());}}),/EEXIST/);assert.equal(calls,3);
});
test('selected custom voices use GET only and do not retain IDs, descriptions or returned preview audio',async()=>{
    const o=options('custom');let read=0,post=0;
    const r=await run({...o,designs:[{subject:'balloon',providerId:privateId}],fetcher:async(url,args)=>{
        if(args.method==='GET'){read++;assert.equal(url,'https://generativelanguage.googleapis.com/v1beta/voices/'+privateId);
            return Response.json({id:privateId,display_name:'PRIVATE_ACCOUNT',prompted:{input:'PRIVATE_DESCRIPTION'},sample_audio:{data:key}});}
        post++;return Response.json(audio());}});
    assert.equal(r.state,'completed');assert.equal(read,1);assert.equal(post,3);assert.equal(r.checks[0].state,'accessible');checkPrivate(o,r);
});
test('custom 404 is recorded without changing voices; independent built-in tests remain partial, never substitute or recreate',async()=>{
    const o=options('custom404');const methods=[];
    const r=await run({...o,designs:[{subject:'balloon',providerId:privateId}],fetcher:async(_url,args)=>{
        methods.push(args.method);return args.method==='GET'?Response.json({error:{status:'NOT_FOUND',message:key}},{status:404}):Response.json(audio());}});
    assert.equal(r.state,'partial');assert.deepEqual(methods,['GET','POST','POST','POST']);assert.equal(r.checks[0].httpStatus,404);checkPrivate(o,r);
});
test('permission or quota refusal stops the batch with zero automatic retries or fallback and safe errors',async()=>{
    for(const status of [403,429]){
        const o=options('refused'+status);let calls=0;
        const r=await run({...o,fetcher:async()=>{calls++;return Response.json({error:{status:'RESOURCE_EXHAUSTED',message:key}},{status});}});
        assert.equal(r.state,'stopped');assert.equal(r.generationAttempts,1);assert.equal(calls,1);assert.equal(r.audioStored,false);
        await assert.rejects(run({...o,fetcher:async()=>{calls++;}}),/EEXIST/);assert.equal(calls,1);checkPrivate(o,r);
    }
});
test('timeout after dispatch persists unknown, aborts only one call and never repeats the batch',async()=>{
    const o=options('timeout');let calls=0;
    const fetcher=async(_url,{signal})=>{calls++;return new Promise((_resolve,reject)=>signal.addEventListener('abort',()=>reject(Error(key)),{once:true}));};
    const r=await run({...o,timeout:10,fetcher});assert.equal(r.state,'stopped');assert.equal(r.checks[0].state,'unknown');
    assert.equal(r.checks[0].diagnostics.deadlineExpired,true);assert.equal(calls,1);assert.equal(r.audioStored,false);
    await assert.rejects(run({...o,fetcher}),/EEXIST/);assert.equal(calls,1);checkPrivate(o,r);
});
test('concurrent batches and a preexisting waveform fail closed without a second dispatch or overwriting evidence',async()=>{
    const o=options('concurrent');let calls=0;const fetcher=async()=>{calls++;return Response.json(audio());};
    const results=await Promise.allSettled([run({...o,fetcher}),run({...o,fetcher})]);
    assert.equal(results.filter(r=>r.status==='fulfilled').length,1);assert.equal(calls,3);
    const p=options('wav-exists');fs.mkdirSync(p.directory);fs.writeFileSync(path.join(p.directory,'adventurer.wav'),'ORIGINAL');
    const r=await run({...p,fetcher});assert.equal(r.state,'stopped');assert.equal(r.checks[0].state,'unknown');
    assert.equal(fs.readFileSync(path.join(p.directory,'adventurer.wav'),'utf8'),'ORIGINAL');
});
test('failed/pending resources, malformed WAV and key reflections cannot become samples',async()=>{
    const cases=[audio(wav(),'failed'),audio(wav(),'in_progress'),audio(Buffer.from('INVALID')),
        audio(wav(Buffer.from(key))),audio(wav(Buffer.from(key,'utf16le'))),audio(wav(Buffer.from(encodeURIComponent(key))))];
    for(const [i,value]of cases.entries()){
        assert.equal(audioResult(value,key),null);const o=options('invalid'+i);let calls=0;
        const r=await run({...o,fetcher:async()=>{calls++;return Response.json(value);}});
        assert.equal(r.state,'stopped');assert.equal(r.checks[0].state,'output_rejected');assert.equal(calls,1);
        assert.deepEqual(fs.readdirSync(o.directory),[FILE]);checkPrivate(o,r);
    }
});
test('a real child exiting after dispatch leaves durable intent and cannot regenerate on restart',async()=>{
    const o=options('process-loss'),entry=path.join(base,'crash-child.js');
    fs.writeFileSync(entry,`const {run}=require(${JSON.stringify(path.join(__dirname,'free_api_voice_probe.js'))});`+
        `run({key:${JSON.stringify(key)},freeProjectConfirmed:true,directory:${JSON.stringify(o.directory)},`+
        `authDirectory:${JSON.stringify(o.authDirectory)},fetcher:async()=>process.exit(17)});`);
    const child=cp.spawnSync(process.execPath,[entry],{encoding:'utf8',timeout:15000});assert.equal(child.status,17);
    const r=JSON.parse(fs.readFileSync(path.join(o.directory,FILE),'utf8'));assert.equal(r.generationAttempts,1);
    assert.equal(r.checks[0].state,'dispatch_intent');let calls=0;
    await assert.rejects(run({...o,fetcher:async()=>{calls++;return Response.json(audio());}}),/EEXIST/);
    assert.equal(calls,0);checkPrivate(o,r);
});
test('free confirmation, opaque key, authenticated predecessor and bounded plan are required before dispatch',async()=>{
    const o=options('guards');let calls=0;const fetcher=async()=>{calls++;return Response.json(audio());};
    await assert.rejects(run({...o,freeProjectConfirmed:false,fetcher}));
    await assert.rejects(run({...o,key:'"bad"',fetcher}));
    await assert.rejects(run({...o,designs:[{subject:'unknown',providerId:privateId}],fetcher}));
    await assert.rejects(run({...o,designs:Array(3).fill({subject:'balloon',providerId:privateId}),fetcher}));
    fs.unlinkSync(path.join(o.authDirectory,fs.readdirSync(o.authDirectory)[0]));
    await assert.rejects(run({...o,fetcher}),/authenticated_key_check_required/);assert.equal(calls,0);assert.equal(fs.existsSync(o.directory),false);
});
test('only selected voice registries are read, preserved byte-for-byte; missing design is not replaced',()=>{
    const directory=path.join(base,'registries');fs.mkdirSync(directory);const id='design:'+crypto.randomUUID();
    const pref=JSON.stringify({version:1,enabled:true,voices:{balloon:id}}),design=JSON.stringify({version:1,entries:[{
        id,cloudId:privateId,species:'balloon',locale:'ja',settings:rules.design.fresh(),createdAt:0}]});
    fs.writeFileSync(path.join(directory,'native-voice-preferences.json'),pref);fs.writeFileSync(path.join(directory,'native-voice-designs.json'),design);
    fs.writeFileSync(path.join(directory,'native-voice-credentials.json'),'DO_NOT_READ');
    assert.deepEqual(selectedDesigns(directory),[{subject:'balloon',providerId:privateId}]);
    assert.equal(fs.readFileSync(path.join(directory,'native-voice-preferences.json'),'utf8'),pref);
    assert.equal(fs.readFileSync(path.join(directory,'native-voice-designs.json'),'utf8'),design);
    fs.writeFileSync(path.join(directory,'native-voice-designs.json'),JSON.stringify({version:1,entries:[]}));
    assert.throws(()=>selectedDesigns(directory),/voice_registry_invalid/);
});
test('Windows hidden-input wrapper forwards only fixed voice mode and key through child stdin',
    {skip:process.platform!=='win32'},()=>{
        const dir=path.join(base,'windows');fs.mkdirSync(dir);const wrapper=path.join(dir,'check_free_api_key.ps1');
        fs.copyFileSync(path.join(__dirname,'check_free_api_key.ps1'),wrapper);
        fs.writeFileSync(path.join(dir,'free_api_voice_probe.js'),
            `const assert=require('node:assert/strict');(async()=>{let s='';for await(const b of process.stdin)s+=b;`+
            `assert.equal(s,${JSON.stringify(key)});assert.deepEqual(process.argv.slice(2),['--run-stdin','--free-project-confirmed']);`+
            `assert.equal(process.argv.join(' ').includes(s),false);console.log('SYNTHETIC_VOICE_PIPE_OK');})().catch(()=>process.exitCode=1);`);
        const r=cp.spawnSync('powershell.exe',['-NoProfile','-Command',
            `function global:Read-Host { param([string]$Prompt,[switch]$AsSecureString) ConvertTo-SecureString '${key}' -AsPlainText -Force }; & '${wrapper.replaceAll("'","''")}' -FreeProjectConfirmed -Probe cast-tts; exit $LASTEXITCODE`],{encoding:'utf8',timeout:15000});
        assert.equal(r.error,undefined);assert.equal(r.status,0);assert.equal(r.stdout.trim(),'SYNTHETIC_VOICE_PIPE_OK');
        assert.equal((r.stdout+r.stderr).includes(key),false);
});
