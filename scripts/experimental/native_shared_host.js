'use strict';
// Managed hosts supply TLS and a persistent volume. Never start on an implicit
// temporary filesystem, and never accept a model/provider credential here.
const fs=require('node:fs'),path=require('node:path');
function configuration(env=process.env){
    const directory=env.RAILWAY_VOLUME_MOUNT_PATH||env.SHARED_ROOM_DIRECTORY;
    if(typeof directory!=='string'||!path.isAbsolute(directory)||!fs.statSync(directory).isDirectory())throw Error('A mounted persistent directory is required');
    const port=Number(env.PORT||4188);if(!Number.isSafeInteger(port)||port<1||port>65535)throw Error('Invalid service port');
    return {directory,port,host:'0.0.0.0'};
}
function start(env=process.env){const config=configuration(env),server=require('./native_shared_room').createServer(config);server.listen(config.port,config.host);return server;}
if(require.main===module){const server=start();process.once('SIGTERM',()=>{server.close(()=>process.exit(0));const timer=setTimeout(()=>process.exit(0),10000);timer.unref();});}
module.exports={configuration,start};
