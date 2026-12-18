'use strict';
const fs=require('node:fs'),path=require('node:path');
const MODELS=Object.freeze(['gemini-3.8-flash-tts','gemini-3.8-flash-lite-tts']),INTERVAL=6100;
const pacific=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Los_Angeles',year:'numeric',month:'2-digit',day:'2-digit'});
const day=now=>{const parts=Object.fromEntries(pacific.formatToParts(new Date(now)).map(x=>[x.type,x.value]));return ['year','month','day'].map(k=>parts[k]).join('-');};
function limitKind(error,model,privateTexts=[]){
    let message=typeof error?.message==='string'?error.message:'';
    for(const value of privateTexts)if(value)message=message.split(value).join(' ');
    // Only the known per-model daily-request template authorizes another model.
    // Billing, unknown 429s, per-minute and malformed responses never do.
    if(/billing|credit|balance|payment|spend|budget|cost|dollar|\$/i.test(message))return 'other';
    const match=/^Rate limit exceeded for model ([a-z0-9.-]+) \(limit: [1-9]\d* requests per day on Tier [1-9]\d*\)\.(?: Please retry in [\dhms ]+ or upgrade your tier at https:\/\/[^\s]+\.?)?\s*$/i.exec(message);
    return match&&match[1]===model?'daily':'other';
}
function wait(ms,signal){return new Promise((resolve,reject)=>{
    if(signal.aborted){reject(Error('cancelled'));return;}
    const abort=()=>{clearTimeout(timer);reject(Error('cancelled'));};
    const timer=setTimeout(()=>{signal.removeEventListener('abort',abort);resolve();},ms);
    signal.addEventListener('abort',abort,{once:true});
});}
function createRouting(directory,{now=Date.now,sleep=wait}={}){
    const file=path.join(directory,'native-voice-routing-v1.json');let broken=false;
    function load(){
        try{
            if(broken)return null;
            let value={version:1,day:day(now()),blocked:[],next:{}};
            if(fs.existsSync(file)){
                if(fs.statSync(file).size>2048)throw Error('size');value=JSON.parse(fs.readFileSync(file,'utf8'));
                if(!value||Object.keys(value).sort().join(',')!=='blocked,day,next,version'||value.version!==1||!/^\d{4}-\d{2}-\d{2}$/.test(value.day)||!Array.isArray(value.blocked)||new Set(value.blocked).size!==value.blocked.length||!value.blocked.every(m=>MODELS.includes(m))||!value.next||typeof value.next!=='object'||Array.isArray(value.next)||!Object.entries(value.next).every(([m,t])=>MODELS.includes(m)&&Number.isSafeInteger(t)&&t>=0))throw Error('invalid');
            }
            if(value.day!==day(now())){value.day=day(now());value.blocked=[];}
            return value;
        }catch(_){broken=true;return null;}
    }
    function save(value){try{if(broken)return false;fs.mkdirSync(directory,{recursive:true});fs.writeFileSync(file+'.tmp',JSON.stringify(value),{encoding:'utf8',flush:true});fs.renameSync(file+'.tmp',file);return true;}catch(_){broken=true;return false;}}
    return {
        choose(){const v=load();return v?{ok:true,model:MODELS.find(m=>!v.blocked.includes(m))||null}:{ok:false};},
        block(model){const v=load();if(!v)return false;if(!v.blocked.includes(model))v.blocked.push(model);return save(v);},
        async before(model,signal){
            const v=load();if(!v)return {ok:false,error:'save'};
            if(v.blocked.includes(model))return {ok:false,error:'limit',voiceRoute:'daily'};
            const delay=Math.max(0,(v.next[model]||0)-now());
            if(delay>INTERVAL)return {ok:false,error:'limit',voiceRoute:'rate'};
            if(delay)await sleep(delay,signal);
            if(signal.aborted)return {ok:false,error:'cancelled'};
            // Reserve before sending; cancellation and restart cannot cause a burst.
            v.next[model]=now()+INTERVAL;return save(v)?{ok:true}:{ok:false,error:'save'};
        },
        cool(model){const v=load();if(!v)return false;v.next[model]=Math.max(v.next[model]||0,now()+60000);return save(v);},
        sent(model){const v=load();if(!v)return false;v.next[model]=now()+INTERVAL;return save(v);}
    };
}
module.exports={MODELS,INTERVAL,day,limitKind,createRouting};
