'use strict';
const fs=require('node:fs'),path=require('node:path');
const mime={'.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.json':'application/json; charset=utf-8','.png':'image/png','.jpg':'image/jpeg','.jpeg':'image/jpeg','.webp':'image/webp','.gif':'image/gif','.svg':'image/svg+xml','.mp4':'video/mp4','.webm':'video/webm','.mp3':'audio/mpeg','.wav':'audio/wav','.ogg':'audio/ogg','.ttf':'font/ttf','.woff2':'font/woff2'};
function createAssets(root,manifest){
    const assets=new Map();
    for(const relative of manifest){
        if(typeof relative!=='string'||relative.includes('..')||relative.includes('\\')||relative.startsWith('/')||relative.startsWith('docs/')||relative.startsWith('scripts/')||relative.startsWith('services/')||relative.startsWith('tests/'))throw Error('configuration');
        const extension=path.extname(relative);if(!mime[extension])throw Error('configuration');
        const file=path.resolve(root,relative);if(!file.startsWith(path.resolve(root)+path.sep)||fs.lstatSync(file).isSymbolicLink())throw Error('configuration');assets.set('/'+relative,{file,type:mime[extension]});
    }
    function page(route,file,edit=x=>x){let html=fs.readFileSync(path.join(root,file),'utf8');html=edit(html).replace("connect-src 'none'","connect-src 'self'");
        html=html.replace(/<head>/i,'<head><script src="/browser-client.js"></script>');assets.set(route,{bytes:html,type:'text/html; charset=utf-8'});}
    page('/','experimental_word_llm_native_island.html');
    page('/account','scripts/experimental/native_account.html',html=>html.replaceAll('../../','/').replace('href="native_account.css"','href="/account.css"').replace('src="native_account_ui.js"','src="/account-ui.js"'));
    for(const [route,file]of [['/browser-client.js','services/native-browser/browser-client.js'],['/account-ui.js','scripts/experimental/native_account_ui.js'],['/account.css','scripts/experimental/native_account.css']])assets.set(route,{file:path.join(root,file),type:mime[path.extname(file)]});
    return assets;
}
module.exports={createAssets};
