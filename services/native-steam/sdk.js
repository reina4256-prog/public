'use strict';
// This package is intentionally separate from the legacy game's steamworks.js.
const APP_ID=6013530,PROTOCOL='native-steam-room-v1';
let singleton;
function initialize(factory=()=>require('@hagicode/steamworks.js').init(APP_ID)){
    const client=factory();
    if(client.utils.getAppId()!==APP_ID||!client.apps.isSubscribed()||!client.apps.isSubscribedApp(APP_ID))throw Error('account');
    const id=client.localplayer.getSteamId().steamId64;
    if(typeof id!=='bigint'||id<=0n)throw Error('account');
    client.networkingSockets.initAuthentication();client.networkingUtils.initRelayNetworkAccess();
    return {client,id};
}
function getSDK(){return singleton||(singleton=initialize());}
function enableOverlay(){require('@hagicode/steamworks.js').electronEnableSteamOverlay();}
module.exports={APP_ID,PROTOCOL,initialize,getSDK,enableOverlay};
