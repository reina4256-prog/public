'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const {probe,requestBody,inspect,readSecret,readKeyPipe,checkKey,errorSummary,ENDPOINT,LIMIT,KEY_INPUT_LIMIT}=require('./free_api_probe');
const ROOT=path.resolve(__dirname,'../../docs/.local-history/verification-runs');
fs.mkdirSync(ROOT,{recursive:true});
const base=fs.mkdtempSync(path.join(ROOT,'free-api-probe-tests-'));
const key='SYNTHETIC_SECRET_DO_NOT_LOG_123456789';
function folder(name){return path.join(base,name);}
function response(text='CONNECTION_OK'){return Response.json({steps:[{type:'model_output',content:[{type:'text',text}]}]});}
test('fixed endpoint, store false, no previous interaction, tools or player files',()=>{
    assert.equal(ENDPOINT,'https://generativelanguage.googleapis.com/v1beta/interactions');
    for(const kind of ['conversation','adventurer','builder','dealer']){
        const body=requestBody(kind);assert.equal(body.store,false);assert.equal(body.tools,undefined);assert.equal(body.previous_interaction_id,undefined);
    }
    assert.throws(()=>requestBody('__proto__'));
    assert.equal(requestBody('builder').generation_config.speech_config[0].voice,'Charon');
});
test('one dispatch, safe headers, completed report; key and returned text never stored',async()=>{
    const directory=folder('complete');let calls=0;
    const result=await probe({kind:'conversation',key,directory,fetcher:async(url,options)=>{
        calls++;assert.equal(url,ENDPOINT);assert.equal(options.redirect,'error');assert.equal(options.headers['x-goog-api-key'],key);
        return response();}});
    assert.equal(calls,1);assert.equal(result.state,'completed');
    const raw=fs.readFileSync(path.join(directory,'conversation.json'),'utf8');
    assert.equal(raw.includes(key),false);assert.equal(raw.includes('CONNECTION_OK'),false);
    assert.equal(result.billingStateVerifiedByApi,false);
    await assert.rejects(probe({kind:'conversation',key,directory,fetcher:async()=>{calls++;return response();}}));assert.equal(calls,1);
});
test('two concurrent invocations only dispatch once',async()=>{
    let calls=0;const options={kind:'conversation',key,directory:folder('concurrent'),fetcher:async()=>{calls++;return response();}};
    const results=await Promise.allSettled([probe(options),probe(options)]);
    assert.equal(calls,1);assert.equal(results.filter(r=>r.status==='fulfilled').length,1);
});
test('unreadable HTTP error does not fall back to logging raw text',async()=>{
    let reads=0;const result=await probe({kind:'adventurer',key,directory:folder('rejected'),fetcher:async()=>({status:429,ok:false,
        body:{cancel:async()=>{}},text:async()=>{reads++;return key;}})});
    assert.equal(reads,0);assert.equal(result.state,'http_rejected');assert.equal(result.httpStatus,429);assert.equal(JSON.stringify(result).includes(key),false);
});
test('transport failure is unknown, not retried, no exception text stored',async()=>{
    let calls=0;const directory=folder('unknown');
    const result=await probe({kind:'conversation',key,directory,fetcher:async()=>{calls++;throw new Error(key);}});
    assert.equal(result.state,'unknown');assert.equal(calls,1);assert.equal(JSON.stringify(result).includes(key),false);
    await assert.rejects(probe({kind:'conversation',key,directory,fetcher:async()=>{calls++;return response();}}));assert.equal(calls,1);
});
test('timeout aborts exactly one dispatched request and remains unknown',async()=>{
    let calls=0;const result=await probe({kind:'conversation',key,directory:folder('timeout'),timeout:10,
        fetcher:async(_url,{signal})=>{calls++;return new Promise((_resolve,reject)=>signal.addEventListener('abort',()=>reject(new Error(key)),{once:true}));}});
    assert.equal(calls,1);assert.equal(result.state,'unknown');
    assert.deepEqual(result.diagnostics.failure,{kind:'deadline',phase:'generation_headers'});
    assert.equal(result.diagnostics.deadlineExpired,true);
});
test('oversized or invalid output never becomes success or raw diagnostics',async()=>{
    const large=await probe({kind:'conversation',key,directory:folder('large'),fetcher:async()=>new Response(key,{headers:{'content-length':String(LIMIT+1)}})});
    assert.equal(large.state,'unknown');assert.equal(JSON.stringify(large).includes(key),false);
    const echo=await probe({kind:'conversation',key,directory:folder('echo'),fetcher:async()=>response(key)});
    assert.equal(echo.state,'output_rejected');assert.equal(JSON.stringify(echo).includes(key),false);
});
test('existing WAV format validated without saving or playing audio',()=>{
    const b=Buffer.alloc(46);b.write('RIFF');b.writeUInt32LE(38,4);b.write('WAVE',8);b.write('fmt ',12);b.writeUInt32LE(16,16);
    b.writeUInt16LE(1,20);b.writeUInt16LE(1,22);b.writeUInt32LE(24000,24);b.writeUInt32LE(48000,28);b.writeUInt16LE(2,32);b.writeUInt16LE(16,34);
    b.write('data',36);b.writeUInt32LE(2,40);
    assert.equal(inspect('adventurer',{steps:[{type:'model_output',content:[{type:'audio',data:b.toString('base64')}]}]}).formatValid,true);
    assert.equal(inspect('adventurer',{steps:[{type:'model_output',content:[{type:'audio',data:'AAAA'}]}]}).formatValid,false);
});
test('secret prompt refuses noninteractive input instead of echoing or consuming stdin',async()=>{
    await assert.rejects(readSecret({isTTY:false},{isTTY:true}),/interactive_terminal_required/);
});
test('HTTP rejection retains only allowlisted enums and message hints, including escaped key echoes',async()=>{
    const directory=folder('diagnostics');
    const encoded=JSON.stringify({error:{status:'INVALID_ARGUMENT',message:'API key invalid '+key+' private-account@example.invalid',
        details:[{reason:'API_KEY_INVALID',metadata:{secret:key}},{reason:key}]}}).split(key).join([...key].map(c=>'\\u'+c.charCodeAt(0).toString(16).padStart(4,'0')).join(''));
    const result=await probe({kind:'conversation',key,directory,fetcher:async()=>new Response(encoded,{status:400})});
    assert.equal(result.state,'http_rejected');assert.equal(result.providerStatus,'INVALID_ARGUMENT');
    assert.deepEqual(result.providerReasons,['API_KEY_INVALID']);assert.deepEqual(result.messageHints,['api_key']);
    const raw=fs.readFileSync(path.join(directory,'conversation.json'),'utf8');
    for(const secret of [key,'private-account@example.invalid','metadata','message\"'])assert.equal(raw.includes(secret),false);
    assert.deepEqual(errorSummary({error:{status:key,message:requestBody('conversation').input,details:[{reason:key}]}},key),
        {errorBodyState:'parsed',errorEnvelope:'object',messageHints:[]});
});
test('oversized, malformed or interrupted error body preserves the known HTTP rejection',async()=>{
    for(const [name,body,headers] of [['oversize',key,{'content-length':'20000'}],['malformed',key,{}]]){
        const result=await probe({kind:'conversation',key,directory:folder(name),fetcher:async()=>new Response(body,{status:400,headers})});
        assert.equal(result.state,'http_rejected');assert.equal(result.errorBodyState,'unavailable');assert.equal(JSON.stringify(result).includes(key),false);
    }
});
test('explicit diagnostic is separate, preserves the 400 report, and cannot follow unknown or success',async()=>{
    const directory=folder('explicit');let calls=0;
    await assert.rejects(probe({kind:'conversation-diagnostic',key,directory,fetcher:async()=>{calls++;return response();}}));
    assert.equal(calls,0);
    await probe({kind:'conversation',key,directory,fetcher:async()=>Response.json({error:{status:'INVALID_ARGUMENT'}},{status:400})});
    const file=path.join(directory,'conversation.json'),before=fs.readFileSync(file,'utf8');
    const result=await probe({kind:'conversation-diagnostic',key,directory,fetcher:async()=>{calls++;return response();}});
    assert.equal(result.state,'completed');assert.equal(calls,1);assert.equal(result.predecessorSha256.length,64);assert.equal(fs.readFileSync(file,'utf8'),before);
    await assert.rejects(probe({kind:'conversation-diagnostic',key,directory,fetcher:async()=>{calls++;return response();}}));assert.equal(calls,1);
    for(const state of ['unknown','dispatched','completed']){
        const dir=folder('blocked-'+state);fs.mkdirSync(dir,{recursive:true});
        fs.writeFileSync(path.join(dir,'conversation.json'),JSON.stringify({kind:'conversation',state,httpStatus:400,attempts:1}));
        await assert.rejects(probe({kind:'conversation-diagnostic',key,directory:dir,fetcher:async()=>{calls++;return response();}}));
    }
    assert.equal(calls,1);
});
test('Google singleton array error is decoded without retaining echoed data',()=>{
    const result=errorSummary([{error:{status:'INVALID_ARGUMENT',message:'API key not valid '+key,
        details:[{reason:'API_KEY_INVALID',metadata:{key}}]}}],key);
    assert.equal(result.errorEnvelope,'single_array');assert.equal(result.providerStatus,'INVALID_ARGUMENT');
    assert.deepEqual(result.providerReasons,['API_KEY_INVALID']);assert.deepEqual(result.messageHints,['api_key']);
    assert.equal(JSON.stringify(result).includes(key),false);
    assert.deepEqual(errorSummary([{error:{message:key}},{error:{message:key}}],key),
        {errorBodyState:'parsed',errorEnvelope:'other_array',messageHints:[]});
    assert.equal(inspect('conversation',[{steps:[{type:'model_output',content:[{type:'text',text:'CONNECTION_OK'}]}]}]).formatValid,true);
    assert.equal(errorSummary({error:{code:'parameter_unknown',message:key}},key).providerCode,'parameter_unknown');
    assert.equal(errorSummary([{error:{code:'failed_precondition',message:key}}],key).providerCode,'failed_precondition');
    assert.equal(errorSummary({error:{code:key,message:key}},key).providerCode,undefined);
});
function predecessor(directory){
    fs.mkdirSync(directory,{recursive:true});fs.writeFileSync(path.join(directory,'conversation-diagnostic.json'),
        JSON.stringify({kind:'conversation-diagnostic',state:'http_rejected',httpStatus:400,attempts:1}));
}
test('read-only key preflight rejects invalid key without any generation dispatch',async()=>{
    const directory=folder('preflight-reject');predecessor(directory);let calls=0;
    const result=await probe({kind:'conversation-envelope',key,directory,fetcher:async(url,options)=>{
        calls++;assert.equal(options.method,'GET');assert.equal(url,'https://generativelanguage.googleapis.com/v1beta/models/gemini-3.8-flash');
        return Response.json([{error:{status:'INVALID_ARGUMENT',message:'API key not valid '+key,details:[{reason:'API_KEY_INVALID'}]}}],{status:400});}});
    assert.equal(calls,1);assert.equal(result.attempts,0);assert.equal(result.state,'preflight_rejected');assert.equal(result.preflightHttpStatus,400);
    assert.deepEqual(result.providerReasons,['API_KEY_INVALID']);assert.equal(JSON.stringify(result).includes(key),false);
    await assert.rejects(probe({kind:'conversation-envelope',key,directory,fetcher:async()=>{calls++;return response();}}));assert.equal(calls,1);
});
test('successful read-only preflight permits exactly one generation and preserves predecessor',async()=>{
    const directory=folder('preflight-pass');predecessor(directory);let calls=0;
    const prior=fs.readFileSync(path.join(directory,'conversation-diagnostic.json'),'utf8');
    const result=await probe({kind:'conversation-envelope',key,directory,fetcher:async(_url,{method})=>{
        calls++;if(calls===1){assert.equal(method,'GET');return Response.json({name:'models/gemini-3.8-flash',private:key});}
        assert.equal(method,'POST');return response();}});
    assert.equal(result.state,'completed');assert.equal(result.preflightHttpStatus,200);assert.equal(result.attempts,1);assert.equal(calls,2);
    assert.equal(JSON.stringify(result).includes(key),false);assert.equal(fs.readFileSync(path.join(directory,'conversation-diagnostic.json'),'utf8'),prior);
});
function terminal(){
    const {EventEmitter}=require('node:events'),input=new EventEmitter(),writes=[];
    Object.assign(input,{isTTY:true,isRaw:false,setRawMode(value){this.isRaw=value;},setEncoding(){},resume(){},pause(){}});
    return {input,output:{isTTY:true,write(text){writes.push(text);}},writes};
}
test('hidden input preserves the key across split bracketed-paste markers and echoes nothing',async()=>{
    const t=terminal(),pending=readSecret(t.input,t.output);
    for(const chunk of ['\u001b[2','00~',key,'\u001b[','201~','\r'])t.input.emit('data',chunk);
    assert.equal(await pending,key);assert.equal(t.input.isRaw,false);assert.equal(t.writes.join('').includes(key),false);
});
test('hidden input never silently strips quotes/spaces and rejects unsupported escape controls',async()=>{
    const t=terminal(),pending=readSecret(t.input,t.output);t.input.emit('data','"'+key+'"\r');assert.equal(await pending,'"'+key+'"');
    const t2=terminal(),bad=readSecret(t2.input,t2.output);t2.input.emit('data','\u001b[A'+key+'\r');await assert.rejects(bad,/invalid_input/);
});
test('repeatable key check performs GET only, never changes generation reports or retains credentials',async()=>{
    const directory=folder('get-only');let calls=0;
    const options={key,directory,fetcher:async(url,{method,headers})=>{
        calls++;assert.equal(method,'GET');assert.equal(url.includes('/models/gemini-3.8-flash'),true);assert.equal(headers['x-goog-api-key'],key);
        return Response.json({error:{status:'INVALID_ARGUMENT',details:[{reason:'API_KEY_INVALID'}],message:key}},{status:400});}};
    const first=await checkKey(options),second=await checkKey(options);
    assert.equal(calls,2);assert.equal(first.generationAttempts,0);assert.equal(first.state,'rejected');
    assert.notEqual(first.reportFile,second.reportFile);assert.equal(Object.hasOwn(first,'standardKeyShape'),false);
    for(const file of fs.readdirSync(directory))assert.equal(fs.readFileSync(path.join(directory,file),'utf8').includes(key),false);
    await assert.rejects(checkKey({...options,key:'"'+key+'"'}));assert.equal(calls,2);
    const ok=await checkKey({...options,fetcher:async(_url,{method})=>{assert.equal(method,'GET');return Response.json({private:key});}});
    assert.equal(ok.state,'authenticated');assert.equal(ok.generationAttempts,0);assert.equal(JSON.stringify(ok).includes(key),false);
});
test('private stdin pipe preserves exact split input and refuses terminal, excess size or altered formats',async()=>{
    const {Readable}=require('node:stream');
    assert.equal(await readKeyPipe(Readable.from([key.slice(0,7),key.slice(7)])),key);
    for(const text of ['', '"'+key+'"',key+'\r\n',' '+key,'x'.repeat(KEY_INPUT_LIMIT+1)])await assert.rejects(readKeyPipe(Readable.from([text])),/invalid_key_input/);
    await assert.rejects(readKeyPipe({isTTY:true}),/private_pipe_required/);
});
test('Windows secure-input wrapper passes synthetic input through stdin without echo or network',
    {skip:process.platform!=='win32'},()=>{
        const {spawnSync}=require('node:child_process'),secret='SYNTHETIC invalid';
        const script=path.join(__dirname,'check_free_api_key.ps1').replaceAll("'","''");
        const command="function global:Read-Host { param([string]$Prompt,[switch]$AsSecureString) ConvertTo-SecureString '"+secret+"' -AsPlainText -Force }; & '"+script+"' -FreeProjectConfirmed";
        const result=spawnSync('powershell.exe',['-NoProfile','-Command',command],{encoding:'utf8',timeout:25000});
        assert.equal(result.error,undefined);assert.equal(result.status,1);
        const output=result.stdout+result.stderr;
        assert.equal(output.includes(secret),false);assert.equal(output.includes('Input rejected locally. No API request sent.'),true);
});
test('opaque credential punctuation and values over 512 bytes reach only the injected provider unchanged',async()=>{
    const {Readable}=require('node:stream');
    for(const [index,opaque] of ['SYNTHETIC.AUTH.part+/==', 'SYNTHETIC.'+'x'.repeat(1024)].entries()){
        assert.equal(await readKeyPipe(Readable.from([opaque.slice(0,3),opaque.slice(3)])),opaque);
        const t=terminal(),pending=readSecret(t.input,t.output);t.input.emit('data',opaque+'\r');assert.equal(await pending,opaque);
        let calls=0;
        const auth=await checkKey({key:opaque,directory:folder('opaque-get-'+index),fetcher:async(_url,{method,headers})=>{
            calls++;assert.equal(method,'GET');assert.equal(headers['x-goog-api-key'],opaque);return Response.json({});}});
        assert.equal(calls,1);assert.equal(auth.state,'authenticated');assert.equal(auth.generationAttempts,0);
        const generation=await probe({kind:'conversation',key:opaque,directory:folder('opaque-post-'+index),fetcher:async(_url,{headers})=>{
            assert.equal(headers['x-goog-api-key'],opaque);return response();}});
        assert.equal(generation.state,'completed');assert.equal(JSON.stringify(auth).includes(opaque),false);
    }
    let calls=0;const directory=folder('invalid-opaque');
    for(const value of ['',key+'\n',key+'\0',key+'\u007f',key+'\uFEFF',"'"+key+"'",'x'.repeat(KEY_INPUT_LIMIT+1)]){
        await assert.rejects(checkKey({key:value,directory,fetcher:async()=>{calls++;return Response.json({});}}),/invalid_key_input/);
    }
    assert.equal(calls,0);assert.equal(fs.existsSync(directory),false);
});
test('Windows secure wrapper preserves opaque credentials and explicit mode through its real child and GET-only mock',
    {skip:process.platform!=='win32'},()=>{
        const {spawnSync}=require('node:child_process');
        const directory=folder('wrapper-positive');fs.mkdirSync(directory);
        const wrapper=path.join(directory,'check_free_api_key.ps1');fs.copyFileSync(path.join(__dirname,'check_free_api_key.ps1'),wrapper);
        const opaque='SYNTHETIC.AUTH.part+/=='+ 'x'.repeat(1024);
        const modulePath=path.join(__dirname,'free_api_probe.js');
        fs.writeFileSync(path.join(directory,'free_api_probe.js'),
            `const assert=require('node:assert/strict');const {readKeyPipe,checkKey}=require(${JSON.stringify(modulePath)});`+
            `(async()=>{assert.deepEqual(process.argv.slice(2),process.argv[2]==='--check-key-stdin'?['--check-key-stdin','--free-project-confirmed']:['--live-stdin','conversation-authenticated','--free-project-confirmed']);const key=await readKeyPipe();assert.equal(key,${JSON.stringify(opaque)});let calls=0;`+
            `const report=await checkKey({key,directory:${JSON.stringify(path.join(directory,'reports'))},fetcher:async(url,options)=>{calls++;`+
            `assert.equal(options.method,'GET');assert.equal(options.headers['x-goog-api-key'],key);return Response.json({});}});`+
            `assert.equal(calls,1);assert.equal(report.state,'authenticated');assert.equal(report.generationAttempts,0);console.log('SYNTHETIC_PIPE_OK');})().catch(()=>{console.error('SYNTHETIC_PIPE_FAILED');process.exitCode=1;});`);
        const command="function global:Read-Host { param([string]$Prompt,[switch]$AsSecureString) ConvertTo-SecureString '"+opaque+"' -AsPlainText -Force }; & '"+wrapper.replaceAll("'","''")+"' -FreeProjectConfirmed";
        for(const mode of ['check-key','conversation-authenticated']){
        const result=spawnSync('powershell.exe',['-NoProfile','-Command',command+' -Probe '+mode],{encoding:'utf8',timeout:25000});
        assert.equal(result.error,undefined);assert.equal(result.status,0);
        assert.equal(result.stdout.trim(),'SYNTHETIC_PIPE_OK');assert.equal((result.stdout+result.stderr).includes(opaque),false);
        }
        for(const file of fs.readdirSync(path.join(directory,'reports')))assert.equal(fs.readFileSync(path.join(directory,'reports',file),'utf8').includes(opaque),false);
});
function authenticatedPredecessor(directory){
    fs.mkdirSync(directory,{recursive:true});const file=path.join(directory,'key-check-00000000-0000-0000-0000-000000000000.json');
    fs.writeFileSync(file,JSON.stringify({kind:'key-check',state:'authenticated',httpStatus:200,generationAttempts:0,
        freeProjectConfirmedByOperator:true,finishedAt:'2026-12-21T00:00:00Z'}));return file;
}
test('real loopback fetch distinguishes header wait and body wait deadlines without any external request',async()=>{
    const http=require('node:http');
    for(const phase of ['generation_headers','generation_body']){
        let received=0,calls=0;
        const server=http.createServer((_req,res)=>{received++;if(phase==='generation_body'){
            res.writeHead(200,{'Content-Type':'application/json'});res.flushHeaders();res.write('{"steps":');}});
        await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
        try{
            const directory=folder('loopback-'+phase);
            const options={kind:'conversation',key,directory,timeout:500,
                fetcher:async(_url,{signal})=>{calls++;return fetch('http://127.0.0.1:'+server.address().port,{signal});}};
            const result=await probe(options);
            assert.equal(received,1);assert.equal(calls,1);assert.equal(result.state,'unknown');assert.equal(result.attempts,1);
            assert.deepEqual(result.diagnostics.failure,{kind:'deadline',phase});
            assert.equal(result.diagnostics.timeoutMs,500);assert.equal(result.diagnostics.deadlineExpired,true);
            assert.equal(Number.isFinite(result.diagnostics.elapsedMs),true);
            assert.equal(Object.hasOwn(result,'httpStatus'),phase==='generation_body');
            await assert.rejects(probe(options));assert.equal(calls,1);
            assert.equal(fs.readFileSync(path.join(directory,'conversation.json'),'utf8').includes(key),false);
        }finally{server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}
    }
});
test('diagnostics keep only fixed network codes and never exception messages, URLs, stacks or arbitrary causes',async()=>{
    for(const [index,code] of ['ENOTFOUND','ECONNRESET',key].entries()){
        const directory=folder('safe-exception-'+index);
        const error=new Error('https://private.invalid/'+key,{cause:{code,message:key,headers:{authorization:key}}});
        error.stack=key;
        const result=await probe({kind:'conversation',key,directory,fetcher:async()=>{throw error;}});
        assert.deepEqual(result.diagnostics.failure,code===key?{kind:'other',phase:'generation_headers'}:
            {kind:'transport',phase:'generation_headers',networkCode:code});
        assert.equal(result.diagnostics.deadlineExpired,false);
        const text=fs.readFileSync(path.join(directory,'conversation.json'),'utf8');
        for(const value of [key,'private.invalid','authorization','stack'])assert.equal(text.includes(value),false);
    }
    const result=await checkKey({key,directory:folder('safe-auth-exception'),fetcher:async()=>{
        const error=new Error(key);error.cause={code:'UND_ERR_CONNECT_TIMEOUT'};throw error;}});
    assert.equal(result.state,'unknown');assert.equal(result.generationAttempts,0);
    assert.deepEqual(result.diagnostics.failure,{kind:'transport',phase:'authentication_headers',networkCode:'UND_ERR_CONNECT_TIMEOUT'});
});
test('expired authentication deadline cannot start a generation after response cancellation finishes',async()=>{
    const directory=folder('deadline-before-generation');predecessor(directory);let calls=0;
    const result=await probe({kind:'conversation-envelope',key,directory,timeout:10,fetcher:async(_url,{signal})=>{
        calls++;return {ok:true,status:200,body:{cancel:()=>new Promise(resolve=>signal.addEventListener('abort',resolve,{once:true}))}};}});
    assert.equal(calls,1);assert.equal(result.attempts,0);assert.equal(result.state,'not_dispatched');
    assert.deepEqual(result.diagnostics.failure,{kind:'deadline',phase:'authentication_body'});
});
test('body decoding and size diagnostics preserve known HTTP rejection and successful output validation',async()=>{
    const bad=await probe({kind:'conversation',key,directory:folder('json-diagnostic'),fetcher:async()=>new Response(key)});
    assert.equal(bad.state,'unknown');assert.equal(bad.httpStatus,200);
    assert.deepEqual(bad.diagnostics.failure,{kind:'invalid_json',phase:'generation_body'});
    const large=await probe({kind:'conversation',key,directory:folder('size-diagnostic'),fetcher:async()=>
        new Response(key,{status:400,headers:{'content-length':'20000'}})});
    assert.equal(large.state,'http_rejected');assert.equal(large.httpStatus,400);
    assert.deepEqual(large.diagnostics.failure,{kind:'response_size',phase:'generation_body'});
    const success=await probe({kind:'conversation',key,directory:folder('success-diagnostic'),fetcher:async()=>response()});
    assert.equal(success.state,'completed');assert.equal(success.diagnostics.phase,'output_validation');
    assert.equal(success.diagnostics.failure,undefined);assert.equal(success.diagnostics.deadlineExpired,false);
});
test('post-authentication conversation preserves previous evidence and permits only one explicit generation',async()=>{
    const directory=folder('after-auth');const file=authenticatedPredecessor(directory),prior=fs.readFileSync(file);
    const originals=['conversation','conversation-diagnostic','conversation-envelope'];for(const name of originals)fs.writeFileSync(path.join(directory,name+'.json'),'ORIGINAL_'+name);
    let calls=0;const options={kind:'conversation-authenticated',key,directory,fetcher:async(_url,{method})=>{
        calls++;if(calls===1){assert.equal(method,'GET');return Response.json({});}assert.equal(calls,2);assert.equal(method,'POST');return response();}};
    const result=await probe(options);assert.equal(calls,2);assert.equal(result.state,'completed');assert.equal(result.attempts,1);
    assert.equal(result.predecessorSha256,require('node:crypto').createHash('sha256').update(prior).digest('hex'));
    await assert.rejects(probe(options));assert.equal(calls,2);assert.deepEqual(fs.readFileSync(file),prior);
    for(const name of originals)assert.equal(fs.readFileSync(path.join(directory,name+'.json'),'utf8'),'ORIGINAL_'+name);
});
test('post-authentication conversation requires successful evidence and stops without POST after a fresh GET rejection',async()=>{
    const directory=folder('after-auth-refused');fs.mkdirSync(directory);let calls=0;
    const options={kind:'conversation-authenticated',key,directory,fetcher:async()=>{calls++;return Response.json({error:{status:'UNAUTHENTICATED'}},{status:401});}};
    await assert.rejects(probe(options),/authenticated_key_check_required/);assert.equal(calls,0);
    const file=authenticatedPredecessor(directory);const changed=JSON.parse(fs.readFileSync(file));changed.state='rejected';fs.writeFileSync(file,JSON.stringify(changed));
    await assert.rejects(probe(options),/authenticated_key_check_required/);assert.equal(calls,0);
    fs.unlinkSync(file);authenticatedPredecessor(directory);
    const result=await probe(options);assert.equal(calls,1);assert.equal(result.state,'preflight_rejected');assert.equal(result.attempts,0);
    await assert.rejects(probe(options));assert.equal(calls,1);
});
