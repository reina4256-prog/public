'use strict';
// Local microphone capture and explicit phone-clip assignment; no network or recording files.
window.NativeOwnVoice={create({panel,t,getTarget,submit,beforeRecord,quietMusic}){
    const box=document.createElement('details'),translated=[],heading=document.createElement('summary');box.id='own-voice';
    const caption=(el,key)=>{const render=()=>el.textContent=t(key);translated.push(render);render();el.dataset.i18nSkip='';return el;};
    const text=(tag,key)=>{const el=caption(document.createElement(tag),key);box.append(el);return el;};
    caption(heading,'マイクで自分の声をつくる');box.append(heading);
    text('p','Windowsのマイクを選ぶか、iPhoneの録音を割り当ててください。送信ボタンを押すまでGoogleへ送りません。');
    text('p','声の作成と読み上げは有料です。作成時に2つの録音をGoogleへ送ります。声の特徴はGoogleに保存され、1年間使わないと期限切れになり、使うと期限が延びます。');
    text('p','同意用の録音では、次の文をそのまま読み上げてください。');
    text('blockquote','私はこの音声の所有者であり、Googleがこの音声を使用して音声合成モデルを作成することを承認します。');
    const clips={},players={},records={},device=document.createElement('select');device.id='own-voice-device';
    const label=caption(document.createElement('label'),'録音に使うマイク');label.htmlFor=device.id;box.append(label,device);
    const option=caption(document.createElement('option'),'Windowsの既定のマイク');option.value='default';device.append(option);
    const button=key=>{const el=caption(document.createElement('button'),key);el.type='button';return el;};
    const connect=button('マイクを確認する'),finish=button('録音を終える');connect.id='own-voice-connect';finish.id='own-voice-finish';box.append(connect,finish);
    const status=document.createElement('p');status.id='own-voice-status';status.setAttribute('role','status');status.setAttribute('aria-live','polite');
    const note=key=>status.textContent=key?t(key):'';
    let epoch=0,phoneEpoch=0,importing=false,busy=false,disabled=false,active=null,releaseMusic=null;
    const silenceMusic=()=>{if(!releaseMusic)releaseMusic=quietMusic();};
    const restoreMusic=()=>{releaseMusic?.();releaseMusic=null;};
    const syncMusic=()=>{if(active||Object.values(players).some(p=>!p.paused&&!p.ended&&!p.error))silenceMusic();else restoreMusic();};
    const checkbox=document.createElement('input');checkbox.type='checkbox';checkbox.id='own-voice-approval';
    const consentLabel=document.createElement('label'),consentText=document.createTextNode('');consentLabel.htmlFor=checkbox.id;consentLabel.append(checkbox,consentText);consentLabel.dataset.i18nSkip='';
    translated.push(()=>consentText.nodeValue=t('私は18歳以上の録音本人で、2つとも自分の生声です。有料利用・Googleへの送信と声の特徴の保存に同意します。'));
    const create=button('録音を送って声をつくる'),clear=button('録音を取り消す');create.id='own-voice-create';
    const update=()=>{device.disabled=connect.disabled=disabled||busy;checkbox.disabled=disabled||busy;
        for(const b of Object.values(records))b.disabled=disabled||busy;
        finish.disabled=disabled||!active||active.recorder.state!=='recording';
        create.disabled=disabled||busy||!checkbox.checked||!clips.source?.wav||!clips.consent?.wav;clear.disabled=disabled;};
    function stop(){epoch++;restoreMusic();for(const p of Object.values(players)){p.pause();p.currentTime=0;}const prior=active;active=null;
        if(prior){clearTimeout(prior.timer);prior.cancelled=true;prior.stream.getTracks().forEach(track=>{track.onended=null;track.stop();});if(prior.recorder.state!=='inactive')prior.recorder.stop();}
        busy=false;update();}
    function release(id){const clip=clips[id];if(clip?.url)URL.revokeObjectURL(clip.url);clip?.wav.fill(0);delete clips[id];players[id].removeAttribute('src');players[id].load();}
    const reset=()=>{stop();for(const id of Object.keys(players))release(id);checkbox.checked=false;for(const render of translated)render();note('');update();};
    const constraints=()=>({audio:{...(device.value!=='default'?{deviceId:{exact:device.value}}:{}),echoCancellation:false,noiseSuppression:false,autoGainControl:false},video:false});
    async function refresh(stream){const list=(await navigator.mediaDevices.enumerateDevices()).filter(d=>d.kind==='audioinput'),chosen=stream.getAudioTracks()[0]?.getSettings().deviceId;device.replaceChildren(option);
        for(const [i,d]of list.entries()){if(!d.deviceId||d.deviceId==='default')continue;const o=document.createElement('option');o.value=d.deviceId;o.textContent=d.label||t('マイク {{0}}').replace('{{0}}',String(i+1));o.dataset.i18nSkip='';device.append(o);}
        device.value=list.some(d=>d.deviceId===chosen)?chosen:'default';}
    function pcm(buffer){const length=buffer.length,wav=new Uint8Array(44+length*2),v=new DataView(wav.buffer),tag=(at,s)=>[...s].forEach((c,i)=>v.setUint8(at+i,c.charCodeAt(0)));
        tag(0,'RIFF');v.setUint32(4,wav.length-8,true);tag(8,'WAVEfmt ');v.setUint32(16,16,true);v.setUint16(20,1,true);v.setUint16(22,1,true);v.setUint32(24,24000,true);v.setUint32(28,48000,true);v.setUint16(32,2,true);v.setUint16(34,16,true);tag(36,'data');v.setUint32(40,length*2,true);
        const channels=Array.from({length:buffer.numberOfChannels},(_,i)=>buffer.getChannelData(i));let peak=0;
        for(let i=0;i<length;i++){let s=0;for(const c of channels)s+=c[i];s=Math.max(-1,Math.min(1,s/channels.length));peak=Math.max(peak,Math.abs(s));v.setInt16(44+i*2,Math.round(s*(s<0?32768:32767)),true);}
        if(peak<0.001)throw Error('silent');return wav;}
    async function decode(blob,min){
        if(!(blob instanceof Blob)||!blob.size||blob.size>20*1024*1024)throw Error('size');
        const buffer=await new OfflineAudioContext(1,1,24000).decodeAudioData(await blob.arrayBuffer());
        if(buffer.duration<min||buffer.duration>30||buffer.numberOfChannels>2)throw Error('duration');
        return pcm(buffer);
    }
    function clearPhone(){phoneEpoch++;if(importing){stop();importing=false;}
        let removed=false;for(const id of Object.keys(clips))if(clips[id].input==='phone'){release(id);removed=true;}
        if(removed){checkbox.checked=false;note('録音を取り消しました。もう一度録音してください。');}update();
    }
    async function acceptPhone(id,blob){
        if(disabled||busy||!['source','consent'].includes(id))return false;
        stop();const ticket=epoch,phoneTicket=phoneEpoch;busy=importing=true;release(id);checkbox.checked=false;box.open=true;update();note('録音を確認しています…');let wav,url;
        try{wav=await decode(blob,id==='source'?10:1);
            if(ticket!==epoch||phoneTicket!==phoneEpoch){wav.fill(0);return false;}
            url=URL.createObjectURL(new Blob([wav],{type:'audio/wav'}));clips[id]={wav,url,input:'phone'};players[id].src=url;players[id].load();
            note(id==='source'?'声の見本に設定しました。続けて同意文を録音してください。':'同意文に設定しました。2つの録音を聞き返し、同意を確認して送信してください。');return true;
        }catch(_){wav?.fill(0);if(url)URL.revokeObjectURL(url);if(ticket===epoch)note('録音できませんでした。接続・長さ・音量を確認して、録り直してください。');return false;}
        finally{if(ticket===epoch){busy=importing=false;update();}}
    }
    connect.onclick=async()=>{if(disabled||busy)return;stop();const ticket=epoch;busy=true;update();let stream;
        try{stream=await navigator.mediaDevices.getUserMedia(constraints());if(ticket!==epoch)return;await refresh(stream);if(ticket===epoch)note('マイクを確認しました。声の見本と同意文を別々に録音してください。');}
        catch(_){if(ticket===epoch)note('マイクを使えません。Windowsの入力機器・接続・マイク許可を確認してください。');}
        finally{stream?.getTracks().forEach(track=>track.stop());if(ticket===epoch){busy=false;update();}}};
    for(const [id,key,min]of [['source','声の見本を録音（10〜30秒）',10],['consent','同意文を録音（1〜30秒）',1]]){
        const record=button(key),audio=document.createElement('audio');record.id='own-voice-'+id;audio.controls=true;audio.preload='metadata';translated.push(()=>audio.setAttribute('aria-label',t(key)));
        audio.onplay=()=>{if(busy||disabled){audio.pause();return;}for(const p of Object.values(players))if(p!==audio)p.pause();syncMusic();};
        audio.onpause=audio.onended=audio.onerror=audio.onemptied=syncMusic;players[id]=audio;records[id]=record;box.append(record,audio);
        record.onclick=async()=>{if(disabled||busy)return;beforeRecord?.();stop();const ticket=epoch;busy=true;release(id);checkbox.checked=false;update();note('マイクを準備しています…');let stream;
            try{stream=await navigator.mediaDevices.getUserMedia(constraints());if(ticket!==epoch){stream.getTracks().forEach(track=>track.stop());return;}
                const recorder=new MediaRecorder(stream,{mimeType:'audio/webm;codecs=opus',audioBitsPerSecond:256000}),chunks=[],current={stream,recorder,cancelled:false,timer:null};active=current;let size=0;
                const fail=()=>{if(ticket===epoch){stop();note('録音できませんでした。接続・長さ・音量を確認して、録り直してください。');}};
                stream.getTracks().forEach(track=>track.onended=fail);recorder.onerror=fail;
                recorder.ondataavailable=e=>{size+=e.data.size;if(size>20*1024*1024)fail();else chunks.push(e.data);};
                recorder.onstop=async()=>{clearTimeout(current.timer);stream.getTracks().forEach(track=>{track.onended=null;track.stop();});if(current.cancelled||ticket!==epoch)return;restoreMusic();active=null;update();note('録音を確認しています…');let wav,url;
                    try{wav=await decode(new Blob(chunks,{type:recorder.mimeType}),min);if(ticket!==epoch){wav.fill(0);return;}
                        url=URL.createObjectURL(new Blob([wav],{type:'audio/wav'}));clips[id]={wav,url};audio.src=url;audio.load();note('録音できました。聞き返してから送信してください。');
                    }catch(_){wav?.fill(0);if(url)URL.revokeObjectURL(url);if(ticket===epoch)note('録音できませんでした。接続・長さ・音量を確認して、録り直してください。');}
                    finally{if(ticket===epoch){busy=false;update();}}};
                silenceMusic();
                recorder.start(250);current.timer=setTimeout(()=>{if(recorder.state==='recording')recorder.stop();},29000);note('録音中です。話し終えたら「録音を終える」を押してください。約29秒で自動停止します。');update();
            }catch(_){stream?.getTracks().forEach(track=>track.stop());if(ticket===epoch){restoreMusic();active=null;busy=false;note('マイクを使えません。Windowsの入力機器・接続・マイク許可を確認してください。');update();}}};
    }
    finish.onclick=()=>{if(active?.recorder.state==='recording')active.recorder.stop();};
    box.append(consentLabel,create,clear,status);panel.querySelector('#voice-enabled').closest('label').before(box);
    checkbox.onchange=update;clear.onclick=reset;device.onchange=reset;
    create.onclick=()=>{if(create.disabled)return;const request={kind:'replicate',...getTarget(),approval:'own-adult-paid-google-profile-v1',source:new Uint8Array(clips.source.wav),consent:new Uint8Array(clips.consent.wav)};
        reset();void Promise.resolve(submit(request)).finally(()=>{request.source.fill(0);request.consent.fill(0);});};
    box.addEventListener('toggle',()=>{if(!box.open)stop();});document.addEventListener('visibilitychange',()=>{if(document.hidden)reset();});reset();
    return {stop,reset,acceptPhone,clearPhone,get pending(){return busy;},setDisabled(value){disabled=value;if(value&&busy)stop();update();}};
}};
