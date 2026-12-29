'use strict';
const {randomUUID}=require('node:crypto');
const {APP_ID,PROTOCOL,getSDK}=require('./sdk');
const MAX=17*1024*1024,CHUNK=32*1024,PORT=61;
const steamId=v=>typeof v==='bigint'&&v>0n;
function createWire({sdk=getSDK(),clock=Date.now,interval=20}={}){
    const {client,id}=sdk;let lobby=null,connection=null,listener=null,timer=null,expected=null,opened=false,closed=true,last=0,assembly=null;
    let message=()=>{},ended=()=>{};const handles=[];
    const fail=()=>{if(closed)return;close();ended();};
    function members(){return lobby.getMembers().map(p=>p.steamId64);}
    function validLobby(){return lobby&&lobby.getData('protocol')===PROTOCOL&&lobby.getData('app')===String(APP_ID)&&members().includes(id)&&members().length<=2;}
    function allowed(peer){return steamId(peer)&&peer!==id&&(!expected||peer===expected)&&validLobby()&&members().includes(peer);}
    function close(){closed=true;clearInterval(timer);timer=null;connection?.close(1000,'Closed',false);connection=null;listener?.close();listener=null;for(const h of handles.splice(0))h.disconnect();lobby?.leave();lobby=null;assembly=null;opened=false;}
    function send(value){if(!opened||closed)throw Error('connection');const raw=Buffer.from(JSON.stringify(value));if(raw.length>MAX)throw Error('capacity');const key=randomUUID(),count=Math.ceil(raw.length/CHUNK);
        for(let i=0;i<count;i++)connection.send(Buffer.from(JSON.stringify({p:PROTOCOL,a:APP_ID,key,i,count,data:raw.subarray(i*CHUNK,(i+1)*CHUNK).toString('base64')})),8);
    }
    function receive(raw){if(!Buffer.isBuffer(raw)||raw.length>48*1024)throw Error('capacity');const v=JSON.parse(raw.toString('utf8'));
        if(v.p!==PROTOCOL||v.a!==APP_ID||typeof v.key!=='string'||v.key.length!==36||!Number.isSafeInteger(v.i)||!Number.isSafeInteger(v.count)||v.count<1||v.count>Math.ceil(MAX/CHUNK)||v.i<0||v.i>=v.count||typeof v.data!=='string'||v.data.length>Math.ceil(CHUNK/3)*4||!/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(v.data))throw Error('input');
        if(!assembly){if(v.i!==0)throw Error('input');assembly={key:v.key,count:v.count,next:0,parts:[],bytes:0,at:clock()};}
        if(assembly.key!==v.key||assembly.count!==v.count||assembly.next!==v.i||clock()-assembly.at>30000)throw Error('input');
        const part=Buffer.from(v.data,'base64');assembly.bytes+=part.length;if(assembly.bytes>MAX)throw Error('capacity');assembly.parts.push(part);assembly.next++;
        if(assembly.next===v.count){const value=JSON.parse(Buffer.concat(assembly.parts).toString('utf8'));assembly=null;message(value);}
    }
    function poll(){try{
        if(!validLobby()||client.utils.getAppId()!==APP_ID||!client.apps.isSubscribed()||client.networkingSockets.getAuthenticationStatus()!==client.networkingUtils.NetworkingAvailability.Current)throw Error('account');
        if(listener)for(let i=0;i<8;i++){const event=listener.tryReceiveEvent();if(!event)break;
            if(event.kind===0){if(connection||!allowed(event.steamId64))event.reject(1000,'Unavailable');else{expected=event.steamId64;event.accept();}}
            else if(event.kind===1){const c=event.takeConnection();if(connection||!allowed(event.steamId64)){c.close(1000,'Unavailable',false);continue;}connection=c;}
            else if(event.kind===2&&event.steamId64===expected)throw Error('connection');
        }
        if(connection){const info=connection.getInfo();if(info.state>=4)throw Error('connection');
            if(info.state===3){if(!allowed(info.steamId64))throw Error('auth');opened=true;for(const raw of connection.receive(32)){last=clock();receive(raw);}if(clock()-last>30000)throw Error('connection');}
        }
        if(assembly&&clock()-assembly.at>30000)throw Error('connection');
    }catch(_){fail();}}
    async function ready(){const start=clock();while(client.networkingSockets.getAuthenticationStatus()!==client.networkingUtils.NetworkingAvailability.Current){if(clock()-start>20000)throw Error('account');await new Promise(r=>setTimeout(r,25));}}
    function start(){closed=false;last=clock();const C=client.callback.SteamCallback;
        handles.push(client.callback.register(C.SteamServersDisconnected,fail),client.callback.register(C.SteamServerConnectFailure,fail));
        timer=setInterval(poll,interval);timer.unref?.();}
    return {id:String(id),async host(peer=null){close();await ready();expected=peer?BigInt(peer):null;lobby=await client.matchmaking.createLobby(0,2);
            if(!lobby.setData('protocol',PROTOCOL)||!lobby.setData('app',String(APP_ID)))throw Error('connection');listener=client.networkingSockets.createListenSocketP2P(PORT);start();return String(lobby.id);},
        async join(lobbyId,host){close();await ready();expected=BigInt(host);if(expected===id)throw Error('auth');lobby=await client.matchmaking.joinLobby(BigInt(lobbyId));
            if(!validLobby()||lobby.getOwner().steamId64!==expected||!allowed(expected)){close();throw Error('auth');}
            connection=client.networkingSockets.connectP2P(expected,PORT);start();},
        invite(){if(!validLobby())throw Error('connection');lobby.openInviteDialog();},
        send,close,onMessage(fn){message=fn;},onClose(fn){ended=fn;},get connected(){return opened&&!closed;},get peer(){return expected?String(expected):null;},get lobby(){return lobby?String(lobby.id):null;}};
}
module.exports={createWire,MAX,CHUNK};
