'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),env=require('../experimental_word_environment');
const NOW=Date.UTC(2026,11,29,0),body=(at=NOW,code=63)=>({latitude:35.712345,longitude:139.712345,current:{time:at/1000,weather_code:code,temperature_2m:8}});

test('automatic weather requires new consent; legacy GPS is never treated as automatic consent',()=>{
    assert.deepEqual(env.automaticSettings({mode:'gps',latitude:35,effects:'light'}),{consent:0,enabled:false,effects:'light'});
    assert.equal(env.automaticSettings({enabled:true}).enabled,false);
    assert.deepEqual(env.automaticSettings({consent:1,enabled:true,effects:'off'}),{consent:1,enabled:true,effects:'off'});
});
function automaticFixture(saved){let now=NOW,locations=0,calls=0,failure=null,point,permission=[];const w=env.createAutomaticWeather({saved,clock:()=>now,locate:async options=>{locations++;permission.push(options.allowPrompt);if(['denied','location','timeout'].includes(failure))throw Error(failure);return [35.712345,139.712345];},fetchWeather:async p=>{calls++;point=p;if(failure)throw Error(failure);return body(now);}});return {w,advance(ms){now+=ms;},fail(e){failure=e;},stats:()=>({locations,calls,point,permission})};}
test('automatic weather: title/login disabled, visible play starts once, cadence/cache and coarse-only state',async()=>{
    const f=automaticFixture(),w=f.w;await w.tick();w.configure(true);await w.tick();assert.equal(f.stats().locations,0);
    w.setActive(true);await w.tick();assert.equal(f.stats().locations,1);assert.deepEqual(f.stats().point,{latitude:35.7,longitude:139.7});
    for(let i=0;i<10;i++)await w.tick();f.advance(env.TTL-1);await w.tick();assert.equal(f.stats().calls,1);f.advance(1);await w.tick();assert.equal(f.stats().calls,2);assert.deepEqual(f.stats().permission,[true,false]);
    assert.ok(!/latitude|longitude|35\.712/.test(JSON.stringify(w.snapshot())));
    w.setActive(false);f.advance(env.TTL*3);await w.tick();assert.equal(f.stats().calls,2);assert.equal(w.peek().stale,true);w.setActive(true);await w.tick();assert.equal(f.stats().calls,3);
});
for(const reason of ['denied','location','timeout','connection','limit','response','unconfigured'])test('automatic weather bounds '+reason+' and restores failure budget',async()=>{
    const f=automaticFixture();f.w.configure(true);f.w.setActive(true);await f.w.tick();const original=f.w.peek();f.fail(reason);
    for(let i=0;i<10;i++){f.advance(env.TTL);await f.w.tick();}
    const attempts=['denied','unconfigured'].includes(reason)?1:3;
    assert.equal(f.w.snapshot().failures,attempts);assert.equal(f.stats().locations,1+attempts);assert.equal(f.w.peek(),null);
    const restored=automaticFixture(f.w.snapshot());restored.w.configure(true);restored.w.setActive(true);await restored.w.tick();assert.equal(restored.stats().calls,0);
    f.fail(null);f.w.configure(true,true);await f.w.tick();assert.equal(f.w.snapshot().failures,0);assert.equal(f.w.peek().kind,original.kind);
});
test('automatic weather valid/stale/expired cache restored without coordinates; failed update keeps valid fallback',async()=>{
    const f=automaticFixture();f.w.configure(true);f.w.setActive(true);await f.w.tick();const saved=f.w.snapshot();
    const restored=automaticFixture(saved);restored.w.configure(true);restored.w.setActive(true);await restored.w.tick();assert.equal(restored.stats().locations,0);assert.equal(restored.w.peek().kind,'rain');
    f.advance(env.TTL+1);f.fail('connection');await f.w.tick();assert.equal(f.w.peek().stale,true);f.advance(env.MAX_AGE);assert.equal(f.w.peek(),null);
    const invalid=automaticFixture({...saved,value:{...saved.value,at:NOW+600000}});assert.equal(invalid.w.peek(),null);
});
test('automatic weather disable and background cancel pending GPS/API; repeated enable respects minimum interval',async()=>{
    let resolve,now=NOW,calls=0;const w=env.createAutomaticWeather({clock:()=>now,locate:()=>new Promise(r=>resolve=r),fetchWeather:async()=>{calls++;return body(now);}});
    w.configure(true);w.setActive(true);const pending=w.tick();w.setActive(false);resolve([35.7,139.7]);await pending;assert.equal(calls,0);
    w.setActive(true);w.configure(true,true);await w.tick();assert.equal(calls,0);now+=env.INTERVAL;
    const next=w.tick();resolve([35.7,139.7]);await next;assert.equal(calls,1);w.configure(false);now+=env.TTL;await w.tick();assert.equal(calls,1);
    let finish;const api=env.createAutomaticWeather({clock:()=>now,locate:async()=>[35.7,139.7],fetchWeather:()=>new Promise(r=>finish=r)});api.configure(true);api.setActive(true);const result=api.tick();await Promise.resolve();api.configure(false);finish(body(now));await result;assert.equal(api.peek(),null);
});
test('weather consent boundary: no work on creation/restore, explicit manual and single coarse GPS only',async()=>{
    let calls=0,locations=0,point;const w=env.createWeather({clock:()=>NOW,locate:async()=>{locations++;return [35.712345,139.712345];},fetchWeather:async p=>{calls++;point=p;return body();}});
    assert.equal(calls,0);assert.equal(w.peek(),null);assert.deepEqual(env.settings({mode:'gps',region:'tokyo',effects:'light',latitude:123}),{mode:'gps',region:'tokyo',effects:'light'});assert.equal(locations,0);
    assert.equal((await w.refresh('gps')).ok,true);assert.deepEqual(point,{latitude:35.7,longitude:139.7});assert.equal(locations,1);assert.equal((await w.refresh('gps')).cached,true);assert.equal(calls,1);assert.ok(!JSON.stringify(w.peek()).includes('latitude'));
});
for(const failure of ['denied','location','timeout','connection','limit','unconfigured'])test('weather '+failure+' is recoverable without world changes',async()=>{const w=env.createWeather({clock:()=>NOW,locate:async()=>{throw Error(failure);},fetchWeather:async()=>body()});assert.equal((await w.refresh('gps')).error,failure);assert.equal(w.peek(),null);});
test('manual regions, expiry, stale observations and retries are bounded',async()=>{let now=NOW,calls=0;const w=env.createWeather({clock:()=>now,fetchWeather:async p=>{calls++;assert.deepEqual(p,{latitude:51.5,longitude:-.1});return body();}});assert.ok((await w.refresh('manual','london')).ok);assert.equal((await w.refresh('manual','paris')).error,'limit');now+=env.TTL+1;assert.equal(w.peek().stale,true);now+=env.MAX_AGE;assert.equal(w.peek(),null);assert.equal((await w.refresh('manual','london')).error,'response');assert.equal(calls,2);});
test('pending location or API result is discarded when setting changes',async()=>{let finish;const w=env.createWeather({clock:()=>NOW,fetchWeather:()=>new Promise(r=>finish=r)}),result=w.refresh('manual','tokyo');w.cancel();finish(body());assert.equal((await result).error,'cancelled');assert.equal(w.peek(),null);});
test('weather input is finite, bounded, known WMO and recent',()=>{for(const c of [0,3,45,61,71,95])assert.ok(env.kind(c));for(const c of [-1,999,'63'])assert.throws(()=>env.kind(c));assert.throws(()=>env.observation(body(NOW-env.MAX_AGE-1),NOW));assert.throws(()=>env.observation(body(NOW+600000),NOW));assert.throws(()=>env.grid(NaN,0));assert.throws(()=>env.grid(91,0));});
test('all eight directions, distance driven four phases, stop/restart/map changes/reduced motion',()=>{const motion=env.motion(),directions={up:[0,-1],down:[0,1],left:[-1,0],right:[1,0],up_left:[-1,-1],up_right:[1,-1],down_left:[-1,1],down_right:[1,1]};for(const [dir,[dx,dy]]of Object.entries(directions)){motion.clear();motion.sample('actor','island',0,0,0);const phases=new Set();for(let i=1;i<=24;i++){const p=motion.sample('actor','island',dx*i*2,dy*i*2,i*.05);assert.equal(p.direction,dir);phases.add(p.frame);}assert.equal(phases.size,4);assert.equal(motion.sample('actor','island',dx*48,dy*48,1.5).frame,0);assert.equal(motion.sample('actor','home',1,1,1.6).frame,0);assert.equal(motion.sample('actor','home',2,2,1.7,true).frame,0);}});
test('season rules include grass edges of roads, retain geometry and existing calendar',()=>{const calendar=require('../experimental_word_llm_native_calendar'),s={zone:'UTC',hemisphere:'north'};assert.deepEqual([0,3,6,9].map(m=>calendar.snapshot(Date.UTC(2026,m,15),s).season),['winter','spring','summer','autumn']);assert.ok(env.seasonal('ground','bg_1'));assert.ok(env.seasonal('road','road_h'));assert.ok(env.seasonal('nature','palms_12'));for(const [type,key]of [['water','water1'],['building','hut'],['nature','mountain']])assert.equal(env.seasonal(type,key),false);});
test('native adapter defaults offline, fixed endpoint, limits, strips API location metadata',async()=>{const {createWeather}=require('../scripts/experimental/native_weather');let calls=0;const disabled=createWeather({fetcher:async()=>{calls++;}});await assert.rejects(disabled.fetch({latitude:35.7,longitude:139.7}),/unconfigured/);assert.equal(calls,0);const w=createWeather({enabled:true,fetcher:async(url,options)=>{calls++;assert.equal(url.origin,'https://api.open-meteo.com');assert.equal(options.redirect,'error');assert.equal(url.searchParams.get('latitude'),'35.7');return new Response(JSON.stringify(body(Date.now())));}});await assert.rejects(w.fetch({latitude:35.7123,longitude:139.7}),/input/);const value=await w.fetch({latitude:35.7,longitude:139.7});assert.deepEqual(Object.keys(value),['current']);await assert.rejects(w.fetch({latitude:35.7,longitude:139.7}),/limit/);assert.equal(calls,1);});
test('all seven locale catalogs cover every environment key',()=>{const ja=require('../locales/ja.json'),keys=Object.keys(ja).filter(k=>k.startsWith('environment.'));assert.ok(keys.length>40);for(const locale of ['ja','en','zh-CN','ru','es-ES','pt-BR','de']){const c=require('../locales/'+locale+'.json');for(const key of keys)assert.ok(c[key],locale+':'+key);}});
test('generated seasonal forest replaces only forest visuals with a stable foot anchor',()=>{
    const fs=require('node:fs'),vm=require('node:vm'),context={window:{GameEnvironment:env},Image:class{constructor(){this.complete=true;this.naturalWidth=512;this.naturalHeight=427;}},Map};
    vm.runInNewContext(fs.readFileSync(require.resolve('../experimental_word_environment_art'),'utf8'),context);
    const art=context.window.EnvironmentArt,asset={type:'nature',sx:551,sy:440,sw:166,sh:153},before=JSON.stringify(asset),calls=[],canvas={drawImage(...args){calls.push(args);}};
    for(const season of ['spring','summer','autumn','winter']){art.configure(season,'off',true);art.tile(canvas,{},asset,'palms_12',10,20,166,153);const [image,x,y,w,h]=calls.at(-1);assert.equal(image.src,'forest_'+season+'.png');assert.equal(x+w/2,93);assert.equal(y+h,173);assert.ok(w<=166&&h<=153);const png=fs.readFileSync(require.resolve('../forest_'+season+'.png'));assert.equal(png.readUInt32BE(16),512);assert.equal(png.readUInt32BE(20),427);assert.equal(png[25],6);}
    assert.equal(JSON.stringify(asset),before);art.tile(canvas,{},asset,'mountain',10,20,166,153);assert.equal(calls.at(-1).length,9);
});
test('Native location permission is denied before explicit arm and to foreign/subframes',async()=>{
    const fs=require('node:fs'),path=require('node:path'),handlers=new Map();let check,request;
    const media={setPermissionCheckHandler:fn=>check=fn,setPermissionRequestHandler:fn=>request=fn},contents={mainFrame:{},getURL:()=>url,session:media,setWindowOpenHandler(){},on(){}};
    let url;class Window{constructor(){this.webContents=contents;}isDestroyed(){return false;}on(){}once(){}loadURL(value){url=value;contents.mainFrame.url=value;return Promise.resolve();}}
    const mod={exports:{}};new Function('require','module','__dirname',fs.readFileSync(path.resolve(__dirname,'../scripts/experimental/native_window.js'),'utf8'))(name=>name==='electron'?{BrowserWindow:Window,ipcMain:{handle:(name,fn)=>handlers.set(name,fn),on(){}}}:require(name.startsWith('../../')?path.resolve(__dirname,'../scripts/experimental',name):name),mod,path.resolve(__dirname,'../scripts/experimental'));
    mod.exports.openWindow({},{show:false,weather:{enabled:true,fetch:async()=>({})}});const details={isMainFrame:true,requestingUrl:url};assert.equal(check(contents,'geolocation',null,details),false);
    const event={sender:contents,senderFrame:contents.mainFrame};assert.ok(handlers.get('native-weather-location')(event).ok);assert.equal(check(contents,'geolocation',null,details),true);assert.equal(check(contents,'geolocation',null,{...details,isMainFrame:false}),false);assert.equal(check(contents,'geolocation',null,{...details,requestingUrl:'https://elsewhere.test'}),false);assert.equal(check({getURL:()=>url},'geolocation',null,details),false);let granted;request(contents,'geolocation',v=>granted=v,{isMainFrame:false});assert.equal(granted,false);assert.equal(handlers.get('native-weather-location')({...event,senderFrame:{url}}).ok,false);
});
function walkPreviewFixture(){
    const skins=[...require('../experimental_word_start_questions').appearances,'adventurer','builder','dealer'],poses={},draws=[];let loads=0,transforms=0;
    class Picture{constructor(){loads++;this.complete=true;this.naturalWidth=100;this.naturalHeight=100;}}
    for(const skin of skins)for(const dir of ['up','down','left','right'])poses[skin+'_'+dir]={img:skin+'-old.png',sx:0,sy:0,sw:32,sh:64};
    const window={GameEnvironment:env,DUNGEON_SPRITES:poses,ExperimentalWordStartQuestions:{appearances:skins.slice(0,11)}};
    require('node:vm').runInNewContext(require('node:fs').readFileSync(require.resolve('../experimental_word_environment_art'),'utf8'),{window,Image:Picture});
    const pack={reviewOnly:true,sheets:skins.map((skin,index)=>({skin,frames:4,cellSize:128,top:8+index,image:{complete:true,naturalWidth:512,naturalHeight:1024,id:skin}}))};
    const context={drawImage(...args){draws.push(args);},save(){},restore(){},translate(){transforms++;},transform(){transforms++;}};
    return {art:window.EnvironmentArt,skins,pack,context,draws,loads:()=>loads,transforms:()=>transforms};
}
test('walk sheet review is disabled at startup, loads no draft, and never claims approval',()=>{
    const f=walkPreviewFixture();assert.equal(f.art.walkPreviewStatus().enabled,false);assert.equal(f.loads(),0);
    assert.equal(f.art.character(f.context,'robot','down',10,100,40,70,0),true);assert.equal(f.draws[0][0].src,'robot-old.png');
    assert.equal(f.art.walkPreviewStatus().approvedForGame,false);
});
test('walk sheet review accepts only a complete valid 14-character pack and replaces it atomically',()=>{
    const f=walkPreviewFixture();assert.equal(f.art.setWalkPreview(f.pack),true);
    const changes=[p=>p.reviewOnly=false,p=>p.sheets.pop(),p=>p.sheets[1].skin=p.sheets[0].skin,p=>p.sheets[0].skin='unreleased',p=>p.sheets[0].image.complete=false,p=>p.sheets[0].image.naturalWidth=1,p=>p.sheets[0].image.naturalHeight=1,p=>p.sheets[0].top=112,p=>p.sheets[0].top=NaN,p=>p.sheets[0].frames=5,p=>p.sheets[0].cellSize=256];
    for(const change of changes){const pack=structuredClone(f.pack);change(pack);assert.equal(f.art.setWalkPreview(pack),false);assert.equal(f.art.walkPreviewStatus().skins.length,14);}
    assert.equal(f.art.setWalkPreview(null),false);assert.equal(f.art.walkPreviewStatus().enabled,true);
});
test('indoor pack never changes island callers; all 14 packaged atlases have eight rows and four columns',()=>{
    const f=walkPreviewFixture();assert.ok(f.art.setWalkPreview(f.pack));
    const fs=require('node:fs'),path=require('node:path');
    for(const skin of f.skins){assert.ok(f.art.character(f.context,skin,'down',0,100,40,70,0));assert.equal(f.draws.at(-1)[0].src,skin+'-old.png');
        const png=fs.readFileSync(path.resolve(__dirname,'../'+skin+'_indoor_walk.png'));assert.equal(png.readUInt32BE(16),512);assert.equal(png.readUInt32BE(20),1024);assert.equal(png[25],6);}
});

