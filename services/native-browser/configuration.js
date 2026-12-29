'use strict';
const fs=require('node:fs'),path=require('node:path');
function configuration(env){
    const directory=env.BROWSER_DIRECTORY,origin=env.BROWSER_ORIGIN,binary=env.BROWSER_PRO_BINARY,binarySha512=env.BROWSER_PRO_SHA512;
    const provider=env.BROWSER_PROVIDER||'pro',apiKey=env.BROWSER_GEMINI_KEY||'',freeProjectConfirmed=env.BROWSER_GEMINI_FREE_PROJECT_CONFIRMED==='true';
    const key=Buffer.from(env.BROWSER_STORAGE_KEY||'','base64'),allowedEmails=(env.BROWSER_OWNER_EMAILS||'').split(',').filter(Boolean),port=Number(env.PORT||4189);
    if(!directory||!path.isAbsolute(directory)||!fs.statSync(directory).isDirectory()||key.length!==32||!origin||!allowedEmails.length||allowedEmails.length>2||!Number.isInteger(port)||port<1||port>65535
        ||!['pro','gemini-free-api'].includes(provider)||provider==='pro'&&(!binary||!binarySha512)||provider==='gemini-free-api'&&(!apiKey||!freeProjectConfirmed))throw Error('configuration');
    return {directory,origin,binary,binarySha512,key,allowedEmails,port,provider,apiKey,freeProjectConfirmed,weatherEvaluation:env.BROWSER_WEATHER_EVALUATION==='1',model:env.WORD_GEMINI_MODEL||'gemini-4-hydrogen-low',voiceKey:env.WORD_GEMINI_TTS_KEY||''};
}
module.exports={configuration};
