'use strict';
const fs=require('node:fs'),path=require('node:path');
// This file is separate from every world/save. Never persist passwords or ID tokens.
function createVault(directory,storage){
    const file=path.join(directory,'native-account-v1.bin');
    function available(){return storage?.isEncryptionAvailable()&&storage.getSelectedStorageBackend?.()!=='basic_text';}
    return {load(){if(!fs.existsSync(file))return null;try{if(!available()||fs.statSync(file).size>16384)throw Error();const v=JSON.parse(storage.decryptString(fs.readFileSync(file)));if(v.version!==1||typeof v.uid!=='string'||typeof v.refresh!=='string')throw Error();return v;}catch(_){throw Error('account');}},
        save(v){try{if(!available())throw Error();fs.mkdirSync(directory,{recursive:true});fs.writeFileSync(file+'.tmp',storage.encryptString(JSON.stringify({version:1,uid:v.uid,refresh:v.refresh})),{flush:true,mode:0o600});fs.renameSync(file+'.tmp',file);}catch(_){throw Error('save');}},
        clear(){try{if(fs.existsSync(file))fs.unlinkSync(file);}catch(_){throw Error('save');}}};
}
module.exports={createVault};
