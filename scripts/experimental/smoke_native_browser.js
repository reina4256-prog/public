'use strict';
const fs=require('node:fs'),path=require('node:path');
if(!process.versions.electron){const env={...process.env};delete env.ELECTRON_RUN_AS_NODE;require('node:child_process').spawn(require('electron'),[__filename,...process.argv.slice(2)],{env,stdio:'inherit',windowsHide:true}).on('exit',code=>process.exitCode=code??1);}
else{
    const {app,BrowserWindow}=require('electron'),assert=require('node:assert/strict'),crypto=require('node:crypto'),root=path.resolve(__dirname,'../..');
    const directory=fs.mkdtempSync(path.join(root,'docs/.local-history/verification-runs/browser-renderer-')),checks=[],errors=[],missing=[];
    app.disableHardwareAcceleration();app.setPath('userData',path.join(directory,'profile'));app.on('window-all-closed',()=>{});
    let window,server,step='start';const sleep=ms=>new Promise(r=>setTimeout(r,ms)),evaluate=s=>window.webContents.executeJavaScript(s,true);
    async function until(fn){for(let i=0;i<600;i++){if(await fn())return;await sleep(25);}throw Error('Timeout: '+step);}
    const timer=setTimeout(()=>{console.error(directory,'timeout',step);app.exit(1);},900000);
    app.whenReady().then(async()=>{
        const testFile=path.join(root,'tests/experimental_word_llm_native_shared.test.js'),req=require('node:module').createRequire(testFile),mod={exports:{}};
        new Function('require','module','__dirname',fs.readFileSync(testFile,'utf8'))(id=>id==='node:test'?{test(){}}:req(id),mod,path.dirname(testFile));const f=mod.exports;
        const manifest=JSON.parse(fs.readFileSync(path.resolve(process.argv.at(-1)),'utf8'));
        for(const person of ['dealer','adventurer','building']){
            const service=f.catalogService(),privateRoot=path.join(directory,person),key=crypto.randomBytes(32);let calls=0;
            const fetcher=async(url,opt={})=>{
                if(new URL(url).hostname==='securetoken.googleapis.com')return new Response(JSON.stringify({user_id:'Host',id_token:'Host',refresh_token:'refresh',expires_in:'3600'}));
                return service.fetcher(url,opt);
            };
            const net=require('node:net'),probe=net.createServer();await new Promise(r=>probe.listen(0,'127.0.0.1',r));const port=probe.address().port;await new Promise(r=>probe.close(r));const origin='http://127.0.0.1:'+port;
            const accounts=require('../../services/native-browser/accounts').createAccounts({directory:privateRoot,key,origin,catalogFactory:o=>require('./native_shared_catalog').createCatalog({...o,fetcher}),allowedEmails:['Host@example.test']});
            const store=require('./native_store').createCurrentProfiles(accounts.world('Host')),state=f.savedWorld(person);assert.ok(store.save(state).ok);
            const casino=require('../../experimental_word_llm_native_casino');
            let apiFactory=null,packet=null,apiClock=Date.now();
            const model={cancel(){},dispose(){},async reply(p){
                calls++;if(!p.casino)throw Error('Unexpected generation on browse or restore');const v=casino.unpackSupply(p.casino)||p.casino;
                return {ok:true,proposal:{reply:'Candidate',interpretation:{kind:'request',summary:'Cards'},memories:[],references:[],terms:[],action:null,focus:null,confirmation:null,casino:{kind:'cards',quote:p.input,cards:[['card-'+v.nextCard,v.album[0][0],'Browser candidate','0','[unit]攻撃力1300／防御力1100。']]}}};
            }};
            if(process.argv.includes('--gemini-mock'))apiFactory=require('../../services/native-browser/gemini').createGeminiFactory({directory:path.join(privateRoot,'mock-free-api'),key,apiKey:'synthetic-renderer-key',freeProjectConfirmed:true,clock:()=>apiClock,sleep:async ms=>{apiClock+=ms;},fetcher:async(_url,opt)=>{
                if(opt.method==='POST')return Response.json({id:'synthetic-renderer-result',status:'in_progress'});
                const result=await model.reply(packet);return Response.json({id:'synthetic-renderer-result',status:'completed',steps:[{type:'model_output',content:[{type:'text',text:JSON.stringify(result.proposal)}]}]});
            }});
            const responderFactory=(protocol,scope)=>{if(!apiFactory)return model;const api=apiFactory(protocol,scope);return {...api,reply:p=>{packet=p;return api.reply(p);}};};
            if(apiFactory)responderFactory.withReceipt=apiFactory.withReceipt;
            server=require('../../services/native-browser/http').createServer({directory:privateRoot,key,origin,accounts,assets:require('../../services/native-browser/assets').createAssets(root,manifest),runtimeFactory:a=>require('../../services/native-browser/runtime').createRuntime({...a,key,sessionOptions:{clock:()=>0,wallClock:()=>state.game.casino.now+10},responderFactory})});
            await new Promise(r=>server.listen(port,'127.0.0.1',r));
            window=new BrowserWindow({show:false,width:755,height:850,webPreferences:{nodeIntegration:false,contextIsolation:true,sandbox:true,partition:'browser-smoke-'+person}});window.webContents.setBackgroundThrottling(false);
            const pendingImages=new Set();
            window.webContents.session.webRequest.onBeforeRequest((d,done)=>{if(d.resourceType==='image'&&d.url.startsWith(origin))pendingImages.add(d.id);done({});});
            window.webContents.on('console-message',(_event,level,message)=>{if(level>=3)errors.push({step,message});});
            window.webContents.session.webRequest.onCompleted(d=>{pendingImages.delete(d.id);if(d.statusCode>=400&&d.url.startsWith(origin)&&!d.url.endsWith('/api/session'))missing.push({step,url:d.url,status:d.statusCode});});
            window.webContents.session.webRequest.onErrorOccurred(d=>{pendingImages.delete(d.id);if(d.resourceType==='image'&&d.url.startsWith(origin))errors.push({step,message:'Image request failed: '+d.error});});
            async function settleImages(){for(;;){await until(()=>pendingImages.size===0);await sleep(250);if(pendingImages.size===0)return;}}
            step=person+'/login';await window.loadURL(origin+'/account');await until(()=>evaluate('!document.querySelector("form").hidden'));
            await evaluate('document.getElementById("email").value="Host@example.test";document.getElementById("password").value="fixture";document.getElementById("login").click();true');
            await until(()=>evaluate('location.pathname==="/"&&!!window.NativeSharedUI&&document.readyState==="complete"'));
            async function enter(){await evaluate('document.getElementById("logo").click();true');await until(()=>evaluate('!document.getElementById("continue-game").hidden'));await evaluate('document.getElementById("continue-game").click();true');await until(()=>evaluate('!document.getElementById("play").hidden'));await until(()=>evaluate('Object.keys(images).length>0&&Object.values(images).every(i=>i.complete&&i.naturalWidth>0)'));}
            await enter();assert.equal(calls,0);
            for(const locale of ['ja','en','zh-CN','ru','es-ES','pt-BR','de']){
                step=person+'/'+locale+'/publication';const words=require('../../locales/'+locale+'.json');
                const changed=await evaluate('document.getElementById("locale").value='+JSON.stringify(locale)+';document.getElementById("locale").onchange().then(()=>nativeMemory.load())');assert.ok(changed.ok);
                await evaluate('GameI18n.setLanguage('+JSON.stringify(locale)+');NativeSharedUI.open('+JSON.stringify(changed.state)+',()=>{},'+JSON.stringify(words['talk.command.publish'])+').then(()=>true)');
                await until(()=>evaluate('!!document.querySelector(".shared-conversation input")&&!NativeSharedUI.busy'));
                await until(()=>evaluate('document.getElementById("native-card-generation-note")?.textContent==='+JSON.stringify(words['shared.worldCost'])));
                const say=async input=>{await until(()=>evaluate('!NativeSharedUI.busy'));await evaluate('(()=>{const f=document.querySelector(".shared-conversation");f.querySelector("input").value='+JSON.stringify(input)+';f.requestSubmit();})()');await until(()=>evaluate('!NativeSharedUI.busy'));};
                await say(words['talk.choose']+' 1');assert.ok((await evaluate('document.querySelector(".shared-output").textContent')).includes(words['talk.publishConfirm'].split('{{0}}')[0]));
                assert.equal(Object.keys(service.data.rules||{}).length,checks.filter(c=>c.person===person).length);
                await say(words['talk.yes']);assert.equal(calls,0);
                for(const width of [755,390]){window.setSize(width,850);await sleep(50);const box=await evaluate('(()=>{const r=document.querySelector(".shared-conversation input").getBoundingClientRect();return {left:r.left,right:r.right,width:innerWidth};})()');assert.ok(box.left>=0&&box.right<=box.width+1);}
                checks.push({person,locale,event:'HTTP login, isolated world, real conversation publication and narrow input; no model'});
                await evaluate('NativeSharedUI.close().then(()=>true)');
            }
            step=person+'/ordinary-candidate';window.setSize(390,850);
            await evaluate('document.getElementById("locale").value="en";document.getElementById("locale").dispatchEvent(new Event("change"));true');
            const compose=async input=>{await until(()=>evaluate('!document.getElementById("send").disabled'));await evaluate('document.getElementById("input").value='+JSON.stringify(input)+';document.getElementById("compose").requestSubmit();true');await until(()=>evaluate('!document.getElementById("send").disabled&&document.getElementById("input").value===""'));};
            await compose('Create cards');assert.equal(calls,0);await compose('Yes');assert.equal(calls,1);
            assert.ok((await evaluate('document.getElementById("native-card-failure-panel").textContent')).includes('Browser candidate'));
            await evaluate('document.getElementById("native-card-failure-panel").scrollTop=0;new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))');await sleep(500);
            const form=await evaluate('(()=>{const r=document.getElementById("send").getBoundingClientRect();return {bottom:r.bottom,height:innerHeight};})()');assert.ok(form.bottom<=form.height,JSON.stringify(form));
            fs.writeFileSync(path.join(directory,person+'-candidate-390.png'),(await window.webContents.capturePage()).toPNG());
            await compose(require('../../locales/en.json')['talk.command.save']);assert.equal(calls,1);
            step=person+'/reload';await settleImages();const reloaded=new Promise(resolve=>window.webContents.once('did-finish-load',resolve));window.reload();await reloaded;await until(()=>evaluate('location.pathname==="/"&&!!window.NativeSharedUI&&document.readyState==="complete"'));await enter();assert.equal(calls,1);
            step=person+'/owner-projection';const match=require('../../experimental_word_llm_native_sealed').create(1,n=>n-1);match.source={rival:{person}};
            const projected=require('../../services/native-browser/projection').projectState({game:{casino:{inside:true,sealed:[match]}}}).game;
            const board=await evaluate('(()=>{NativeSealedUI.render('+JSON.stringify(projected)+');return {owner:document.querySelectorAll("#native-sealed-table [data-zone=hand] .sealed-card").length,hidden:document.querySelectorAll("#native-sealed-table .sealed-hidden-hand span").length};})()');assert.ok(board.owner>0&&board.hidden>0,JSON.stringify(board));assert.equal(calls,1);
            checks.push({person,event:'active referee fixture renders from owner/public projection only; no private match sent'});
            assert.equal(Object.keys(service.data.rules).length,7);await settleImages();window.destroy();await new Promise(r=>server.close(r));server=null;await apiFactory?.close();
        }
        // A first unauthenticated session check is expected; all asset/game failures are retained.
        assert.deepEqual(missing,[]);assert.deepEqual(errors.filter(e=>!e.message.includes('401 (Unauthorized)')),[]);
        fs.writeFileSync(path.join(directory,'summary.json'),JSON.stringify({checks,errors,missing,geminiAdapter:process.argv.includes('--gemini-mock'),environment:'Hidden desktop Electron over actual loopback HTTP without preload; mocked Firebase and generator; no iPhone, TLS, live service or Pro login'},null,2));console.log(JSON.stringify({directory,checks:checks.length}));clearTimeout(timer);app.exit(0);
    }).catch(error=>{fs.writeFileSync(path.join(directory,'summary.json'),JSON.stringify({checks,errors,missing,step,error:error.stack},null,2));console.error(directory,step,error);server?.close();clearTimeout(timer);app.exit(1);});
}
