'use strict';
const {createResponder}=require('../../scripts/experimental/gemini_reply');
// Official, unmodified CLI only. No OAuth extraction, API-key exchange, raw
// model endpoint, provider fallback or automatic credit overages.
function createProFactory({directory,binary,binarySha512,model,environment=process.env}){
    if(!model||!/^[a-z0-9][a-z0-9._-]{0,100}$/.test(model))throw Error('configuration');
    // Do not let the generator inherit storage encryption or administrator keys.
    const env={};for(const name of ['PATH','Path','SystemRoot','WINDIR','TEMP','TMP','TMPDIR','LANG','LC_ALL','SSL_CERT_FILE','NODE_EXTRA_CA_CERTS'])if(environment[name])env[name]=environment[name];
    let occupied=false;
    return protocol=>{
        const responder=createResponder(directory,{protocol,binary,binarySha512,model,env});
        return {prepare:()=>({ok:true}),async reply(packet){if(occupied)return {ok:false,error:'busy'};occupied=true;try{return await responder.reply(packet);}finally{occupied=false;}},cancel:()=>responder.cancel(),dispose:()=>responder.dispose()};
    };
}
module.exports={createProFactory};
