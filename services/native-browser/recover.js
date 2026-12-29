'use strict';
// Run only with the browser host stopped: never races a second ledger owner.
// Explicit GET-only recovery, no content/IDs/credentials in terminal output.
async function recover(env=process.env){
    const path=require('node:path'),{configuration}=require('./configuration');
    const config=configuration(env);if(config.provider!=='gemini-free-api')throw Error('configuration');
    for(const name of Object.keys(env))if(name.startsWith('BROWSER_')||name==='WORD_GEMINI_TTS_KEY')delete env[name];
    const factory=require('./gemini').createGeminiFactory({...config,directory:path.join(config.directory,'free-api')});
    try{return await factory.recover();}finally{await factory.close();}
}
if(require.main===module)recover().then(r=>console.log(JSON.stringify(r))).catch(()=>{console.error('Recovery stopped; preserve the private ledger.');process.exitCode=1;});
module.exports={recover};
