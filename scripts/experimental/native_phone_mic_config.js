'use strict';
const fs=require('node:fs'),path=require('node:path');
const ORIGIN='https://aipet-phone-mic-prototype.reina4256.workers.dev';
const FILE='native-phone-mic-key.bin';
const valid=value=>typeof value==='string'&&/^[a-f0-9]{64}$/.test(value);
function takeEnvironment(env){
    const supplied=Object.hasOwn(env,'WORD_PHONE_MIC_ORIGIN')||Object.hasOwn(env,'WORD_PHONE_MIC_PROVIDER_TOKEN');
    const value={origin:env.WORD_PHONE_MIC_ORIGIN,providerToken:env.WORD_PHONE_MIC_PROVIDER_TOKEN};
    delete env.WORD_PHONE_MIC_ORIGIN;delete env.WORD_PHONE_MIC_PROVIDER_TOKEN;
    return supplied?value:null;
}
function load(directory,safeStorage,supplied=null){
    const empty={origin:'',providerToken:''};
    if(supplied!==null)return supplied.origin===ORIGIN&&valid(supplied.providerToken)?{origin:ORIGIN,providerToken:supplied.providerToken}:empty;
    try{
        const file=path.join(directory,FILE);
        if(!safeStorage.isEncryptionAvailable()||fs.statSync(file).size>4096)return empty;
        const key=safeStorage.decryptString(fs.readFileSync(file));
        return valid(key)?{origin:ORIGIN,providerToken:key}:empty;
    }catch(_){return empty;}
}
function save(directory,safeStorage,key){
    if(!valid(key))return {ok:false,error:'format'};
    try{
        if(!safeStorage.isEncryptionAvailable())return {ok:false,error:'encryption'};
        const encrypted=safeStorage.encryptString(key);
        if(!Buffer.isBuffer(encrypted)||!encrypted.length||encrypted.length>4096)return {ok:false,error:'encryption'};
        fs.mkdirSync(directory,{recursive:true});
        const file=path.join(directory,FILE);
        fs.writeFileSync(file+'.tmp',encrypted,{flush:true});fs.renameSync(file+'.tmp',file);
        return {ok:true};
    }catch(_){return {ok:false,error:'storage'};}
}
module.exports={ORIGIN,FILE,takeEnvironment,load,save};
