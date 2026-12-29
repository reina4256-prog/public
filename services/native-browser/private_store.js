'use strict';
// Server-only storage. No private path is part of the static asset namespace.
const fs=require('node:fs'),path=require('node:path');
const {randomBytes,createCipheriv,createDecipheriv}=require('node:crypto');
function createPrivateStore(file,key,{limit=1024*1024}={}){
    if(!Buffer.isBuffer(key)||key.length!==32)throw Error('configuration');
    let blocked=false;
    function load(){try{
        if(!fs.existsSync(file)){if(fs.existsSync(file+'.backup'))throw Error('missing');return null;}
        if(fs.statSync(file).size>limit*2)throw Error('capacity');
        const bytes=fs.readFileSync(file);if(bytes.length<29||bytes[0]!==1)throw Error('invalid');
        const decipher=createDecipheriv('aes-256-gcm',key,bytes.subarray(1,13));
        decipher.setAAD(Buffer.from(path.basename(file)));decipher.setAuthTag(bytes.subarray(13,29));
        const text=Buffer.concat([decipher.update(bytes.subarray(29)),decipher.final()]);
        if(text.length>limit)throw Error('capacity');return JSON.parse(text.toString('utf8'));
    }catch(_){blocked=true;throw Error('save');}}
    function save(value){if(blocked)throw Error('save');try{
        const raw=Buffer.from(JSON.stringify(value));if(raw.length>limit)throw Error('capacity');
        const iv=randomBytes(12),cipher=createCipheriv('aes-256-gcm',key,iv);cipher.setAAD(Buffer.from(path.basename(file)));
        const body=Buffer.concat([cipher.update(raw),cipher.final()]);
        const bytes=Buffer.concat([Buffer.from([1]),iv,cipher.getAuthTag(),body]);
        fs.mkdirSync(path.dirname(file),{recursive:true,mode:0o700});
        const fd=fs.openSync(file+'.tmp','w',0o600);
        try{fs.writeFileSync(fd,bytes);fs.fsyncSync(fd);}finally{fs.closeSync(fd);}
        if(fs.existsSync(file))fs.copyFileSync(file,file+'.backup');fs.renameSync(file+'.tmp',file);
    }catch(_){throw Error('save');}}
    return {load,save};
}
module.exports={createPrivateStore};
