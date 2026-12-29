'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {createCatalog}=require('../scripts/experimental/native_shared_catalog');
const {createVault}=require('../scripts/experimental/native_account_vault');
function temp(t){const d=fs.mkdtempSync(path.join(os.tmpdir(),'native-account-'));t.after(()=>fs.rmSync(d,{recursive:true,force:true}));return d;}
const protection={isEncryptionAvailable:()=>true,encryptString:s=>Buffer.from(s).reverse(),decryptString:b=>Buffer.from(b).reverse().toString()};
function rest(){const calls=[];let fail=false,wrong=false;return {calls,set fail(v){fail=v;},set wrong(v){wrong=v;},async fetcher(url,options){const u=new URL(url);calls.push({path:u.pathname,body:options.body});if(fail)return new Response('{}',{status:400});
    return new Response(JSON.stringify(u.hostname==='securetoken.googleapis.com'?{user_id:wrong?'Other':'Player',id_token:'new-id',refresh_token:'rotated-refresh',expires_in:'3600'}:{localId:'Player',idToken:'session-id',refreshToken:'initial-refresh',expiresIn:'3600'}));}};}
test('account registration, existing login and restarted restoration persist only protected refresh credentials outside worlds',async t=>{
    const d=temp(t),service=rest(),vault=createVault(d,protection),c=createCatalog({fetcher:service.fetcher,vault});
    assert.equal((await c.restore()).ok,false);await c.register('player@example.test','private-password');assert.equal(service.calls[0].path,'/v1/accounts:signUp');
    assert.deepEqual(vault.load(),{version:1,uid:'Player',refresh:'initial-refresh'});const bytes=fs.readFileSync(path.join(d,'native-account-v1.bin')).toString();assert.ok(!bytes.includes('private-password'));assert.ok(!bytes.includes('initial-refresh'));assert.ok(!bytes.includes('session-id'));
    const resumed=createCatalog({fetcher:service.fetcher,vault});assert.equal((await resumed.restore()).account.uid,'Player');assert.equal(vault.load().refresh,'rotated-refresh');assert.deepEqual(resumed.identity(),{uid:'Player'});
    await resumed.logout();assert.equal(vault.load(),null);assert.equal((await resumed.restore()).ok,false);await resumed.login('player@example.test','private-password');assert.equal(service.calls.at(-1).path,'/v1/accounts:signInWithPassword');
    assert.deepEqual(fs.readdirSync(d),['native-account-v1.bin']);
});
test('refresh is single flight; expiry, identity mismatch, network and protection/write failures never report success',async t=>{
    const d=temp(t),service=rest(),vault=createVault(d,protection);let now=0;
    const c=createCatalog({fetcher:service.fetcher,vault,clock:()=>now});await c.login('player@example.test','pw');now=3600000;
    assert.ok((await Promise.all([c.restore(),c.restore(),c.restore()])).every(r=>r.ok));assert.equal(service.calls.filter(c=>c.path==='/v1/token').length,1);
    now+=3600000;service.wrong=true;assert.equal((await c.restore()).ok,false);assert.equal(c.identity(),null);service.wrong=false;
    const restarted=createCatalog({fetcher:service.fetcher,vault});service.fail=true;assert.equal((await restarted.restore()).ok,false);await assert.rejects(()=>restarted.list('rules'),/account/);
    const unavailable=createCatalog({fetcher:rest().fetcher,vault:createVault(temp(t),{...protection,isEncryptionAvailable:()=>false})});await assert.rejects(()=>unavailable.register('x@example.test','pw'),/save/);assert.equal(unavailable.identity(),null);
    const network=createCatalog({fetcher:async()=>{throw Error('sensitive transport detail');},vault});assert.equal((await network.restore()).error,'connection');
});
test('Steam mode ignores trial credentials and fails closed without a password fallback',async()=>{
    let reads=0,logins=0;const c=createCatalog({vault:{load(){reads++;return {uid:'Other',refresh:'trial'};}},steam:async()=>{logins++;throw Error('account');}});
    assert.equal((await c.restore()).ok,false);assert.equal(reads,0);assert.equal(logins,1);await assert.rejects(()=>c.login('other@example.test','pw'),/account/);assert.equal(c.identity(),null);
});
test('Steam SDK ticket flow verifies server identity/ownership and Firebase account lookup before acceptance',async()=>{
    const {createExchange}=require('../services/native-steam-auth/exchange'),{createSteamLogin}=require('../scripts/experimental/native_steam_account');
    const uid='76561198000000001',ticket='ab'.repeat(64),requests=[];let minted=0,cancelled=0,accepted=null,lookupMode='valid';
    const exchange=createExchange({appId:123,publisherKey:'server-only',auth:{async createCustomToken(id,claims){assert.equal(id,'steam-v1-'+uid);assert.equal(claims.steam_appid,123);minted++;return 'signed-by-admin';}},fetcher:async url=>{requests.push(String(url));return new Response(JSON.stringify(String(url).includes('AuthenticateUserTicket')?{response:{params:{result:'OK',steamid:uid}}}:{appownership:{ownsapp:true,ownersteamid:uid}}));}});
    const login=createSteamLogin({appId:123,origin:'https://account.example.test/steam/exchange',clientFactory:id=>{assert.equal(id,123);return {auth:{async getAuthTicketForWebApi(identity){assert.equal(identity,'native-card-game');return {getBytes:()=>Buffer.from(ticket,'hex'),cancel(){cancelled++;}};}}};},fetcher:async(url,opt)=>{
        const body=JSON.parse(opt.body);if(String(url).includes('account.example.test'))return new Response(JSON.stringify(await exchange(body.ticket)));
        if(String(url).includes('accounts:lookup')){assert.equal(body.idToken,'verified');return new Response(JSON.stringify({users:[{localId:lookupMode==='other'?'Other':'steam-v1-'+uid,disabled:lookupMode==='disabled'}]}));}
        assert.equal(body.token,'signed-by-admin');return new Response(JSON.stringify({idToken:'verified',refreshToken:'private',expiresIn:'3600'}));}});
    await login(async v=>{accepted=v;});assert.equal(accepted.localId,'steam-v1-'+uid);assert.equal(minted,1);assert.equal(cancelled,1);assert.ok(requests[0].includes('identity=native-card-game'));assert.ok(requests[1].includes('CheckAppOwnership/v4'));
    const denied=createExchange({appId:123,publisherKey:'server',auth:{createCustomToken(){throw Error('must not mint');}},fetcher:async()=>new Response(JSON.stringify({response:{params:{result:'Fail'}}}))});await assert.rejects(()=>denied(ticket),/account/);await assert.rejects(()=>exchange(uid),/account/);
    for(lookupMode of ['other','disabled']){let wronglyAccepted=false;await assert.rejects(()=>login(async()=>{wronglyAccepted=true;}),/account/);assert.equal(wronglyAccepted,false);}assert.equal(cancelled,3);
});
