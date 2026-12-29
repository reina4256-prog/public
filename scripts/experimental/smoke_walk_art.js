'use strict';
const fs=require('node:fs'),path=require('node:path');
if(!process.versions.electron){
    const environment={...process.env};delete environment.ELECTRON_RUN_AS_NODE;
    const child=require('node:child_process').spawn(require('electron'),[__filename,...process.argv.slice(2)],{env:environment,stdio:'inherit',windowsHide:true});
    child.on('exit',code=>process.exitCode=code??1);child.on('error',error=>{console.error(error.message);process.exitCode=1;});
}else{
    const {app,BrowserWindow,session}=require('electron'),assert=require('node:assert/strict');
    const root=path.resolve(__dirname,'../../docs/.local-history/verification-runs');
    const directory=fs.mkdtempSync(path.join(root,'walk-preview-renderer-'));
    app.disableHardwareAcceleration();app.setPath('userData',path.join(directory,'profile'));app.on('window-all-closed',()=>{});
    const errors=[],results=[],requests=[];let window;
    const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
    const evaluate=source=>window.webContents.executeJavaScript(source,true);
    function scoped(file){const resolved=path.resolve(file),relative=path.relative(root,resolved);if(relative.startsWith('..')||path.isAbsolute(relative))throw Error('Preview must be under local verification-runs');return resolved;}
    const watchdog=setTimeout(()=>{fs.writeFileSync(path.join(directory,'timeout.json'),JSON.stringify({results,errors}));app.exit(1);},180000);
    app.whenReady().then(async()=>{
        const at=process.argv.indexOf('--index');if(at<0||!process.argv[at+1])throw Error('Expected --index <prepared-index.json>');
        const input=JSON.parse(fs.readFileSync(scoped(process.argv[at+1]),'utf8').replace(/^\uFEFF/,''));
        const entries=(Array.isArray(input)?input:input.results).filter(entry=>entry.character&&entry.directory);
        assert.ok(entries.length>0&&entries.length<=28);
        const isolated=session.fromPartition('walk-preview-'+path.basename(directory));
        isolated.setPermissionCheckHandler(()=>false);isolated.setPermissionRequestHandler((_contents,_permission,reply)=>reply(false));
        isolated.webRequest.onBeforeRequest((details,reply)=>{
            const protocol=new URL(details.url).protocol,allowed=protocol==='file:'||protocol==='data:';
            if(!allowed)requests.push(details.url.split(':')[0]);reply({cancel:!allowed});
        });
        window=new BrowserWindow({show:false,width:1160,height:1100,useContentSize:true,webPreferences:{session:isolated,sandbox:true,nodeIntegration:false,contextIsolation:true,backgroundThrottling:false}});
        window.webContents.setWindowOpenHandler(()=>({action:'deny'}));window.webContents.setBackgroundThrottling(false);
        window.webContents.on('console-message',(_event,level,message)=>{if(level===3)errors.push(message);});
        async function media(value){
            let timer;try{await Promise.race([window.webContents.debugger.sendCommand('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value}]}),new Promise((_resolve,reject)=>{timer=setTimeout(()=>reject(Error('Media emulation timeout')),10000);})]);}finally{clearTimeout(timer);}
        }
        for(const [index,entry]of entries.entries()){
            const progress=stage=>fs.writeFileSync(path.join(directory,'progress.json'),JSON.stringify({index,character:entry.character,stage,completed:results.length}));
            progress('load');
            const manifest=JSON.parse(fs.readFileSync(scoped(path.join(entry.directory,'manifest.json')),'utf8').replace(/^\uFEFF/,''));
            assert.equal(manifest.character,entry.character);assert.equal(manifest.approvedForGame,false);assert.equal(manifest.physicalFootAnchorVerified,false);
            await window.loadFile(scoped(path.join(manifest.audit,'preview.html')));
            progress('loaded');
            if(!window.webContents.debugger.isAttached())window.webContents.debugger.attach('1.3');
            await media('no-preference');
            const image=await evaluate('('+async function(){
                const idle=[...document.querySelectorAll('.sprite:not(.cycle)')],cycles=[...document.querySelectorAll('.cycle')];
                if(idle.length!==8||cycles.length!==8)throw Error('Missing direction pairs');
                const css=getComputedStyle(cycles[0]).backgroundImage;if(!css.startsWith('url("data:image/png;base64,'))throw Error('Missing embedded image');
                const picture=new Image();picture.src=css.slice(5,-2);await picture.decode();
                if(idle.some(element=>element.getAnimations().length)||cycles.some(element=>element.getAnimations().length!==1))throw Error('Unexpected idle/cycle animations');
                return {width:picture.naturalWidth,height:picture.naturalHeight};
            }+')()');
            assert.equal(image.width,manifest.frames*manifest.cellSize);assert.equal(image.height,8*manifest.cellSize);
            progress('decoded');
            await window.webContents.capturePage();
            const screenshots=[];
            for(let phase=0;phase<manifest.frames;phase++){
                progress('phase '+phase);
                const positions=await evaluate('('+function(phase,frames){
                    const cycles=[...document.querySelectorAll('.cycle')];
                    for(const element of cycles){const animation=element.getAnimations()[0];animation.pause();animation.currentTime=(800/frames)*phase+1;}
                    // Computed styles flush the seek synchronously; capturePage requests the compositor paint.
                    // A hidden test window must not depend on a screen-driven requestAnimationFrame tick.
                    return cycles.map((element,row)=>({row,x:parseFloat(getComputedStyle(element).backgroundPositionX),y:parseFloat(getComputedStyle(element).backgroundPositionY),width:element.getBoundingClientRect().width,height:element.getBoundingClientRect().height}));
                }+')('+phase+','+manifest.frames+')');
                for(const position of positions){assert.equal(position.x,phase===0?0:-160*phase);assert.equal(position.y,position.row===0?0:-160*position.row);assert.equal(position.width,160);assert.equal(position.height,160);}
                const capture=await window.webContents.capturePage();assert.equal(capture.isEmpty(),false);
                const filename=index+'-'+entry.character+'-phase-'+phase+'.png';fs.writeFileSync(path.join(directory,filename),capture.toPNG());screenshots.push(filename);
            }
            // Test the actual page controls in a clean document, without the phase seek's WAAPI overrides.
            progress('controls clean reload');
            await window.loadFile(scoped(path.join(manifest.audit,'preview.html')));
            await evaluate('document.getElementById("pause").click();getComputedStyle(document.querySelector(".cycle")).animationPlayState');
            await sleep(60);
            const paused=await evaluate('document.querySelector(".cycle").getAnimations()[0].currentTime');await sleep(60);
            assert.equal(await evaluate('document.body.classList.contains("paused")'),true);
            assert.equal(await evaluate('document.querySelector(".cycle").getAnimations()[0].currentTime'),paused);
            await evaluate('document.getElementById("pause").click();true');await sleep(60);
            assert.ok(await evaluate('document.querySelector(".cycle").getAnimations()[0].currentTime')>paused);
            await media('reduce');
            await sleep(60);await window.webContents.capturePage();
            const reduced=await evaluate('({matches:matchMedia("(prefers-reduced-motion: reduce)").matches,rows:[...document.querySelectorAll(".cycle")].map(e=>{const style=getComputedStyle(e),name=style.animationName,x=parseFloat(style.backgroundPositionX);return {name,x,animations:e.getAnimations().length};})})');
            fs.writeFileSync(path.join(directory,index+'-reduced.json'),JSON.stringify(reduced,null,2));
            assert.equal(reduced.matches,true);for(const row of reduced.rows){assert.equal(row.animations,0);assert.equal(row.x,0);}
            results.push({character:entry.character,frames:manifest.frames,directions:8,phasePositions:manifest.frames*8,idle:true,pauseResume:true,reducedMotion:true,decodedBytes:image.width*image.height*4,screenshots,approvedForGame:false});
        }
        assert.deepEqual(errors,[]);assert.deepEqual(requests,[]);
        fs.writeFileSync(path.join(directory,'report.json'),JSON.stringify({results,errors,networkRequests:requests.length,userGameLaunched:false,model:0,tts:0,gps:0,gameAdoption:false,naturalCycleApproved:false},null,2));
        console.log(JSON.stringify({directory,sheets:results.length,phasePositions:results.reduce((sum,row)=>sum+row.phasePositions,0),errors}));
        clearTimeout(watchdog);window.destroy();app.quit();
    }).catch(error=>{fs.writeFileSync(path.join(directory,'failure.json'),JSON.stringify({error:error.stack||String(error),results,errors},null,2));console.error(directory,error);clearTimeout(watchdog);if(window&&!window.isDestroyed())window.destroy();app.exit(1);});
}
