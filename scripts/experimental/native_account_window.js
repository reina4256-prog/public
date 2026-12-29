'use strict';
const path=require('node:path'),{pathToFileURL}=require('node:url');
function openAccount(catalog,{parent=null,locale='ja',debug=false,show=true}={}){
    const {BrowserWindow,ipcMain}=require('electron');
    return new Promise(resolve=>{
        const window=new BrowserWindow({parent,modal:!!parent,width:520,height:650,minWidth:380,minHeight:500,show:false,autoHideMenuBar:true,webPreferences:{preload:path.join(__dirname,'native_account_preload.js'),contextIsolation:true,nodeIntegration:false,sandbox:true}});
        const url=pathToFileURL(path.join(__dirname,'native_account.html')).href;let busy=false,done=false;
        const channel='native-account-'+window.webContents.id;
        const handshake=event=>{if(event.sender===window.webContents&&event.senderFrame===window.webContents.mainFrame)event.returnValue=channel;};
        ipcMain.on('native-account-channel',handshake);
        ipcMain.handle(channel,async(event,op,arg={})=>{
            if(window.isDestroyed()||event.sender!==window.webContents||event.senderFrame!==window.webContents.mainFrame||event.senderFrame.url!==url||busy)return {ok:false,error:'busy'};
            busy=true;try{
                if(op==='view'){const status=await catalog.restore();done=status.ok===true;return {...status,locale,debug};}
                if(!['login','register'].includes(op))return {ok:false,error:'input'};
                await catalog[op](arg.email,arg.password);done=true;return {ok:true};
            }catch(e){return {ok:false,error:e.message==='save'?'save':'account'};}finally{busy=false;}
        });
        window.webContents.setWindowOpenHandler(()=>({action:'deny'}));window.webContents.on('will-navigate',e=>e.preventDefault());
        window.once('ready-to-show',()=>{if(show)window.show();});
        window.on('closed',()=>{ipcMain.removeHandler(channel);ipcMain.removeListener('native-account-channel',handshake);resolve(done);});
        void window.loadURL(url).catch(()=>{if(!window.isDestroyed())window.close();});
    });
}
module.exports={openAccount};
