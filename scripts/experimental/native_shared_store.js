'use strict';
const fs=require('node:fs'),path=require('node:path');
const {MAX_BYTES}=require('./native_shared_cards');
// Same fsync/temp/backup boundary as native_store. A separate, versioned file
// cannot silently alter a historical game save or a character's private memory.
function createStore(file,valid){
    let blocked=false;
    function load(){try{
        if(!fs.existsSync(file)){if(fs.existsSync(file+'.backup'))throw Error('missing');return {ok:true,value:null};}
        if(fs.statSync(file).size>MAX_BYTES)throw Error('capacity');
        const value=JSON.parse(fs.readFileSync(file,'utf8'));if(!valid(value))throw Error('invalid');return {ok:true,value};
    }catch(_){blocked=true;return {ok:false,error:'save'};}}
    function save(value){if(blocked)return {ok:false,error:'save'};
        try{if(!valid(value))throw Error('invalid');const data=JSON.stringify(value);if(Buffer.byteLength(data)>MAX_BYTES)throw Error('capacity');
            fs.mkdirSync(path.dirname(file),{recursive:true});const fd=fs.openSync(file+'.tmp','w');
            try{fs.writeFileSync(fd,data,'utf8');fs.fsyncSync(fd);}finally{fs.closeSync(fd);}
            if(fs.existsSync(file))fs.copyFileSync(file,file+'.backup');fs.renameSync(file+'.tmp',file);return {ok:true};
        }catch(_){return {ok:false,error:'save'};}}
    return {file,load,save};
}
module.exports={createStore};
