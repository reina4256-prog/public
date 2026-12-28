'use strict';
// An isolated, hidden transport renderer. No game state APIs, model, voice,
// filesystem, credentials, HTML insertion or application tools are exposed.
let pc=null,channel=null,buffer=null,queue=Promise.resolve(),controls=Promise.resolve(),generation=0;
const MAX=17*1024*1024,CHUNK=4000;
const emit=value=>window.peerWire.send({...value,generation});
function attach(c){const token=generation;channel=c;c.onopen=()=>{if(token===generation)emit({kind:'open'});};c.onclose=()=>{if(token===generation)emit({kind:'closed'});};c.onerror=()=>{if(token===generation)emit({kind:'failed'});};
    c.onmessage=e=>{if(token!==generation)return;try{const m=JSON.parse(String(e.data));if(!m||typeof m.id!=='string'||m.id.length>80||!Number.isSafeInteger(m.total)||m.total<1||m.total>Math.ceil(MAX/CHUNK)||!Number.isSafeInteger(m.index)||typeof m.data!=='string'||m.data.length>CHUNK)throw Error();
        if(m.index===0){if(buffer)throw Error();buffer={id:m.id,total:m.total,index:0,raw:'',at:Date.now()};}
        if(!buffer||buffer.id!==m.id||buffer.total!==m.total||buffer.index!==m.index||Date.now()-buffer.at>30000)throw Error();buffer.raw+=m.data;buffer.index++;
        if(buffer.raw.length>MAX)throw Error();if(buffer.index===buffer.total){const raw=buffer.raw;buffer=null;emit({kind:'message',raw});}
    }catch(_){buffer=null;emit({kind:'failed'});pc?.close();}};
}
window.peerWire.receive(command=>{controls=controls.then(async()=>{try{
    if(command.kind!=='start'&&command.generation!==generation)return;
    if(command.kind==='start'){generation=command.generation;if(channel){channel.onclose=null;channel.onerror=null;channel.onopen=null;channel.onmessage=null;channel.close();channel=null;}if(pc){pc.onconnectionstatechange=null;pc.onicecandidate=null;pc.ondatachannel=null;pc.close();}buffer=null;pc=new RTCPeerConnection({iceServers:[{urls:'stun:stun.l.google.com:19302'},{urls:'stun:stun1.l.google.com:19302'},{urls:'stun:stun2.l.google.com:19302'}]});const token=generation;
        pc.onicecandidate=e=>{if(token===generation&&e.candidate)emit({kind:'candidate',value:e.candidate.toJSON()});};pc.ondatachannel=e=>{if(token===generation)attach(e.channel);};pc.onconnectionstatechange=()=>{if(token===generation&&['failed','closed'].includes(pc.connectionState))emit({kind:'closed'});};
        if(command.offer){attach(pc.createDataChannel('native-shared-v1',{ordered:true}));const offer=await pc.createOffer();await pc.setLocalDescription(offer);emit({kind:'offer',value:{type:offer.type,sdp:offer.sdp}});}}
    else if(command.kind==='offer'){await pc.setRemoteDescription(command.value);const answer=await pc.createAnswer();await pc.setLocalDescription(answer);emit({kind:'answer',value:{type:answer.type,sdp:answer.sdp}});}
    else if(command.kind==='answer')await pc.setRemoteDescription(command.value);
    else if(command.kind==='candidate')await pc.addIceCandidate(command.value);
    else if(command.kind==='send'){const raw=command.raw;if(typeof raw!=='string'||raw.length>MAX)throw Error();
        const token=generation;queue=queue.then(async()=>{if(token!==generation)return;const id=crypto.randomUUID(),total=Math.ceil(raw.length/CHUNK);for(let index=0;index<total;index++){
            const started=Date.now();while(channel?.readyState==='open'&&channel.bufferedAmount>128*1024){if(Date.now()-started>15000)throw Error();await new Promise(r=>setTimeout(r,10));}
            if(token!==generation)return;if(channel?.readyState!=='open')throw Error();channel.send(JSON.stringify({id,index,total,data:raw.slice(index*CHUNK,(index+1)*CHUNK)}));}}).catch(()=>{if(token===generation)emit({kind:'failed'});});}
    else if(command.kind==='close'){buffer=null;pc?.close();}
}catch(_){emit({kind:'failed'});}});});
emit({kind:'ready'});
