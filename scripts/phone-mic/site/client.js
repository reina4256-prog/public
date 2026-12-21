'use strict';
(async()=>{
    window.addEventListener('hashchange',()=>{if(location.hash)location.reload();});
    const fragment=new URLSearchParams(location.hash.slice(1));history.replaceState(null,'',location.pathname);
    const $=id=>document.getElementById(id),locale=fragment.get('locale'),catalog=await(await fetch('catalog.json',{cache:'no-store'})).json();
    const t=key=>catalog[locale]?.[key]||catalog.en[key];
    document.documentElement.lang=catalog[locale]?locale:'en';document.title=$('title').textContent=t('iPhoneをマイクにする');
    $('info').textContent=t('同じネットワークのPCへ音声を直接送ります。接続の合図だけを中継し、Googleへは送りません。画面を開いたまま使ってください。');
    $('connect').textContent=t('マイクを接続する');$('stop').textContent=t('接続を終了する');
    const id=fragment.get('id'),auth=fragment.get('phone'),pair=fragment.get('pair');let peer=null,stream=null,epoch=0,timer=null,busy=false;
    const valid=s=>/^[a-f0-9]{64}$/.test(s||'');
    const stop=()=>{epoch++;clearTimeout(timer);peer?.close();peer=null;stream?.getTracks().forEach(t=>t.stop());stream=null;busy=false;$('connect').disabled=true;$('stop').disabled=true;};
    const fail=()=>{stop();$('status').textContent=t('接続が終了しました。PCで新しいQRコードを表示して、つなぎ直してください。');};
    async function request(kind,body){const r=await fetch('/rooms/'+id+'/'+kind,{method:body?'POST':'GET',headers:{Authorization:'Bearer '+auth,...(body?{'Content-Type':'application/json'}:{})},body:body?JSON.stringify(body):undefined,signal:AbortSignal.timeout(12000),cache:'no-store',redirect:'error'});
        if(r.status===202)return null;if(!r.ok)throw Error('signal');const text=await r.text();if(text.length>24000)throw Error('size');return JSON.parse(text);}
    $('connect').disabled=!(valid(id)&&valid(auth)&&valid(pair)&&window.isSecureContext&&navigator.mediaDevices?.getUserMedia);
    $('status').textContent=t($('connect').disabled?'PCで接続用のQRコードを表示し、iPhoneのカメラで読み取ってください。':'PCのQRコードを読み取りました。マイクを接続してください。');
    $('connect').onclick=async()=>{
        if(busy)return;busy=true;const ticket=epoch;$('connect').disabled=true;$('stop').disabled=false;$('status').textContent=t('接続を待っています…');
        try{stream=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:false,noiseSuppression:false,autoGainControl:false},video:false});
            if(ticket!==epoch){stream.getTracks().forEach(t=>t.stop());stream=null;return;}
            const pc=new RTCPeerConnection({iceServers:[]});peer=pc;stream.getTracks().forEach(track=>{track.onended=fail;pc.addTrack(track,stream);});
            pc.onconnectionstatechange=()=>{if(ticket!==epoch)return;if(pc.connectionState==='connected'){clearTimeout(timer);timer=setTimeout(fail,600000);$('status').textContent=t('接続できました。PCのゲームで録音してください。');}else if(['failed','disconnected','closed'].includes(pc.connectionState))fail();};
            timer=setTimeout(fail,120000);let offer=null;
            for(let i=0;i<110&&ticket===epoch&&!offer;i++){offer=await request('offer');if(!offer)await new Promise(r=>setTimeout(r,1000));}
            if(ticket!==epoch)return;if(!offer)throw Error('timeout');await pc.setRemoteDescription(await PhoneMicPeer.verify(pair,offer,'offer'));
            if(ticket!==epoch)return;await pc.setLocalDescription(await pc.createAnswer());await PhoneMicPeer.gather(pc);
            if(ticket!==epoch)return;await request('answer',await PhoneMicPeer.sign(pair,'answer',pc.localDescription.sdp));
        }catch(_){if(ticket===epoch)fail();}
    };
    $('stop').onclick=fail;document.addEventListener('visibilitychange',()=>{if(document.hidden)fail();});window.addEventListener('pagehide',stop);
})().catch(()=>{document.getElementById('status').textContent='Connection unavailable';});
