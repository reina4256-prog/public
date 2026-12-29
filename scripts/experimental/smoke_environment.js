'use strict';
const fs=require('node:fs'),path=require('node:path');
if(!process.versions.electron){const env={...process.env};delete env.ELECTRON_RUN_AS_NODE;const child=require('node:child_process').spawn(require('electron'),[__filename,...process.argv.slice(2)],{env,stdio:'inherit',windowsHide:true});child.on('exit',code=>process.exitCode=code??1);child.on('error',()=>process.exitCode=1);}
else{
    const {app}=require('electron'),assert=require('node:assert/strict'),directory=fs.mkdtempSync(path.resolve(__dirname,'../../docs/.local-history/verification-runs/environment-'));
    app.disableHardwareAcceleration();app.setPath('userData',path.join(directory,'profile'));app.on('window-all-closed',()=>{});
    const errors=[],checks=[];let window,session,previewSheets=null,mapRoutes=[];
    const watchdog=setTimeout(()=>{fs.writeFileSync(path.join(directory,'timeout.json'),JSON.stringify({checks,errors}));app.exit(1);},180000);
    const evaluate=source=>window.webContents.executeJavaScript(source,true),sleep=ms=>new Promise(r=>setTimeout(r,ms));
    async function until(fn){for(let i=0;i<300;i++){if(await fn())return;await sleep(100);}throw Error('renderer timeout');}
    app.whenReady().then(async()=>{
        const at=process.argv.indexOf('--walk-preview-index');
        if(at>=0){
            const root=path.resolve(__dirname,'../../docs/.local-history/verification-runs');
            const scoped=file=>{const value=path.resolve(file),relative=path.relative(root,value);assert.ok(!relative.startsWith('..')&&!path.isAbsolute(relative),'Review assets must stay in verification-runs');return value;};
            const read=file=>JSON.parse(fs.readFileSync(scoped(file),'utf8').replace(/^\uFEFF/,'')),input=read(process.argv[at+1]);
            previewSheets=(Array.isArray(input)?input:input.results).map(entry=>{
                const m=read(path.join(entry.directory,'manifest.json')),png=fs.readFileSync(scoped(path.join(entry.directory,'candidate.png')));
                assert.equal(m.character,entry.character);assert.equal(m.approvedForGame,false);assert.equal(m.physicalFootAnchorVerified,false);
                assert.equal(require('node:crypto').createHash('sha256').update(png).digest('hex').toLowerCase(),m.candidateSha256.toLowerCase());
                return {skin:entry.character,frames:m.frames,cellSize:m.cellSize,top:Math.min(...m.preparedBounds.map(bounds=>bounds[3])),data:'data:image/png;base64,'+png.toString('base64')};
            });
            assert.equal(previewSheets.length,14);assert.equal(new Set(previewSheets.map(sheet=>sheet.skin)).size,14);
        }
        const fixture=path.resolve(__dirname,'../../tests/experimental_word_llm_native_game.test.js'),req=require('node:module').createRequire(fixture),mod={exports:{}};
        new Function('require','module',fs.readFileSync(fixture,'utf8')+'\nmodule.exports={casinoMatchFixture};')(name=>name==='node:test'?{test(){}}:req(name),mod);
const core=require('../../experimental_word_llm_native_runtime'),{createProfiles,createSession}=require('./native_store'),store=createProfiles(path.join(directory,'save')),state=mod.exports.casinoMatchFixture(false);state.game.casino.inside=false;delete state.game.casino.room;assert.ok(store.save(state).ok);
        let calls=0,remoteFailure=null,receivedPoint=null;session=createSession({store,responder:{cancel(){},dispose(){},reply(){throw Error('unexpected model');}}});
        window=require('./native_window').openWindow(session,{show:false,weather:{enabled:true,async fetch(point){calls++;receivedPoint=point;if(remoteFailure)throw Error(remoteFailure);return {current:{time:Math.floor(Date.now()/1000),weather_code:63,temperature_2m:8}};}}});
        window.webContents.setBackgroundThrottling(false);window.webContents.on('console-message',(_e,level,message)=>{if(level===3)errors.push(message);});
        await until(()=>evaluate('!!window.EnvironmentUI&&!!window.NativeScene&&document.getElementById("entry")&&!document.getElementById("entry").hidden'));
        await evaluate('document.getElementById("logo").click();true');await until(()=>evaluate('!document.getElementById("continue-game").hidden'));await evaluate('document.getElementById("continue-game").click();true');await until(()=>evaluate('!document.getElementById("play").hidden'));
        assert.equal(await evaluate('EnvironmentArt.walkPreviewStatus().enabled'),false);
        if(previewSheets){
            const enabled=await evaluate('('+async function(sheets){for(const sheet of sheets){const image=new Image();image.src=sheet.data;await image.decode();sheet.image=image;delete sheet.data;}return EnvironmentArt.setWalkPreview({reviewOnly:true,sheets});}+')('+JSON.stringify(previewSheets)+')');
            assert.equal(enabled,true);checks.push('explicit all-14 draft pack enabled in this isolated renderer only; default off');
        }
        assert.equal(calls,0);checks.push('default/load/login/enter do not fetch weather or locate');
        await evaluate('document.getElementById("environment-settings").open=true;document.getElementById("environment-mode").value="manual";document.getElementById("environment-mode").dispatchEvent(new Event("change"));document.getElementById("environment-refresh").click();true');
        await until(()=>calls===1);await until(()=>evaluate('document.getElementById("environment-status").textContent.includes("8")'));checks.push('explicit manual weather, actual UI with synthetic API');
        for(const locale of core.locales){await evaluate('GameI18n.setLanguage('+JSON.stringify(locale)+');EnvironmentUI.frame('+JSON.stringify(state.game)+',performance.now()/1000,false,'+JSON.stringify(locale)+');true');const value=await evaluate('({title:document.getElementById("environment-title").textContent,help:document.getElementById("environment-help").textContent})');const c=require('../../locales/'+locale+'.json');assert.ok(value.title.startsWith(c['environment.title']));assert.equal(value.help,c['environment.help']);checks.push('locale '+locale);}
        for(const width of [1160,420]){window.setSize(width,850);await sleep(150);await evaluate('GameI18n.setLanguage("ja");EnvironmentUI.frame('+JSON.stringify(state.game)+',performance.now()/1000,false,"ja");true');await window.webContents.capturePage();await sleep(100);fs.writeFileSync(path.join(directory,'ui-'+width+'.png'),(await window.webContents.capturePage()).toPNG());}
        const art=await evaluate('('+async function(g,island){try{
            const skins=[...ExperimentalWordStartQuestions.appearances,'adventurer','builder','dealer'],dirs=['down','down_left','left','up_left','up','up_right','right','down_right'];
            for(const skin of skins){const image=EnvironmentArt.picture(skin+'_indoor_walk.png');await image.decode();if(image.naturalWidth!==512||image.naturalHeight!==1024)throw Error('Invalid indoor atlas '+skin);}
            for(const s of skins){const img=EnvironmentArt.picture(DUNGEON_SPRITES[s+'_down'].img);if(!img.complete)await new Promise((resolve,reject)=>{img.addEventListener('load',resolve,{once:true});img.addEventListener('error',()=>reject(Error('Image load failed '+s)),{once:true});});if(!img.naturalWidth)throw Error('Image empty: '+s+' / '+img.src);}
            const sheets=[],metrics=[];for(const group of [skins.slice(0,6),skins.slice(6)]){const c=document.createElement('canvas');c.width=32*56;c.height=group.length*110;const ctx=c.getContext('2d');ctx.fillStyle='#26383e';ctx.fillRect(0,0,c.width,c.height);EnvironmentArt.configure('summer','full',false);
group.forEach((skin,row)=>{for(const [column,dir]of dirs.entries())for(let phase=0;phase<4;phase++){const pose=DUNGEON_SPRITES[skin+'_'+dir.split('_')[0]],height=76,width=height*pose.sw/pose.sh,x=(column*4+phase)*56+28;const cell=document.createElement('canvas');cell.width=56;cell.height=90;const cc=cell.getContext('2d');assertDraw(EnvironmentArt.character(cc,skin,dir,28-width/2,82,width,height,phase,true));const data=cc.getImageData(0,0,56,90).data;let alpha=0;for(let i=3;i<data.length;i+=4)if(data[i])alpha++;if(alpha<100)throw Error('invisible '+skin+dir+phase);ctx.drawImage(cell,x-28,row*110);metrics.push({skin,dir,phase,alpha});}ctx.fillStyle='#fff';ctx.font='11px sans-serif';ctx.fillText(skin,3,row*110+105);});sheets.push(c.toDataURL());}
            function assertDraw(ok){if(!ok)throw Error('art not ready');}
            const seasons=document.createElement('canvas');seasons.width=1200;seasons.height=330;const sc=seasons.getContext('2d');sc.fillStyle='#26383e';sc.fillRect(0,0,1200,330);
            for(const file of Object.values(EnvironmentArt.forestFiles)){const img=EnvironmentArt.picture(file);if(!img.complete)await new Promise((resolve,reject)=>{img.onload=resolve;img.onerror=()=>reject(Error('Forest image load failed'));});if(!img.naturalWidth)throw Error('Forest image empty');}
            for(const [i,season]of ['spring','summer','autumn','winter'].entries()){EnvironmentArt.configure(season,'full',false);for(let y=0;y<3;y++)for(let x=0;x<3;x++){const key=y===1?'road_h':'grass1',a=defaultCatalog[key];EnvironmentArt.tile(sc,images[a.img],a,key,i*300+x*90,y*90,90,90);}EnvironmentArt.tile(sc,images.field,defaultCatalog.palms,'palms',i*300+90,120,110,110);sc.fillStyle='#fff';sc.fillText(season,i*300+100,310);}
            const overlay=document.createElement('canvas');overlay.width=1200;overlay.height=240;const oc=overlay.getContext('2d');for(const [i,kind]of ['clear','cloud','fog','rain','snow','thunder'].entries()){oc.fillStyle='#8aac6d';oc.fillRect(i*200,0,200,240);oc.save();oc.translate(i*200,0);oc.beginPath();oc.rect(0,0,200,240);oc.clip();EnvironmentArt.weather(oc,200,210,{kind},1,false);oc.restore();oc.fillStyle='#fff';oc.fillText(kind,i*200+70,230);}
            const inside=document.createElement('canvas');inside.width=200;inside.height=200;const ic=inside.getContext('2d');EnvironmentArt.weather(ic,200,200,{kind:'rain'},1,true);if(ic.getImageData(0,0,200,200).data.some(n=>n))throw Error('weather indoors');
            const performanceCanvas=document.createElement('canvas');performanceCanvas.width=200;performanceCanvas.height=200;const pc=performanceCanvas.getContext('2d');
            const started=performance.now();for(let i=0;i<100;i++){EnvironmentArt.configure('winter','full',false);EnvironmentArt.tile(pc,images.terrain,defaultCatalog.grass1,'grass1',0,0,60,60);for(const skin of skins)EnvironmentArt.character(pc,skin,dirs[i%8],10,100,40,70,i%4,true);}const elapsed=performance.now()-started;
            const maps={},original=JSON.stringify(g);for(const where of ['home','casino']){const clone=structuredClone(g),map=document.createElement('canvas');map.width=800;map.height=480;
                if(where==='home'){clone.home={...clone.home,inside:true,room:{x:6,y:7,dir:'up'}};NativeHomeInterior.draw(map.getContext('2d'),800,480,clone);}else{clone.casino.inside=true;NativeCasinoInterior.draw(map.getContext('2d'),800,480,clone);}maps[where]=map.toDataURL();}
            const outdoors=structuredClone(g);outdoors.island=island;outdoors.x=island.spawn.x;outdoors.y=island.spawn.y;outdoors.casino.inside=false;if(outdoors.home)outdoors.home.inside=false;NativeScene.draw(outdoors,performance.now()/1000,false);maps.island=document.getElementById('gameCanvas').toDataURL();
            if(JSON.stringify(g)!==original)throw Error('map renderer mutated the supplied world');
            return {sheets,seasons:seasons.toDataURL(),weather:overlay.toDataURL(),metrics,elapsed,maps};
            }catch(error){return {error:error.stack||String(error)};}
        }.toString()+')('+JSON.stringify(state.game)+','+JSON.stringify(require('./native_island').createIsland())+')');
        assert.equal(art.error,undefined);
        for(const [i,png]of art.sheets.entries())fs.writeFileSync(path.join(directory,'walk-'+i+'.png'),Buffer.from(png.split(',')[1],'base64'));for(const name of ['seasons','weather'])fs.writeFileSync(path.join(directory,name+'.png'),Buffer.from(art[name].split(',')[1],'base64'));
        for(const [name,png]of Object.entries(art.maps))fs.writeFileSync(path.join(directory,'map-'+name+'.png'),Buffer.from(png.split(',')[1],'base64'));
        checks.push('real generated island and home/casino owner renderers; original supplied world unchanged');
        assert.equal(art.metrics.length,14*8*4);checks.push('14 skins x 8 directions x 4 phases visible; indoor overlay empty; 100-frame load '+Math.round(art.elapsed)+'ms');
        const localeMatrix=process.argv.includes('--locale-matrix');
        if(previewSheets||localeMatrix){
            const routes=await evaluate('('+function(game,island,locales,matrix){
                const rows=[],shots=[],source=JSON.stringify(game),draw=EnvironmentArt.character,seen=[];
                EnvironmentArt.character=function(...args){const result=draw(...args);seen.push({skin:args[1],dir:args[2],frame:args[7],interior:args[8]===true,drawn:result});return result;};
                try{
                    for(const locale of locales){GameI18n.setLanguage(locale);const contact=document.createElement('canvas');contact.width=780;contact.height=1980;const contactContext=contact.getContext('2d');contactContext.imageSmoothingEnabled=false;
                    for(const skin of ExperimentalWordStartQuestions.appearances)for(const map of ['island','home','casino']){
                        const g=structuredClone(game);g.origin.appearance=skin;g.island=island;g.x=island.spawn.x;g.y=island.spawn.y;g.casino.inside=map==='casino';g.home={...g.home,inside:map==='home',room:{x:6,y:7,dir:'up'}};
                        if(map==='casino'){g.walk.roaming.target=NativeCasino.ID;g.walk.builder.target=NativeCasino.ID;}
                        EnvironmentArt.movement.clear();seen.length=0;NativeScene.draw(g,performance.now()/1000,false);
                        if(!seen.some(entry=>entry.skin===skin&&entry.drawn))throw Error('Missing actual '+map+' companion route: '+skin);
                        if(seen.some(entry=>entry.interior!==(map!=='island')))throw Error('Indoor art escaped its map boundary: '+map);
                        if(map==='casino')for(const npc of ['adventurer','builder','dealer'])if(!seen.some(entry=>entry.skin===npc&&entry.drawn&&entry.frame===0))throw Error('Missing stationary casino NPC: '+npc);
                        rows.push({locale,skin,map,actors:seen.slice()});const canvas=document.getElementById('gameCanvas'),column=['island','home','casino'].indexOf(map),row=ExperimentalWordStartQuestions.appearances.indexOf(skin);contactContext.drawImage(canvas,column*260,row*180,260,156);contactContext.fillStyle='#fff';contactContext.font='13px sans-serif';contactContext.fillText(locale+' / '+skin+' / '+map,column*260+4,row*180+174);
                        if(!matrix||locale===locales[0])shots.push({name:(matrix?locale+'-':'')+skin+'-'+map,png:canvas.toDataURL()});
                    }
                    if(matrix)shots.push({name:'matrix-'+locale,png:contact.toDataURL()});}
                    if(JSON.stringify(game)!==source)throw Error('Fixture source world changed');
                    return {rows,shots};
                }finally{EnvironmentArt.character=draw;}
            }+')('+JSON.stringify(state.game)+','+JSON.stringify(require('./native_island').createIsland())+','+JSON.stringify(localeMatrix?core.locales:['en'])+','+localeMatrix+')');
            mapRoutes=routes.rows;assert.equal(mapRoutes.length,33*(localeMatrix?7:1));
            for(const shot of routes.shots)fs.writeFileSync(path.join(directory,'draft-map-'+shot.name+'.png'),Buffer.from(shot.png.split(',')[1],'base64'));
            checks.push('11 eligible companion skins x actual island/home/casino routes; all 3 stationary NPC owner routes; fixture source unchanged');
        }
        const before=JSON.stringify(session.load().state);await evaluate('document.getElementById("environment-effects").value="light";document.getElementById("environment-effects").dispatchEvent(new Event("change"));true');
        await evaluate('window.requestAnimationFrame=()=>0;true');await sleep(200);const saved=await evaluate('localStorage.getItem("word-environment-preferences-v1")');assert.deepEqual(JSON.parse(saved),{mode:'manual',region:'tokyo',effects:'light'});assert.equal(calls,1);checks.push('settings stored separately, no automatic retry');
        async function reload(){const loaded=new Promise(r=>window.webContents.once('did-finish-load',r));window.webContents.reload();await loaded;await until(()=>evaluate('!!window.EnvironmentUI&&!document.getElementById("environment-refresh").disabled'));}
        await reload();assert.equal(calls,1);assert.equal(await evaluate('EnvironmentArt.walkPreviewStatus().enabled'),false);assert.equal(await evaluate('document.getElementById("environment-effects").value'),'light');assert.equal(await evaluate('document.getElementById("environment-mode").value'),'manual');checks.push('settings restored without API or GPS; weather observation and draft pack are not persisted');
        for(const code of [1,2,3]){if(code!==1)await reload();await evaluate('Object.defineProperty(navigator,"geolocation",{configurable:true,value:{getCurrentPosition(_ok,fail){fail({code:'+code+'});}}});document.getElementById("environment-mode").value="gps";document.getElementById("environment-mode").dispatchEvent(new Event("change"));document.getElementById("environment-refresh").click();true');const label={1:'denied',2:'location',3:'timeout'}[code];await until(()=>evaluate('document.getElementById("environment-status").textContent===(window.GAME_I18N_CATALOGS[GameI18n.language]?.["environment.'+label+'"]||EnvironmentLabels["environment.'+label+'"])'));checks.push('synthetic geolocation '+label);}
        await reload();await evaluate('Object.defineProperty(navigator,"geolocation",{configurable:true,value:{getCurrentPosition(ok){ok({coords:{latitude:35.712345,longitude:139.712345}});}}});document.getElementById("environment-refresh").click();true');await until(()=>calls===2);assert.deepEqual(receivedPoint,{latitude:35.7,longitude:139.7});checks.push('synthetic GPS success sends only rounded coordinates through actual IPC');
        await reload();remoteFailure='connection';await evaluate('document.getElementById("environment-mode").value="manual";document.getElementById("environment-mode").dispatchEvent(new Event("change"));document.getElementById("environment-refresh").click();true');await until(()=>calls===3);await until(()=>evaluate('document.getElementById("environment-status").textContent===(window.GAME_I18N_CATALOGS[GameI18n.language]?.["environment.connection"]||EnvironmentLabels["environment.connection"])'));checks.push('synthetic network failure remains local and playable');
        assert.deepEqual(errors,[]);fs.writeFileSync(path.join(directory,'report.json'),JSON.stringify({checks,errors,metrics:art.metrics,mapRoutes,loadMs:art.elapsed,realAPI:false,realLocation:false,model:0,tts:0,provisionalArt:!previewSheets,draftArt:!!previewSheets,approvedForGame:false,worldBytesBefore:before.length},null,2));console.log(JSON.stringify({directory,checks:checks.length,errors}));clearTimeout(watchdog);window.destroy();app.quit();
    }).catch(error=>{fs.writeFileSync(path.join(directory,'failure.json'),JSON.stringify({error:error.stack||String(error),checks,errors},null,2));console.error(directory,error);clearTimeout(watchdog);if(window&&!window.isDestroyed())window.destroy();app.exit(1);});
}
