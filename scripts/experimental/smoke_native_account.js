'use strict';
const fs=require('node:fs'),path=require('node:path');
if(!process.versions.electron){const env={...process.env};delete env.ELECTRON_RUN_AS_NODE;require('node:child_process').spawn(require('electron'),[__filename],{env,stdio:'inherit',windowsHide:true}).on('exit',code=>process.exitCode=code??1);}
else{
    const {app,BrowserWindow,safeStorage}=require('electron'),assert=require('node:assert/strict'),crypto=require('node:crypto'),root=path.resolve(__dirname,'../..');
    const directory=fs.mkdtempSync(path.join(root,'docs/.local-history/verification-runs/account-renderer-')),checks=[],errors=[];
    app.disableHardwareAcceleration();app.setPath('userData',path.join(directory,'profile'));app.on('window-all-closed',()=>{});
    const sleep=ms=>new Promise(r=>setTimeout(r,ms));let current;
    async function until(fn){for(let i=0;i<400;i++){if(await fn())return;await sleep(25);}throw Error('Timeout');}
    const evaluate=s=>current.webContents.executeJavaScript(s,true);
    function result(ok,error){return new Response(JSON.stringify(ok?{localId:'Fixture',idToken:'test-id',refreshToken:'test-refresh',expiresIn:'3600'}:{error}),{status:ok?200:400});}
    const files=['native_account_window.js','native_account_ui.js','native_account_preload.js','native_account_vault.js','native_account.html','native_account.css','native_shared_catalog.js','native_window.js','native_preload.js','native_steam_account.js'].map(f=>'scripts/experimental/'+f);
    files.push('experimental_word_llm_native_island_ui.js','experimental_word_llm_native_shared_labels.js','localization_catalog.js');
    const hashes=()=>Object.fromEntries(files.map(f=>[f,crypto.createHash('sha256').update(fs.readFileSync(path.join(root,f))).digest('hex')]));
    const initial=hashes();let timer=setTimeout(()=>{fs.writeFileSync(path.join(directory,'timeout.json'),JSON.stringify({checks,errors}));app.exit(1);},180000);
    app.whenReady().then(async()=>{
        for(const [i,locale]of ['ja','en','zh-CN','ru','es-ES','pt-BR','de'].entries()){
            const world=path.join(directory,locale,'native-memory.json');fs.mkdirSync(path.dirname(world),{recursive:true});fs.writeFileSync(world,'Original world bytes; cards/decks/progress are not an account.');const before=fs.readFileSync(world);
            const vault=require('./native_account_vault').createVault(path.dirname(world),safeStorage),calls=[];
            const catalog=require('./native_shared_catalog').createCatalog({vault,fetcher:async(url,opt)=>{calls.push(new URL(url).pathname);return result(true);}});
            let ended=require('./native_account_window').openAccount(catalog,{show:false,locale,debug:true});await until(()=>{current=BrowserWindow.getAllWindows()[0];return !!current;});current.webContents.on('console-message',(_e,level,message)=>{if(level>=3)errors.push(message);});
            await until(()=>evaluate('document.querySelector("h1").textContent.length>0'));
            const c=require('../../locales/'+locale+'.json');assert.equal(await evaluate('document.querySelector("h1").textContent'),c['account.title']);
            fs.writeFileSync(path.join(directory,locale+'-form.png'),(await current.webContents.capturePage()).toPNG());
            await evaluate('document.getElementById("email").value="fixture@example.test";document.getElementById("password").value="fixture-password";'+(i%2?'document.getElementById("login").click();':'document.querySelector("form").requestSubmit();')+'true');
            await until(()=>evaluate('document.querySelector("form").hidden'));assert.equal(await evaluate('getComputedStyle(document.querySelector("form")).display'),'none');assert.equal(catalog.identity().uid,'Fixture');assert.equal(await evaluate('document.getElementById("password").value'),'');
            assert.equal(calls[0],i%2?'/v1/accounts:signInWithPassword':'/v1/accounts:signUp');assert.deepEqual(fs.readFileSync(world),before);
            for(const width of [520,380]){current.setSize(width,650);await sleep(35);assert.ok(await evaluate('document.documentElement.scrollWidth<=innerWidth+1'));}
            fs.writeFileSync(path.join(directory,locale+'.png'),(await current.webContents.capturePage()).toPNG());current.close();assert.equal(await ended,true);
            const resumed=require('./native_shared_catalog').createCatalog({vault,fetcher:async()=>new Response(JSON.stringify({user_id:'Fixture',id_token:'rotated',refresh_token:'rotated-refresh',expires_in:'3600'}))});
            assert.equal((await resumed.restore()).ok,true);assert.deepEqual(fs.readFileSync(world),before);checks.push({locale,event:'real protected credential persistence; registration/existing connection and restarted refresh; world bytes unchanged'});
        }
        const denied=require('./native_shared_catalog').createCatalog({steam:async()=>{throw Error('account');}}),end=require('./native_account_window').openAccount(denied,{show:false,locale:'ja'});
        await until(()=>{current=BrowserWindow.getAllWindows()[0];return !!current;});await until(()=>evaluate('document.querySelector("h1").textContent.length>0'));assert.equal(await evaluate('document.querySelector("form").hidden'),true);assert.equal(await evaluate('getComputedStyle(document.querySelector("form")).display'),'none');assert.ok(await evaluate('document.getElementById("status").textContent.includes("Steam")'));fs.writeFileSync(path.join(directory,'steam-failed.png'),(await current.webContents.capturePage()).toPNG());current.close();assert.equal(await end,false);checks.push({event:'Steam failure actually hides email/password fields in computed layout and never uses a trial account'});
        const failedRestore={restore:async()=>({ok:false,error:'connection',steam:false}),identity:()=>({uid:'Expired account still in memory'})};
        const failedWindow=require('./native_account_window').openAccount(failedRestore,{show:false,locale:'ja'});await until(()=>{current=BrowserWindow.getAllWindows()[0];return !!current;});await until(()=>evaluate('document.querySelector("h1").textContent.length>0'));current.close();assert.equal(await failedWindow,false);checks.push({event:'closing after failed restoration never treats a stale in-memory UID as successful connection'});
        const fixture=path.join(root,'tests/experimental_word_llm_native_shared.test.js'),req=require('node:module').createRequire(fixture),m={exports:{}};
        new Function('require','module','__dirname',fs.readFileSync(fixture,'utf8'))(id=>id==='node:test'?{test(){}}:req(id),m,path.dirname(fixture));
        for(const person of ['dealer','adventurer','building']){
            const store=require('./native_store').createProfiles(path.join(directory,'title-'+person)),original=m.exports.savedWorld(person);assert.ok(store.save(original).ok);
            let attempts=0;const catalog=require('./native_shared_catalog').createCatalog({vault:require('./native_account_vault').createVault(path.join(directory,'title-account-'+person),safeStorage),fetcher:async()=>{attempts++;return result(true);}});
            const session=require('./native_store').createSession({store,clock:()=>0,wallClock:()=>original.game.casino.now+10,responder:{cancel(){},dispose(){},reply(){throw Error('No generation allowed');}}});
            const main=require('./native_window').openWindow(session,{show:false,account:catalog});current=main;main.webContents.setBackgroundThrottling(false);
            await until(()=>evaluate('!!window.nativeMemory&&document.readyState==="complete"'));assert.equal((await evaluate('nativeMemory.create({},"ja",[])')).error,'account');
            await evaluate('document.getElementById("logo").click();true');await until(()=>evaluate('!document.getElementById("continue-game").hidden'));await evaluate('document.getElementById("continue-game").click();true');await until(()=>evaluate('!document.getElementById("play").hidden'));assert.equal(BrowserWindow.getAllWindows().length,1);assert.equal(attempts,0);
            await evaluate('document.getElementById("back-title").click();true');await until(()=>evaluate('!document.getElementById("title-menu").hidden'));await evaluate('document.getElementById("new-game").click();true');
            await until(()=>BrowserWindow.getAllWindows().some(w=>w!==main));current=BrowserWindow.getAllWindows().find(w=>w!==main);await until(()=>evaluate('document.querySelector("h1").textContent.length>0'));
            current.close();current=main;await sleep(75);assert.equal(await evaluate('document.getElementById("questions").hidden'),true);
            await evaluate('document.getElementById("new-game").click();true');await until(()=>BrowserWindow.getAllWindows().some(w=>w!==main));current=BrowserWindow.getAllWindows().find(w=>w!==main);await until(()=>evaluate('document.querySelector("h1").textContent.length>0'));
            await evaluate('document.getElementById("email").value="fixture@example.test";document.getElementById("password").value="fixture-password";document.querySelector("form").requestSubmit();true');await until(()=>evaluate('document.querySelector("form").hidden'));current.close();current=main;await until(()=>evaluate('!document.getElementById("questions").hidden'));assert.equal(attempts,1);
            assert.equal(await evaluate('nativeMemory.accountSetup("ja")'),true);assert.equal(BrowserWindow.getAllWindows().length,1);
            checks.push({person,event:'continue never prompts; direct unconnected create refused; new game cancel waits; registration precedes questions; connected setup does not reopen'});main.destroy();session.dispose();await sleep(50);
        }
        assert.deepEqual(hashes(),initial);assert.deepEqual(errors,[]);clearTimeout(timer);fs.writeFileSync(path.join(directory,'summary.json'),JSON.stringify({checks,errors,hashes:initial,environment:'Hidden Electron and real OS safeStorage/IPC/disk; mock authentication REST; no real account, Steam client or service deployment'},null,2));console.log(JSON.stringify({directory,checks:checks.length,errors}));app.exit(0);
    }).catch(e=>{clearTimeout(timer);fs.writeFileSync(path.join(directory,'failure.json'),JSON.stringify({error:e.stack,checks,errors}));console.error(directory,e.stack);app.exit(1);});
}
