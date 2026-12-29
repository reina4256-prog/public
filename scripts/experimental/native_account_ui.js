/* global accountSetup,GAME_I18N_CATALOGS */
(async()=>{'use strict';const $=id=>document.getElementById(id);let locale='ja',busy=false,steam=false;
    const t=key=>GAME_I18N_CATALOGS[locale]?.[key]||window.NativeSharedLabels[key];
    const v=await accountSetup.invoke('view');locale=v.locale==='ja'||GAME_I18N_CATALOGS[v.locale]?v.locale:'ja';steam=v.steam;
    document.documentElement.lang=locale;document.querySelector('h1').textContent=t('account.title');document.title=t('account.title');$('info').textContent=t('account.info');
    for(const [id,key] of [['email-label','shared.email'],['password-label','shared.password'],['register','account.register'],['login','shared.login'],['close','account.close']])$(id).textContent=t(key);
    document.querySelector('form').hidden=v.ok||steam;$('status').textContent=t(v.ok?'account.connected':steam?'account.steamFailed':'account.choose');
    $('close').onclick=()=>window.close();
    async function send(op){if(busy||!document.querySelector('form').reportValidity())return;busy=true;for(const b of document.querySelectorAll('button'))b.disabled=true;$('status').textContent=t('account.wait');
        try{const r=await accountSetup.invoke(op,{email:$('email').value,password:$('password').value});$('status').textContent=t(r.ok?'account.connected':r.error==='save'?'account.saveFailed':'account.failed');if(r.ok)document.querySelector('form').hidden=true;}catch(_){$('status').textContent=t('account.failed');}finally{$('password').value='';busy=false;for(const b of document.querySelectorAll('button'))b.disabled=false;}}
    document.querySelector('form').onsubmit=e=>{e.preventDefault();void send('register');};$('login').onclick=()=>send('login');
})().catch(()=>{document.querySelector('form').hidden=true;});
