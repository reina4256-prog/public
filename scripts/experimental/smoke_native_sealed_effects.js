'use strict';
// Isolated production card renderer. No native session, model, TTS or personal save.
const fs=require('node:fs'),path=require('node:path');
if(!process.versions.electron){
    const env={...process.env};delete env.ELECTRON_RUN_AS_NODE;
    const child=require('node:child_process').spawn(require('electron'),[__filename],{env,stdio:'inherit',windowsHide:true});
    child.on('exit',code=>process.exitCode=code??1);
}else{
    const {app,BrowserWindow}=require('electron'),assert=require('node:assert/strict'),crypto=require('node:crypto');
    const root=path.resolve(__dirname,'../..'),directory=fs.mkdtempSync(path.join(root,'docs/.local-history/verification-runs/sealed-effects-'));
    const read=file=>fs.readFileSync(path.join(root,file),'utf8'),sealed=require('../../experimental_word_llm_native_sealed'),core=require('../../experimental_word_llm_native_runtime');
    const files=['scripts/experimental/smoke_native_sealed_effects.js','experimental_word_llm_native_sealed.js','experimental_word_llm_native_authored.js','experimental_word_llm_native_sealed_ui.js','experimental_word_llm_native_sealed_labels.js','experimental_word_llm_native_island.css','localization_catalog.js','tests/experimental_word_llm_native_sealed.test.js',...core.locales.map(l=>'locales/'+l+'.json')];
    const hashes=Object.fromEntries(files.map(file=>[file,crypto.createHash('sha256').update(read(file)).digest('hex')])),checks=[],errors=[];
    app.disableHardwareAcceleration();app.setPath('userData',path.join(directory,'profile'));
    let window;const evaluate=s=>window.webContents.executeJavaScript(s,true);
    const timer=setTimeout(()=>{fs.writeFileSync(path.join(directory,'timeout.json'),JSON.stringify({checks,errors}));app.exit(1);},180000);
    app.whenReady().then(async()=>{
        const file=path.join(root,'tests/experimental_word_llm_native_sealed.test.js'),req=require('node:module').createRequire(file),mod={exports:{}};
        new Function('require','module','__dirname',read('tests/experimental_word_llm_native_sealed.test.js')+'\nmodule.exports={graveEffectMatch};')(name=>name==='node:test'?{test(){}}:req(name),mod,path.dirname(file));
        window=new BrowserWindow({show:false,width:1200,height:850,webPreferences:{backgroundThrottling:false}});
        window.webContents.on('console-message',event=>{if(event.level==='error')errors.push(event.message);});
        await window.loadURL('data:text/html;charset=utf-8,'+encodeURIComponent('<!doctype html><html><head><meta charset="utf-8"><style>'+read('experimental_word_llm_native_island.css')+'</style></head><body><div id="terrarium"></div></body></html>'));
        await evaluate(read('localization_catalog.js'));await evaluate(read('experimental_word_llm_native_sealed_labels.js'));
        await evaluate('window.GameI18n={language:"ja",translate:s=>s};window.NativeCasino={PEOPLE:'+JSON.stringify(core.game.casino.PEOPLE)+'};');
        await evaluate(read('experimental_word_llm_native_sealed_ui.js'));
        for(const person of ['dealer','adventurer','building']){
            const m=mod.exports.graveEffectMatch(person),original=JSON.stringify(m);assert.ok(sealed.valid(m));
            const view=sealed.view(m,'c');view.c.hand=[];
            view.n.grave=m.order.n.map(i=>({id:'n'+i,card:sealed.definition(m,'n'+i)}));
            const fake={casino:{inside:true,sealed:[m]}};
            for(const locale of core.locales){
                const catalog=require('../../locales/'+locale+'.json'),expected=view.n.grave.map(c=>catalog['sealed.effect.'+c.card[7]]);
                await evaluate('GameI18n.language='+JSON.stringify(locale)+';GameI18n.translate=s=>GAME_I18N_CATALOGS?.[GameI18n.language]?.[s]||s;document.documentElement.lang='+JSON.stringify(locale)+';window.NativeSealed={view:()=>('+JSON.stringify(view)+'),authored:{COMEBACK_TEXT:{},CONNECT_TEXT:{}}};NativeSealedUI.reset();NativeSealedUI.render('+JSON.stringify(fake)+');');
                for(const width of [1200,420]){
                    window.setSize(width,850);
                    const shown=await evaluate('(()=>{const cards=[...document.querySelectorAll(".sealed-card")].filter(n=>n.dataset.instance.startsWith("n"));for(const c of cards){c.parentElement.parentElement.open=true;c.querySelector("details").open=true;}return cards.map(c=>{const p=c.querySelector(":scope > details > p");return {text:p.textContent,height:p.getBoundingClientRect().height};});})()');
                    assert.deepEqual(shown.map(c=>c.text),expected);assert.ok(shown.every(c=>c.height>0&&!c.text.includes('sealed.effect.')));
                    assert.equal(await evaluate('document.querySelectorAll(".sealed-hidden-hand canvas,.sealed-hidden-hand details,.sealed-side[data-side=n] details").length'),0);
                    checks.push({person,locale,width,cards:shown.length});
                }
            }
            assert.equal(JSON.stringify(m),original);
        }
        assert.deepEqual(errors,[]);fs.writeFileSync(path.join(directory,'summary.json'),JSON.stringify({checks,errors,hashes,environment:'Hidden Electron; production UI/CSS/catalogs, compiled public projection gallery; no session/save IPC/model/TTS; not a legal gameplay replay'},null,2));
        console.log(JSON.stringify({directory,checks:checks.length,errors}));clearTimeout(timer);window.destroy();app.exit(0);
    }).catch(error=>{errors.push(error.stack);fs.writeFileSync(path.join(directory,'summary.json'),JSON.stringify({checks,errors,hashes},null,2));console.error(directory,error);clearTimeout(timer);app.exit(1);});
}