test('review drawing uses all 14 x 8 x 4 actual atlas cells, one aspect ratio and no diagonal shear',()=>{
    const f=walkPreviewFixture(),before=JSON.stringify(f.pack),directions=['down','down_left','left','up_left','up','up_right','right','down_right'];assert.ok(f.art.setWalkPreview(f.pack));
    for(const [index,skin]of f.skins.entries())for(const [row,dir]of directions.entries())for(let phase=0;phase<4;phase++){
        assert.ok(f.art.character(f.context,skin,dir,10,100,40,70,phase,true));const args=f.draws.at(-1),scale=70/(112-f.pack.sheets[index].top);
        assert.equal(args[0].id,skin);assert.deepEqual(args.slice(1,5),[phase*128,row*128,128,128]);assert.equal(args[5]+64*scale,30);assert.equal(args[6]+112*scale,100);assert.equal(args[7],128*scale);assert.equal(args[8],128*scale);
    }
    assert.equal(f.draws.length,448);assert.equal(f.transforms(),0);assert.equal(f.loads(),0);assert.equal(JSON.stringify(f.pack),before);
});
test('review respects reduced/off idle, invalid phases, missing images and explicit return to original art',()=>{
    const f=walkPreviewFixture();assert.ok(f.art.setWalkPreview(f.pack));
    for(const [effects,reduced,phase]of [['full',true,3],['off',false,2],['full',false,NaN],['full',false,-1],['full',false,4]]){f.art.configure('winter',effects,reduced);assert.ok(f.art.character(f.context,'robot','down_left',0,100,40,70,phase,true));assert.equal(f.draws.at(-1)[1],0);}
    f.art.configure('summer','full',false);f.pack.sheets[0].image.complete=false;assert.ok(f.art.character(f.context,'robot','down',0,100,40,70,0));assert.equal(f.draws.at(-1)[0].src,'robot-old.png');
    f.art.clearWalkPreview();assert.equal(f.art.walkPreviewStatus().enabled,false);assert.ok(f.art.character(f.context,'seed','down',0,100,40,70,0));assert.equal(f.draws.at(-1)[0].src,'seed-old.png');
});

