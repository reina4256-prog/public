'use strict';
const http=require('node:http');
const fs=require('node:fs');
const {createAccounts}=require('./accounts');
// Transport boundary only. A gameplay runtime and reviewed asset manifest
// MUST be supplied by the eventual launcher; this is not a standalone game.
function createServer({directory,key,origin,accounts=createAccounts({directory,key,origin}),runtimeFactory,assets=new Map(),clock=()=>Date.now(),weatherEvaluation=false,weatherFactory=require('../../scripts/experimental/native_weather').createWeather}){
    if(typeof runtimeFactory!=='function')throw Error('configuration');
    const parsed=new URL(origin);if(parsed.origin!==origin||parsed.protocol!=='https:'&&!(parsed.protocol==='http:'&&parsed.hostname==='127.0.0.1'))throw Error('configuration');
    const host=parsed.host,runtimes=new Map(),weatherClients=new Map();let loginTimes=[];
    function json(res,value,status=200){res.writeHead(status,{'Content-Type':'application/json; charset=utf-8'});res.end(JSON.stringify(value));}
    async function body(req){let size=0;const parts=[];for await(const chunk of req){size+=chunk.length;if(size>128*1024)throw Error('input');parts.push(chunk);}return JSON.parse(Buffer.concat(parts).toString('utf8'));}
    const server=http.createServer(async(req,res)=>{
        res.setHeader('Cache-Control','no-store');res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('Referrer-Policy','no-referrer');res.setHeader('Cross-Origin-Resource-Policy','same-origin');
        res.setHeader('Content-Security-Policy',"default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; media-src 'self' blob:; font-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'");
        try{
            if(req.headers.host!==host||req.headers['sec-fetch-site']==='cross-site')return json(res,{ok:false,error:'account'},403);
            if(req.method==='GET'&&req.url==='/healthz')return json(res,{ok:true,contract:'native-browser-transport-v1'});
            if(req.method==='GET'&&req.url==='/api/session'){
                const a=await accounts.authenticate(req.headers);return json(res,{ok:true,account:{uid:a.uid},csrf:a.csrf});
            }
            if(req.method==='GET'&&req.url==='/api/weather-config'){await accounts.authenticate(req.headers);return json(res,{enabled:weatherEvaluation});}
            if(['GET','HEAD'].includes(req.method)&&assets.has(req.url)){
                const asset=assets.get(req.url);res.setHeader('Content-Type',asset.type);
                if(!asset.file){res.end(req.method==='HEAD'?undefined:asset.bytes);return;}
                const size=fs.statSync(asset.file).size;res.setHeader('Accept-Ranges','bytes');let start=0,end=size-1;
                if(req.headers.range){const m=/^bytes=(\d*)-(\d*)$/.exec(req.headers.range);
                    if(!m||!m[1]&&!m[2])return json(res,{ok:false,error:'input'},416);
                    if(m[1]){start=Number(m[1]);if(m[2])end=Math.min(end,Number(m[2]));}else start=Math.max(0,size-Number(m[2]));
                    if(!Number.isSafeInteger(start)||!Number.isSafeInteger(end)||start<0||start>=size||end<start)return json(res,{ok:false,error:'input'},416);
                    res.statusCode=206;res.setHeader('Content-Range',`bytes ${start}-${end}/${size}`);
                }
                res.setHeader('Content-Length',Math.max(0,end-start+1));if(req.method==='HEAD'||!size){res.end();return;}
                const stream=fs.createReadStream(asset.file,{start,end});stream.on('error',()=>res.destroy());res.on('close',()=>stream.destroy());stream.pipe(res);return;
            }
            if(req.method!=='POST'||req.headers.origin!==origin||!/^application\/json(?:;|$)/i.test(req.headers['content-type']||''))return json(res,{ok:false,error:'input'},403);
            const input=await body(req);
            if(req.url==='/api/login'||req.url==='/api/register'){
                loginTimes=loginTimes.filter(t=>clock()-t<600000);if(loginTimes.length>=32)return json(res,{ok:false,error:'busy'},429);loginTimes.push(clock());
                if(!input||Object.keys(input).sort().join(',')!=='email,password')throw Error('input');
                const signed=await accounts.login(input.email,input.password,req.url==='/api/register');res.setHeader('Set-Cookie',signed.cookie);
                return json(res,{ok:true,account:{uid:signed.uid},csrf:signed.csrf});
            }
            const a=await accounts.authenticate(req.headers,{write:true});
            if(req.url==='/api/weather'){
                if(!weatherEvaluation)return json(res,{ok:false,error:'unconfigured'});
                let weather=weatherClients.get(a.uid);if(!weather){if(weatherClients.size>=32)throw Error('capacity');weather=weatherFactory({enabled:true});weatherClients.set(a.uid,weather);}
                try{return json(res,{ok:true,value:await weather.fetch(input)});}catch(error){return json(res,{ok:false,error:['input','limit','response','timeout'].includes(error.message)?error.message:'connection'});}
            }
            if(req.url==='/api/logout'){
                const runtime=await runtimes.get(a.uid);await runtime?.disconnect?.();res.setHeader('Set-Cookie',accounts.logout(req.headers));return json(res,{ok:true});
            }
            if(req.url!=='/api/game'&&req.url!=='/api/attach')throw Error('input');
            if(req.url==='/api/game'&&(!input||Object.keys(input).sort().join(',')!=='args,id,method'||!Array.isArray(input.args)))throw Error('input');
            const methods=new Set(['load','enter','leave','resumeReport','create','prepare','characters','selectCharacter','createCharacter','warmup','pulse','setLocale','voiceSetup','submit','referenceView','sharedCards','cancel','mentorStart','mentorIntro','mentorNext','practiceNext','storageRotate','sealedAction','sealedNext','mentorStop','voiceLoad','voiceSave','voiceGenerate','voiceCancel']);
            if(req.url==='/api/game'&&(!methods.has(input.method)||input.args.length>3))throw Error('input');
            // One runtime per UID, in one replica. The runtime owns current-world
            // selection, per-world receipts, revisions and participant projection.
            let runtime=runtimes.get(a.uid);
            if(!runtime){runtime=Promise.resolve().then(()=>runtimeFactory(a));runtimes.set(a.uid,runtime);runtime.catch(()=>{if(runtimes.get(a.uid)===runtime)runtimes.delete(a.uid);});}
            runtime=await runtime;
            const page=req.headers['x-word-page'];if(req.url==='/api/attach')return json(res,await runtime.attach(page));
            return json(res,await runtime.invoke(input.id,input.method,input.args,page));
        }catch(error){const code=['input','account','connection','save','capacity','busy','stale'].includes(error.message)?error.message:'failed';return json(res,{ok:false,error:code},code==='account'?401:400);}
    });
    server.requestTimeout=30000;server.headersTimeout=10000;server.maxHeadersCount=32;
    server.on('close',()=>{for(const runtime of runtimes.values())void Promise.resolve(runtime).then(r=>r.dispose?.()).catch(()=>{});});
    return server;
}
module.exports={createServer};
