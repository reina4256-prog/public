'use strict';
// Server only. Publisher key and Google signing authority must never ship in the game.
function createExchange({appId,publisherKey,auth,fetcher=fetch}){
    if(!Number.isSafeInteger(appId)||appId<1||!publisherKey||!auth?.createCustomToken)throw Error('configuration');
    return async ticket=>{
        if(typeof ticket!=='string'||!/^[a-f0-9]{64,8192}$/.test(ticket)||ticket.length%2)throw Error('account');
        async function get(route,params){const url=new URL('https://partner.steam-api.com/'+route);url.search=new URLSearchParams({key:publisherKey,appid:String(appId),...params});
            const r=await fetcher(url,{redirect:'error',signal:AbortSignal.timeout(15000)});if(!r.ok)throw Error('account');const raw=await r.text();if(raw.length>32768)throw Error('account');return JSON.parse(raw);}
        const v=(await get('ISteamUserAuth/AuthenticateUserTicket/v1/',{ticket,identity:'native-card-game'})).response?.params;
        if(v?.result!=='OK'||!/^[0-9]{17}$/.test(v.steamid))throw Error('account');
        const owned=(await get('ISteamUser/CheckAppOwnership/v4/',{steamid:v.steamid})).appownership;
        if(owned?.ownsapp!==true)throw Error('account');
        return {customToken:await auth.createCustomToken('steam-v1-'+v.steamid,{steam_verified:true,steam_appid:appId})};
    };
}
module.exports={createExchange};
