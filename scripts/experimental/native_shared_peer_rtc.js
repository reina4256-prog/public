'use strict';
const path=require('node:path'),{pathToFileURL}=require('node:url');
function createRTC(onEvent){const {BrowserWindow,ipcMain}=require('electron'),url=pathToFileURL(path.join(__dirname,'native_shared_peer_worker.html')).href;
    const window=new BrowserWindow({show:false,webPreferences:{preload:path.join(__dirname,'native_shared_peer_preload.js'),contextIsolation:true,nodeIntegration:false,sandbox:true,partition:'native-shared-wire-'+require('node:crypto').randomUUID()}});
    window.webContents.setWindowOpenHandler(()=>({action:'deny'}));window.webContents.on('will-navigate',event=>event.preventDefault());
    window.webContents.session.setPermissionRequestHandler((_w,_p,cb)=>cb(false));window.webContents.session.setPermissionCheckHandler(()=>false);
    const listener=(event,value)=>{if(!window.isDestroyed()&&event.sender===window.webContents&&event.senderFrame===window.webContents.mainFrame&&event.senderFrame.url===url&&value&&typeof value==='object')onEvent(value);};
    ipcMain.on('peer-event',listener);void window.loadURL(url);
    return {send(value){if(window.isDestroyed())throw Error('connection');window.webContents.send('peer-command',value);},close(){ipcMain.removeListener('peer-event',listener);if(!window.isDestroyed())window.destroy();}};
}
module.exports={createRTC};
