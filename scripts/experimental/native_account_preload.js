'use strict';
const {contextBridge,ipcRenderer}=require('electron');
const channel=ipcRenderer.sendSync('native-account-channel');
contextBridge.exposeInMainWorld('accountSetup',Object.freeze({invoke:(op,arg)=>ipcRenderer.invoke(channel,op,arg)}));
