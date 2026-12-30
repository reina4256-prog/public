(function(){
    'use strict';
    const env=window.GameEnvironment,key='word-environment-automatic-v2',cacheKey=key+'-cache';
    function read(k){try{return JSON.parse(localStorage.getItem(k));}catch(_){return null;}}
    async function bounded(promise,ms){let timer;try{return await Promise.race([promise,new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('timeout')),ms);})]);}finally{clearTimeout(timer);}}
    const previous=read('word-environment-preferences-v1');
    let prefs=env.automaticSettings(read(key)||{effects:previous?.effects}),enabled=false,active=false,offered=false,storageFailed=false,section=null;
    const t=id=>window.GAME_I18N_CATALOGS?.[window.GameI18n.language]?.['environment.'+id]||window.EnvironmentLabels['environment.'+id];
    function write(k,value){try{localStorage.setItem(k,JSON.stringify(value));return true;}catch(_){storageFailed=true;return false;}}
    const weather=env.createAutomaticWeather({saved:read(cacheKey),onchange:value=>{write(cacheKey,value);update();},
        fetchWeather:async point=>{if(!active||document.hidden)throw Error('cancelled');const r=await bounded(window.nativeMemory?.weatherFetch?.(point),12000);if(!r?.ok)throw Error(r?.error||'unconfigured');return r.value;},
        locate:async({allowPrompt})=>{
            if(navigator.onLine===false)throw Error('connection');
            if(!navigator.geolocation)throw Error('location');
            const armed=await bounded(window.nativeMemory?.weatherLocation?.(),2000);if(!armed?.ok)throw Error('unconfigured');
            if(!allowPrompt){
                let permission;try{permission=await bounded(navigator.permissions?.query({name:'geolocation'}),2000);}catch(_){}
                if(permission?.state!=='granted')throw Error('denied');
            }
            if(!active||document.hidden)throw Error('cancelled');
            return new Promise((resolve,reject)=>{
                let settled=false;const finish=(fn,value)=>{if(settled)return;settled=true;clearTimeout(timer);fn(value);};
                const timer=setTimeout(()=>finish(reject,Error('timeout')),10000);
                navigator.geolocation.getCurrentPosition(p=>finish(resolve,[p.coords.latitude,p.coords.longitude]),e=>finish(reject,Error(e.code===1?'denied':e.code===3?'timeout':'location')),{enableHighAccuracy:false,timeout:8000,maximumAge:600000});
            });
        }});
    weather.configure(prefs.enabled&&enabled);
    function update(){
        if(!section?.isConnected)return;
        section.querySelector('h3').textContent=t('automaticTitle');section.querySelector('#environment-help').textContent=t('automaticHelp');
        section.querySelector('#environment-enable').textContent=t('automaticEnable');section.querySelector('#environment-disable').textContent=t('automaticDisable');
        section.querySelector('#environment-effects-label').textContent=t('effects');
        const select=section.querySelector('#environment-effects');select.value=prefs.effects;for(const option of select.options)option.textContent=t(option.value);
        const state=weather.snapshot(),value=prefs.enabled?weather.peek():null;
        const reason={denied:'automaticDenied',location:'automaticLocation'}[state.error]||state.error;
        const message=storageFailed?'storage':!prefs.enabled?'game':!enabled?'unconfigured':reason||'automaticOn';
        const status=section.querySelector('#environment-status'),text=[t(message),state.failures>=3?t('automaticPaused'):'',value?[t(value.kind),Math.round(value.temperature)+' °C',new Intl.DateTimeFormat(window.GameI18n.language,{hour:'2-digit',minute:'2-digit'}).format(value.at),t(value.stale?'stale':'observed')].join(' · '):''].filter(Boolean).join(' · ');
        if(status.textContent!==text)status.textContent=text;
    }
    function choose(on){prefs=env.automaticSettings({...prefs,consent:1,enabled:on});write(key,prefs);weather.configure(on&&enabled,true);update();void weather.tick();}
    function mount(parent){
        section=document.createElement('section');section.id='environment-preferences';section.setAttribute('data-i18n-skip','');
        const heading=document.createElement('h3'),help=document.createElement('p');help.id='environment-help';section.append(heading,help);
        for(const [id,on]of [['enable',true],['disable',false]]){const button=document.createElement('button');button.id='environment-'+id;button.type='button';button.className='quiz-btn';button.onclick=()=>choose(on);section.append(button);}
        const label=document.createElement('label'),text=document.createElement('span'),effects=document.createElement('select');text.id='environment-effects-label';effects.id='environment-effects';
        for(const v of ['full','light','off']){const option=document.createElement('option');option.value=v;effects.append(option);}label.append(text,effects);section.append(label);
        effects.onchange=()=>{prefs.effects=effects.value;write(key,prefs);update();};
        const status=document.createElement('p');status.id='environment-status';status.setAttribute('role','status');section.append(status);
        const attribution=document.createElement('p');attribution.textContent='Open-Meteo · CC BY 4.0 · https://open-meteo.com/ · https://creativecommons.org/licenses/by/4.0/';section.append(attribution);
        parent.querySelector('.game-settings-row').before(section);update();
    }
    function sync(){weather.setActive(active&&!document.hidden);write(cacheKey,weather.snapshot());if(active&&!document.hidden){if(!prefs.consent&&!offered){offered=true;window.GameSettings.open();prefs=env.automaticSettings({...prefs,consent:1,enabled:false});write(key,prefs);}void weather.tick();}update();}
    document.addEventListener('visibilitychange',sync);
    window.addEventListener('game-language-changed',update);
    bounded(window.nativeMemory?.weatherConfig?.(),8000).then(r=>{enabled=!!r?.enabled;weather.configure(prefs.enabled&&enabled);sync();}).catch(()=>{});
    let minute=-1;
    window.EnvironmentUI={mount,setActive(on){const changed=active!==!!on;active=!!on;if(changed)sync();},frame(game,time,reduced,locale){
        window.EnvironmentArt.configure(window.NativeCalendar.snapshot(Date.now(),game.calendarSettings,locale||'en').season,prefs.effects,reduced);
        if(Math.floor(time/60)!==minute){minute=Math.floor(time/60);sync();}return prefs.enabled?weather.peek():null;
    },get effects(){return prefs.effects;}};
})();
