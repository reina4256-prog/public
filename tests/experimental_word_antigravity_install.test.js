'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),crypto=require('node:crypto');
const {install,verify,release}=require('../scripts/experimental/antigravity_install');
test('CLI setup uses the official pinned artifact and verifies before replacing a local executable',async t=>{
    const directory=fs.mkdtempSync(path.join(os.tmpdir(),'word-agy-install-'));t.after(()=>fs.rmSync(directory,{recursive:true,force:true}));
    const file=path.join(directory,'bin','agy.exe'),bytes=Buffer.from('named harmless installer fixture'),sha512=crypto.createHash('sha512').update(bytes).digest('hex');
    assert.match(release.url,/^https:\/\/storage\.googleapis\.com\/antigravity-public\//);assert.match(release.sha512,/^[0-9a-f]{128}$/);
    let requests=0;const options={file,release:{url:release.url,sha512},platform:'win32',arch:'x64',fetch:async()=>{requests++;return {ok:true,body:[bytes]};}};
    assert.equal(await install(options),file);assert.equal(verify(file,sha512),true);await install(options);assert.equal(requests,1);
    await assert.rejects(install({...options,release:{url:release.url,sha512:'0'.repeat(128)}}),/checksum mismatch/);
    assert.equal(verify(file,sha512),true);assert.deepEqual(fs.readdirSync(path.dirname(file)),['agy.exe']);
    await assert.rejects(install({...options,platform:'linux'}),/Windows x64/);
});

test('Steam startup prepares a verified per-user runtime once without reading credentials or sending a conversation',async t=>{
    const {prepare,locations}=require('../scripts/experimental/native_ai_setup');
    const directory=fs.mkdtempSync(path.join(os.tmpdir(),'word-ai-startup-'));t.after(()=>fs.rmSync(directory,{recursive:true,force:true}));
    const files=locations(directory),secret='synthetic-secret-never-read';
    fs.mkdirSync(path.dirname(files.credential),{recursive:true});fs.writeFileSync(files.credential,secret);
    let downloads=0;
    const options={verify:file=>fs.readFileSync(file,'utf8')==='verified fixture',install:async({file})=>{downloads++;fs.mkdirSync(path.dirname(file),{recursive:true});fs.writeFileSync(file,'verified fixture');}};
    const first=await prepare(directory,options);assert.equal(first.ok,true);assert.equal(downloads,1);
    assert.equal(first.responderOptions.binary,files.binary);assert.equal(first.responderOptions.binarySha512,release.sha512);
    assert.equal((await prepare(directory,options)).ok,true);assert.equal(downloads,1);
    const report=fs.readFileSync(files.report,'utf8');assert.ok(!report.includes(secret));assert.ok(!report.includes(directory));assert.equal(JSON.parse(report).downloadAttempted,false);
    assert.equal(fs.readFileSync(files.credential,'utf8'),secret);
});

test('Steam readiness distinguishes missing login, corrupt runtime, offline setup and non-installing checks',async t=>{
    const {prepare,locations}=require('../scripts/experimental/native_ai_setup');
    const directory=fs.mkdtempSync(path.join(os.tmpdir(),'word-ai-unready-'));t.after(()=>fs.rmSync(directory,{recursive:true,force:true}));
    const files=locations(directory);let downloads=0;
    const options={verify:file=>fs.readFileSync(file,'utf8')==='valid',install:async({file})=>{downloads++;fs.mkdirSync(path.dirname(file),{recursive:true});fs.writeFileSync(file,'valid');}};
    assert.equal((await prepare(directory,{...options,installMissing:false})).status,'runtime_missing');assert.equal(downloads,0);
    assert.equal((await prepare(directory,options)).status,'login_required');assert.equal(downloads,1);
    fs.writeFileSync(files.binary,'corrupt');
    const failed=await prepare(directory,{...options,install:async()=>{downloads++;throw Error('offline synthetic secret');}});
    assert.equal(failed.ok,false);assert.equal(failed.status,'runtime_setup_failed');assert.equal(downloads,2);
    assert.ok(!fs.readFileSync(files.report,'utf8').includes('synthetic secret'));
    assert.equal((await prepare(directory,options)).status,'login_required');assert.equal(downloads,3);
    fs.mkdirSync(path.dirname(files.credential),{recursive:true});fs.writeFileSync(files.credential,'');
    assert.equal((await prepare(directory,options)).ok,false);
});

test('Steam runtime distribution excludes local diagnostics and arbitrary private files',()=>{
    const {runtimeFile}=require('../services/native-steam/build');
    for(const file of ['electron.exe','LICENSE','LICENSES.chromium.html','resources/default_app.asar','locales/ja.pak','locales/pt-BR.pak'])assert.equal(runtimeFile(file),true,file);
    for(const file of ['debug.log','credentials.json','resources/token.json','locales/private.json','../electron.exe','locales/../../secret.pak'])assert.equal(runtimeFile(file),false,file);
});
