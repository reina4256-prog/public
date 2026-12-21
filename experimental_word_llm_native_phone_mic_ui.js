'use strict';
// Recording stays local; only explicit assignment can reach the separate consent/upload form.
window.NativePhoneMic={create({panel,t,api,beforeRecord,getLocale,useRecording,onStop,quietMusic}){
    const box=document.createElement('details');box.id='phone-mic';
    const translated=[],element=(tag,key)=>{const el=document.createElement(tag);el.dataset.i18nSkip='';translated.push(()=>el.textContent=t(key));box.append(el);return el;};
    element('summary','iPhoneをマイクにする');element('p','音声は同じネットワークのPCへ直接送ります。録音・割り当てだけではGoogleへ送りません。画面を開いたまま使ってください。');
    element('p','声をつくる場合は、見本を10〜30秒、次の同意文を1〜30秒で別々に録音し、それぞれに割り当ててください。');
    element('blockquote','私はこの音声の所有者であり、Googleがこの音声を使用して音声合成モデルを作成することを承認します。');
    const button=(id,key)=>{const el=element('button',key);el.id='phone-mic-'+id;el.type='button';return el;};
    const connect=button('connect','接続用QRコードを表示する'),canvas=document.createElement('canvas');canvas.id='phone-mic-qr';canvas.hidden=true;canvas.setAttribute('role','img');box.append(canvas);
    translated.push(()=>canvas.setAttribute('aria-label',t('iPhone接続用QRコード')));
    const record=button('record','iPhoneの声を録音する'),finish=button('finish','録音を終える'),replay=button('replay','iPhoneの録音を聞く'),clear=button('clear','録音を取り消す'),end=button('end','接続を終了する');
    const useSource=button('use-source','声の見本に使う'),useConsent=button('use-consent','同意文に使う');
    const player=document.createElement('audio');player.id='phone-mic-playback';player.controls=true;box.append(player);
    const receiver=document.createElement('audio');receiver.muted=true;receiver.autoplay=true;receiver.hidden=true;box.append(receiver);
    translated.push(()=>player.setAttribute('aria-label',t('iPhoneの録音を聞く')));
    const status=document.createElement('p');status.id='phone-mic-status';status.setAttribute('role','status');status.setAttribute('aria-live','polite');status.dataset.i18nSkip='';box.append(status);
    let epoch=0,peer=null,stream=null,connected=false,connecting=false,locked=false,active=null,clip=null,clipBlob=null,clipRole=null,transferring=false,releaseMusic=null,context=null,source=null,analyser=null,meterTimer=null,timeout=null,noteKey='';
    const meter=document.createElement('meter');meter.min=0;meter.max=1;meter.value=0;meter.id='phone-mic-level';box.append(meter);translated.push(()=>meter.setAttribute('aria-label',t('マイクの音量')));
    const note=key=>{noteKey=key;status.textContent=t(key);};
    const update=()=>{connect.disabled=locked||connecting||connected;record.disabled=locked||transferring||!connected||!!active;finish.disabled=!active;replay.disabled=locked||transferring||!!active||!clip;clear.disabled=transferring||!!active||!clip;const unavailable=locked||transferring||!!active||!clipBlob||!useRecording;useSource.disabled=unavailable||clipRole==='consent';useConsent.disabled=unavailable||clipRole==='source';end.disabled=!peer&&!connecting;player.hidden=!clip;};
    const silenceMusic=()=>{if(!releaseMusic)releaseMusic=quietMusic();};
    const restore=()=>{releaseMusic?.();releaseMusic=null;};
    const syncMusic=()=>{if(active||!player.paused&&!player.ended&&!player.error)silenceMusic();else restore();};
    function discard(){player.pause();player.removeAttribute('src');player.load();if(clip)URL.revokeObjectURL(clip);clip=null;clipBlob=null;clipRole=null;update();}
    function stop(){const hadRecording=!!clip||!!active;epoch++;clearTimeout(timeout);clearInterval(meterTimer);meter.value=0;const prior=active;active=null;if(prior){clearTimeout(prior.timer);prior.cancelled=true;if(prior.recorder.state!=='inactive')prior.recorder.stop();}
        restore();peer?.close();peer=null;receiver.pause();receiver.srcObject=null;stream?.getTracks().forEach(track=>track.stop());stream=null;source?.disconnect();source=null;analyser=null;void context?.close().catch(()=>{});context=null;
        connected=connecting=transferring=false;canvas.hidden=true;canvas.width=canvas.height=0;discard();onStop?.();note(hadRecording?'録音は残っていません。新しいQRコードで接続し直し、もう一度録音してください。':'');void api.phoneMic('stop');update();}
    const fail=()=>{stop();note('接続が終了しました。PCで新しいQRコードを表示して、つなぎ直してください。');};
    connect.onclick=async()=>{
        if(connect.disabled)return;stop();const ticket=epoch;connecting=true;context=new AudioContext();void context.resume().catch(()=>{});update();note('接続を待っています…');
        try{const room=await api.phoneMic('start',getLocale());if(ticket!==epoch)return;if(!room.ok){stop();note(room.error==='unconfigured'?'接続先は未設定です。公開前の接続準備が必要です。':'接続が終了しました。PCで新しいQRコードを表示して、つなぎ直してください。');return;}
            const size=room.matrix.length,scale=4;canvas.width=canvas.height=(size+8)*scale;const draw=canvas.getContext('2d');draw.fillStyle='#fff';draw.fillRect(0,0,canvas.width,canvas.height);draw.fillStyle='#000';
            for(let y=0;y<size;y++)for(let x=0;x<size;x++)if(room.matrix[y][x])draw.fillRect((x+4)*scale,(y+4)*scale,scale,scale);canvas.hidden=false;
            const pc=new RTCPeerConnection({iceServers:[]});peer=pc;pc.addTransceiver('audio',{direction:'recvonly'});
            timeout=setTimeout(fail,120000);
            pc.ontrack=event=>{if(ticket!==epoch)return;if(event.track.kind!=='audio'){fail();return;}stream=new MediaStream([event.track]);event.track.onended=fail;event.track.onmute=()=>{if(connected)fail();};
                receiver.srcObject=stream;void receiver.play().catch(()=>{if(ticket===epoch)fail();});
                source=context.createMediaStreamSource(stream);analyser=context.createAnalyser();analyser.fftSize=256;source.connect(analyser);const silent=context.createGain();silent.gain.value=0;analyser.connect(silent);silent.connect(context.destination);const data=new Float32Array(256);
                meterTimer=setInterval(()=>{if(analyser){analyser.getFloatTimeDomainData(data);meter.value=Math.min(1,Math.sqrt(data.reduce((sum,v)=>sum+v*v,0)/data.length)*4);}},100);};
            pc.onconnectionstatechange=()=>{if(ticket!==epoch)return;if(pc.connectionState==='connected'){clearTimeout(timeout);timeout=setTimeout(fail,600000);connected=true;connecting=false;canvas.hidden=true;note('接続できました。PCのゲームで録音してください。');update();}else if(['failed','disconnected','closed'].includes(pc.connectionState))fail();};
            await pc.setLocalDescription(await pc.createOffer());await PhoneMicPeer.gather(pc);if(ticket!==epoch)return;
            const sent=await api.phoneMic('offer',await PhoneMicPeer.sign(room.pair,'offer',pc.localDescription.sdp));if(!sent.ok)throw Error('signal');
            for(let i=0;i<110&&ticket===epoch;i++){const answer=await api.phoneMic('answer');if(ticket!==epoch)return;if(!answer.ok)throw Error('signal');
                if(!answer.waiting){await pc.setRemoteDescription(await PhoneMicPeer.verify(room.pair,answer,'answer'));return;}await new Promise(r=>setTimeout(r,1000));}
            if(ticket===epoch)throw Error('timeout');
        }catch(_){if(ticket===epoch)fail();}
    };
    record.onclick=()=>{
        if(record.disabled||!stream)return;beforeRecord();player.pause();discard();const ticket=epoch;
        try{void context?.resume();const recorder=new MediaRecorder(stream,{mimeType:'audio/webm;codecs=opus',audioBitsPerSecond:256000}),chunks=[],current={recorder,cancelled:false,timer:null};let bytes=0;active=current;
            recorder.ondataavailable=e=>{bytes+=e.data.size;if(bytes>20*1024*1024)fail();else chunks.push(e.data);};recorder.onerror=fail;
            recorder.onstop=async()=>{clearTimeout(current.timer);if(current.cancelled||ticket!==epoch)return;restore();
                try{const blob=new Blob(chunks,{type:recorder.mimeType});if(!blob.size)throw Error('empty');clip=URL.createObjectURL(blob);clipBlob=blob;player.src=clip;player.load();note('録音できました。このPCで聞き返せます。Googleへは送っていません。');}
                catch(_){note('録音できませんでした。接続・長さ・音量を確認して、録り直してください。');}finally{active=null;update();}};
            silenceMusic();
            recorder.start(250);current.timer=setTimeout(()=>{if(recorder.state==='recording')recorder.stop();},29000);note('録音中です。話し終えたら「録音を終える」を押してください。約29秒で自動停止します。');update();
        }catch(_){active=null;restore();note('録音できませんでした。接続・長さ・音量を確認して、録り直してください。');update();}
    };
    finish.onclick=()=>{if(active?.recorder.state==='recording')active.recorder.stop();};
    replay.onclick=()=>{if(replay.disabled)return;player.currentTime=0;void player.play().catch(()=>note('録音を再生できませんでした。PCの音声出力を確認して、もう一度お試しください。'));};
    for(const [button,id]of [[useSource,'source'],[useConsent,'consent']])button.onclick=async()=>{
        if(button.disabled)return;player.pause();const ticket=epoch;transferring=true;update();
        try{const accepted=await useRecording(id,clipBlob);if(ticket===epoch){if(accepted)clipRole=id;note(accepted?'声の作成欄に録音を渡しました。まだGoogleへ送っていません。':'録音できませんでした。接続・長さ・音量を確認して、録り直してください。');}}
        catch(_){if(ticket===epoch)note('録音できませんでした。接続・長さ・音量を確認して、録り直してください。');}
        finally{if(ticket===epoch){transferring=false;update();}}
    };
    clear.onclick=()=>{discard();onStop?.();note('録音を取り消しました。もう一度録音してください。');};end.onclick=fail;
    player.onplay=()=>{if(active||locked||!clip){player.pause();return;}syncMusic();};
    player.onpause=player.onended=player.onerror=player.onemptied=syncMusic;
    box.addEventListener('toggle',()=>{if(!box.open)stop();});document.addEventListener('visibilitychange',()=>{if(document.hidden)stop();});window.addEventListener('pagehide',stop);
    panel.querySelector('#voice-enabled').closest('label').before(box);translated.forEach(f=>f());update();
    return {stop,get pending(){return !!active||transferring;},setDisabled(value){locked=value;if(value)stop();update();},translate(){translated.forEach(f=>f());if(noteKey)note(noteKey);}};
}};
