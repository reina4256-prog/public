'use strict';
const fs=require('node:fs'),path=require('node:path');
const {app}=require('electron');
const {createAccounts}=require('./accounts'),{createServer}=require('./http'),{createRuntime}=require('./runtime'),{createProFactory}=require('./pro');
const {configuration}=require('./configuration'),{createGeminiFactory}=require('./gemini');
let server;
try{
    const config=configuration(process.env);
    // Capture main-only secrets before Electron renderers or generator children.
    for(const name of Object.keys(process.env))if(name.startsWith('BROWSER_')||name==='WORD_GEMINI_TTS_KEY')delete process.env[name];
    app.setPath('userData',path.join(config.directory,'browser-host-process'));app.disableHardwareAcceleration();
    if(!app.requestSingleInstanceLock())throw Error('busy');
    app.whenReady().then(()=>{
        const root=path.resolve(__dirname,'../..'),manifest=JSON.parse(fs.readFileSync(path.join(__dirname,'public-manifest.json'),'utf8'));
        const accounts=createAccounts(config),responderFactory=config.provider==='gemini-free-api'
            ?createGeminiFactory({...config,directory:path.join(config.directory,'free-api')})
            :createProFactory({...config,directory:path.join(config.directory,'owner-pro')});
        server=createServer({...config,accounts,assets:require('./assets').createAssets(root,manifest),runtimeFactory:a=>createRuntime({...a,key:config.key,responderFactory,voiceKey:config.voiceKey,peerFactory:require('../../scripts/experimental/native_shared_peer').createPeer})});
        server.on('error',()=>{console.error('[word-browser] Host could not start.');app.exit(1);});server.listen(config.port,'0.0.0.0',()=>console.log('[word-browser] Listening; public origin: '+config.origin));
    }).catch(()=>{console.error('[word-browser] Configuration, storage or runtime unavailable.');app.exit(1);});
    for(const signal of ['SIGINT','SIGTERM'])process.on(signal,()=>{server?.close();app.quit();});
}catch(_){console.error('[word-browser] Explicit private directory, owner accounts and protected host configuration required.');app.exit(1);}
