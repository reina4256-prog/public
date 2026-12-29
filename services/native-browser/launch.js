'use strict';
const path=require('node:path'),{spawn}=require('node:child_process');
function launch(){const env={...process.env};delete env.ELECTRON_RUN_AS_NODE;
    const child=spawn(require('electron'),[path.join(__dirname,'cloud_main.js')],{env,stdio:'inherit',windowsHide:true});
    child.on('error',()=>{console.error('Browser host could not start.');process.exitCode=1;});child.on('exit',code=>{process.exitCode=Number.isInteger(code)?code:1;});
    for(const signal of ['SIGINT','SIGTERM'])process.on(signal,()=>child.kill());return child;}
if(require.main===module)launch();module.exports={launch};
