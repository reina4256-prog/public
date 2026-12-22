'use strict';
// Synthetic history and isolated Electron profile only. No personal saves/APIs.
const fs=require('node:fs'),path=require('node:path'),cp=require('node:child_process');
if(!process.versions.electron){const env={...process.env};delete env.ELECTRON_RUN_AS_NODE;
    const child=cp.spawn(require('electron'),[__filename,...process.argv.slice(2)],{env,stdio:'inherit',windowsHide:true});
    child.on('exit',code=>process.exitCode=code??1);child.on('error',e=>{console.error(e);process.exitCode=1;});
}else{
    const assert=require('node:assert/strict'),Module=require('node:module'),{app}=require('electron'),root=path.resolve(__dirname,'../..');
    const baseline=process.argv.includes('--baseline'),fixtureAt=process.argv.indexOf('--fixture');
    const directory=fs.mkdtempSync(path.join(root,'docs/.local-history/verification-runs/native-casino-frame-'));
    if(baseline)for(const name of ['experimental_word_llm_native.js','experimental_word_llm_native_runtime.js','scripts/experimental/native_store.js']){
        const filename=path.join(root,name),m=new Module(filename,module);m.filename=filename;m.paths=Module._nodeModulePaths(path.dirname(filename));require.cache[filename]=m;
        m._compile(cp.execFileSync('git',['show','d65c9bc:'+name],{cwd:root,encoding:'utf8',maxBuffer:1024*1024}),filename);
    }
    const core=require('../../experimental_word_llm_native_runtime'),{createProfiles,createSession}=require('./native_store');
    app.commandLine.appendSwitch('disable-renderer-backgrounding');app.commandLine.appendSwitch('disable-backgrounding-occluded-windows');app.commandLine.appendSwitch('disable-background-timer-throttling');
    app.disableHardwareAcceleration();app.setPath('userData',path.join(directory,'profile'));app.on('window-all-closed',()=>{});
    let window,session,redraw,gate=false,releaseGate=null,active=0,maxActive=0,clock=0,calls=0,fail=false,failedBefore=null,failedAfter=null;
    const samples=[],saves=[],errors=[],checks=[],sleep=ms=>new Promise(r=>setTimeout(r,ms));
    const sources=['experimental_word_llm_native.js','experimental_word_llm_native_runtime.js','experimental_word_llm_native_island_ui.js','scripts/experimental/native_store.js',path.relative(root,__filename).replace(/\\/g,'/')];
    const hashes=Object.fromEntries(sources.map(name=>[name,require('node:crypto').createHash('sha256').update(baseline&&name!==sources.at(-1)?cp.execFileSync('git',['show','d65c9bc:'+name],{cwd:root}):fs.readFileSync(path.join(root,name))).digest('hex')]));
    const evaluate=s=>window.webContents.executeJavaScript(s,true),until=async fn=>{for(let i=0;i<1500;i++){if(await fn())return;await sleep(20);}throw Error('Timeout');};
    const timer=setTimeout(()=>{fs.writeFileSync(path.join(directory,'timeout.json'),JSON.stringify({samples,saves,checks}));app.exit(1);},600000);
    const summary=ok=>({ok,directory,baseline,fixture:fixtureAt>=0?process.argv[fixtureAt+1]:path.join(directory,'fixture.json'),hashes,checks,errors,samples,saves,maxActive,realModelCalls:0,realTtsCalls:0,mockModelCalls:calls,hardwareAcceleration:false});
    function response(p,casino){return {reply:'I will follow this request.',interpretation:{kind:'request',summary:'A synthetic movement request.'},memories:[],references:[],terms:[],action:null,focus:null,confirmation:null,casino};}
    app.whenReady().then(async()=>{
        let initial;
        if(fixtureAt>=0)initial=JSON.parse(fs.readFileSync(process.argv[fixtureAt+1],'utf8'));
        else{
            const file=path.join(root,'tests/experimental_word_llm_native_game.test.js'),req=Module.createRequire(file),m={exports:{}};
            new Function('require','module',fs.readFileSync(file,'utf8')+'\nmodule.exports={casinoMatchFixture};')(name=>name==='node:test'?{test(){}}:req(name),m);
            initial=m.exports.casinoMatchFixture();
            function add(input,casino){const b=core.begin(initial,input,'en',Date.UTC(2026,11,23)+initial.turns.length);initial=core.finish(b.state,b.packet.id,b.state.revision,response(b.packet,typeof casino==='function'?casino(b.packet):casino));}
            while(initial.game.casino.commands.length<203)add('Use a card',p=>({kind:'play',quote:p.input,board:p.casino.match.board,finished:false,winner:null}));
            add('Stop the card match',{kind:'stop',quote:'Stop the card match'});add('Exit the casino',{kind:'exit',quote:'Exit the casino'});
            for(let i=0;i<5000&&initial.game.casino.travel;i++)core.game.tick(initial.game,.1);
            while(initial.turns.length<398)add('Hello',null);
            Object.assign(initial.game,{x:initial.game.island.spawn.x,y:initial.game.island.spawn.y});
            fs.writeFileSync(path.join(directory,'fixture.json'),JSON.stringify(initial));
        }
        // Use a reachable distant node so the probe contains repeated movement
        // saves instead of finishing at the nearby spawn in two updates.
        const g=initial.game,door=g.casino.site.door,nodes=core.game.walk.graph(g).slice().sort((a,b)=>Math.hypot(b.x/800-door.x,b.y/480-door.y)-Math.hypot(a.x/800-door.x,a.y/480-door.y));
        for(const n of nodes){g.x=n.x/800;g.y=n.y/480;if(core.game.walk.plan(g,core.game.casino.ID,true))break;}
        assert.ok(core.validState(initial));
        const disk=createProfiles(path.join(directory,'save'));assert.ok(disk.save(initial).ok);
        const store={load:()=>disk.load(),list:()=>disk.list(),select:id=>disk.select(id),save(value){const start=performance.now();if(fail){failedBefore=fs.readFileSync(disk.file);fs.mkdirSync(disk.file+'.tmp');}
            const result=disk.save(value);saves.push({ms:performance.now()-start,ok:result.ok,reason:result.reason});
            if(fail){failedAfter=fs.readFileSync(disk.file);fs.rmdirSync(disk.file+'.tmp');fail=false;}return result;}};
        const options={store,clock:()=>clock,wallClock:()=>Math.max(Date.UTC(2026,11,23),initial.game.absence?.now||0),responder:{cancel(){},dispose(){},async reply(p){calls++;return {ok:true,proposal:response(p,{kind:'enter',quote:p.input})};}}};
        session=createSession(options);const pulse=session.pulse;
        session.pulse=async paused=>{active++;maxActive=Math.max(maxActive,active);try{if(gate)await new Promise(resolve=>releaseGate=resolve);clock+=100;const start=performance.now(),result=pulse(paused);
            if(!paused)samples.push({ms:performance.now()-start,ok:result.ok,travel:!!result.game?.casino?.travel});return result;}finally{active--;}};
        if(baseline){const overrides=new Map();for(const name of sources.slice(0,3)){const target=path.join(directory,path.basename(name));fs.writeFileSync(target,cp.execFileSync('git',['show','d65c9bc:'+name],{cwd:root}));overrides.set(require('node:url').pathToFileURL(path.join(root,name)).href,require('node:url').pathToFileURL(target).href);}
            require('electron').session.defaultSession.webRequest.onBeforeRequest({urls:['file:///*']},(details,callback)=>callback(overrides.has(details.url)?{redirectURL:overrides.get(details.url)}:{}));}
        window=require('./native_window').openWindow(session,{show:false});window.webContents.setBackgroundThrottling(false);
        // Hidden-window compositor needs explicit invalidation; identical for
        // both revisions. This is an isolated renderer test, not physical FPS.
        redraw=setInterval(()=>{if(window&&!window.isDestroyed())window.webContents.invalidate();},16);
        window.webContents.on('console-message',(_e,level,message)=>{if(level===3)errors.push(message);});
        await until(()=>evaluate('!document.getElementById("entry").hidden'));await evaluate('document.getElementById("logo").click()');
        await until(()=>evaluate('!document.getElementById("continue-game").hidden'));await evaluate('document.getElementById("continue-game").click()');await until(()=>evaluate('!document.getElementById("play").hidden'));
        // DOM input timers and actual scene draw calls run in the renderer,
        // independent of main-process IPC timing and an observer's own RAF.
        await evaluate(`window.perfDraw=[];window.perfInput=[];window.perfRaf=0;(function track(){window.perfRaf++;requestAnimationFrame(track);})();{const draw=NativeScene.draw;NativeScene.draw=(...a)=>{window.perfDraw.push(performance.now());return draw.apply(NativeScene,a);};}true`);
        gate=true;await until(()=>releaseGate!==null);const countBefore=await evaluate('window.perfDraw.length');
        const latency=await evaluate(`new Promise(resolve=>{const start=performance.now();setTimeout(()=>{const input=document.getElementById('input');input.value='draft';input.dispatchEvent(new Event('input'));window.perfInput.push(performance.now()-start);resolve({ms:performance.now()-start,value:input.value});},30);})`);
        for(let i=0;i<6;i++){window.webContents.invalidate();await window.webContents.capturePage();await sleep(400);}const drawsWhilePending=(await evaluate('window.perfDraw.length'))-countBefore;
        checks.push({kind:'pending-ipc-input-and-draw',latency,drawsWhilePending,environment:await evaluate('({hidden:document.hidden,visibility:document.visibilityState,raf:window.perfRaf,draws:window.perfDraw.length,source:performance.getEntriesByType("resource").find(r=>r.name.includes("island_ui.js"))?.name})')});
        assert.equal(latency.value,'draft');if(!baseline)assert.ok(drawsWhilePending>=2,'scene must paint while IPC is pending');
        gate=false;releaseGate();releaseGate=null;await until(()=>active===0);
        await evaluate('document.getElementById("input").value="";document.getElementById("input").dispatchEvent(new Event("input"));true');
        const started=performance.now();await evaluate('document.getElementById("input").value="Enter the casino";document.getElementById("send").click();true');
        await until(()=>session.load().state.turns.at(-1).status==='complete'&&session.load().state.turns.at(-1).result?.casino?.kind==='enter');
        checks.push({kind:'accepted-input-ms',ms:performance.now()-started});await until(()=>samples.filter(s=>s.travel).length>=5);
        await evaluate('document.getElementById("input").value="hold draft";document.getElementById("input").dispatchEvent(new Event("input"));true');await until(()=>active===0);
        const times=await evaluate('window.perfDraw');checks.push({kind:'scene-frame-gaps',count:times.length,maxMs:Math.max(...times.slice(1).map((t,i)=>t-times[i])),spanMs:times.at(-1)-times[0]});
        assert.equal(maxActive,1);
        if(!baseline)for(const locale of core.locales)for(const width of [1160,420]){window.setSize(width,850);await evaluate('document.getElementById("locale").value='+JSON.stringify(locale)+';document.getElementById("locale").dispatchEvent(new Event("change"));true');
            await until(()=>evaluate('document.documentElement.lang==='+JSON.stringify(locale)));await evaluate('document.getElementById("input").scrollIntoView({block:"nearest"});new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))');
            const fit=await evaluate('(()=>{const r=document.getElementById("input").getBoundingClientRect();return {left:r.left,right:r.right,top:r.top,bottom:r.bottom,width:innerWidth,height:innerHeight};})()');
            checks.push({kind:'localized-input-access',locale,width,fit});assert.ok(fit.left>=0&&fit.right<=fit.width+1&&fit.top>=0&&fit.bottom<=fit.height+1,locale+'/'+width);
            window.webContents.invalidate();await sleep(100);await window.webContents.capturePage();fs.writeFileSync(path.join(directory,locale+'-'+width+'.png'),(await window.webContents.capturePage()).toPNG());}
        await evaluate('window.requestAnimationFrame=()=>0;document.addEventListener("visibilitychange",event=>event.stopImmediatePropagation(),true);window.NativeVoiceUI.stop();true');await sleep(300);await until(()=>active===0);
        const before=session.load().state;fail=true;clock+=100;const rejected=pulse(false);assert.equal(rejected.error,'save');assert.equal(rejected.game,undefined);assert.deepEqual(failedBefore,failedAfter);assert.equal(session.load().error,'save');
        checks.push({kind:'failed-movement-not-published',ok:true});window.destroy();await sleep(100);session=createSession(options);const resumed=session.load();assert.ok(resumed.ok);assert.ok(resumed.state.game.casino.travel.paused);assert.equal(calls,1);
        assert.deepEqual(resumed.state.turns,before.turns);assert.deepEqual(resumed.state.game.casino.commands,before.game.casino.commands);assert.ok(fs.existsSync(disk.file+'.backup'));
        checks.push({kind:'fresh-session-stops-travel-preserves-history-no-model-replay',ok:true});assert.deepEqual(errors,[]);
        fs.writeFileSync(path.join(directory,'summary.json'),JSON.stringify(summary(true),null,2));console.log(JSON.stringify(summary(true)));clearInterval(redraw);clearTimeout(timer);app.exit(0);
    }).catch(e=>{errors.push(e.stack||String(e));fs.writeFileSync(path.join(directory,'summary.json'),JSON.stringify(summary(false),null,2));console.error(e.stack);console.log(directory);clearInterval(redraw);clearTimeout(timer);app.exit(1);});
}
