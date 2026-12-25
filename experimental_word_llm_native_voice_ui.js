'use strict';
(()=>{
    const rules=window.NativeVoiceRules,$=id=>document.getElementById(id),api=window.nativeMemory;
    const t=s=>window.GameI18n.translate(s);
    let prefs=rules.fresh(),designs=[],drafts={},species='robot',locale='ja',loaded=false,broken=false,locked=false,context=null,source=null,sequence=0,waiting=false,audioDone=null;
    let routeNotice='';
    let ownVoice=null,phoneMic=null;
    const musicUsers=new Set();let quietBgm=null;
    function quietMusic(){
        const owner={};musicUsers.add(owner);
        const bgm=window.audioManager?.currentAudio;
        if(!quietBgm&&bgm){quietBgm={audio:bgm,prior:bgm.muted};bgm.muted=true;}
        return ()=>{musicUsers.delete(owner);if(!musicUsers.size&&quietBgm){quietBgm.audio.muted=quietBgm.prior;quietBgm=null;}};
    }
    const routeKeys={fallback:'音声の利用上限に達したため、予備の音声生成に切り替えました。',daily:'今日は声をおやすみするね。文字でお話ししよう。',rate:'今は声が出せないみたい。文字でお話ししよう。'};
    const message=s=>{
        const key=routeKeys[routeNotice];$('voice-status').textContent=s?t(s):'';
        let notice=$('native-voice-route-notice');
        if(key){if(!notice){notice=document.createElement('div');notice.id='native-voice-route-notice';notice.setAttribute('role','status');notice.setAttribute('aria-live','polite');$('chat-view')?.prepend(notice);}notice.textContent=t(key);notice.dataset.route=routeNotice;
            if($('chat-view')?.hidden||!$('play')||$('play').hidden)$('voice-status').textContent=[t(key),s?t(s):''].filter(Boolean).join('\n');
        }else notice?.remove();
    };
    function stop(keepPhone=false){sequence++;waiting=false;api.voiceCancel();ownVoice?.stop();if(keepPhone!==true)phoneMic?.stop();try{source?.stop();}catch(_){}source=null;audioDone?.();audioDone=null;message('');buttons();}
    function buttons(){for(const el of $('voice-panel').querySelectorAll('select,textarea,button,input'))el.disabled=broken||locked;
        $('voice-listen').disabled=broken||locked||waiting;$('voice-make').disabled=broken||locked||waiting;$('voice-apply').disabled=broken||locked||waiting;ownVoice?.setDisabled(broken||locked||waiting);phoneMic?.setDisabled(broken||locked||waiting);}
    function readDraft(){return {version:1,traits:Object.fromEntries(rules.design.fields.map(f=>[f.id,$('voice-trait-'+f.id).value])),extra:$('voice-extra').value};}
    function rememberDraft(){drafts[species]=readDraft();stop();}
    function drawDesign(){
        const initial=freshDraft();
        const draft=drafts[species]||designs.find(d=>d.id===prefs.voices[species])?.settings||initial;
        $('voice-traits').replaceChildren();
        for(const field of rules.design.fields){const label=document.createElement('label'),text=document.createElement('span'),select=document.createElement('select');
            select.id='voice-trait-'+field.id;label.htmlFor=select.id;text.textContent=t(field.label);text.dataset.i18nSkip='';label.append(text,select);
            for(const [id,name] of field.options){const option=document.createElement('option');option.value=id;option.textContent=t(name);option.dataset.i18nSkip='';select.append(option);}
            select.value=draft.traits[field.id];select.onchange=rememberDraft;$('voice-traits').append(label);
        }$('voice-extra').value=draft.extra;
    }
    function prime(){try{context ||= new AudioContext();void context.resume().catch(()=>{});}catch(_){} }
    function freshDraft(){const value=rules.design.fresh();if(species==='mentor-adventurer')Object.assign(value.traits,{pitch:'medium',size:'full',melody:'gentle',ending:'soft',mood:'calm',breath:'natural'});return value;}
    function draw(){
        $('voice-choice').replaceChildren();
        for(const choice of rules.choices){const option=document.createElement('option');option.value=choice.id;option.textContent=t(choice.label)+(rules.defaults[species]===choice.id?' '+t('（おすすめ）'):'');option.dataset.i18nSkip='';$('voice-choice').append(option);}
        let number=0;for(const design of designs.filter(d=>d.species===species)){const option=document.createElement('option');option.value=design.id;option.textContent=t(design.type==='replicated'?'自分の録音の声':'つくった声')+' '+(++number);option.dataset.i18nSkip='';$('voice-choice').append(option);}
        $('voice-choice').value=prefs.voices[species]||rules.defaults[species];$('voice-enabled').checked=prefs.enabled;
        drawDesign();buttons();$('voice-confirm-help').textContent=t($('voice-panel').parentElement.id==='setup-voice'?'気に入った声をえらんだまま、サインへ進もう。':'聞いて気に入ったら「この声にする」で決めよう。');
    }
    async function load(){try{const r=await api.voiceLoad();if(!r.ok||!rules.valid(r.value))throw Error('save');prefs=r.value;designs=r.designs||[];loaded=true;draw();}
        catch(_){broken=true;draw();message('声の約束を読み出せませんでした。');}}
    async function save(choose=true){
        if(choose&&waiting){message('声を待っています…');return false;}
        if(!loaded||broken){message('声の約束を読み出せませんでした。');return false;}stop();const next={version:1,enabled:$('voice-enabled').checked,voices:{...prefs.voices,...(choose?{[species]:$('voice-choice').value}:{})}};
        try{const r=await api.voiceSave(next);if(!r.ok)throw Error('save');prefs=next;routeNotice='';message(choose?'この声に決まり！':'');return true;}
        catch(_){message('声の約束を残せませんでした。もう一度ためしてね。');return false;}
    }
    async function play(request,untilEnd=false){
        stop();prime();const ticket=sequence;waiting=true;buttons();message(['design','replicate'].includes(request.kind)?'この子の声をつくっています…':'声を待っています…');
        try{const r=await api.voiceGenerate(request);if(ticket!==sequence||document.hidden)return;
            if(['primary','fallback','daily','rate'].includes(r.voiceRoute)){routeNotice=r.voiceRoute==='primary'?'':r.voiceRoute;message('');}
            if(r.design){if(!designs.some(d=>d.id===r.design.id))designs.push(r.design);draw();$('voice-choice').value=r.design.id;}
            if(request.kind==='replicate'){
                message(r.ok?'声を登録しました。「声をきく」で確認し、「この声にする」で決めてください。':r.error==='enrollment_unknown'?'声の作成結果が不明です。同じ録音は再送しません。提供者による確認が必要です。':r.error==='enrollment_failed'?'声を作成できませんでした。同じ録音は再送しません。提供者による確認が必要です。':'録音を送れませんでした。録音・接続・音声の利用設定を確認してください。');return;
            }
            if(!r.ok){if(r.error!=='cancelled'&&!r.voiceRoute)message(r.error==='limit'?'今日は声をおやすみするね。文字でお話ししよう。':'今は声が出せないみたい。文字でお話ししよう。');return;}
            if(!context)throw Error('audio');const bytes=new Uint8Array(r.audio),buffer=await context.decodeAudioData(bytes.buffer);
            if(ticket!==sequence||document.hidden)return;source=context.createBufferSource();source.buffer=buffer;source.connect(context.destination);source.onended=()=>{if(ticket===sequence){source=null;message('');}};
            await context.resume();if(ticket!==sequence||document.hidden)return;
            const ended=untilEnd?new Promise(resolve=>{audioDone=resolve;source.onended=()=>{if(ticket===sequence){source=null;audioDone=null;message('');}resolve();};}):null;
            source.start();message('');if(ended)await ended;return ticket===sequence;
        }catch(_){if(ticket===sequence)message('今は声が出せないみたい。文字でお話ししよう。');}
        finally{if(ticket===sequence){waiting=false;buttons();}}
    }
    $('voice-choice').onchange=()=>{stop();const d=designs.find(d=>d.id===$('voice-choice').value);if(d){drafts[species]=d.settings;drawDesign();buttons();}};$('voice-enabled').onchange=()=>void save(false);
    $('voice-extra').oninput=rememberDraft;
    $('voice-reset').onclick=()=>{stop();drafts[species]=freshDraft();drawDesign();buttons();};
    $('voice-make').onclick=()=>{if(!waiting&&!broken&&!locked){const settings=readDraft();drafts[species]=settings;void play({kind:'design',species,locale,settings});}};
    $('voice-listen').onclick=()=>{if(!waiting&&!broken&&!locked)void play({kind:'preview',voice:$('voice-choice').value,locale});};
    $('voice-stop').onclick=stop;$('voice-apply').onclick=()=>void save();
    ownVoice=window.NativeOwnVoice.create({panel:$('voice-panel'),t,getTarget:()=>({species,locale}),submit:request=>play(request),beforeRecord:stop,quietMusic});
    phoneMic=window.NativePhoneMic.create({panel:$('voice-panel'),t,api,beforeRecord:()=>stop(true),getLocale:()=>locale,useRecording:(id,blob)=>ownVoice.acceptPhone(id,blob),onStop:()=>ownVoice.clearPhone(),quietMusic});
    const ready=load();
    window.NativeVoiceUI={ready,stop,prime,save,get recording(){return !!ownVoice?.pending||!!phoneMic?.pending;},get pending(){return waiting||!!source||!!ownVoice?.pending||!!phoneMic?.pending;},lock(value){locked=value;buttons();},
        mount(container,appearance,language){if(appearance==='dealer')return;stop();ownVoice.reset();species=appearance;locale=language;container.append($('voice-panel'));
            $('voice-panel').setAttribute('aria-label',t('この子の声'));
            $('voice-description').textContent=t(species==='mentor-adventurer'?'冒険家の声の特徴をえらぼう。':'小さく丸い、不思議な生き物の声をもとに、好きな特徴をえらぼう。');
            // A failed reply voice must remain visible even with the voice menu closed.
            if(container.id==='play-voice')container.parentElement.after($('voice-status'));else $('voice-panel').append($('voice-status'));
            draw();phoneMic.translate();if(broken)message('声の約束を読み出せませんでした。');},
        reply(turnId,untilEnd=false){if(loaded&&!broken&&prefs.enabled&&!document.hidden)return play({kind:'reply',turnId},untilEnd);return Promise.resolve(false);},
        casino(turnId,index){if(loaded&&!broken&&prefs.enabled&&!document.hidden)return play({kind:'casino',turnId,...(index===undefined?{}:{index})},true);return Promise.resolve(false);},
        sealed(turnId,index,revision){if(loaded&&!broken&&prefs.enabled&&!document.hidden)return play({kind:'sealed',turnId,index,...(revision===undefined?{}:{revision})},true);return Promise.resolve(false);},
        resume(id){if(loaded&&!broken&&prefs.enabled&&!document.hidden)void play({kind:'resume',id});}
    };
})();
