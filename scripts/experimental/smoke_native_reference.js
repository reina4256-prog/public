'use strict';
const fs=require('node:fs'),path=require('node:path');
if(!process.versions.electron){const env={...process.env};delete env.ELECTRON_RUN_AS_NODE;const child=require('node:child_process').spawn(require('electron'),[__filename,...process.argv.slice(2)],{env,stdio:'inherit',windowsHide:true});child.on('exit',c=>process.exitCode=c??1);}
else{
    const {app}=require('electron'),assert=require('node:assert/strict'),crypto=require('node:crypto'),core=require('../../experimental_word_llm_native_runtime');
    const {createProfiles,createSession}=require('./native_store'),{createVoice}=require('./native_voice'),{openWindow}=require('./native_window');
    const root=path.resolve(__dirname,'../..'),directory=fs.mkdtempSync(path.join(root,'docs/.local-history/verification-runs/reference-')),checks=[],errors=[];
    const narrow=process.argv.includes('--narrow'),widths=narrow?[420]:[1200,720],height=narrow?560:850;
    const files=['experimental_word_llm_native_reference.js','experimental_word_llm_native_island_ui.js','experimental_word_llm_native_casino_ui.js','experimental_word_llm_native_island.html','experimental_word_llm_native_island.css','localization_catalog.js','scripts/experimental/smoke_native_reference.js'];
    const hashes=()=>Object.fromEntries(files.map(f=>[f,crypto.createHash('sha256').update(fs.readFileSync(path.join(root,f))).digest('hex')])),initialHashes=hashes();
    app.disableHardwareAcceleration();app.setPath('userData',path.join(directory,'profile'));app.on('window-all-closed',()=>{});
    let window,models=0,tts=0;const sleep=ms=>new Promise(r=>setTimeout(r,ms)),evaluate=s=>window.webContents.executeJavaScript(s,true);
    async function until(fn,limit=1000){for(let i=0;i<limit;i++){if(await fn())return;await sleep(30);}throw Error('Timeout');}
    async function submit(text){await evaluate('document.getElementById("input").value='+JSON.stringify(text)+';document.getElementById("compose").dispatchEvent(new Event("submit",{cancelable:true}));true');}
    const timer=setTimeout(()=>{fs.writeFileSync(path.join(directory,'timeout.json'),JSON.stringify({checks,errors}));app.exit(1);},900000);
    app.whenReady().then(async()=>{
        const file=path.join(root,'tests/experimental_word_llm_native_sealed.test.js'),req=require('node:module').createRequire(file),mod={exports:{}};
        new Function('require','module','__dirname',fs.readFileSync(file,'utf8')+'\nmodule.exports={connectionState,connectionPending};')(n=>n==='node:test'?{test(){}}:req(n),mod,path.dirname(file));
        for(const phase of ['room','wait'])for(const person of Object.keys(core.game.casino.PEOPLE)){
            const state=mod.exports[phase==='wait'?'connectionPending':'connectionState'](person);if(state.game.walk.encounter)state.game.walk.encounter.phase='done';
            const commands=JSON.stringify(state.game.casino.commands),sealed=JSON.stringify(state.game.casino.sealed),store=createProfiles(path.join(directory,phase,person,'save'));assert.ok(store.save(state).ok);
            const evidence=[];let creation=null;const session=createSession({store,record:e=>evidence.push(e),clock:()=>0,wallClock:()=>state.game.casino.now+10,responder:{cancel(){},dispose(){},async reply(packet){models++;assert.ok(creation,'Unexpected model');const proposal=structuredClone(state.turns.findLast(t=>t.result?.casino)?.result);proposal.reply='Saved test content.';proposal.interpretation={kind:'request',summary:'The player requested a saved card-game definition.'};proposal.memories=[];proposal.references=[];proposal.terms=[];proposal.casino={...structuredClone(creation),quote:packet.input};return {ok:true,proposal};}}});
            const voice=createVoice({directory:path.join(directory,phase,person,'voice'),session,fetcher:async()=>{tts++;throw Error('No TTS expected');}});
            let cancellations=0,warmups=0;const cancel=session.cancel,warmup=session.warmup;session.cancel=()=>{cancellations++;return cancel();};session.warmup=()=>{warmups++;return warmup();};
            window=openWindow(session,{show:false,voice});window.webContents.setBackgroundThrottling(false);window.webContents.on('console-message',event=>{if(event.level==='error')errors.push(event.message);});
            await new Promise(resolve=>window.webContents.once('did-finish-load',resolve));
            // A hidden native window may not receive Chromium animation frames.
            // Inject only into this temporary test window, before the application scripts.
            window.webContents.debugger.attach('1.3');await window.webContents.debugger.sendCommand('Page.enable');await window.webContents.debugger.sendCommand('Page.addScriptToEvaluateOnNewDocument',{source:'window.__frames=new Map();window.__frameId=0;window.__frameTime=0;window.requestAnimationFrame=f=>{const id=++__frameId;__frames.set(id,f);return id};window.cancelAnimationFrame=id=>__frames.delete(id);window.__advance=n=>{for(let i=0;i<n;i++){const q=[...__frames.values()];__frames.clear();__frameTime+=100;for(const f of q)f(__frameTime)}};'});
            await new Promise(resolve=>{window.webContents.once('did-finish-load',resolve);window.webContents.reload();});
            await until(()=>evaluate('!!window.NativeReferenceUI&&!document.getElementById("entry").hidden'));
            await evaluate('document.getElementById("logo").click();true');await until(()=>evaluate('!document.getElementById("continue-game").hidden'));
            await evaluate('document.getElementById("continue-game").click();true');await until(()=>evaluate('!document.getElementById("play").hidden'));
            await evaluate('Object.defineProperty(document,"hidden",{configurable:true,get:()=>false});document.hasFocus=()=>true;__advance(1);true');
            const calls=models;
            for(const locale of core.locales){
                await evaluate('document.getElementById("locale").value='+JSON.stringify(locale)+';document.getElementById("locale").dispatchEvent(new Event("change"));true');await until(()=>session.load().state.locale===locale);
                const catalog=require('../../locales/'+locale+'.json');
                for(const width of widths){window.setSize(width,height);
                    await submit(catalog['今のルールを見せて']);await until(()=>evaluate('NativeReferenceUI.opened'));
                    const warmed=warmups;await evaluate('document.getElementById("input").focus();true');await sleep(20);assert.equal(warmups,warmed);
                    assert.equal(await evaluate('document.querySelector("#native-reference>header strong").textContent'),catalog['カードブック']);
                    assert.ok(await evaluate('document.querySelector("#native-reference .native-reference-page").textContent.includes('+JSON.stringify(catalog['保存済みの内容です。編集や対戦操作は行いません。'])+')'));
                    const geometry=await evaluate('(()=>{const p=document.getElementById("native-reference").getBoundingClientRect(),w=document.getElementById("terrarium").getBoundingClientRect(),c=document.getElementById("chat-view").getBoundingClientRect(),b=document.querySelector(".native-reference-page").getBoundingClientRect();return {inside:p.left>=w.left&&p.right<=w.right+1,height:p.height,chat:c.height,body:b.height,visibleBody:Math.max(0,Math.min(b.bottom,p.bottom)-Math.max(b.top,p.top)),inView:p.top>=0&&p.bottom<=innerHeight&&c.top>=0&&c.bottom<=innerHeight};})()');assert.ok(geometry.inside&&geometry.height>100&&geometry.chat>100&&geometry.body>=36&&geometry.visibleBody>=36&&geometry.inView,JSON.stringify(geometry));
                    if(locale==='ja')fs.writeFileSync(path.join(directory,phase+'-'+person+'-book-'+width+'.png'),await window.webContents.capturePage().then(v=>v.toPNG()));
                    const original=core.game.casino.ruleLibrary(state.game.casino).groups.at(-1).text;
                    const pages=await evaluate('(()=>{let text="";for(let i=0;i<100;i++){text+=document.querySelector(".native-reference-page>p").textContent;const b=document.querySelector("#native-reference>nav:last-child button:last-child");if(b.disabled)break;b.click();}return text;})()');assert.equal(pages,original);
                    await evaluate('document.body.dispatchEvent(new KeyboardEvent("keydown",{key:"Escape",bubbles:true}));true');assert.equal(await evaluate('NativeReferenceUI.opened'),false);await evaluate('(async()=>NativeReferenceUI.open("rules",(await nativeMemory.load()).state))()');
                    await submit(catalog['デッキを見せて']);assert.ok((await evaluate('document.querySelector(".native-reference-page details p").textContent')).includes('20: '));
                    assert.equal(await evaluate('Array.from(document.querySelectorAll(".native-reference-page article button")).some(b=>b.textContent.includes("×3"))'),true);
                    await submit(catalog['カード一覧を見せて']);await evaluate('document.querySelector(".native-reference-page article button").click();true');assert.ok((await evaluate('document.querySelector(".native-reference-page pre").textContent')).includes('["card-'));assert.equal(await evaluate('!!document.querySelector(".native-reference-page canvas")'),true);
                    await submit(catalog['今あなたに頼める指示を教えて']);assert.equal(await evaluate('document.querySelector("#native-reference>header strong").textContent'),catalog['現在地で頼めること']);
                    if(phase==='wait')assert.ok((await evaluate('document.querySelector(".native-reference-page").textContent')).includes(catalog['現在の進行・選択を優先してください。']));
                    await submit(catalog['カードブックを閉じて']);assert.equal(await evaluate('NativeReferenceUI.opened'),false);
                    checks.push({phase,person,locale,width});console.log(JSON.stringify(checks.at(-1)));
                }
            }
            await until(()=>evidence.filter(e=>e.kind==='reference_input').length===35*widths.length);assert.ok(cancellations>=28*widths.length);assert.ok(evidence.filter(e=>e.kind==='reference_input').every(e=>e.reader==='local-ui'&&e.model===false&&core.locales.includes(e.locale)));assert.equal(models,calls);assert.equal(JSON.stringify(session.load().state.game.casino.commands),commands);assert.equal(JSON.stringify(session.load().state.game.casino.sealed),sealed);
            if(phase==='room'&&!narrow){
                // Use the actual renderer and native save path with synthetic model replies.
                await evaluate('document.getElementById("locale").value="ja";document.getElementById("locale").dispatchEvent(new Event("change"));true');await until(()=>session.load().state.locale==='ja');
                const c=state.game.casino,scope=core.game.casino.ruleLibrary(c);
                for(const request of [{kind:'deck',ids:scope.deck},{kind:'cards',cards:scope.cards.map((a,i)=>['card-'+(core.game.casino.library(c).cards.length+i+1),...a.slice(1)])},{kind:'rules',text:scope.groups.at(-1).text}]){
                    creation=request;const before=session.load().state.game.casino.commands.length;await submit(({deck:'デッキを組んで',cards:'思い出からカードを作って',rules:'新しいルールを作って'})[request.kind]);
                    await until(()=>evaluate('!document.getElementById("send").disabled'));assert.equal(session.load().state.game.casino.commands.length,before+1,await evaluate('document.getElementById("status").textContent'));assert.equal(await evaluate('NativeReferenceUI.opened'),true);
                    assert.ok((await evaluate('document.getElementById("conversation").textContent')).includes('Saved test content.'));assert.ok(await evaluate('document.querySelector(".native-reference-speech").textContent.includes("Saved test content.")&&document.querySelector(".native-reference-speech").getBoundingClientRect().height>0'));assert.equal(store.load().value.game.casino.commands.at(-1).request.kind,request.kind);await evaluate('NativeReferenceUI.close();true');checks.push({person,saved:request.kind});
                }
            }
            if(phase==='room'&&person==='adventurer'&&!narrow){
                // Drive real production frame code with a deterministic test clock.
                await evaluate('window.__draw=NativeScene.draw;NativeScene.draw=()=>{};window.__pending=Object.getOwnPropertyDescriptor(NativeVoiceUI,"pending");Object.defineProperty(NativeVoiceUI,"pending",{configurable:true,get:()=>true});__advance(950);Object.defineProperty(NativeVoiceUI,"pending",__pending);true');assert.equal(await evaluate('NativeReferenceUI.offered'),false);
                await evaluate('document.getElementById("input").value="draft";__advance(950);true');assert.equal(await evaluate('NativeReferenceUI.offered'),false);
                await evaluate('document.getElementById("input").value="";document.getElementById("pause").click();__advance(950);true');assert.equal(await evaluate('NativeReferenceUI.offered'),false);
                await evaluate('document.getElementById("pause").click();__advance(890);true');assert.equal(await evaluate('NativeReferenceUI.offered'),false);const bubble=await evaluate('document.getElementById("bubble").textContent'),focus=await evaluate('document.activeElement.id');
                await evaluate('__advance(30);true');assert.equal(await evaluate('NativeReferenceUI.offered'),true);assert.equal(await evaluate('NativeReferenceUI.opened'),false);assert.equal(await evaluate('document.getElementById("bubble").textContent'),bubble);assert.equal(await evaluate('document.activeElement.id'),focus);
                for(const locale of core.locales){await evaluate('document.getElementById("locale").value='+JSON.stringify(locale)+';document.getElementById("locale").dispatchEvent(new Event("change"));true');await until(()=>session.load().state.locale===locale);const expected=require('../../locales/'+locale+'.json')['今、{{0}}ができることをみせよっか？'].replace('{{0}}',state.character.self);await until(()=>evaluate('document.getElementById("native-help-offer").textContent.includes('+JSON.stringify(expected)+')'));assert.ok(await evaluate('(()=>{const r=document.getElementById("native-help-offer").getBoundingClientRect();return r.top>=0&&r.left>=0&&r.bottom<=innerHeight&&r.right<=innerWidth;})()'));}
                await evaluate('document.querySelector("#native-help-offer button:last-child").click();__advance(950);NativeScene.draw=__draw;__advance(1);true');assert.equal(await evaluate('NativeReferenceUI.offered'),false);checks.push({idle:'production frame/policy, simulated frame time, voice/draft/pause suppression, visible localized prompt without focus/bubble replacement, explicit decline without repeat'});
            }
            if(phase==='room'&&person==='building'&&!narrow){await evaluate('window.__draw=NativeScene.draw;NativeScene.draw=()=>{};__advance(950);true');assert.equal(await evaluate('NativeReferenceUI.offered'),true);const before=models;await submit('見せて');assert.equal(await evaluate('NativeReferenceUI.opened'),true);assert.equal(models,before);await evaluate('NativeReferenceUI.close();NativeScene.draw=__draw;__advance(1);true');checks.push({idle:'spoken-input equivalent affirmative text opens help without model call'});}
            if(phase==='wait'&&!narrow){await evaluate('window.__draw=NativeScene.draw;NativeScene.draw=()=>{};__advance(950);NativeScene.draw=__draw;__advance(1);true');assert.equal(await evaluate('NativeReferenceUI.offered'),false);}
            fs.writeFileSync(path.join(directory,phase+'-'+person+'.png'),await window.webContents.capturePage().then(v=>v.toPNG()));window.destroy();session.dispose();
        }
        assert.equal(tts,0);assert.deepEqual(errors,[]);assert.deepEqual(hashes(),initialHashes);fs.writeFileSync(path.join(directory,'summary.json'),JSON.stringify({checks,errors,hashes:initialHashes,models,tts,environment:'Hidden real native renderer and temporary disk, synthetic model replies and frame clock; no personal save or actual model/TTS'},null,2));console.log(JSON.stringify({directory,checks:checks.length,errors,models,tts}));clearTimeout(timer);app.exit(0);
    }).catch(error=>{errors.push(error.stack);fs.writeFileSync(path.join(directory,'summary.json'),JSON.stringify({checks,errors,hashes:initialHashes,models,tts},null,2));console.error(directory,error);clearTimeout(timer);app.exit(1);});
}