test('all 14 review actors follow existing motion stop/restart/map reset without animating stationary actors',()=>{
    const f=walkPreviewFixture();assert.ok(f.art.setWalkPreview(f.pack));
    for(const skin of f.skins){
        const sample=(map,x,time)=>{const p=f.art.movement.sample(skin,map,x,0,time);f.art.character(f.context,skin,p.direction,0,100,40,70,p.frame,true);assert.equal(f.draws.at(-1)[1],p.frame*128);return p;};
        assert.equal(sample('island',0,0).frame,0);assert.equal(sample('island',5,.1).frame,1);
        assert.equal(sample('island',5,.4).frame,0);assert.equal(sample('island',10,.5).frame,2);
        assert.equal(sample('home',10,.6).frame,0);assert.equal(sample('home',15,.7).frame,1);
        assert.equal(sample('casino',15,.8).frame,0);
    }
});

test('browser weather gateway requires existing session and CSRF, stays disabled by default, no game runtime',async t=>{
    const {createServer}=require('../services/native-browser/http'),http=require('node:http');let calls=0;const accounts={async authenticate(headers,{write=false}={}){if(headers.cookie!=='session'||write&&headers['x-word-csrf']!=='token')throw Error('account');return {uid:'fixture'};}};
    async function server(enabled){const s=createServer({origin:'http://127.0.0.1',accounts,runtimeFactory:()=>{throw Error('game runtime must not be used');},weatherEvaluation:enabled,weatherFactory:()=>({fetch:async point=>{calls++;assert.deepEqual(point,{latitude:35.7,longitude:139.7});return body();}})});await new Promise(r=>s.listen(0,'127.0.0.1',r));t.after(()=>new Promise(r=>s.close(r)));return s;}
    const s=await server(true),disabled=await server(false);
    function request(s,route,headers={},value){return new Promise((resolve,reject)=>{const req=http.request({hostname:'127.0.0.1',port:s.address().port,path:route,method:value?'POST':'GET',headers:{host:'127.0.0.1',origin:'http://127.0.0.1','Content-Type':'application/json',...headers}},res=>{let raw='';res.on('data',b=>raw+=b);res.on('end',()=>resolve({status:res.statusCode,body:JSON.parse(raw)}));});req.on('error',reject);req.end(value?JSON.stringify(value):undefined);});}
    assert.equal((await request(s,'/api/weather-config')).status,401);assert.deepEqual((await request(disabled,'/api/weather-config',{cookie:'session'})).body,{enabled:false});const point={latitude:35.7,longitude:139.7};assert.equal((await request(s,'/api/weather',{cookie:'session'},point)).status,401);assert.equal(calls,0);assert.equal((await request(disabled,'/api/weather',{cookie:'session','x-word-csrf':'token'},point)).body.error,'unconfigured');assert.equal((await request(s,'/api/weather',{cookie:'session','x-word-csrf':'token'},point)).body.ok,true);assert.equal(calls,1);
});
