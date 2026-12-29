(function(){
    'use strict';
    const env=window.GameEnvironment,key='word-environment-preferences-v1';
    let prefs;try{prefs=env.settings(JSON.parse(localStorage.getItem(key)));}catch(_){prefs=env.settings();}
    const t=id=>window.GAME_I18N_CATALOGS?.[window.GameI18n.language]?.['environment.'+id]||window.EnvironmentLabels['environment.'+id],$=id=>document.getElementById('environment-'+id);
    let enabled=false,message='',game=null,locale='en',currentSeason='';
    const weather=env.createWeather({fetchWeather:async point=>{const r=await window.nativeMemory?.weatherFetch?.(point);if(!r?.ok)throw Error(r?.error||'unconfigured');return r.value;},
        locate:async()=>{const armed=await window.nativeMemory?.weatherLocation?.();if(!armed?.ok)throw Error('denied');return new Promise((resolve,reject)=>{
            let settled=false;const timer=setTimeout(()=>{settled=true;reject(Error('timeout'));},10000);
            navigator.geolocation.getCurrentPosition(p=>{if(settled)return;clearTimeout(timer);resolve([p.coords.latitude,p.coords.longitude]);},e=>{if(settled)return;clearTimeout(timer);reject(Error(e.code===1?'denied':e.code===3?'timeout':'location'));},{enableHighAccuracy:false,timeout:8000,maximumAge:600000});});}});
    const panel=document.createElement('details');panel.id='environment-settings';
    panel.setAttribute('data-i18n-skip','');
    const summary=document.createElement('summary');summary.id='environment-title';panel.append(summary);
    const explanation=document.createElement('p');explanation.id='environment-help';panel.append(explanation);
    function select(id,values){const label=document.createElement('label'),text=document.createElement('span'),s=document.createElement('select');text.id='environment-'+id+'-label';s.id='environment-'+id;label.append(text,s);for(const value of values){const option=document.createElement('option');option.value=value;s.append(option);}panel.append(label);return s;}
    const mode=select('mode',['game','manual','gps']),region=select('region',Object.keys(env.regions)),effects=select('effects',['full','light','off']);
    const refresh=document.createElement('button');refresh.id='environment-refresh';refresh.type='button';panel.append(refresh);
    const status=document.createElement('p');status.id='environment-status';status.setAttribute('role','status');status.setAttribute('aria-live','polite');panel.append(status);
    const attribution=document.createElement('p');attribution.id='environment-attribution';panel.append(attribution);
    // Plain URLs remain readable in Native, which deliberately disallows new windows.
    for(const [text,href]of [['Open-Meteo','https://open-meteo.com/'],['CC BY 4.0','https://creativecommons.org/licenses/by/4.0/']]){const link=document.createElement('a');link.textContent=text;link.href=href;link.rel='noreferrer';link.target='_blank';attribution.append(link,document.createTextNode(' · '));}
    document.getElementById('terrarium').append(panel);
    mode.value=prefs.mode;region.value=prefs.region;effects.value=prefs.effects;
    function save(){prefs=env.settings({mode:mode.value,region:region.value,effects:effects.value});weather.cancel();message='';try{localStorage.setItem(key,JSON.stringify(prefs));}catch(_){message='storage';}update();}
    mode.onchange=save;region.onchange=save;effects.onchange=()=>{prefs.effects=effects.value;try{localStorage.setItem(key,JSON.stringify(prefs));}catch(_){message='storage';}update();};
    function update(){const shown=prefs.mode==='game'?null:weather.peek();summary.textContent=[t('title'),currentSeason?t(currentSeason):'',shown?t(shown.kind)+(shown.stale?' · '+t('stale'):''):''].filter(Boolean).join(' · ');explanation.textContent=t('help');for(const [id,s]of [['mode',mode],['region',region],['effects',effects]]){$(id+'-label').textContent=t(id);for(const o of s.options)o.textContent=t(o.value);}
        region.disabled=prefs.mode!=='manual';refresh.disabled=!enabled||prefs.mode==='game';refresh.textContent=t(prefs.mode==='gps'?'locate':'refresh');attribution.hidden=prefs.mode==='game';
        const value=prefs.mode!=='game'?weather.peek():null;status.textContent=message?t(message):!enabled&&prefs.mode!=='game'?t('unconfigured'):value?[t(value.kind),Math.round(value.temperature)+' °C',new Intl.DateTimeFormat(locale,{hour:'2-digit',minute:'2-digit'}).format(value.at),value.stale?t('stale'):t('observed')].join(' · '):t(prefs.mode==='game'?'game':'waiting');}
    refresh.onclick=async()=>{refresh.disabled=true;message='loading';update();refresh.disabled=true;const result=await weather.refresh(prefs.mode,prefs.region);message=result.ok?'':result.error;update();};
    window.nativeMemory?.weatherConfig?.().then(r=>{enabled=!!r?.enabled;update();}).catch(()=>{});
    update();let lastMinute=-1;
    window.EnvironmentUI={frame(g,time,r,lang){game=g;locale=lang||'en';const season=window.NativeCalendar.snapshot(Date.now(),game.calendarSettings,locale).season;currentSeason=season;window.EnvironmentArt.configure(season,prefs.effects,r);
            if(Math.floor(time/60)!==lastMinute||locale!==panel.lang){lastMinute=Math.floor(time/60);panel.lang=locale;update();}return prefs.mode==='game'?null:weather.peek();},get effects(){return prefs.effects;}};
})();
