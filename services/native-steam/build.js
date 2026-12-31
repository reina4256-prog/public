'use strict';
// New allowlisted folder. No profile, voice vault, CLI login, or local evidence.
const fs=require('node:fs'),path=require('node:path'),cp=require('node:child_process'),crypto=require('node:crypto');
const ROOT=path.resolve(__dirname,'../..');
const RUNTIME_FILES=new Set(['chrome_100_percent.pak','chrome_200_percent.pak','d3dcompiler_47.dll','dxcompiler.dll','dxil.dll','electron.exe','ffmpeg.dll','icudtl.dat','libEGL.dll','libGLESv2.dll','LICENSE','LICENSES.chromium.html','resources.pak','snapshot_blob.bin','v8_context_snapshot.bin','version','vk_swiftshader.dll','vk_swiftshader_icd.json','vulkan-1.dll','resources/default_app.asar']);
function runtimeFile(file){return RUNTIME_FILES.has(file)||/^locales\/[A-Za-z0-9-]+\.pak$/.test(file);}
function build(){
    const base=require('../native-browser/build').build(),directory=base.directory;
    const tracked=new Set(cp.execFileSync('git',['ls-files','-z'],{cwd:ROOT,encoding:'utf8',maxBuffer:16*1024*1024}).split('\0'));
    const added=['services/native-steam/sdk.js','services/native-steam/wire.js','scripts/experimental/native_shared_steam.js','scripts/experimental/native_ai_setup.js'];
    const sources=new Set(),queue=[];
    function add(file){if(sources.has(file))return;if(!tracked.has(file)&&!added.includes(file))throw Error('source');sources.add(file);queue.push(file);}
    for(const file of ['scripts/experimental/native_electron.js','scripts/experimental/native_preload.js','scripts/experimental/native_window.js',...added])add(file);
    for(let i=0;i<queue.length;i++){
        const file=queue[i],source=fs.readFileSync(path.join(ROOT,file),'utf8');
        for(const m of source.matchAll(/require\(\s*['"](\.[^'"]+)['"]\s*\)/g)){
            const name=path.posix.normalize(path.posix.join(path.posix.dirname(file),m[1])),found=[name,name+'.js',name+'.json',name+'/index.js'].find(p=>fs.existsSync(path.join(ROOT,p))&&fs.statSync(path.join(ROOT,p)).isFile());if(found)add(found);
        }
        // The recorder and window read these explicit source filenames at runtime.
        for(const m of source.matchAll(/['"]([^'"\r\n]+\.(?:js|html|css|json))['"]/g)){
            const candidates=[m[1],path.posix.normalize(path.posix.join(path.posix.dirname(file),m[1]))];
            for(const name of candidates)if((tracked.has(name)||added.includes(name))&&fs.existsSync(path.join(ROOT,name)))add(name);
        }
    }
    for(const file of sources){const target=path.join(directory,file);fs.mkdirSync(path.dirname(target),{recursive:true});fs.copyFileSync(path.join(ROOT,file),target);}
    for(const file of ['package.json','package-lock.json'])fs.copyFileSync(path.join(__dirname,file),path.join(directory,'services/native-steam',file));
    fs.cpSync(path.join(__dirname,'node_modules'),path.join(directory,'services/native-steam/node_modules'),{recursive:true});
    fs.mkdirSync(path.join(directory,'node_modules'),{recursive:true});fs.cpSync(path.join(ROOT,'node_modules/qrcode-generator'),path.join(directory,'node_modules/qrcode-generator'),{recursive:true});
    const runtimeRoot=path.join(ROOT,'node_modules/electron/dist');
    fs.cpSync(runtimeRoot,path.join(directory,'runtime'),{recursive:true,filter:source=>{
        const relative=path.relative(runtimeRoot,source).split(path.sep).join('/');
        return !fs.lstatSync(source).isSymbolicLink()&&(['','locales','resources'].includes(relative)||runtimeFile(relative));
    }});
    fs.writeFileSync(path.join(directory,'package.json'),JSON.stringify({name:'word-steam-private-test',private:true,version:'1.0.0',main:'scripts/experimental/native_electron.js'},null,2));
    fs.writeFileSync(path.join(directory,'Start-Steam.cmd'),'@echo off\r\nsetlocal\r\ncd /d "%~dp0"\r\nset "ELECTRON_RUN_AS_NODE="\r\n"%~dp0runtime\\electron.exe" "%~dp0scripts\\experimental\\native_electron.js" --steam-p2p\r\nif not errorlevel 1 exit /b 0\r\necho Startup failed. See the error above. AI login: Setup-AI.cmd\r\npause\r\nexit /b 1\r\n');
    fs.writeFileSync(path.join(directory,'Setup-AI.cmd'),'@echo off\r\nsetlocal\r\ncd /d "%~dp0"\r\nset "ELECTRON_RUN_AS_NODE=1"\r\n"%~dp0runtime\\electron.exe" "%~dp0scripts\\experimental\\native_ai_setup.js" --login\r\nif not errorlevel 1 exit /b 0\r\npause\r\nexit /b 1\r\n');
    fs.writeFileSync(path.join(directory,'steam_appid.txt'),'6013530\r\n');
    fs.copyFileSync(path.join(__dirname,'README.md'),path.join(directory,'STEAM-PRIVATE-TEST.md'));
    const manifest=[];
    function walk(folder,prefix=''){for(const e of fs.readdirSync(folder,{withFileTypes:true})){const file=prefix+e.name,p=path.join(folder,e.name);if(e.isSymbolicLink())throw Error('symlink');if(e.isDirectory())walk(p,file+'/');else{if(/(?:native-memory|native-voice|private-key|\.bin$|\.jsonl$)/i.test(file)&&!file.startsWith('scripts/')&&!file.startsWith('runtime/'))throw Error('private');const data=fs.readFileSync(p);manifest.push({file,bytes:data.length,sha256:crypto.createHash('sha256').update(data).digest('hex')});}}}
    walk(directory);fs.writeFileSync(path.join(directory,'steam-build-manifest.json'),JSON.stringify({appId:6013530,files:manifest},null,2));
    return {directory,files:manifest.length,bytes:manifest.reduce((a,v)=>a+v.bytes,0),appId:6013530};
}
if(require.main===module){try{console.log(JSON.stringify(build()));}catch(error){console.error('Steam private folder build failed: '+error.message);process.exitCode=1;}}
module.exports={build,runtimeFile};
