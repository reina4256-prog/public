'use strict';
const {contextBridge,ipcRenderer}=require('electron');
contextBridge.exposeInMainWorld('peerWire',{receive:fn=>ipcRenderer.on('peer-command',(_e,value)=>fn(value)),send:value=>ipcRenderer.send('peer-event',value)});
