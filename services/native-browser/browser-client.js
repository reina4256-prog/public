/* global GAME_I18N_CATALOGS */
(()=>{'use strict';
    const page=crypto.randomUUID();let csrf='';
    const locale=()=>{const value=navigator.language;return ['ja','en','zh-CN','ru','es-ES','pt-BR','de'].find(l=>l===value)||({es:'es-ES',pt:'pt-BR',zh:'zh-CN'}[value.split('-')[0]])||(['ja','en','ru','de'].includes(value.split('-')[0])?value.split('-')[0]:'en');};
    async function request(route,body){const r=await fetch(route,{method:body===undefined?'GET':'POST',credentials:'same-origin',redirect:'error',cache:'no-store',headers:body===undefined?{}:{'Content-Type':'application/json','X-Word-CSRF':csrf,'X-Word-Page':page},...(body===undefined?{}:{body:JSON.stringify(body)})});return r.json();}
    const accountPage=location.pathname==='/account';
    const ready=request('/api/session').then(async r=>{if(!r.ok){if(!accountPage)location.replace('/account');return false;}csrf=r.csrf;if(accountPage){location.replace('/');return true;}return (await request('/api/attach',{})).ok;}).catch(()=>false);
    window.accountSetup={async invoke(op,arg){if(op==='view'){const ok=await ready;return {ok,locale:locale(),steam:false};}
        if(!['login','register'].includes(op))return {ok:false,error:'input'};const r=await request('/api/'+op,arg);if(r.ok){csrf=r.csrf;location.replace('/');}return r;}};
    const names=['load','enter','leave','resumeReport','create','prepare','characters','selectCharacter','createCharacter','warmup','pulse','setLocale','voiceSetup','submit','referenceView','sharedCards','cancel','mentorStart','mentorIntro','mentorNext','practiceNext','storageRotate','sealedAction','sealedNext','mentorStop','voiceLoad','voiceSave','voiceGenerate','voiceCancel'];
    const api={};for(const method of names)api[method]=async(...args)=>{try{if(!await ready)return {ok:false,error:'account'};return await request('/api/game',{id:crypto.randomUUID(),method,args});}catch(_){return {ok:false,error:'connection'};}};
    api.accountSetup=async()=>!!await ready;api.phoneMic=async()=>({ok:false,error:'unconfigured'});
    api.weatherConfig=async()=>{try{if(!await ready)return {enabled:false};return await request('/api/weather-config');}catch(_){return {enabled:false};}};
    api.weatherLocation=async()=>({ok:!!await ready});
    api.weatherFetch=async point=>{try{if(!await ready)return {ok:false,error:'account'};return await request('/api/weather',point);}catch(_){return {ok:false,error:'connection'};}};
    window.nativeMemory=Object.freeze(api);
    // Resume the existing audio context in the user's actual gesture, before a
    // network response. No generation or replay is performed to unlock audio.
    document.addEventListener('pointerdown',()=>window.NativeVoiceUI?.prime(),{capture:true,passive:true});
    window.addEventListener('pagehide',()=>{if(!csrf||accountPage)return;
        void fetch('/api/game',{method:'POST',credentials:'same-origin',keepalive:true,headers:{'Content-Type':'application/json','X-Word-CSRF':csrf,'X-Word-Page':page},body:JSON.stringify({id:crypto.randomUUID(),method:'cancel',args:[]})}).catch(()=>{});
    });
})();
