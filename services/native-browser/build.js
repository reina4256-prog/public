'use strict';
// Build a NEW allowlisted source/media tree, never copy a local profile or save.
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),cp=require('node:child_process');
const ROOT=path.resolve(__dirname,'../..');
function build(){
    const tracked=new Set(cp.execFileSync('git',['ls-files','-z'],{cwd:ROOT,encoding:'utf8',maxBuffer:16*1024*1024}).split('\0').filter(Boolean));
    const publicFiles=new Set(),sources=new Set(),queue=[];
    const add=file=>{if(!sources.has(file)){if(file.includes('..')||file.startsWith('/')||!fs.existsSync(path.join(ROOT,file)))throw Error('asset');sources.add(file);queue.push(file);}};
    const html=fs.readFileSync(path.join(ROOT,'experimental_word_llm_native_island.html'),'utf8');
    for(const m of html.matchAll(/(?:src|href)="([^"?#]+)"/g))if(!m[1].startsWith('data:')){publicFiles.add(m[1]);add(m[1]);}
    add('experimental_word_llm_native_island.html');
    for(const file of ['cloud_main.js','launch.js','browser-client.js','recover.js'])add('services/native-browser/'+file);
    for(const file of ['native_account.html','native_account.css','native_account_ui.js','native_shared_peer_worker.html','native_shared_peer_worker.js','native_shared_peer_preload.js'])add('scripts/experimental/'+file);
    for(const locale of ['ja','en','zh-CN','ru','es-ES','pt-BR','de'])add('locales/'+locale+'.json');
    // These are source-only dependencies read by the existing island factory.
    add('data.js');add('island_shared.js');
    for(let i=0;i<queue.length;i++){
        const file=queue[i];if(!/\.(js|css|html)$/.test(file))continue;
        const source=fs.readFileSync(path.join(ROOT,file),'utf8');
        if(file.endsWith('.js'))for(const match of source.matchAll(/require\(\s*['"](\.[^'"]+)['"]\s*\)/g)){
            const base=path.posix.normalize(path.posix.join(path.posix.dirname(file),match[1]));
            const found=[base,base+'.js',base+'.json',base+'/index.js'].find(p=>fs.existsSync(path.join(ROOT,p))&&fs.statSync(path.join(ROOT,p)).isFile());if(found)add(found);
        }
    }
    const media=new Set();
    for(const file of publicFiles){const source=fs.readFileSync(path.join(ROOT,file),'utf8');if(file==='data.js')continue;
        for(const match of source.matchAll(/[a-zA-Z0-9_./-]+\.(?:png|jpg|webp|mp4|mp3|wav|ogg|ttf|woff2)/g))if(tracked.has(match[0]))media.add(match[0]);
    }
    const context=vm.createContext({window:{WordIslandMode:true},console,setTimeout:()=>0});
    for(const file of ['data.js','island_shared.js'])vm.runInContext(fs.readFileSync(path.join(ROOT,file),'utf8'),context,{timeout:10000});
    const map=JSON.parse(vm.runInContext('var catalog=defaultCatalog; JSON.stringify({assets:generateNatureMap(),images:imageSources})',context,{timeout:10000}));
    const keys=new Set(['field','terrain','field_3','field_4','field_5','field_6','field_bg','room_bg',...require('../../experimental_word_start_questions').appearances]);
    function collect(v){if(!v||typeof v!=='object')return;if(typeof v.img==='string')keys.add(v.img);for(const value of Object.values(v))if(value&&typeof value==='object')collect(value);}collect(map.assets);
    for(const key of keys){const file=map.images[key]||key;if(tracked.has(file))media.add(file);}
    for(const skin of require('../../experimental_word_start_questions').appearances){const file=skin+'_card.png';if(tracked.has(file))media.add(file);}
    // Existing NativeMusic/AudioManager resolves these filenames dynamically.
    for(const key of ['personality','inheritance','myhome','title_main',...require('../../experimental_word_start_questions').appearances,...require('../../experimental_word_start_questions').appearances.map(s=>'title_'+s),...['lobby','chance','pinch','main','deck_build','victory','lose'].map(s=>'card_'+s)]){const file='bgm_'+key+'.mp3';if(tracked.has(file))media.add(file);}
    for(const file of ['adventurer_battle_enemy.png','builder_battle_enemy.png','casino_mapchip.png','restaurant_mapchip.png','myhome_mapchip.png','restaurant_furniture_mapchip.png','restaurant_luxury_furniture_mapchip.png'])if(tracked.has(file))media.add(file);
    for(const file of media){publicFiles.add(file);add(file);}
    // Complete transitive local require closure after media/source additions.
    const parent=path.join(ROOT,'docs/.local-history');fs.mkdirSync(parent,{recursive:true});const directory=fs.mkdtempSync(path.join(parent,'native-browser-bundle-'));
    for(const file of sources){const target=path.join(directory,file);fs.mkdirSync(path.dirname(target),{recursive:true});fs.copyFileSync(path.join(ROOT,file),target);}
    fs.writeFileSync(path.join(directory,'services/native-browser/public-manifest.json'),JSON.stringify([...publicFiles].sort(),null,2));
    fs.writeFileSync(path.join(directory,'package.json'),JSON.stringify({name:'word-native-browser-host',private:true,version:'1.0.0',main:'services/native-browser/cloud_main.js',dependencies:{electron:'37.10.3','qrcode-generator':'2.0.4'}},null,2));
    fs.copyFileSync(path.join(__dirname,'Dockerfile'),path.join(directory,'Dockerfile'));
    const bytes=[...sources].reduce((n,file)=>n+fs.statSync(path.join(ROOT,file)).size,0);
    return {directory,files:sources.size,publicFiles:publicFiles.size,bytes};
}
if(require.main===module){try{console.log(JSON.stringify(build()));}catch(_){console.error('Browser bundle could not be built; no profile or save was copied.');process.exitCode=1;}}
module.exports={build};
