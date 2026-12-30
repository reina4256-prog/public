'use strict';
(()=>{
    const $=id=>document.getElementById(id),api=Object.fromEntries(Object.entries(window.nativeMemory).map(([key,method])=>[key,typeof method==='function'?(...args)=>Promise.resolve(method(...args)).then(result=>{if(result?.cardGate)failureSpeech=result.explanation||null;return result;}):method])),t=(s,...a)=>window.GameI18n.translate(s).replace(/\{\{(\d+)\}\}/g,(_,n)=>String(a[Number(n)]??''));
    let state=null,busy=false,blocked=false,paused=false,answers=[],question=0,lastPulse=0,pulsing=false,screen='logo',startingNew=false,indoorApproach=false;
    let strokes=[],pointer=null;
    let resuming=false,watchEpoch=0,failureSpeech=null;
    const passage=window.NativePassageUI=NativePassage.create();let lastFrame=0;
    const idleHelp=NativeReference.idlePolicy();
    const reference=window.NativeReferenceUI=NativeReference.mount({t,onRead(){idleHelp.touch();finishBattle();window.NativeVoiceUI.stop();if(!busy)api.cancel();void api.pulse(true);},onClose(){idleHelp.touch();},onOfferReply(yes){idleHelp.touch();if(yes&&!busy&&!blocked&&!paused&&!document.hidden&&!NativeReference.occupied(state.game))reference.open('help',state);}});
    for(const type of ['pointerdown','keydown','input','wheel'])document.addEventListener(type,()=>idleHelp.touch(),{capture:true,passive:true});
    function referenceEvidence(input,view){void api.referenceView?.({text:input,view,locale:$('locale').value})?.catch(()=>{});}
    function readReference(input){const kind=NativeReference.intent(input,t);if(kind){referenceEvidence(input,kind);reference.dismiss();if(kind==='close')reference.close();else if(['diary','stars'].includes(kind)){$('tab-'+kind).click();}else reference.open(kind,state);return true;}
        if(reference.offered){reference.dismiss();const reply=input.trim().replace(/[。.!！?？]+$/u,'').toLocaleLowerCase();if([t('見せて'),t('はい'),t('うん'),'はい','うん','yes'].some(s=>s.toLocaleLowerCase()===reply)){referenceEvidence(input,'help');reference.open('help',state);return true;}if([t('今はいい'),t('いいえ'),'いいえ','no'].some(s=>s.toLocaleLowerCase()===reply)){referenceEvidence(input,'decline');return true;}}return false;}
    function interruptResume(){if(resuming){resuming=false;api.cancel();}}
    function finishBattle(){watchEpoch++;window.NativeSealedUI?.notice(null);window.NativeSealedUI?.finish();window.NativeCasinoUI?.finish();}
    async function watchBattle(token,allowed,epoch){
        window.NativeSealedUI.notice('sealed.watching');meters();
        try{while(token&&epoch===watchEpoch&&allowed()){
            const m=state.game.casino.sealed.at(-1),r=await api.sealedNext({token,match:m.id,revision:m.log.length,turn:state.turns.length});
            if(!r.ok){if(r.error==='save')blocked=true;if(r.error==='save'||epoch===watchEpoch&&allowed()){failureSpeech=r.explanation||null;render();status(errors[r.error]||errors.failed);if(failureSpeech?.id&&allowed())await window.NativeVoiceUI.shared(failureSpeech.id);}break;}
            window.NativeSealedUI.prepare(epoch===watchEpoch&&allowed()?r.presentation:null);state=r.state;render();
            if(epoch!==watchEpoch||!allowed())break;
            await window.NativeSealedUI.present(state.turns.at(-1).id,()=>epoch===watchEpoch&&allowed());token=r.autoplay;
        }}finally{api.cancel();window.NativeSealedUI.notice(null);meters();}
    }
    const status=s=>{$('status').textContent=$('title-status').textContent=t(s);$('status').hidden=screen==='title';};
    const warmup=()=>{if(screen==='play'&&!blocked&&!busy&&!paused&&!document.hidden&&state?.game&&!$('chat-view').hidden&&!reference.opened&&!window.NativeSharedUI?.opened)void api.warmup().catch(()=>{});};
    function el(tag,parent,text,cls,literal=false){const n=document.createElement(tag);if(text!==undefined)n.textContent=literal?text:t(text);if(cls)n.className=cls;if(literal)n.dataset.i18nSkip='';parent.append(n);return n;}
    function record(turn){
        const article=document.createElement('article');article.className='record';
        el('h3',article,turn.id,'',true);el('h4',article,'原発言');el('p',article,turn.input,'source',true);
        if(turn.result){el('h4',article,'その時の受け取り方');el('p',article,turn.result.interpretation.summary,'source',true);
            for(const memory of turn.result.memories){el('span',article,'未確認','tag');el('p',article,memory.text,'source',true);el('blockquote',article,memory.quote,'source',true);}
            el('h4',article,'実際の返答');el('p',article,turn.result.reply,'source',true);
            const details=el('details',article);el('summary',details,'会話に渡した記録／参照の申告');el('p',details,turn.supplied.join(', ')||'—','source',true);el('p',details,turn.result.references.join(', ')||'—','source',true);
            if(turn.actionCheck&&!turn.actionCheck.accepted)el('p',article,'行動案は実行条件を満たさず、実行していません。');
        }else el('p',article,'返答は記録されていません。原発言は残っています。');
        return article;
    }
    function showQuestion(){
        screen='questions';window.NativeVoiceUI.stop();void api.voiceSetup(null);$('entry').hidden=true;document.body.classList.remove('play-active');document.body.classList.add('entry-active');
        $('questions').hidden=false;$('setup').hidden=true;$('play').hidden=true;
        const data=ExperimentalWordStartQuestions.questions[question];$('question-count').textContent=t('{{0}} / {{1}}',question+1,7);$('question-text').textContent=t(data.text);
        $('question-choices').replaceChildren();data.choices.forEach((choice,index)=>{const b=el('button',$('question-choices'),choice);b.type='button';b.onclick=()=>{answers[question]=index;if(question===6){$('questions').hidden=true;$('setup').hidden=false;
                    if(state&&!startingNew){$('name').value=state.character.name;$('self').value=state.character.self;$('player').value=state.character.player;for(const id of ['name','self','player'])$(id).readOnly=true;}
                    screen='setup';window.NativeVoiceUI.lock(true);void api.voiceSetup([...answers]).then(r=>{if(screen==='setup')window.NativeVoiceUI.lock(!r.ok);});window.NativeVoiceUI.mount($('setup-voice'),ExperimentalWordStartQuestions.resolve(answers).appearance,$('locale').value);preview();drawDocument($('setup'),7);drawSignature();}else{question++;showQuestion();}};});
        drawDocument($('questions'),question);window.GameI18n.localizeTree($('questions'));$('question-text').focus();
    }
    // Same cyan document geometry as the original onboarding. Never a game object.
    function drawDocument(parent,completed){
        if(parent.hidden)return;const canvas=parent.querySelector('.document-frame'),{width,height}=parent.getBoundingClientRect(),ratio=Math.min(devicePixelRatio||1,2);
        canvas.width=Math.round(width*ratio);canvas.height=Math.round(height*ratio);const c=canvas.getContext('2d');c.scale(ratio,ratio);
        const wash=c.createLinearGradient(0,0,width,height);wash.addColorStop(0,'#102733');wash.addColorStop(1,'#080f1b');c.fillStyle=wash;c.fillRect(0,0,width,height);
        c.strokeStyle='#70d9f038';c.strokeRect(12.5,12.5,width-25,height-25);c.strokeStyle='#83e8ff';c.shadowColor='#49ceff';c.shadowBlur=9;
        for(const [x,y,sx,sy]of [[12,12,1,1],[width-12,12,-1,1],[12,height-12,1,-1],[width-12,height-12,-1,-1]]){c.beginPath();c.moveTo(x,y+sy*24);c.lineTo(x,y);c.lineTo(x+sx*24,y);c.stroke();}
        for(let i=0;i<7;i++){c.fillStyle=i<completed?'#a5efff':'#254351';c.shadowBlur=i<completed?12:0;c.fillRect(width/2+(i-3)*25-6,32,12,3);}
    }
    for(const id of ['questions','setup'])new ResizeObserver(()=>drawDocument($(id),id==='setup'?7:question)).observe($(id));
    function drawSignature(){
        const c=$('signature').getContext('2d');c.clearRect(0,0,720,160);c.strokeStyle=c.fillStyle='#b4edff';c.lineWidth=2.8;c.lineCap=c.lineJoin='round';
        for(const stroke of strokes){c.beginPath();if(stroke.length===1){c.arc(stroke[0].x*720,stroke[0].y*160,1.4,0,Math.PI*2);c.fill();}else{stroke.forEach((p,i)=>c[i?'lineTo':'moveTo'](p.x*720,p.y*160));c.stroke();}}
        $('sign').disabled=blocked||busy||pointer!==null||!strokes.length;$('signature-clear').disabled=busy||!strokes.length;
    }
    function point(e){const r=$('signature').getBoundingClientRect();return{x:Math.max(0,Math.min(1,(e.clientX-r.left)/r.width)),y:Math.max(0,Math.min(1,(e.clientY-r.top)/r.height))};}
    $('signature').onpointerdown=e=>{if(screen!=='setup'||busy||blocked||pointer!==null||e.button!==0)return;e.preventDefault();pointer=e.pointerId;$('signature').setPointerCapture(pointer);strokes.push([point(e)]);drawSignature();};
    $('signature').onpointermove=e=>{if(e.pointerId!==pointer)return;for(const sample of e.getCoalescedEvents?.().length?e.getCoalescedEvents():[e])strokes.at(-1).push(point(sample));drawSignature();};
    for(const type of ['pointerup','pointercancel','lostpointercapture'])$('signature').addEventListener(type,e=>{if(e.pointerId===pointer){pointer=null;drawSignature();}});
    $('signature-clear').onclick=()=>{if(busy||blocked)return;strokes=[];pointer=null;drawSignature();};
    $('question-retry').onclick=()=>{if(busy||blocked)return;answers=[];question=0;strokes=[];pointer=null;showQuestion();};
    async function showTitle(){if(busy)return;failureSpeech=null;passage.cancel();window.NativePracticeUI?.interrupt();window.NativeVoiceUI.stop();api.cancel();const left=await api.leave();if(!left.ok){blocked=true;status(errors.save);return;}void api.pulse(true);screen='title';startingNew=false;
        reference.close();reference.dismiss();window.NativeSealedUI?.reset();window.NativeCasinoUI?.reset();document.body.classList.remove('play-active');document.body.classList.add('entry-active');$('entry').hidden=false;for(const id of ['questions','setup','play','character-picker'])$(id).hidden=true;
        $('logo').hidden=true;$('title-menu').hidden=false;$('continue-game').hidden=!state;$('new-game').hidden=false;
        status('');$(state?'continue-game':'new-game').focus();}
    $('logo').onclick=showTitle;
    $('new-game').onclick=async()=>{if(blocked||busy)return;busy=true;try{if(api.accountSetup&&!await api.accountSetup($('locale').value))return;startingNew=true;answers=[];question=0;strokes=[];pointer=null;for(const id of ['name','self','player']){$(id).value='';$(id).readOnly=false;}showQuestion();}finally{busy=false;}};
    for(const id of ['back-title','picker-back'])$(id).onclick=showTitle;
    const encounters=new Set();
    function encounter(){const e=state?.game?.walk?.encounter,key=e?.target+'|'+e?.id,m=state?.game?.casino?.sealed?.at(-1);if(screen!=='play'||busy||paused||document.hidden||m&&!m.b.result||!e||e.phase!=='pending'||encounters.has(key))return;
        encounters.add(key);reference.dismiss();window.NativeVoiceUI.stop();busy=true;$('play').inert=true;$('locale').disabled=true;
        const animation=passage.current;if(animation?.direction==='enter')void window.NativeMentorUI.open(state.character.name,$('locale').value,state.game,e.id,animation.finished);
        else void window.NativeMentorUI.open(state.character.name,$('locale').value,state.game,e.id);}
    window.addEventListener('native-mentor-close',event=>{busy=false;$('play').inert=false;$('locale').disabled=false;
        if(event.detail?.exit&&screen==='play'&&!document.hidden)passage.begin('exit',state.game,state.game.walk?.encounter?.target);else passage.cancel();
        $('input').focus();const owner=state;void api.load().then(r=>{if(r.ok&&r.state&&state===owner&&screen==='play')state=r.state;});warmup();});
    window.addEventListener('native-practice-modal',()=>{busy=true;$('play').inert=true;$('locale').disabled=true;});
    window.addEventListener('native-practice-update',event=>{if(screen==='play'&&state?.game){state={...state,game:event.detail};window.NativePracticeUI.sync(state.game,state.character.name);meters();}});
    async function resumeCharacter(id){if(busy||blocked)return;failureSpeech=null;busy=true;window.NativeVoiceUI.stop();try{const r=await api.selectCharacter(id);if(!r.ok){status(errors[r.error]||errors.failed);return;}state=r.state;startingNew=false;answers=[];question=0;strokes=[];pointer=null;
        $('locale').value=state.locale;window.GameI18n.setLanguage(state.locale);if(state.game){const entered=await api.enter();if(!entered.ok){status(errors.save);return;}state=entered.state;paused=false;render();const owner=state;resuming=true;void api.resumeReport().then(report=>{const allowed=resuming;resuming=false;if(!allowed||screen!=='play'||state!==owner||document.hidden)return;if(report.state){state=report.state;render();}if(report.resume&&!paused&&!$('input').value.trim())window.NativeVoiceUI.resume(report.resume);}).catch(()=>{resuming=false;status(errors.failed);});}else showQuestion();
        }catch(_){status(errors.failed);}finally{busy=false;warmup();}}
    $('continue-game').onclick=async()=>{if(blocked||busy||!state)return;busy=true;try{const r=await api.characters();if(!r.ok){status(errors.save);return;}
        if(r.characters.length<=1){busy=false;await resumeCharacter(r.characters[0]?.id||'original');return;}
        $('new-game').hidden=$('continue-game').hidden=true;$('character-picker').hidden=false;$('character-list').replaceChildren();
        for(const [i,character]of r.characters.entries()){const b=el('button',$('character-list'),'#'+(i+1)+' '+character.name,'',true);b.type='button';b.onclick=()=>void resumeCharacter(character.id);}
        window.GameI18n.localizeTree($('character-picker'));$('character-list').querySelector('button')?.focus();
        }catch(_){status(errors.failed);}finally{busy=false;}};
    function drawLogo(time){
        const c=$('logo-canvas').getContext('2d');c.fillStyle='#050505';c.fillRect(0,0,1280,720);c.textAlign='center';c.textBaseline='middle';c.font='bold 50px serif';c.fillStyle='#ffffffe6';c.fillText('Two-Sided Studio',640,330);
        c.beginPath();c.moveTo(390,360);c.lineTo(890,360);c.strokeStyle='#ffffff4d';c.stroke();c.save();c.translate(640,390);c.scale(1,-1);c.fillStyle='#ffffff26';c.fillText('Two-Sided Studio',0,0);c.restore();
        c.font='16px sans-serif';c.fillStyle=`rgba(200,200,200,${reduced.matches?.85:.35+.65*(Math.sin(time/400)+1)/2})`;c.fillText(t('- クリックして開始 -'),640,670);
    }
    function preview(){
        const skin=ExperimentalWordStartQuestions.resolve(answers).appearance,source=images[skin],frame=aiConfigs[skin].actions.idle[0],c=$('appearance').getContext('2d');c.clearRect(0,0,200,180);
        if(source?.complete&&source.naturalWidth){const ratio=Math.min(150/frame.sw,150/frame.sh);c.drawImage(source,frame.sx,frame.sy,frame.sw,frame.sh,100-frame.sw*ratio/2,165-frame.sh*ratio,frame.sw*ratio,frame.sh*ratio);}else setTimeout(preview,100);
    }
    function render(){
        if(!state?.game){showQuestion();return;}
        screen='play';$('entry').hidden=true;document.body.classList.remove('entry-active');document.body.classList.add('play-active');
        $('questions').hidden=$('setup').hidden=true;$('play').hidden=false;$('character-name').textContent=state.character.name;$('nameplate').textContent=state.character.name;
        $('chat-view').prepend($('voice-status'));
        let fee=$('native-card-generation-note');if(!fee){fee=el('p',$('compose'),null,'native-card-fee-note',true);fee.id='native-card-generation-note';$('compose').insertBefore(fee,$('input'));}fee.hidden=!state.game.casino?.inside;fee.textContent=window.GAME_I18N_CATALOGS?.[window.GameI18n.language]?.['shared.worldCost']||window.NativeSharedLabels['shared.worldCost'];
        const a=state.game.absence,reunions=[...(a?.reportHistory||[]),...(a?.report?[a.report]:[])].filter(r=>r.text),entries=[...state.turns.filter(t=>t.world),...reunions].sort((a,b)=>a.at-b.at);
        $('conversation').replaceChildren();for(const entry of entries){if(entry.input){el('p',$('conversation'),entry.input,'utterance',true);if(entry.result)el('p',$('conversation'),entry.result.reply,'utterance assistant',true);}else el('p',$('conversation'),entry.text,'utterance assistant',true);}
        const latest=entries.findLast(e=>e.text||e.result?.reply);$('bubble').textContent=latest?.text||latest?.result?.reply||'';
        if(failureSpeech){el('p',$('conversation'),failureSpeech.summary||failureSpeech.text,'utterance assistant native-card-failure',true).setAttribute('role','status');$('bubble').textContent=failureSpeech.summary||failureSpeech.text;}
        let failurePanel=$('native-card-failure-panel');if(!failurePanel){failurePanel=el('aside',$('chat-view'));failurePanel.id='native-card-failure-panel';failurePanel.setAttribute('role','status');$('chat-view').insertBefore(failurePanel,$('conversation'));}failurePanel.hidden=!failureSpeech;failurePanel.replaceChildren();if(failureSpeech){el('strong',failurePanel,failureSpeech.speaker,'',true);el('p',failurePanel,failureSpeech.text,'',true);}
        window.NativePracticeUI?.sync(state.game,state.character.name);$('conversation').scrollTop=$('conversation').scrollHeight;reference.sync(state);renderPanels();meters();window.GameI18n.localizeTree(document.body);
    }
    function renderPanels(){if(!$('diary-view').hidden){window.NativeBook.render($('diary'),state);$('diary-originals').replaceChildren(...state.turns.map(record));}if(!$('stars-view').hidden)window.NativeStars.render($('stars'),$('star-record'),state,record);}
    const activity={idle:'立ち止まっている',move:'歩いている',eat:'食べている',rest:'休んでいる'};let inventoryKey='',taskKey='',affinityKey='';
    const affinityPanel=el('section',$('world-stage'));affinityPanel.id='affinity-panel';affinityPanel.hidden=true;affinityPanel.setAttribute('aria-labelledby','affinity-title');
    const affinityTitle=el('h3',affinityPanel,'みんなとの仲');affinityTitle.id='affinity-title';
    const affinityDetails=el('div',affinityPanel);affinityDetails.setAttribute('aria-live','polite');
    function renderAffinity(g){const relation=NativePractice.relationship(g),known=(g.practices||[]).some(p=>!p.npc&&!p.free&&!p.remote&&p.lines.some(l=>l.slot==='offer'))||g.walk?.met,builder=!!g.walk?.builder?.met;
        const key=JSON.stringify([g.affinityPanelOpen,known,relation,builder,NativePractice.relationship(g,null,false,'building'),$('locale').value]);if(key===affinityKey)return;affinityKey=key;
        affinityPanel.hidden=g.affinityPanelOpen!==true;$('world-stage').classList.toggle('has-affinity',!affinityPanel.hidden);affinityDetails.replaceChildren();
        if(!known&&!builder){el('p',affinityDetails,'まだ知り合いはいません。');return;}
        for(const npc of [...(known?['adventurer']:[]),...(builder?['building']:[])]){const relation=NativePractice.relationship(g,null,false,npc);
        const card=el('div',affinityDetails,undefined,'affinity-person'),portrait=el('img',card);portrait.src=npc==='building'?'builder_battle_enemy.png':'adventurer_battle_enemy.png';portrait.alt='';
        const details=el('div',card);el('p',details,npc==='building'?'建築士':'冒険家');
        const hearts=el('p',details,'♥'.repeat(relation.hearts)+'♡'.repeat(5-relation.hearts),'affinity-hearts',true);hearts.setAttribute('role','img');hearts.setAttribute('aria-label',t('親しさ：{{0}} / 5',relation.hearts));
        el('p',details,['まだ距離がある','知り合ったばかり','少し打ち解けている','親しくなってきた','信頼し合っている','とても大切な仲'][relation.hearts]);
        if(relation.last){el('p',details,relation.last.delta>0?'前より親しくなりました。':'少し距離ができました。');el('p',details,relation.last.reason,'affinity-reason',true);}}}
    const taskPanel=el('section',$('world-stage'));taskPanel.id='task-panel';taskPanel.hidden=true;taskPanel.setAttribute('aria-labelledby','task-title');
    const taskTitle=el('h3',taskPanel,'今の課題');taskTitle.id='task-title';
    const taskDetails=el('div',taskPanel);taskDetails.id='task-details';taskDetails.setAttribute('aria-live','polite');
    function renderTask(g){const j=NativePractice.absence.current(g),p=(g.practices||[]).findLast(p=>!p.free&&!p.visit&&!p.remote&&!p.indoor&&!(p.socialVisit==='meet'&&!p.taskOffer)),b=NativePractice.building(g),visit=(g.practices||[]).findLast(p=>p.builderEnabled),key=JSON.stringify([[g.casino?.kit,g.casino?.site,g.casino?.build,g.casino?.build?Math.max(0,Math.ceil((g.casino.build.readyAt-g.casino.now)/1000)):null],[g.home?.phase,g.home?.site,g.home?.confirmed,g.home?.request,g.home?.deposits,g.home?.inside,g.home?.phase==='building'?Math.ceil((g.home.readyAt-g.home.now)/1000):null],g.taskPanelOpen,j,p?.id,p?.phase,p?.suspended,p?.events,p?.delivery,g.storage?.history,g.inventory?.items,b,g.walk?.builder?.met,visit?.phase,visit?.suspended,$('locale').value]);if(key===taskKey)return;taskKey=key;
        taskPanel.hidden=g.taskPanelOpen!==true;taskDetails.replaceChildren();
        const c=g.casino;
        if(c?.kit||c?.build){el('p',taskDetails,'カジノ');
            el('p',taskDetails,c.build?(c.now>=c.build.readyAt?'完成しました。':'建築中です。'):c.site?'場所を確認しました。建築は別の明示依頼で頼んでください。':'未開始');
            if(c.materials&&!c.build)for(const label of ['幻惑のグラス','輝くカジノチップ','真理のダイス'])el('p',taskDetails,label);
            if(c.build&&c.now<c.build.readyAt)el('p',taskDetails,t('完成まで：約 {{0}} 秒',Math.ceil((c.build.readyAt-c.now)/1000)),'',true);
            el('p',taskDetails,'小屋とカジノは並行して進められます。会話を終えてから、進めたい建築を頼んでください。');}
        if(g.walk?.builder?.met){el('p',taskDetails,g.home?'建築相談ができます。':'建築相談には二課題完了と建築士のハート3が必要です。');}
        if(g.home){const h=g.home,b={held:NativePractice.home.held(g,NativePractice)},bag=NativePractice.possessions(g,false);el('p',taskDetails,'マイホーム');
            el('p',taskDetails,h.phase==='ready'?'完成しました。':h.phase==='building'?'建築中です。':h.request?'建築士との対面で了承を受けてください。':h.confirmed?'場所を確認しました。建築は別の明示依頼で頼んでください。':'家の場所は、会話で提案と確認をしてください。');
            if(h.phase==='planning')el('p',taskDetails,t('追加で必要な材料：木材 {{0}} / 石 {{1}}',Math.max(0,8-b.held.wood-bag.wood),Math.max(0,4-b.held.stone-bag.stone)),'',true);
            if(h.phase==='building')el('p',taskDetails,t('完成まで：約 {{0}} 秒',Math.max(0,Math.ceil((h.readyAt-h.now)/1000))),'',true);
            el('p',taskDetails,'総費用は木材8個と石4個。預かり材を含み、工期は実時間10分です。着工後の取消・移築はできません。');}
        if(g.walk?.builder?.met){el('p',taskDetails,'建築士');
            for(const index of [0,1]){const phase=index<b.task.index?'完了':index>b.task.index||b.task.phase==='unstarted'?'未開始':b.task.phase==='partial'?'納入途中':'引受済み';
                el('p',taskDetails,t('内容：{{0}}',t(index===0?'小屋の柱用の木材2個':'基礎用の石2個')),'',true);
                el('p',taskDetails,t('進行：{{0}}',t(phase)),'',true);}
            if(visit?.suspended||['stopped','failed'].includes(visit?.phase))el('p',taskDetails,'中断しています。');
            el('p',taskDetails,t('建築預かり材：木材 {{0}} / 石 {{1}}',NativePractice.home.held(g,NativePractice).wood,NativePractice.home.held(g,NativePractice).stone),'',true);
            if(!g.home?.payment)el('p',taskDetails,'預かり材は将来の家の材料に全数使います。');}
        if(j){el('p',taskDetails,'留守番採集');el('p',taskDetails,t('集めた数：{{0}} {{1}}',t(j.type==='wood'?'木材':'石'),j.total),'',true);
            el('p',taskDetails,j.status==='reserved'?'予約中（本編を離れてから開始）':j.status==='done'?'完了':j.status==='cancelled'?'今回は見送った':'再開のため停止中');
            if(j.reason==='resources')el('p',taskDetails,'資源の回復を待っています。');
            if(j.reason==='capacity')el('p',taskDetails,'記録できる量に達したため、途中で止めています。');
            if(j.unsettled)el('p',taskDetails,t('未清算の期間（UTC）：{{0}} ～ {{1}}',new Date(j.unsettled.from).toISOString(),new Date(j.unsettled.to).toISOString()),'',true);
            if(j.phase==='gather')el('p',taskDetails,t('採集途中：{{0}} / 600 秒',Math.floor(j.timer/1000)),'',true);
            if(j.phase==='outbound'||j.phase==='return')el('p',taskDetails,j.phase==='return'?'戻っている':'歩いている');}
        if(!p){if(!g.walk?.builder?.met&&!j)el('p',taskDetails,'今は課題がありません。');return;}
        el('p',taskDetails,'冒険家');
        const mountain=p.target.startsWith('chip:mountain_'),goal=p.gather?(mountain?'山で石を2個探し、冒険家に報告する':'森で木材を2個探し、冒険家に報告する'):(mountain?'山を探索し、冒険家に報告する':'森を探索し、冒険家に報告する');
        const phases={offer:'冒険家の提案を聞いている',decision:'参加するか考えている',consult:'相談を待っている',outbound:'探索場所へ向かっている',survey:'探している',return:'戻っている',report:'冒険家に報告している',feedback:'冒険家の返事を待っている',receive:'受け取るか考えている',done:'完了',declined:'今回は見送った',stopped:'進行が止まっています。',failed:'進行が止まっています。'};
        const stage=t(p.suspended?'中断しています。':phases[p.phase])+(p.phase==='failed'&&p.lines.at(-1)?.slot==='report'?' / '+t('冒険家の返事を待っている'):'');
        if(p.delivery){const d=NativePractice.deliveryContext(g,p);el('p',taskDetails,t('冒険家へ渡す：{{0}} {{1}} / 2',t(d.type==='wood'?'木材':'石'),d.delivered),'',true);}
        el('p',taskDetails,t('内容：{{0}}',p.delivery?t('手持ちの品も使い、不足分を集めて渡す'):t(goal)),'',true);el('p',taskDetails,t('進行：{{0}}',stage),'',true);
        el('p',taskDetails,t('探索した場所：{{0}} / 2',p.events.filter(e=>e.kind==='observed').length),'',true);
        if(p.gather)el('p',taskDetails,t('今回見つけた数：{{0}} / 2',NativePractice.allItems(g).filter(i=>i.practice===p.id).length),'',true);
    }
    function materialIcon(type){const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');svg.setAttribute('viewBox','0 0 72 64');svg.setAttribute('aria-hidden','true');svg.setAttribute('focusable','false');svg.classList.add('inventory-icon');
        // Fixed display art only. No player text or generated markup enters the SVG.
        svg.innerHTML=type==='wood'
            ?'<g stroke="#59351f" stroke-width="2" stroke-linejoin="round"><path fill="#9d6337" d="m8 35 31-20 24 15-31 21z"/><path fill="#704225" d="m8 35 24 16v8L8 44z"/><path fill="#ba8050" d="m32 51 31-21v9L32 59z"/><path fill="#bb8754" d="m12 23 30-16 19 12-30 19z"/><path fill="#8b522c" d="m12 23 19 15v11L12 34z"/><path fill="#a66b3b" d="m31 38 30-19v12L31 49z"/><ellipse fill="#edc78e" cx="22" cy="35" rx="9" ry="12" transform="rotate(-35 22 35)"/><ellipse fill="none" stroke="#ae7741" cx="22" cy="35" rx="4" ry="7" transform="rotate(-35 22 35)"/><path fill="none" stroke="#754225" d="m38 20 15-8m-15 17 16-9m-9 26 13-8"/></g>'
            :'<g stroke="#4e5656" stroke-width="2" stroke-linejoin="round"><path fill="#8f9894" d="m9 34 10-20 22-4 15 14-3 24-27 8z"/><path fill="#c3c8bd" d="m9 34 10-20 22-4-6 21z"/><path fill="#adb5ac" d="m35 31 6-21 15 14-3 24z"/><path fill="#687774" d="m9 34 26-3 18 17-27 8z"/><path fill="#a6afa7" d="m39 43 8-13 15 2 6 17-16 9-15-5z"/><path fill="#d1d3c4" d="m39 43 8-13 15 2-9 12z"/><path fill="#788681" d="m53 44 9-12 6 17-16 9z"/></g>';
        if(type==='flower')svg.innerHTML='<g stroke="#46653b" stroke-width="2"><path fill="none" d="M36 55V26"/><path fill="#7eaa59" d="M36 45Q12 29 20 47Q29 54 36 49M36 39Q60 25 55 43Q46 48 36 45"/><g fill="#edbdce" stroke="#a35f81"><ellipse cx="36" cy="16" rx="8" ry="11"/><ellipse cx="25" cy="25" rx="11" ry="8"/><ellipse cx="47" cy="25" rx="11" ry="8"/><ellipse cx="29" cy="36" rx="8" ry="10"/><ellipse cx="44" cy="36" rx="8" ry="10"/></g><circle cx="36" cy="27" r="7" fill="#f4d87c"/></g>';
        if(['water','canteen'].includes(type))svg.innerHTML='<g stroke="#654b30" stroke-width="2" stroke-linejoin="round"><path fill="#bd9768" d="M28 6h16v13q13 4 13 18v12q0 11-21 11T15 49V37q0-14 13-18z"/><path fill="'+(type==='water'?'#75bdd1':'#e1cf9e')+'" d="M22 38q0-14 14-14t14 14v10q0 7-14 7t-14-7z"/><path fill="#8c6842" d="M26 6h20v10H26z"/><path fill="none" d="M17 35h38M18 49h36M23 17Q3 8 10 42"/></g>';
        if(type==='compass')svg.innerHTML='<g stroke="#654b30" stroke-width="2" stroke-linejoin="round"><circle cx="36" cy="9" r="6" fill="none"/><path fill="#9b7040" d="M31 12h10v8H31z"/><circle cx="36" cy="37" r="23" fill="#c59a52"/><circle cx="36" cy="37" r="18" fill="#f5e5b6"/><path fill="none" stroke="#9c7c4f" d="M36 21v5m0 22v5M20 37h5m22 0h5M25 26l3 3m16 16 3 3m0-22-3 3M28 45l-3 3"/><path fill="#b54d42" d="m36 23-6 14 6 3 6-3z"/><path fill="#567d85" d="m36 51 6-14-6 3-6-3z"/><circle cx="36" cy="37" r="3" fill="#d4ac61"/></g>';
        if(type==='mat_casino_1')svg.innerHTML='<g stroke="#66519a" stroke-width="2" fill="#c4b8ef"><path d="M19 8h34l-4 24q-3 8-13 8t-13-8z"/><path fill="none" d="M36 40v14m-13 4h26M24 20h24"/></g>';
        if(type==='mat_casino_2')svg.innerHTML='<g stroke="#8b6a26" stroke-width="3"><circle cx="36" cy="32" r="25" fill="#f1cf69"/><circle cx="36" cy="32" r="16" fill="#8a538d"/><path stroke="#fff0b8" d="M36 8v8m0 32v8M12 32h8m32 0h8"/></g>';
        if(type==='mat_casino_3')svg.innerHTML='<g stroke="#7d674d" stroke-width="2"><rect x="14" y="10" width="44" height="44" rx="8" fill="#fff0d0"/><g fill="#774c8c"><circle cx="25" cy="21" r="4"/><circle cx="47" cy="21" r="4"/><circle cx="36" cy="32" r="4"/><circle cx="25" cy="43" r="4"/><circle cx="47" cy="43" r="4"/></g></g>';
        return svg;}
    const groundImages=new Map();window.NativeGroundArt={draw(context,g,project,size){for(const item of [...g.inventory?.items||[],...(g.casino?.kit&&!g.casino.build?(g.casino.materials?.items||[{id:g.casino.kit.id,type:'casino_kit'}]):[])]){const l=g.storage?.locations[item.id],p=project(l);if(!p)continue;let picture=groundImages.get(item.type);if(!picture){picture=new Image();picture.src=item.type==='casino_kit'?'casino_mapchip.png':'data:image/svg+xml;charset=utf-8,'+encodeURIComponent(new XMLSerializer().serializeToString(materialIcon(item.type)));groundImages.set(item.type,picture);}if(picture.complete&&picture.naturalWidth){context.save();context.fillStyle='#f2dbac';context.strokeStyle='#6a4d30';context.fillRect(p.x-size/2,p.y-size/2,size,size);context.strokeRect(p.x-size/2,p.y-size/2,size,size);context.drawImage(picture,p.x-size/2,p.y-size/2,size,size);context.restore();}}}};
    const partLabels={bed_frame:'ベッドの床枠',bed_head:'ベッドの頭側の板',bed_linen:'ベッドの寝具',bed_legs:'ベッドの脚の組',chest_body:'収納箱の本体',chest_lid:'収納箱のふた',chest_fittings:'収納箱の留め具'};
    window.NativePartName=type=>t(partLabels[type]);
    function itemArt(type,bag){if(type==='casino_kit'){const img=document.createElement('img');img.src='casino_mapchip.png';img.alt='';img.className='inventory-icon';return img;}if(!partLabels[type])return materialIcon(type==='bottle'?(bag.bottle==='full'?'water':'canteen'):type);
        const art=NativeHomeInterior.art[type.startsWith('bed_')?'bed':'chest'],ns='http://www.w3.org/2000/svg',svg=document.createElementNS(ns,'svg'),img=document.createElementNS(ns,'image');svg.setAttribute('viewBox',[art.sx,art.sy,art.sw,art.sh].join(' '));svg.classList.add('inventory-icon');svg.setAttribute('aria-hidden','true');img.setAttribute('href',art.img);img.setAttribute('width','1824');img.setAttribute('height','2330');svg.append(img);return svg;}
    const boxPanel=el('section',$('inventory'));boxPanel.id='box-panel';boxPanel.hidden=true;const boxTitle=el('h3',boxPanel),boxItems=el('div',boxPanel);boxItems.id='box-items';
    const materialNames=el('div',$('inventory'));materialNames.className='casino-material-names';materialNames.hidden=true;
    const searchNotice=el('p',$('world-stage'));searchNotice.id='search-notice';searchNotice.setAttribute('role','status');searchNotice.hidden=true;
    const searchLabels={active:'{{0}}を探しています。',found:'{{0}}に会えました。',exhausted:'今回見て回れた範囲では、{{0}}に会えませんでした。',stopped:'{{0}}を探すのを中断しました。'};
    const invitationNotice=el('div',$('chat-view'));invitationNotice.id='invitation-notice';invitationNotice.setAttribute('role','status');invitationNotice.hidden=true;$('conversation').before(invitationNotice);
    function meters(){if(!state?.game)return;const g=state.game,p=NativePractice.current(g);renderTask(g);renderAffinity(g);window.NativeCasinoUI?.render(g);window.NativeSealedUI?.render(g);let label=activity[g.mode];
        const visits=NativeWalk.invitationVisits(g),notice=visits.map(v=>t(v.status==='moving'?'{{0}}はカジノへ移動中です。':'{{0}}がカジノに到着しました。',t(NativeCasino.PEOPLE[v.npc].name))).join(' · ');invitationNotice.hidden=!visits.length;if(invitationNotice.textContent!==notice)invitationNotice.textContent=notice;
        searchNotice.hidden=!g.walk?.search;searchNotice.textContent=g.walk?.search?t(searchLabels[g.walk.search.phase],t(NativeWalk.searchLabel(g))):'';
        const bag=NativePractice.possessions(g,false),key=JSON.stringify([bag,g.storage])+'|'+$('locale').value;
        if(key!==inventoryKey){inventoryKey=key;$('inventory').hidden=!bag.open;$('inventory-items').replaceChildren();
            const storage=NativePractice.storage,model=g.storage||storage.migrationPlan(g).storage,items=storage.owned(g),labels={wood:'木材',stone:'石',flower:'花',casino_kit:'カジノ建築資材一式',mat_casino_1:'幻惑のグラス',mat_casino_2:'輝くカジノチップ',mat_casino_3:'真理のダイス',bottle:bag.bottle==='full'?'水の入った水筒':'空の水筒',compass:'旅人の通信コンパス',...partLabels};
            materialNames.replaceChildren();materialNames.hidden=true;
            const opened=model?.furniture.find(f=>f.id===model.open&&f.kind==='chest'&&storage.adjacent(g,f));boxPanel.hidden=!opened;boxItems.replaceChildren();$('inventory').classList.toggle('with-box',!!opened);
            if(opened){boxTitle.textContent=t('収納箱')+' '+(model.furniture.filter(f=>f.kind==='chest').indexOf(opened)+1);boxItems.className='box-grid';boxItems.style.setProperty('--box-rows',4+opened.level);}
            $('inventory-items').classList.add('hand-grid');$('inventory-items').style.setProperty('--hand-rows',model?.hand.height||3);
            for(const item of items){const p=model?.locations[item.id];if(p?.where!=='hand'&&!(opened&&p?.where==='box'&&p.box===opened.id))continue;const cells=storage.shape(item.type,p.rotation),width=Math.max(...cells.map(c=>c[0]))+1,height=Math.max(...cells.map(c=>c[1]))+1;
                const slot=el('figure',p.where==='hand'?$('inventory-items'):boxItems,undefined,'inventory-item');slot.dataset.itemId=item.id;slot.title=t(labels[item.type]);slot.style.gridColumn=(p.x+1)+' / span '+width;slot.style.gridRow=(p.y+1)+' / span '+height;
                if(NativeCasino.MATERIALS.includes(item.type)){slot.classList.add('casino-material');slot.setAttribute('aria-label',t(labels[item.type]));materialNames.hidden=false;el('p',materialNames,t(labels[item.type]),'',true);}
                slot.append(itemArt(item.type,bag));el('figcaption',slot,t(labels[item.type]),'',true);
                if(p.where==='box'||NativeCasino.MATERIALS.includes(item.type))continue;
                const rotate=el('button',slot,'↻','hand-rotate',true);rotate.type='button';rotate.setAttribute('aria-label',t('90度回転'));rotate.onclick=async()=>{rotate.disabled=true;try{const r=await api.storageRotate(item.id);if(r.ok){state=r.state;inventoryKey='';meters();}}finally{rotate.disabled=false;}};}}
        if(NativePractice.active(g))label=p.suspended?'一時停止':p.phase==='survey'?'探検している':p.phase==='return'?'戻っている':p.phase==='outbound'?'歩いている':p.phase==='consult'?'相談を待っている':label;
        if(g.home?.travel||g.home?.exit||NativePractice.furniture.busy(g))label='歩いている';
        if(NativeHome.resting(g))label=activity[NativeHome.sleeping(g)?'rest':'move'];
        $('energy').value=1-g.fatigue;$('fullness').value=1-g.hunger;$('activity').textContent=t(label);$('pause').textContent=t(paused?'再開':'一時停止');}
    const errors={login:'今はお話しできないみたい。少し待ってから、もう一度話しかけてね。',missing:'今はお話しできないみたい。少し待ってから、もう一度話しかけてね。',quota:'今日はお話をひと休み。またあとで話そうね。',save:'記録を安全に保存できませんでした。終了して保存先を確認してください。',cancelled:'返答を中止しました。原発言は残っています。',output:'返答の形式や出所を確認できませんでした。記憶候補は採用していません。',input:'入力を確認してください。',failed:'今はお話しできないみたい。少し待ってから、もう一度話しかけてね。'};
    $('setup').onsubmit=async event=>{event.preventDefault();if(blocked||busy||answers.length!==7||!strokes.length||pointer!==null||screen!=='setup')return;
        const character={name:$('name').value,self:$('self').value,player:$('player').value},chosen=[...answers],locale=$('locale').value;
        busy=true;window.NativeVoiceUI.lock(true);drawSignature();$('question-retry').disabled=true;for(const id of ['name','self','player'])$(id).readOnly=true;$('setup').classList.add('signed');
        try{if(!await window.NativeVoiceUI.save())return;await new Promise(resolve=>setTimeout(resolve,reduced.matches?0:450));const result=state?(startingNew?await api.createCharacter(character,locale,chosen):await api.prepare(chosen)):await api.create(character,locale,chosen);
            if(result.ok){state=result.state;startingNew=false;paused=false;status('');render();$('input').focus();}else if(result.error==='account')status(window.GAME_I18N_CATALOGS?.[window.GameI18n.language]?.['shared.reason.account']||window.NativeSharedLabels?.['shared.reason.account']||errors.failed);else status(errors[result.error]||errors.failed);
            if(result.error==='save')blocked=true;
        }catch(_){status(errors.failed);}finally{busy=false;window.NativeVoiceUI.lock(false);$('setup').classList.remove('signed');$('question-retry').disabled=blocked;for(const id of ['name','self','player'])$(id).readOnly=!!state&&!startingNew;drawSignature();warmup();}};
    $('compose').onsubmit=async event=>{event.preventDefault();if(busy||blocked||!state?.game)return;const input=$('input').value;if(!input.trim())return;
        if(window.NativeSharedUI?.intent(input)){
            if(paused||NativeReference.occupied(state.game)||window.NativeVoiceUI.pending||window.NativePracticeUI?.pending){status('現在の進行・選択を優先してください。');return;}
            reference.close();reference.dismiss();passage.cancel();finishBattle();api.cancel();$('input').value='';void api.pulse(true);
            await window.NativeSharedUI.open(state,adopted=>{if(adopted){state=adopted;render();}void api.pulse(true);warmup();},input);return;
        }
        if(readReference(input)){$('input').value='';return;}reference.close();reference.dismiss();passage.cancel();finishBattle();
        if(window.NativePracticeUI?.interrupt())api.cancel();window.NativeVoiceUI.stop();window.NativeVoiceUI.prime();
        busy=true;$('send').disabled=true;$('back-title').disabled=true;$('locale').disabled=true;$('cancel').hidden=false;status('返答を待っています…');
        const commandCount=state.game.casino?.commands.length||0,epoch=watchEpoch,m=state.game.casino?.sealed?.at(-1),expectation={match:m?.id||0,revision:m?.log.length||0,turn:state.turns.length};
        try{const result=await api.submit(input,$('locale').value,expectation);failureSpeech=result.explanation||null;if(result.state){window.NativeSealedUI?.prepare(result.ok?result.presentation:null);state=result.state;if($('input').value===input)$('input').value='';render();if(result.ok&&!result.sealed&&!result.cardGate)window.NativePracticeUI?.afterChat(state);}else if(failureSpeech)render();
            if(result.error==='save')blocked=true;status(result.ok?(state.turns.at(-1)?.actionCheck?.accepted===false?'行動案は実行条件を満たさず、実行していません。':''):result.reason==='casino_placement'?'配置フェーズの制約を満たさない返答だったため、盤面は変更していません。基本ユニットだけを配置し、準備ができたら配置完了を指示してください。':errors[result.error]||errors.failed);
            const allowed=()=>!paused&&!document.hidden&&$('chat-view').hidden===false&&!$('input').value.trim();
            indoorApproach=result.ok&&NativeCasino.roomMoving(state.game);
            while(indoorApproach&&NativeCasino.roomMoving(state.game)&&allowed()&&epoch===watchEpoch)await new Promise(resolve=>setTimeout(resolve,40));
            indoorApproach=false;if(epoch!==watchEpoch||!allowed())return;
            const handled=result.ok&&!result.cardGate&&(result.sealed?await window.NativeSealedUI.present(state.turns.at(-1).id,allowed):await window.NativeCasinoUI.present(state.turns.at(-1).id,allowed));
            if(result.ok&&!result.cardGate&&!handled&&allowed())await window.NativeVoiceUI.reply(state.turns.at(-1).id,!!result.autoplay);
            if(result.ok&&result.autoplay&&epoch===watchEpoch&&allowed())await watchBattle(result.autoplay,allowed,epoch);
            if(result.ok&&!result.cardGate&&!result.autoplay){const saved=state.game.casino?.commands.slice(commandCount).findLast(e=>['rules','cards','deck'].includes(e.request.kind));if(saved)reference.open(({rules:'rules',cards:'cards',deck:'deck'})[saved.request.kind],state,saved.request.cards?.map(a=>a[0])||[],{speaker:state.character.name,text:state.turns.at(-1).result.reply});}
        }catch(_){status(errors.failed);}finally{indoorApproach=false;busy=false;$('send').disabled=blocked;$('back-title').disabled=false;$('locale').disabled=false;$('cancel').hidden=true;if(!blocked&&!document.body.classList.contains('native-table-active'))$('input').focus();warmup();}};
    $('cancel').onclick=()=>{passage.cancel();finishBattle();window.NativePracticeUI?.interrupt();window.NativeVoiceUI.stop();api.cancel();};$('pause').onclick=()=>{finishBattle();window.NativePracticeUI?.interrupt();window.NativeVoiceUI.stop();paused=!paused;meters();if(paused&&!busy)api.cancel();else warmup();};
    for(const tab of ['chat','diary','stars'])$('tab-'+tab).onclick=()=>{reference.close();reference.dismiss();finishBattle();window.NativePracticeUI?.interrupt();window.NativeVoiceUI.stop();for(const name of ['chat','diary','stars']){$(name+'-view').hidden=name!==tab;$('tab-'+name).setAttribute('aria-pressed',String(name===tab));}$('workspace').classList.toggle('reading',tab!=='chat');renderPanels();if(tab!=='chat'&&!busy)api.cancel();else warmup();};
    $('input').addEventListener('focus',warmup);$('input').addEventListener('input',()=>{interruptResume();finishBattle();window.NativeVoiceUI.stop();warmup();});
    $('locale').value=window.GameI18n.language;$('locale').onchange=async()=>{finishBattle();window.NativeVoiceUI.stop();const locale=$('locale').value;window.GameI18n.setLanguage(locale);if(screen==='play'&&state?.game){render();const owner=state;try{const r=await api.setLocale(locale);if(state===owner){if(r.ok)state=r.state;else status(errors[r.error]||errors.save);}}catch(_){status(errors.save);}}else if(!$('questions').hidden)showQuestion();else if(screen==='setup')window.NativeVoiceUI.mount($('setup-voice'),ExperimentalWordStartQuestions.resolve(answers).appearance,locale);};
    window.NativeScene.load();const reduced=window.matchMedia('(prefers-reduced-motion: reduce)');
    $('bgm-volume').value=window.GameSettings.getBgmVolume();$('bgm-volume').oninput=()=>window.audioManager.setVolume($('bgm-volume').value);
    $('game-settings-open').onclick=()=>window.GameSettings.open();
    async function frame(time){
        // Keep painting the last committed state while main validates/saves.
        // pulsing still allows only one IPC update; no speculative movement.
        requestAnimationFrame(frame);
        window.NativeMusic?.sync(screen,state?.game,window.NativeCasinoUI?.music);
        window.EnvironmentUI?.setActive(screen==='play'&&!!state?.game);
        const settingsOpen=!!document.getElementById('game-settings-overlay');
        const dt=lastFrame?Math.min(.1,(time-lastFrame)/1000):0;lastFrame=time;
        passage.tick(dt,paused||blocked||settingsOpen||document.hidden||screen!=='play'||$('chat-view').hidden||!!$('input').value.trim()||reference.opened||window.NativeSharedUI?.opened||window.NativeVoiceUI?.recording);
        if(screen==='logo'&&!document.hidden)drawLogo(time);
        if(screen==='play'&&state?.game&&!document.hidden){window.NativeScene.draw(state.game,time/1000,reduced.matches);
            if(window.NativeSharedUI?.opened)return;
            const suspended=paused||blocked||settingsOpen||document.hidden||$('chat-view').hidden||!!$('input').value.trim()||reference.opened||window.NativeSharedUI?.opened;
            const preparation=state.turns.at(-1)?.result;
            const stop=suspended||busy&&!indoorApproach||window.NativeVoiceUI?.recording||window.NativePracticeUI?.pending||!!((preparation?.furnitureChoice||preparation?.handlingChoice&&preparation.gather)&&window.NativeVoiceUI?.pending)||passage.active&&state.game.home?.exit?.phase!=='in';
            const idleReady=!idleHelp.offered&&!stop&&!resuming&&document.hasFocus()&&!window.NativeVoiceUI?.pending&&!window.NativeCasinoUI?.pending&&!window.NativeSealedUI?.pending&&!window.NativeSealedUI?.visible(state.game)&&!passage.active&&!document.querySelector('video:not([hidden]),dialog[open]')&&!NativeReference.occupied(state.game)&&reference.canOffer;
            if(reference.offered&&(paused||blocked||busy||document.hidden||!document.hasFocus()||$('chat-view').hidden||window.NativeVoiceUI?.pending||window.NativePracticeUI?.pending||passage.active||document.querySelector('dialog[open]')||NativeReference.occupied(state.game)))reference.dismiss();
            if(idleHelp.tick(dt,idleReady))reference.offer(state);
            if(time-lastPulse>100&&!pulsing){lastPulse=time;pulsing=true;const owner=state;try{const r=await api.pulse(stop);if(screen==='play'&&state===owner){if(r.game){const before=state.game,island=before.island;state.game={...r.game,island};passage.observe(before,state.game);meters();encounter();
                    const prepare=passage.current?.direction==='enter'&&passage.current.elapsed>=.65&&!suspended&&!busy;
                    window.NativePracticeUI?.poll(state.game,(!stop&&!busy&&!passage.active||prepare)&&!document.hidden);}if(!r.ok&&r.error==='save'){passage.cancel();blocked=true;$('send').disabled=true;status(errors.save);}}}catch(_){passage.cancel();status(errors.failed);}finally{pulsing=false;}}
        }else idleHelp.touch();
    }
    window.addEventListener('blur',()=>{idleHelp.touch();reference.dismiss();});requestAnimationFrame(frame);window.addEventListener('pagehide',()=>{idleHelp.touch();reference.dismiss();passage.cancel();finishBattle();window.NativeVoiceUI.stop();api.cancel();});document.addEventListener('visibilitychange',()=>{idleHelp.touch();reference.dismiss();if(document.hidden){finishBattle();window.NativeVoiceUI.stop();void api.pulse(true);api.cancel();}else warmup();});
    let resize;window.addEventListener('resize',()=>{clearTimeout(resize);resize=setTimeout(()=>state?.game&&renderPanels(),160);});
    void api.load().then(async result=>{await window.NativeVoiceUI.ready;if(!result.ok){blocked=true;$('questions').hidden=$('setup').hidden=true;status(errors.save);return;}state=result.state;if(state){$('locale').value=state.locale;window.GameI18n.setLanguage(state.locale);}$('entry').hidden=false;}).catch(()=>{blocked=true;status(errors.failed);});
})();
