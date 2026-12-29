'use strict';
const {API_KEY}=require('./native_shared_directory');
const IDENTITY='native-card-game';
// Steam tickets and Firebase credentials stay in main; no renderer Steam-ID claim.
function createSteamLogin({appId,origin,clientFactory=id=>require('steamworks.js').init(id),fetcher=fetch}){
    return async accept=>{
        let ticket;
        try{
            if(!Number.isSafeInteger(appId)||appId<1)throw Error();
            const url=new URL(origin);if(url.protocol!=='https:'||url.username||url.password||url.search||url.hash)throw Error();
            const client=clientFactory(appId);ticket=await client.auth.getAuthTicketForWebApi(IDENTITY,15);
            const r=await fetcher(url.href,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({ticket:ticket.getBytes().toString('hex')}),redirect:'error',signal:AbortSignal.timeout(20000)});
            if(!r.ok)throw Error();const raw=await r.text();if(raw.length>16384)throw Error();const v=JSON.parse(raw);if(typeof v.customToken!=='string')throw Error();
            const response=await fetcher('https://identitytoolkit.googleapis.com/v1/accounts:signInWithCustomToken?key='+API_KEY,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({token:v.customToken,returnSecureToken:true}),redirect:'error',signal:AbortSignal.timeout(15000)});
            if(!response.ok)throw Error();const body=await response.text();if(body.length>32768)throw Error();const account=JSON.parse(body);
            // Custom-token exchange does not promise localId. Ask Firebase for
            // the verified account rather than decoding or trusting a local UID.
            if(typeof account.idToken!=='string'||!account.idToken)throw Error();
            const lookup=await fetcher('https://identitytoolkit.googleapis.com/v1/accounts:lookup?key='+API_KEY,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({idToken:account.idToken}),redirect:'error',signal:AbortSignal.timeout(15000)});
            if(!lookup.ok)throw Error();const info=await lookup.text();if(info.length>65536)throw Error();const users=JSON.parse(info).users;
            if(!Array.isArray(users)||users.length!==1||users[0].disabled===true||!/^steam-v1-[0-9]{17}$/.test(users[0].localId))throw Error();await accept({...account,localId:users[0].localId});
        }catch(_){throw Error('account');}finally{ticket?.cancel();}
    };
}
module.exports={createSteamLogin,IDENTITY};
