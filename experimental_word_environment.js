(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.GameEnvironment=api;})(typeof globalThis!=='undefined'?globalThis:this,function(){
    'use strict';
    const TTL=30*60*1000,MAX_AGE=2*60*60*1000,INTERVAL=15*60*1000;
    const regions=Object.freeze({tokyo:[35.7,139.7],osaka:[34.7,135.5],sapporo:[43.1,141.4],london:[51.5,-.1],paris:[48.9,2.4],berlin:[52.5,13.4],madrid:[40.4,-3.7],moscow:[55.8,37.6],sao_paulo:[-23.6,-46.6],new_york:[40.7,-74],sydney:[-33.9,151.2],singapore:[1.3,103.8]});
    function grid(lat,lon){if(!Number.isFinite(lat)||!Number.isFinite(lon)||Math.abs(lat)>90||Math.abs(lon)>180)throw Error('location');return [Math.round(lat*10)/10,Math.round(lon*10)/10];}
    function kind(code){if(code===0)return 'clear';if([1,2,3].includes(code))return 'cloud';if([45,48].includes(code))return 'fog';if([71,73,75,77,85,86].includes(code))return 'snow';if([95,96,99].includes(code))return 'thunder';if([51,53,55,56,57,61,63,65,66,67,80,81,82].includes(code))return 'rain';throw Error('response');}
    function observation(body,now){const c=body?.current,at=c?.time*1000;if(!Number.isFinite(at)||at>now+300000||now-at>MAX_AGE||!Number.isFinite(c.temperature_2m)||c.temperature_2m < -100||c.temperature_2m>65)throw Error('response');return {kind:kind(c.weather_code),temperature:c.temperature_2m,at,fetchedAt:now};}
    function settings(value){return {mode:['game','manual','gps'].includes(value?.mode)?value.mode:'game',region:Object.hasOwn(regions,value?.region)?value.region:'tokyo',effects:['full','light','off'].includes(value?.effects)?value.effects:'full'};}
    function createWeather({fetchWeather,locate,clock=()=>Date.now()}){
        let epoch=0,lastAttempt=-Infinity,cache=null,busy=false;
        return {cancel(){epoch++;busy=false;cache=null;},peek(){return cache&&clock()-cache.value.at<=MAX_AGE?{...cache.value,stale:clock()-cache.value.at>TTL}:null;},
            async refresh(mode,region){if(busy)return {ok:false,error:'busy'};if(!['manual','gps'].includes(mode))return {ok:false,error:'input'};
                const now=clock(),key=mode==='gps'?'gps':region;if(cache?.key===key&&now-cache.value.fetchedAt<TTL&&now-cache.value.at<=TTL)return {ok:true,value:{...cache.value},cached:true};
                if(now-lastAttempt<INTERVAL)return {ok:false,error:'limit'};lastAttempt=now;busy=true;const ticket=++epoch;
                try{const point=mode==='gps'?await locate():regions[region];if(ticket!==epoch)return {ok:false,error:'cancelled'};if(!point)throw Error('location');const [latitude,longitude]=grid(...point);
                    const value=observation(await fetchWeather({latitude,longitude}),clock());if(ticket!==epoch)return {ok:false,error:'cancelled'};cache={key,value};return {ok:true,value};
                }catch(error){return {ok:false,error:['denied','location','timeout','limit','unconfigured','response'].includes(error.message)?error.message:'connection'};}finally{if(ticket===epoch)busy=false;}
            }};
    }
    // Display-only consent/cache, independent of world saves and LLM/peer payloads.
    function automaticSettings(value){return {consent:value?.consent===1?1:0,enabled:value?.consent===1&&value?.enabled===true,effects:['full','light','off'].includes(value?.effects)?value.effects:'full'};}
    function createAutomaticWeather({fetchWeather,locate,clock=()=>Date.now(),saved,onchange=()=>{}}){
        let active=false,enabled=false,busy=false,epoch=0;
        let value=null,nextAt=0,failures=0,error='',requested=false,lastAttempt=null;
        const errors=['denied','location','timeout','limit','unconfigured','response','connection'];
        if(saved&&typeof saved==='object'){
            const c=saved.value,now=clock();
            if(c&&['clear','cloud','fog','rain','snow','thunder'].includes(c.kind)&&Number.isFinite(c.at)&&c.at<=now+300000&&now-c.at<=MAX_AGE&&Number.isFinite(c.fetchedAt)&&c.fetchedAt<=now&&now-c.fetchedAt<=MAX_AGE&&Number.isFinite(c.temperature)&&c.temperature>=-100&&c.temperature<=65)value={kind:c.kind,at:c.at,fetchedAt:c.fetchedAt,temperature:c.temperature};
            nextAt=Number.isFinite(saved.nextAt)?Math.max(0,Math.min(saved.nextAt,now+TTL)):0;
            failures=Number.isInteger(saved.failures)?Math.max(0,Math.min(3,saved.failures)):0;
            error=errors.includes(saved.error)?saved.error:'';
            requested=saved.requested===true;
            lastAttempt=Number.isFinite(saved.lastAttempt)?Math.min(saved.lastAttempt,now):null;
        }
        const snapshot=()=>({value:value&&clock()-value.at<=MAX_AGE?value:null,nextAt,failures,error,requested,lastAttempt});
        const notify=()=>onchange(snapshot());
        const peek=()=>value&&clock()-value.at<=MAX_AGE?{...value,stale:clock()-value.at>TTL}:null;
        return {peek,snapshot,
            configure(on,retry=false){enabled=!!on;if(!enabled||retry){epoch++;busy=false;}if(retry){failures=0;error='';requested=false;nextAt=0;}notify();},
            setActive(on){on=!!on;if(active&&!on){epoch++;busy=false;}active=on;},
            async tick(){
                if(!active||!enabled||busy||failures>=3||error==='denied'||error==='unconfigured'||clock()<nextAt||lastAttempt!==null&&clock()-lastAttempt<INTERVAL)return;
                busy=true;const ticket=++epoch,allowPrompt=!requested;requested=true;lastAttempt=clock();nextAt=clock()+TTL;notify();
                try{
                    const point=await locate({allowPrompt});if(ticket!==epoch||!active||!enabled)return;
                    const [latitude,longitude]=grid(...point);
                    const result=await fetchWeather({latitude,longitude});if(ticket!==epoch||!active||!enabled)return;
                    value=observation(result,clock());failures=0;error='';nextAt=clock()+TTL;
                }catch(e){if(ticket!==epoch)return;error=errors.includes(e.message)?e.message:'connection';failures++;nextAt=clock()+TTL;
                }finally{if(ticket===epoch){busy=false;notify();}}
            }
        };
    }
    const palettes={spring:'saturate(1.12) hue-rotate(343deg) brightness(1.07)',summer:'saturate(1.25) brightness(.98)',autumn:'sepia(.6) saturate(1.45) hue-rotate(337deg)',winter:'saturate(.22) brightness(1.32)'};
    function seasonal(type,key){return ['ground','road'].includes(type)&&!/water|sea|sand|bridge/i.test(key)||type==='nature'&&/palms|tree|grass|flower|forest|bush/i.test(key);}
    function direction(dx,dy,fallback='down'){if(Math.abs(dx)+Math.abs(dy)<.00001)return fallback;const x=dx<0?'left':'right',y=dy<0?'up':'down',ratio=Math.abs(dx)/(Math.abs(dy)||1e-10);return ratio>.4142&&ratio<2.4142?y+'_'+x:ratio>=2.4142?x:y;}
    // Rendering only: never write frame/position/direction back into world/save data.
    function motion(){const actors=new Map();return {sample(id,map,x,y,time,reduced=false){let a=actors.get(id);if(!a||a.map!==map||time<a.time||time-a.time>1){a={map,x,y,time,dir:'down',distance:0,lastMove:-Infinity};actors.set(id,a);}
            const dx=x-a.x,dy=y-a.y,dist=Math.hypot(dx,dy);if(dist>.00001&&dist<200){a.dir=direction(dx,dy,a.dir);a.distance+=dist;a.lastMove=time;}a.x=x;a.y=y;a.time=time;
            return {direction:a.dir,frame:!reduced&&time-a.lastMove<.18?Math.floor(a.distance/5)%4:0,moving:time-a.lastMove<.18&&!reduced};},clear(){actors.clear();}};}
    return {TTL,MAX_AGE,INTERVAL,regions,grid,kind,observation,settings,createWeather,automaticSettings,createAutomaticWeather,palettes,seasonal,direction,motion};
});
