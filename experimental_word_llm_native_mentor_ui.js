'use strict';
(()=>{
    const api=window.nativeMemory,t=s=>GameI18n.translate(s),w=WordMasterWindow.create(k=>t({masterContinue:'つづける',masterSkip:'スキップ'}[k]||k));
    w.dialog.dataset.native='true';w.close.id='mentor-next';w.hero.id='mentor-hero';w.portrait.id='mentor-portrait';
    for(const n of [w.thought,w.text,w.name])n.dataset.i18nSkip='';
    const node=(tag,parent,id,text)=>{const n=document.createElement(tag);n.id=id;if(text)n.textContent=t(text);parent.append(n);return n;};
    const end=node('button',w.dialog,'mentor-close','話を終える');end.type='button';
    const status=node('p',w.right,'mentor-status');status.dataset.i18nSkip='';status.setAttribute('role','status');
    const history=node('details',w.right,'mentor-history');node('summary',history,'mentor-history-title','会話をふりかえる');const log=node('div',history,'mentor-log');log.dataset.i18nSkip='';
    w.right.append(w.close);
    for(const n of [end,status,document.getElementById('mentor-history-title'),w.skip,w.close])n.dataset.i18nSkip='';
    function controls(){end.textContent=t('話を終える');document.getElementById('mentor-history-title').textContent=t('会話をふりかえる');w.skip.textContent=t('スキップ');w.close.textContent=t('つづける');w.name.textContent=npcName();if(NativePractice.current(game)?.indoor&&NativePractice.current(game).phase==='done')status.textContent=t('またお話ししよう。');}
    window.addEventListener('game-language-changed',controls);
    function line(element,text){element.hidden=!text;element.replaceChildren();const span=document.createElement('span');span.className='mentor-line';span.textContent=text;element.append(span);}
    line(w.text,'');line(w.thought,'');
    // Presentation only: preserve the exact original in history and request its audio once.
    function pages(text,language=locale){
        const result=[],sentences=new Intl.Segmenter(language,{granularity:'sentence'}).segment(text);
        for(const {segment} of sentences){let rest=segment;
            while(rest){let size=0,end=0,boundary=0;
                for(const {segment:char,index} of new Intl.Segmenter(language,{granularity:'grapheme'}).segment(rest)){
                    const width=/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Extended_Pictographic}]/u.test(char)?2:1;
                    if(size+width>64)break;size+=width;end=index+char.length;
                    if(/[\s,;:、，；：]/u.test(char))boundary=end;
                }
                const cut=end===rest.length?end:boundary||end;result.push(rest.slice(0,cut));rest=rest.slice(cut);
            }
        }return result;
    }
    let pageState=null;
    function cancelPages(){if(pageState){const p=pageState;pageState=null;cancelAnimationFrame(p.frame);delete p.element.dataset.reading;p.done();}w.close.disabled=true;}
    function present(element,text){cancelPages();line(element,'');if(element===w.text)line(w.thought,'');else if(element===w.thought)line(w.text,'');w.close.hidden=true;
        return new Promise(done=>{pageState={element,parts:pages(text).map(s=>Array.from(new Intl.Segmenter(locale,{granularity:'grapheme'}).segment(s),x=>x.segment)),done,frame:0,started:false};});}
    function startPages(audioMs=null,clock=()=>performance.now()){
        const p=pageState;if(!p||p.started)return;p.started=true;
        const weight=c=>/[.!?。！？,、，…]/u.test(c)?3:/\s/u.test(c)?.5:1;
        const weights=p.parts.map(part=>part.reduce((n,c)=>n+weight(c),0)),total=weights.reduce((n,x)=>n+x,0),start=clock();
        const reveal=Math.max((audioMs??total*55)-Math.max(0,p.parts.length-1)*350,total*35);
        p.element.dataset.reading='true';
        function frame(){if(pageState!==p)return;let elapsed=clock()-start;
            for(let index=0;index<p.parts.length;index++){
                const duration=reveal*weights[index]/total,pause=index===p.parts.length-1?700:350;
                if(elapsed<duration+pause){const limit=Math.min(1,elapsed/duration)*weights[index];let units=0,count=0;
                    for(const char of p.parts[index]){units+=weight(char);if(units>limit)break;count++;}
                    const value=p.parts[index].slice(0,count).join('');
                    if(p.rendered!==value){line(p.element,value);p.rendered=value;}p.element.dataset.page=String(index);
                    p.frame=requestAnimationFrame(frame);return;}
                elapsed-=duration+pause;
            }const last=p.parts.at(-1);if(last){line(p.element,last.join(''));p.element.dataset.page=String(p.parts.length-1);}cancelPages();
        }p.frame=requestAnimationFrame(frame);
    }
    let encounter=null,round=0,sequence=0,waiting=false,context=null,source=null,finishAudio=null,game=null,name='',locale='ja',phase='closed',master=null,background=null;
    let practiceId=null,practiceArmed=false,practiceWaiting=false,lastPracticeLine='',automaticIntro=false,introStarted=false,npc='explore',prefetched=null;
    const npcName=()=>{const label=t(npc==='building'?'建築士':'冒険家');return NativePractice.current(game)?.remote?t('コンパス通信：{{0}}').replace('{{0}}',label):label;};
    function stopAudio(){cancelPages();api.voiceCancel();try{source?.stop();}catch(_){}source=null;finishAudio?.();finishAudio=null;}
    function clearVideo(){w.video.pause();w.video.removeAttribute('src');w.video.load();w.video.hidden=w.skip.hidden=true;}
    function close(){const p=NativePractice.current(game),exit=w.dialog.open&&!p?.remote&&!p?.indoor;sequence++;prefetched=null;practiceArmed=false;practiceId=null;phase='closed';stopAudio();clearVideo();api.mentorStop();api.cancel();encounter=null;waiting=false;if(w.dialog.open)w.dialog.close();window.dispatchEvent(new CustomEvent('native-mentor-close',{detail:{exit}}));}
    function handoff(){const p=NativePractice.current(game),exit=w.dialog.open&&!p?.remote&&!p?.indoor;phase='closed';clearVideo();encounter=null;waiting=false;if(w.dialog.open)w.dialog.close();window.dispatchEvent(new CustomEvent('native-mentor-close',{detail:{exit}}));}
    function introReady(){if(!w.dialog.open||phase==='closed'||introStarted)return;introStarted=true;phase='intro';clearVideo();w.dialog.dataset.phase='conversation';w.left.hidden=w.right.hidden=false;
        w.name.textContent=npcName();line(w.text,'');line(w.thought,'');w.close.disabled=false;w.close.hidden=automaticIntro;w.close.textContent=t('つづける');
        if(automaticIntro)void next();else w.close.focus();}
    async function speak(speaker,ticket){const id=encounter,number=round,p=await api.voiceLoad();if(ticket!==sequence||document.hidden||!p.ok||!p.value.enabled)return;
        const r=await api.voiceGenerate({kind:'mentor',id,round:number,speaker});if(ticket!==sequence||document.hidden)return;if(!r.ok)throw Error('voice');
        const bytes=new Uint8Array(r.audio),buffer=await context.decodeAudioData(bytes.buffer);if(ticket!==sequence||document.hidden)return;
        source=context.createBufferSource();source.buffer=buffer;source.connect(context.destination);await context.resume();if(ticket!==sequence||document.hidden)return;
        startPages(buffer.duration*1000,()=>context.currentTime*1000);
        await new Promise(resolve=>{finishAudio=resolve;source.onended=resolve;source.start();});source=null;finishAudio=null;}
    async function next(){if(practiceId){practiceArmed=true;return drainPractice();}if(waiting||phase==='video'||phase==='closed'||round>=3)return;waiting=true;w.close.disabled=true;const ticket=sequence;
        try{context ||= new AudioContext();void context.resume().catch(()=>{});}catch(_){}
        status.textContent=t('返答を待っています…');
        try{if(!encounter){const start=await api.mentorStart(locale);if(ticket!==sequence)return;if(!start.ok)throw Error('start');encounter=start.id;}
            phase='conversation';const r=await api.mentorNext(encounter,round);if(ticket!==sequence)return;if(!r.ok)throw Error('reply');round=r.round;
            status.textContent='';
            for(const line of r.lines){if(ticket!==sequence)return;
                const speaker=line.speaker==='mentor'?t('冒険家'):name,reading=present(line.speaker==='mentor'?w.text:w.thought,line.text);
                const p=node('p',log,'');p.textContent=speaker+'：'+line.text;
                try{await speak(line.speaker,ticket);}catch(_){if(ticket===sequence)status.textContent=t('今は声が出せないみたい。文字でお話ししよう。');}if(ticket===sequence)startPages();await reading;}
            if(ticket===sequence&&!status.textContent)status.textContent=round===3?t('またお話ししよう。'):'';
        }catch(_){if(ticket===sequence){status.textContent=t('今はお話を続けられないみたい。また今度にしよう。');phase='failed';api.mentorStop();}}
        finally{if(ticket===sequence){waiting=false;w.close.hidden=round>=3;w.close.disabled=round>=3||phase==='failed';}}}
    w.close.onclick=()=>void next();end.onclick=close;w.skip.onclick=introReady;w.dialog.addEventListener('cancel',e=>{e.preventDefault();close();});
    w.video.addEventListener('ended',introReady);w.video.addEventListener('error',()=>{if(phase==='video'){w.video.controls=true;w.skip.focus();}});
    window.NativeMentorUI={async open(characterName,language,world,arrival,reveal=null){if(w.dialog.open)return;sequence++;const ticket=sequence;name=characterName;locale=language;game=world;round=0;encounter=null;prefetched=null;
        controls();
        phase='loading';const r=await api.mentorIntro(arrival);if(ticket!==sequence){api.mentorStop();return;}if(!r.ok){close();return;}
        practiceId=r.practice||null;if(r.game)game=r.game;practiceArmed=false;automaticIntro=r.automatic===true;introStarted=false;
        // Consume the existing offer slot once, only after actual saved arrival.
        // First-meeting video keeps its original generation boundary.
        if(reveal&&r.met&&automaticIntro&&practiceId)prefetched={id:practiceId,promise:api.practiceNext(practiceId).catch(()=>({ok:false,error:'failed'}))};
        if(reveal){const shown=await reveal;if(ticket!==sequence)return;if(!shown||document.hidden){close();return;}}
        npc=r.npc||'explore';
        log.replaceChildren();status.textContent='';w.text.textContent=w.thought.textContent='';w.name.classList.add('visually-hidden');w.name.textContent=npcName();w.dialog.showModal();
        master=new Image();master.src=npc==='building'?'builder_battle_enemy.png':'adventurer_battle_enemy.png';background=new Image();background.src=imageSources.field_bg;
        phase='intro';if(r.met){introReady();return;}phase='video';w.dialog.dataset.phase='video';w.left.hidden=w.right.hidden=true;w.video.hidden=w.skip.hidden=false;w.video.controls=false;
        w.video.src=r.video==='building'?'encount_builder.mp4':r.video==='mountain'?'encount_adventurer_mountain.mp4':'encount_adventurer_forest.mp4';w.skip.focus();try{await w.video.play();}catch(_){if(ticket===sequence)w.video.controls=true;}
    },close,pages,get pending(){return waiting;}};
    function syncPractice(world,characterName){if(characterName!==undefined)name=characterName;const p=NativePractice.current(world);if(!p)return;
        const chat=document.getElementById('conversation');let section=document.getElementById('practice-conversation');
        if(!section){section=document.createElement('div');section.id='practice-conversation';section.dataset.i18nSkip='';chat.append(section);}
        const key=p.id+'|'+p.lines.length+'|'+GameI18n.language;if(section.dataset.lines!==key){section.dataset.lines=key;section.replaceChildren();
            for(const l of p.lines){const n=document.createElement('p');n.className='utterance assistant';n.textContent=(l.speaker==='mentor'?t(p.npc==='building'||p.remote?.npc==='building'?'建築士':'冒険家'):name)+'：'+l.text;section.append(n);}
            if(p.remote?.replyAt!==undefined){const date=at=>new Intl.DateTimeFormat(GameI18n.language,{dateStyle:'short',timeStyle:'medium',timeZone:NativeCalendar.snapshot(at,world.calendarSettings,GameI18n.language).zone}).format(at),r=p.remote,a=NativePerception.asset(world,r.target);
                for(const value of [t('受信した場所：{{0}}').replace('{{0}}',t(a?.name||a?.type||'')),t('受信：{{0}}').replace('{{0}}',date(r.replyAt)),...(r.until?[t('待ち合わせ期限：{{0}}').replace('{{0}}',date(r.until))]:[])])section.append(Object.assign(document.createElement('p'),{textContent:value}));}}
        const last=p.lines.at(-1),lineKey=last&&p.id+'|'+last.slot;if(last&&lineKey!==lastPracticeLine){lastPracticeLine=lineKey;
            chat.scrollTop=chat.scrollHeight;}
    }
    async function speakPractice(id,l,ticket){const pref=await api.voiceLoad();if(ticket!==sequence||document.hidden||!pref.ok||!pref.value.enabled)return;
        const r=await api.voiceGenerate({kind:'practice',id,slot:l.slot});if(ticket!==sequence||document.hidden)return;if(!r.ok)throw Error('voice');
        const buffer=await context.decodeAudioData(new Uint8Array(r.audio).buffer);if(ticket!==sequence||document.hidden)return;
        source=context.createBufferSource();source.buffer=buffer;source.connect(context.destination);await context.resume();if(ticket!==sequence||document.hidden)return;
        startPages(buffer.duration*1000,()=>context.currentTime*1000);
        await new Promise(resolve=>{finishAudio=resolve;source.onended=resolve;source.start();});source=null;finishAudio=null;
    }
    async function drainPractice(){if(practiceWaiting||!practiceArmed||!practiceId||document.hidden)return;
        const ticket=sequence,id=practiceId;practiceWaiting=true;waiting=true;w.close.disabled=true;
        try{try{context ||= new AudioContext();void context.resume().catch(()=>{});}catch(_){}
            for(let count=0;count<6&&ticket===sequence&&practiceArmed;count++){
                const p=NativePractice.current(game),slot=prefetched?.id===id?'offer':NativePractice.due(p);if(!slot)break;
                let prepared=null;
                if(prefetched?.id===id&&slot==='offer'){prepared=prefetched.promise;prefetched=null;}
                const entrance=window.NativePassageUI?.current;
                if(entrance?.direction==='enter'){prepared ||= api.practiceNext(id).catch(()=>({ok:false,error:'failed'}));
                    if(!await entrance.finished||ticket!==sequence||document.hidden)return;}
                if(['offer','decision','report','feedback','receive'].includes(slot)){
                    if(!w.dialog.open){phase='conversation';w.dialog.dataset.phase='conversation';w.left.hidden=w.right.hidden=false;line(w.text,'');line(w.thought,'');
                        if(!master){master=new Image();master.src='adventurer_battle_enemy.png';}if(!background){background=new Image();background.src=imageSources.field_bg;}
                        npc=p.npc||p.remote?.npc||'explore';w.name.classList.toggle('visually-hidden',!p.remote&&!p.indoor);w.name.textContent=npcName();w.dialog.showModal();window.dispatchEvent(new Event('native-practice-modal'));}
                    status.textContent=t(p.socialVisit&&p.visit?'会話を続けています…':p.npc==='building'&&slot!=='decision'?'建築士の返事を待っています…':'返答を待っています…');
                }
                const r=await(prepared||api.practiceNext(id));if(ticket!==sequence||document.hidden)return;if(!r.ok)throw Error(r.error||'reply');
                game=r.game;window.dispatchEvent(new CustomEvent('native-practice-update',{detail:game}));syncPractice(game);
                status.textContent='';
                const reading=present(w.dialog.open?(r.line.speaker==='mentor'?w.text:w.thought):document.getElementById('bubble'),r.line.text);
                if(w.dialog.open){const entry=node('p',log,'');entry.textContent=(r.line.speaker==='mentor'?npcName():name)+'：'+r.line.text;}
                try{await speakPractice(id,r.line,ticket);}catch(_){if(ticket===sequence){status.textContent=t('今は声が出せないみたい。文字でお話ししよう。');document.getElementById('status').textContent=status.textContent;}}
                if(ticket===sequence)startPages();
                await reading;
                if(ticket!==sequence||!practiceArmed)return;
                const current=NativePractice.current(game);
                if(r.line.slot==='decision'){practiceArmed=!['consult','declined','failed','stopped','done'].includes(current.phase);if(current.remote){status.textContent=t('またお話ししよう。');w.close.disabled=true;break;}if(current.npc!=='building'&&current.phase!=='feedback')handoff();}
                if(r.line.slot==='receive'||r.line.slot==='feedback'&&current.phase!=='receive'){practiceArmed=false;status.textContent=t('またお話ししよう。');w.close.disabled=true;break;}
            }
        }catch(_){if(ticket===sequence){practiceArmed=false;status.textContent=t('今はお話を続けられないみたい。また今度にしよう。');document.getElementById('status').textContent=status.textContent;api.cancel();}}
        finally{if(ticket===sequence){waiting=false;w.close.disabled=true;}practiceWaiting=false;}
    }
    window.NativePracticeUI={sync:syncPractice,afterChat(state){name=state.character.name;locale=state.locale;game=state.game;const choice=state.turns.at(-1)?.result?.practiceChoice;
        if(state.turns.at(-1)?.result?.casino?.kind==='talk'){
            log.replaceChildren();line(w.text,'');line(w.thought,'');
            if(window.NativeCasinoInterior){const canvas=document.createElement('canvas');canvas.width=800;canvas.height=480;window.NativeCasinoInterior.draw(canvas.getContext('2d'),800,480,game);background=new Image();background.src=canvas.toDataURL();}
        }
        syncPractice(game);if((choice&&['accept','resume'].includes(choice.choice)||state.turns.at(-1)?.result?.gather||state.turns.at(-1)?.result?.compass?.kind==='call'||state.turns.at(-1)?.result?.casino?.kind==='talk')&&NativePractice.active(game)&&!NativePractice.current(game).suspended){practiceId=NativePractice.current(game).id;practiceArmed=true;const p=NativePractice.current(game);if(p.remote||p.indoor){npc=(p.remote?.npc||p.indoor.contact)==='building'?'building':'explore';master=new Image();master.src=npc==='building'?'builder_battle_enemy.png':'adventurer_battle_enemy.png';}}},
        poll(world,allowed){game=world;syncPractice(world);if(allowed&&practiceArmed&&NativePractice.current(world)?.id===practiceId&&!practiceWaiting&&(!(NativePractice.current(world)?.remote||NativePractice.current(world)?.indoor)||!window.NativeVoiceUI.pending)&&NativePractice.due(NativePractice.current(world)))void drainPractice();},
        interrupt(){const wasArmed=practiceArmed;sequence++;practiceArmed=false;stopAudio();return wasArmed;},get pending(){return practiceWaiting;}};
    function frame(time){if(w.dialog.open&&game&&['intro','conversation','failed'].includes(phase)){const skin=game.origin.appearance;WordMasterWindow.draw({heroCanvas:w.hero,portraitCanvas:w.portrait,skin,config:aiConfigs[skin],hero:images[skin],background,master,job:npc==='building'?{sx:839,sw:1248}:{sx:794,sw:1344},time,reduced:matchMedia('(prefers-reduced-motion: reduce)').matches});}requestAnimationFrame(frame);}requestAnimationFrame(frame);
    document.addEventListener('visibilitychange',()=>{if(document.hidden&&(phase!=='closed'||practiceArmed))close();});window.addEventListener('pagehide',()=>{if(phase!=='closed'||practiceArmed)close();});
})();
