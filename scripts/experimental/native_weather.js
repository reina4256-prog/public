'use strict';
const environment=require('../../experimental_word_environment');
function createWeather({enabled=false,fetcher=globalThis.fetch}={}){
    let last=-Infinity;
    return {enabled,async fetch(point){if(!enabled)throw Error('unconfigured');
        if(!point||Object.keys(point).sort().join(',')!=='latitude,longitude')throw Error('input');
        const [lat,lon]=environment.grid(point.latitude,point.longitude);if(lat!==point.latitude||lon!==point.longitude)throw Error('input');
        if(Date.now()-last<environment.INTERVAL)throw Error('limit');last=Date.now();
        const url=new URL('https://api.open-meteo.com/v1/forecast');url.search=new URLSearchParams({latitude:String(lat),longitude:String(lon),current:'temperature_2m,weather_code',timeformat:'unixtime',timezone:'UTC'});
        let response;try{response=await fetcher(url,{signal:AbortSignal.timeout(8000),credentials:'omit',redirect:'error',cache:'no-store'});}catch(error){throw Error(error.name==='TimeoutError'?'timeout':'connection');}if(!response.ok)throw Error(response.status===429?'limit':'connection');
        const reader=response.body.getReader(),chunks=[];let length=0;try{for(;;){const {done,value}=await reader.read();if(done)break;length+=value.byteLength;if(length>32768){await reader.cancel();throw Error('response');}chunks.push(value);}}finally{reader.releaseLock();}
        const text=Buffer.concat(chunks).toString('utf8'),parsed=JSON.parse(text),value=environment.observation(parsed,Date.now());
        // Strip API coordinates/elevation/metadata before sending to renderer.
        return {current:{time:value.at/1000,temperature_2m:value.temperature,weather_code:parsed.current.weather_code}};
    }};
}
module.exports={createWeather};
