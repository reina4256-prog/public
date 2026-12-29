(function(){
    'use strict';
    const api=window.nativeMemory,t=(key,...args)=>(window.GAME_I18N_CATALOGS?.[window.GameI18n.language]?.[key]||window.NativeSharedLabels?.[key]||window.NativeSealedLabels?.[key]||window.GameI18n.translate(key)).replace(/\{\{(\d+)\}\}/g,(_,i)=>String(args[Number(i)]??''));
    let host=null,body=null,output=null,transfer=null,origin=null,people=null,room=null,approval=null,invitation=null,peerInvitation=false,opened=false,working=false,polling=false,pendingAction=null,heartbeat=null,playing=false,lastRevision=null,timer=null,suspended=null,stalled=false,epoch=0;
    const n=(tag,parent,text)=>{const el=document.createElement(tag);el.dataset.i18nSkip='';if(text!==undefined)el.textContent=text;parent.append(el);return el;};
    const button=(parent,key,run)=>{const b=n('button',parent,t(key));b.type='button';b.onclick=()=>void run();return b;};
    const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
    let reconnecting=false,resumeControl=null,candidateApproval=null,candidatePerson=null;
    let journey=null,journeyPage='home',lobbyState=null,controlMode='manual',adoptedState=null,armed=false,lobbyStartArmed=false,controlEpoch=0,steamMode=false;
    async function talk(input){
        if([t('shared.returnWorld'),t('talk.command.return')].some(s=>s.toLocaleLowerCase()===input.trim().toLocaleLowerCase())){await close();return;}
        const turn=controlEpoch,r=await call('talk',{input});if(!r.ok||turn!==controlEpoch&&!r.stopped)return;
        if(r.state)adoptedState=r.state;
        if(r.control){controlMode=r.control;armed=false;}
        if(r.armed!==undefined)armed=r.armed;
        if(r.startArmed){lobbyStartArmed=true;approval=r.approval;}
        if(r.reconnecting){connectionPending(true);stalled=true;}
        if(r.stage==='list'){journey.replaceChildren();r.items.forEach((v,i)=>{const row=n('article',journey);n('h4',row,(i+1)+'. '+(v.title||t('talk.savedRule',i+1)));if(v.name)n('p',row,v.name);const d=n('details',row);n('summary',d,t('対戦ルール'));n('p',d,r.kind==='world'?v.rule[1]:v.rule.rule[1]);button(row,'talk.choose',()=>action(()=>talk(t('talk.choose')+' '+(i+1))));});}
        else if(r.stage==='candidate')showCandidate(r);
        else if(r.stage==='review'){journey.replaceChildren();profileReview(journey,r.preview);for(const d of r.preview.deck.cards)n('p',journey,d[2]+' · '+d[3]+' · '+d[4]);}
        else if(r.stage==='prepare'){lobbyState=r.lobby||lobbyState;await journeyView('prepare');}
        if(r.room)await update(r,{animate:!r.stopped});
        if(r.instruction&&room?.decisionSide===room?.side){armed=true;const next=await call('next',{revision:r.revision,instruction:r.instruction,directed:true});if(turn!==controlEpoch)return;await update(next,{animate:true});}
        if(r.message&&turn===controlEpoch)output.textContent=(r.speaker?r.speaker+'\n':'')+r.message;
    }
    function showCandidate(r){candidateApproval=r.approval;candidatePerson=r.candidate.profile.deck.person;output.textContent=t('shared.candidateReview');
        journey.replaceChildren();const rules=n('details',journey);n('summary',rules,t('対戦ルール'));n('p',rules,r.candidate.rule.rule[1]);const p=r.preview;profileReview(journey,p);n('p',journey,t('shared.slotCount',p.deck.deck.length));
        for(const d of p.deck.cards){const card=n('article',journey);n('h4',card,d[2]+' × '+p.deck.deck.filter(id=>id===d[0]).length);n('p',card,d[3]+' · '+d[4]);}
        button(journey,'shared.approveCandidate',()=>action(async()=>{const a=await call('approve-candidate',{approval:candidateApproval});if(a.ok){candidateApproval=null;const p=await call('preview');if(p.ok)approval=p.approval;output.textContent=t('shared.candidateSaved');await journeyView('prepare');}}));
        button(journey,'shared.discardCandidate',()=>action(async()=>{const a=await call('discard-candidate',{person:candidatePerson});if(a.ok){candidateApproval=null;await journeyView('prepare');}}));}
    function profileReview(parent,p){n('h4',parent,t('shared.sharedProfile'));const portrait=n('img',parent);portrait.className='shared-portrait';portrait.src=p.appearance+'_battle_enemy.png';portrait.alt='';n('p',parent,[p.identity.name,p.identity.self,p.identity.player].join(' · '));let persona=p.persona;
        try{const v=JSON.parse(persona);if(v&&Object.keys(v).sort().join(',')==='foundation,life,speech')persona=[t('shared.profileFoundation',t(v.foundation?'shared.present':'shared.notPresent')),t('shared.profileLife',t(v.life?'shared.present':'shared.notPresent')),t('shared.profileSpeech',t(v.speech==='short'?'shared.shortSpeech':'shared.gestureSpeech'))].join('\n');else{const leaves=x=>x&&typeof x==='object'?Object.entries(x).flatMap(([k,v])=>typeof v==='object'?leaves(v):[k+': '+String(v)]):[String(x)];persona=leaves(v).join(' / ');}}catch(_){}n('p',parent,[persona,p.speechStyle,p.strategy,t('shared.textVoice')].filter(Boolean).join('\n'));}
    async function journeyView(page='home'){
        journeyPage=page;journey.replaceChildren();if(page!=='home')button(journey,'shared.home',()=>action(()=>journeyView('home')));
        n('h3',journey,t('shared.page.'+page));
        if(page==='home'&&steamMode){n('p',journey,t('shared.steam.info'));button(journey,'shared.steam.open',()=>{const details=host.querySelector('.shared-setup');details.open=true;details.scrollIntoView({block:'nearest'});});const world=await call('world-rules');if(world.ok)for(const rule of world.items){const row=n('article',journey);n('p',row,rule.rule[1]);button(row,'shared.import',()=>action(async()=>{const r=await call('import',{rule});if(r.ok){approval=null;transfer.value=JSON.stringify(rule);output.textContent=t('shared.selected');}}));}return;}
        if(page==='home'){button(journey,'shared.find',()=>action(()=>journeyView('rules')));button(journey,'shared.lobby',()=>action(()=>journeyView('lobby')));return;}
        const v=await call('view');if(!v.ok)return;controlMode=v.control||'manual';
        if(page==='rules'||page==='lobby'){
            if(!v.account){n('p',journey,t('shared.reason.account'));return;}
            button(journey,'shared.refresh',()=>action(()=>journeyView(page)));const list=await call(page==='rules'?'catalog-rules':'catalog-lobbies');if(!list.ok)return;if(!list.items.length)n('p',journey,t('shared.empty'));
            for(const item of list.items){const a=n('article',journey);n('h4',a,item.title);n('p',a,item.name);if(item.description)n('p',a,item.description);const d=n('details',a);n('summary',d,t('対戦ルール'));n('p',d,item.rule.rule[1]);
                if(page==='lobby')n('p',a,t(item.guest?'shared.preparing':'shared.status.lobby'));
                const enter=button(a,page==='rules'?'shared.askAdopt':'shared.enterRoom',()=>action(async()=>{const r=await call(page==='rules'?'adopt-rule':'lobby-join',{id:item.id});if(!r.ok)return;if(page==='rules'){adoptedState=r.state;output.textContent=t('shared.adopted');journey.replaceChildren();n('p',journey,t('shared.worldNext'));button(journey,'shared.returnWorld',close);}else{lobbyState=r.lobby;approval=null;await journeyView('prepare');}}));if(page==='lobby'&&item.guest)enter.disabled=true;}
            const own=n('details',journey);n('summary',own,t(page==='rules'?'shared.publish':'shared.createRoom'));const world=await call('world-rules');if(!world.ok)return;
            for(const rule of world.items){const row=n('article',own);n('p',row,rule.rule[1]);const title=n('input',row);title.maxLength=80;title.setAttribute('aria-label',t('shared.roomTitle'));title.placeholder=t('shared.roomTitle');button(row,page==='rules'?'shared.publish':'shared.createRoom',()=>action(async()=>{const r=await call(page==='rules'?'publish-rule':'lobby-create',{turn:rule.rule[0],title:title.value});if(r.ok){if(page==='lobby'){lobbyState=r.lobby;approval=null;await journeyView('prepare');}else await journeyView('rules');}}));}return;
        }
        if(page==='prepare'){
            lobbyState=v.lobby;if(!lobbyState){await journeyView('home');return;}const s=await call('lobby-status');if(!s.ok)return;
            n('h4',journey,lobbyState.title);n('p',journey,lobbyState.rule.rule[1]);n('p',journey,t('shared.roomStorage'));n('p',journey,t('shared.generateInfo'));
            for(const uid of [s.lobby.host,s.lobby.guest].filter(Boolean))n('p',journey,t(uid===s.uid?'shared.you':'shared.other')+' · '+t(s.ready[uid]?.ready?'shared.ready':'shared.preparing')+' · '+t(s.ready[uid]?.start?'shared.startConfirmed':'shared.startWaiting'));
            if(!s.ready[s.uid]?.ready){
                const candidate=v.candidates?.find(d=>!d.profile.deck.person);
                button(journey,candidate?'shared.candidate':'shared.generate',()=>action(async()=>{const r=await call(candidate?'candidate':'generate');if(r.ok)showCandidate(r);}));
                if(v.profile){const review=n('details',journey);review.open=true;n('summary',review,t('shared.review'));profileReview(review,v.profile);for(const d of v.profile.deck.cards)n('p',review,d[2]+' × '+v.profile.deck.deck.filter(id=>id===d[0]).length+' · '+d[3]+' · '+d[4]);
                    button(journey,'shared.markReady',()=>action(async()=>{const p=await call('preview');if(!p.ok)return;approval=p.approval;const r=await call('lobby-ready',{approval});if(r.ok)await journeyView('prepare');}));}
            }else if(s.lobby.guest&&[s.lobby.host,s.lobby.guest].every(uid=>s.ready[uid]?.ready)&&!s.ready[s.uid]?.start){n('p',journey,t('shared.startInfo'));button(journey,'shared.confirmStart',()=>action(async()=>{const p=await call('preview');if(!p.ok)return;approval=p.approval;const r=await call('lobby-start',{approval});if(r.ok){lobbyStartArmed=true;await journeyView('prepare');}}));}
            if(s.lobby.guest&&[s.lobby.host,s.lobby.guest].every(uid=>s.ready[uid]?.start)&&!lobbyStartArmed){button(journey,'shared.takeSeat',()=>action(async()=>{const p=await call('preview');if(p.ok){approval=p.approval;lobbyStartArmed=true;}}));}
            button(journey,'shared.refresh',()=>action(()=>journeyView('prepare')));
            button(journey,'shared.closeRoom',()=>action(async()=>{const r=await call('lobby-close');if(r.ok)await journeyView('lobby');}));
        }
    }
    function connectionPending(value){reconnecting=value;if(resumeControl)resumeControl.disabled=value;}
    function showError(r){if(r.line){output.textContent=r.line.speaker+'\n'+r.line.text+(r.details?.cards?.length?'\n'+r.details.cards.join(' / '):'');void window.NativeVoiceUI.shared(r.line.id);}else output.textContent=t('shared.reason.input');}
    async function call(op,arg={}){const token=epoch;if(heartbeat&&!['pause','leave'].includes(op))await heartbeat;if(token!==epoch)return {ok:false,cancelled:true};const r=await api.sharedCards(op,arg);if(token!==epoch)return {ok:false,cancelled:true};if(r.state)adoptedState=r.state;if(!r.ok){stalled=true;showError(r);}return r;}
    async function action(run){if(working){if(polling&&!pendingAction)pendingAction=run;return;}if(playing)return;const token=epoch;working=true;stalled=false;try{await run();}catch(_){if(token===epoch){stalled=true;output.textContent=t('shared.reason.connection');}}finally{if(token===epoch)working=false;}}
    function draw(view=room?.view){if(!room)return;const board=host.querySelector('[data-shared-board]'),setup=host.querySelector('.shared-setup'),stage=view?'battle':'setup';
        if(host.dataset.sharedStage!==stage){host.dataset.sharedStage=stage;setup.open=false;body.scrollTop=0;output.textContent='';}host.querySelector('h2').textContent=t(view?'sealed.board':'shared.title');board.hidden=!view;board.replaceChildren();if(journey)journey.hidden=!!view;const matchControls=host.querySelector('.shared-match-controls');if(matchControls)matchControls.hidden=!room?.view;
        const notes=host.querySelector('[data-shared-notes]');notes.replaceChildren();n('h3',view?board:notes,t('shared.state',t('shared.status.'+room.status),room.used,room.limit));if(room.reason&&room.status!=='result')n('p',notes,t('shared.reason.'+room.reason));
        if(room.waitingForAuthority)n('p',notes,t('shared.peer.handoff'));
        if(room.status==='result'&&room.resultSeen&&room.allResultsSeen===false)n('p',notes,t('shared.reason.receipt-wait'));
        if(!view)return;const own=room.side,enemy=own==='c'?'n':'c',ownName=suspended.character.name,enemyName=room.opponent?.identity.name||'';
        const row=(parent,items)=>{const r=n('div',parent);r.className='sealed-row';r.tabIndex=0;for(const item of items)window.NativeSealedUI.renderCard(r,item);return r;};
        const zone=(parent,s,key)=>{const z=n('section',parent);z.className='sealed-zone';z.dataset.zone=key;n('h4',z,(key==='field'?t(s===own?'この子の場':'相手の場'):t('shared.zone.'+key))+' · '+view[s][key].length);row(z,view[s][key]);};
        const hud=(parent,s,relative)=>{const h=n('header',parent);h.className='sealed-hud';h.dataset.side=relative;h.dataset.seat=s;
            const appearance=s===own?suspended.appearance:room.opponent?.appearance;if(appearance){const image=n('img',h);image.className='shared-portrait';image.src=appearance+'_battle_enemy.png';image.alt='';if(s===own)image.classList.add('shared-own-portrait');}
            n('strong',h,(s===own?ownName:enemyName)+' · HP '+view[s].hp);n('span',h,t('sealed.count',view[s].deck,s===own?view[s].hand.length:view[s].hand));return h;};
        if(view.turn!==undefined)n('p',board,t('sealed.turn',view.turn,view.side===own?ownName:enemyName));
        const opponent=hud(board,enemy,'n'),backs=n('div',opponent);backs.className='sealed-hidden-hand';backs.setAttribute('aria-label',t('sealed.hidden'));for(let i=0;i<Math.min(view[enemy].hand,8);i++)n('span',backs).className='sealed-hand-back';
        const surface=n('div',board);surface.className='sealed-table-surface';
        for(const s of [enemy,own]){const side=n('section',surface);side.className='sealed-side';side.dataset.side=s===own?'c':'n';side.dataset.seat=s;zone(side,s,'field');zone(side,s,'traps');}
        const dock=n('section',board);dock.className='sealed-table-dock';hud(dock,own,'c');zone(dock,own,'hand');
        for(const s of [enemy,own]){const grave=n('details',board);n('summary',grave,(s===own?ownName:enemyName)+' · '+t('shared.zone.grave')+' · '+view[s].grave.length);row(grave,view[s].grave);}
        const rules=n('details',board);n('summary',rules,t('対戦ルール'));n('p',rules,room.rule?.rule?.[1]||'');
        if(view.wait)n('p',board,t('shared.wait',view.wait.kind,view.wait.actor===own?ownName:enemyName));
        if(view.result)n('h3',board,t('sealed.result',view.result==='draw'?t('sealed.result.draw'):view.result===own?ownName:enemyName));
    }
    async function present(){const token=epoch,r=await call('presentation',{revision:room.revision});if(!r.ok)return false;playing=true;
        try{for(const [i,f]of r.plan.frames.entries()){
            if(token!==epoch||!opened||stalled||document.hidden)return false;host.dataset.sharedEvent=f.kind;draw(f.before);if(f.speech){output.textContent=f.speech.speaker+'\n'+f.speech.text;const spoken=await window.NativeVoiceUI.shared(r.plan.turnId,i);if(!spoken)await wait(450);}
            if(token!==epoch||!opened||stalled||document.hidden)return false;const target=[...host.querySelectorAll('[data-instance]')].find(el=>el.dataset.instance===f.id);if(target)target.classList.add('sealed-fx-'+f.kind);
            if(f.kind!=='complete')await wait(matchMedia('(prefers-reduced-motion: reduce)').matches?30:240);if(token!==epoch||!opened||stalled)return false;draw(f.after);
        }return true;}finally{if(token===epoch)playing=false;}
    }
    function sequence(){return Math.max(room?.acknowledged||0,room?.records.at(-1)?.sequence||0);}
    async function update(result,{animate=false}={}){if(!result.ok||!result.room)return;const token=epoch,old=room?.view?.revision,revision=room?.revision;room=result.room;draw();if(result.line&&revision!==room.revision)showError(result);
        if(room.records.length){const records=host.querySelector('[data-shared-records]');records.textContent=JSON.stringify(room.records,null,2);}
        if(animate&&room.view&&room.view.revision!==old&&room.records.length){if(!await present()||token!==epoch)return;await call('ack',{sequence:sequence(),result:false});}
        if(token===epoch)lastRevision=room.revision;
    }
    async function poll(){
        if(opened&&journeyPage==='prepare'&&lobbyStartArmed&&!room&&!working&&!playing&&!stalled&&!document.hidden){working=true;const token=epoch;
            try{const s=await call('lobby-status');if(!s.ok){lobbyStartArmed=false;return;}if(s.lobby.guest&&[s.lobby.host,s.lobby.guest].every(uid=>s.ready[uid]?.start)){const r=await call('lobby-connect',{approval});if(r.ok&&r.room){room=r.room;lastRevision=null;draw();}else if(!r.ok)lobbyStartArmed=false;}}
            finally{if(token===epoch)working=false;}return;
        }
        if(opened&&reconnecting&&!working&&!document.hidden){const token=epoch;working=true;
            try{const r=await call('peer-status');if(token!==epoch||!reconnecting)return;if(!r.ok){connectionPending(false);return;}if(!r.connected)return;
                const status=await call('status');if(token!==epoch||!reconnecting)return;connectionPending(false);if(status.ok){await update(status);output.textContent=t(status.room?.waitingForAuthority?'shared.peer.handoff':'shared.peer.connected');}
            }catch(_){if(token===epoch){connectionPending(false);output.textContent=t('shared.reason.connection');}}finally{if(token===epoch){working=false;stalled=true;}}return;
        }
        if(opened&&playing&&!stalled&&!document.hidden){if(heartbeat)return;const pending=api.sharedCards('status').catch(()=>null);heartbeat=pending;try{await pending;}finally{if(heartbeat===pending)heartbeat=null;}return;}if(!opened||working||playing||stalled||document.hidden||!room||room.status==='result'&&room.allResultsSeen!==false)return;const token=epoch;working=true;polling=true;
        try{await update(await call('status'),{animate:lastRevision!==null});if(token===epoch&&lobbyStartArmed&&room?.view&&room.status==='paused'&&room.reason==='ready'){const r=await call('resume',{revision:room.revision});await update(r);if(r.ok){armed=true;lobbyStartArmed=false;}}
            if(token===epoch&&opened&&armed&&!stalled&&!pendingAction&&room.status==='active'&&!room.waitingForAuthority)await update(await call('next',{revision:room.revision,automatic:true}),{animate:true});}
        catch(_){if(token===epoch){stalled=true;output.textContent=t('shared.reason.connection');}}finally{if(token===epoch){working=false;polling=false;const next=pendingAction;pendingAction=null;if(next&&opened&&!stalled)void action(next);}}}
    async function close(){if(!opened)return;if(working||playing){window.NativeVoiceUI.stop();}connectionPending(false);opened=false;epoch++;working=false;polling=false;pendingAction=null;playing=false;clearInterval(timer);const leaving=api.sharedCards('leave');host.hidden=true;
        for(const [el,old]of suspended.inert)el.inert=old;document.body.classList.remove('native-shared-open');suspended.onClose(adoptedState);suspended.focus?.focus();await leaving;}
    async function open(state,onClose,initialInput=''){if(opened)return;const token=++epoch;connectionPending(false);working=false;polling=false;pendingAction=null;playing=false;stalled=false;room=null;approval=null;invitation=null;peerInvitation=false;window.NativeVoiceUI.stop();suspended={character:state.character,appearance:state.game.origin.appearance,onClose,focus:document.activeElement,inert:[...document.querySelector('main').children].map(el=>[el,el.inert])};
        if(!host){host=n('section',document.body);host.id='native-shared-cards';host.setAttribute('role','dialog');host.setAttribute('aria-modal','true');host.setAttribute('aria-labelledby','native-shared-heading');}
        candidateApproval=null;candidatePerson=null;adoptedState=null;armed=false;lobbyStartArmed=false;
        host.replaceChildren();host.dataset.sharedStage='setup';const header=n('header',host);n('h2',header,t('shared.title')).id='native-shared-heading';button(header,'閉じる',close);
        body=n('div',host);body.className='shared-body';const sidebar=n('aside',body);sidebar.className='shared-sidebar';output=n('p',sidebar);output.className='shared-output';output.setAttribute('role','status');n('section',sidebar).dataset.sharedNotes='';
        const compose=n('form',sidebar);compose.className='shared-conversation';const chatLabel=n('label',compose,t('talk.input')),chat=n('input',chatLabel);chat.maxLength=1000;chat.autocomplete='off';chat.setAttribute('aria-label',t('talk.input'));const send=n('button',compose,t('talk.send'));send.type='submit';compose.onsubmit=e=>{e.preventDefault();const input=chat.value.trim();if(!input)return;
            const stop=[t('talk.command.stop'),t('shared.pause')].some(v=>v.toLocaleLowerCase()===input.toLocaleLowerCase())||window.GameI18n.language==='ja'&&/^(?:停止|止めて|中断して)$/.test(input);
            if(stop){chat.value='';controlEpoch++;armed=false;lobbyStartArmed=false;window.NativeVoiceUI.stop();void talk(input);return;}
            if(working||playing){output.textContent=suspended.character.name+'\n'+t('shared.reason.busy');return;}chat.value='';void action(()=>talk(input));};n('p',compose,t('talk.help'));const examples=n('details',compose);n('summary',examples,t('talk.input'));n('p',examples,[t('shared.findCommand'),t('shared.lobbyCommand'),t('talk.choose')+' 1',...['adopt','create','join','generate','candidate','save','ready','start','auto','manual','stop','reconnect','resume','result','return'].map(k=>t('talk.command.'+k))].join('\n'));
        journey=n('section',sidebar);journey.className='shared-journey shared-controls';
        const setup=n('details',sidebar);setup.className='shared-setup';setup.open=false;n('summary',setup,t('shared.advanced'));n('p',setup,t('shared.privacy'));const tools=n('section',setup);tools.className='shared-controls';
        n('p',tools,t('shared.peer.privacy'));
        const steamTools=n('section',tools);steamTools.hidden=true;n('p',steamTools,t('shared.steam.info'));
        let reviewedSource=null;
        button(steamTools,'shared.steam.invite',()=>action(async()=>{await call('peer-invite');}));
        button(steamTools,'shared.steam.reviewRule',()=>action(async()=>{const r=await call('peer-source');if(r.ok&&r.source){reviewedSource=r.source;output.textContent=r.source.author+'\n'+r.source.hash+'\n'+r.source.rule.rule[1];}}));
        button(steamTools,'shared.steam.saveRule',()=>action(async()=>{if(!reviewedSource)return;const r=await call('peer-adopt',{expected:reviewedSource});if(r.state)adoptedState=r.state;if(r.ok){reviewedSource=null;output.textContent=t('shared.adopted');}}));
        const codeLabel=n('label',tools,t('shared.peer.code')),code=n('input',codeLabel);code.type='text';code.maxLength=140;code.autocomplete='off';code.spellcheck=false;
        button(tools,'shared.peer.create',()=>action(async()=>{const r=await call('peer-create',{approval});if(r.ok){room=r.room;code.value=r.code;output.textContent=t('shared.peer.created');lastRevision=null;draw();}}));
        button(tools,'shared.peer.copy',()=>action(async()=>{const r=await call('peer-copy');if(r.ok)output.textContent=t('shared.peer.copied');}));
        button(tools,'shared.peer.receive',()=>action(async()=>{const r=await call('peer-receive',{code:code.value.trim()});if(r.ok){approval=null;peerInvitation=true;output.textContent=t('shared.selected');}}));
        const label=n('label',tools,t('shared.transfer'));transfer=n('textarea',label);transfer.rows=4;transfer.maxLength=128*1024;
        button(tools,'shared.export',()=>action(async()=>{const r=await call('export');if(r.ok)transfer.value=JSON.stringify(r.transfer);}));
        button(tools,'shared.import',()=>action(async()=>{const data=JSON.parse(transfer.value);invitation=data.invite?data:null;const r=await call('import',{rule:data.invite?data.rule:data});if(r.ok){approval=null;peerInvitation=false;output.textContent=t('shared.selected');}}));
        n('p',tools,t('shared.generateInfo'));
        button(tools,'shared.generate',()=>action(async()=>{const r=await call('generate');if(r.ok)showCandidate(r);}));
        button(tools,'shared.candidate',()=>action(async()=>{const r=await call('candidate');if(r.ok)showCandidate(r);}));
        button(tools,'shared.approveCandidate',()=>action(async()=>{const r=await call('approve-candidate',{approval:candidateApproval});if(r.ok){candidateApproval=null;approval=null;output.textContent=t('shared.candidateSaved');}}));
        button(tools,'shared.preview',()=>action(async()=>{const r=await call('preview');if(r.ok){approval=r.approval;output.textContent=t('shared.review')+'\n'+JSON.stringify(r.preview,null,2);}}));
        const who=n('label',tools,t('shared.localPerson'));people=n('select',who);
        button(tools,'shared.generatePerson',()=>action(async()=>{const r=await call('generate',{person:people.value});if(r.ok)showCandidate(r);}));
        button(tools,'shared.candidatePerson',()=>action(async()=>{const r=await call('candidate',{person:people.value});if(r.ok)showCandidate(r);}));
        button(tools,'shared.discardCandidate',()=>action(async()=>{if(!candidateApproval)return;const r=await call('discard-candidate',{person:candidatePerson});if(r.ok){candidateApproval=null;output.textContent=t('shared.generateInfo');}}));
        button(tools,'shared.local',()=>action(async()=>{const r=await call('local',{approval});if(r.ok){room=r.local;lastRevision=null;draw();}}));
        const service=n('details',tools);n('summary',service,t('shared.server'));const url=n('label',service,t('shared.server'));origin=n('input',url);origin.type='url';origin.placeholder='https://';
        button(service,'shared.create',()=>action(async()=>{const r=await call('create',{approval,origin:origin.value});if(r.ok){room=r.room;transfer.value=JSON.stringify(r.invitation);lastRevision=null;draw();}}));
        button(tools,'shared.join',()=>action(async()=>{if(!peerInvitation&&!invitation)invitation=JSON.parse(transfer.value);const r=await call(peerInvitation?'peer-join':'join',{approval,invitation});if(r.ok){room=r.room;lastRevision=null;draw();}}));
        const controls=n('section',sidebar);controls.className='shared-controls shared-match-controls';button(controls,'shared.peer.reconnect',()=>action(async()=>{connectionPending(false);const r=await call('peer-reconnect',{code:code.value.trim()});if(r.ok){if(r.code)code.value=r.code;if(r.peerInvitation)peerInvitation=true;connectionPending(true);stalled=true;output.textContent=t('shared.peer.connecting');}}));
        const mode=n('p',controls);mode.dataset.sharedControl='';mode.textContent=t('shared.manual');
        button(controls,'shared.manual',()=>action(async()=>{const r=await call('control',{mode:'manual'});if(r.ok){armed=false;controlMode='manual';mode.textContent=t('shared.manual');}}));
        n('p',controls,t('shared.moveCost'));
        button(controls,'shared.auto',()=>action(async()=>{const r=await call('control',{mode:'auto'});if(r.ok){armed=false;controlMode='auto';mode.textContent=t('shared.auto');}}));
        const il=n('label',controls,t('shared.instruction')),instruction=n('input',il);instruction.maxLength=1000;
        button(controls,'shared.sendInstruction',()=>action(async()=>{if(!room||room.status!=='active'||room.decisionSide!==room.side)return;const text=instruction.value.trim();if(!text)return;armed=true;await update(await call('next',{revision:room.revision,instruction:text,directed:true}),{animate:true});instruction.value='';}));
        const limits=n('section',setup);limits.className='shared-controls';const budgetLabel=n('label',limits,t('shared.allowance'));const budget=n('input',budgetLabel);budget.type='number';budget.min='1';budget.max='1000';budget.value='100';
        button(limits,'shared.setAllowance',()=>action(async()=>{const r=await call('allowance',{limit:Number(budget.value),revision:room?.revision});if(r.ok){output.textContent=t('shared.calls',r.calls,r.allowance);if(r.connected)await update(await call('status'));else if(r.local){room=r.local;draw();}}}));
        resumeControl=button(controls,'shared.resume',()=>action(async()=>{const status=await call('status');if(!status.ok)return;await update(status);if(!room||room.waitingForAuthority)return;const r=await call('ack',{sequence:sequence(),result:false});if(!r.ok)return;await update(r);const resumed=await call(room.status==='active'?'status':'resume',{revision:room.revision});await update(resumed);if(resumed.ok)armed=true;}));
        button(controls,'shared.pause',async()=>{armed=false;connectionPending(false);pendingAction=null;stalled=true;window.NativeVoiceUI.stop();await update(await call('pause'));});
        button(controls,'sealed.resultConfirm',()=>action(async()=>{await update(await call('ack',{sequence:sequence(),result:true}));}));
        const board=n('section',body);board.dataset.sharedBoard='';board.hidden=true;board.setAttribute('aria-label',t('sealed.board'));const records=n('details',sidebar);n('summary',records,t('対戦記録'));n('pre',records).dataset.sharedRecords='';
        suspended.inert.forEach(([el])=>el.inert=true);host.hidden=false;opened=true;document.body.classList.add('native-shared-open');
        host.onkeydown=e=>{if(e.key==='Escape'){e.preventDefault();void close();}if(e.key==='Tab'){const a=[...host.querySelectorAll('button,input,textarea,select,[tabindex]')].filter(x=>!x.disabled),first=a[0],last=a.at(-1);if(e.shiftKey&&document.activeElement===first){e.preventDefault();last.focus();}else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first.focus();}}};
        header.querySelector('button').focus();const r=await call('view');if(r.ok){steamMode=r.peerTransport==='steam';steamTools.hidden=!steamMode;if(steamMode)setup.querySelector('summary').textContent=t('shared.steam.open');budget.value=r.allowance;controlMode=r.control||'manual';mode.textContent=t(controlMode==='auto'?'shared.auto':'shared.manual');output.textContent=t('shared.calls',r.calls,r.allowance);people.replaceChildren();for(const p of r.people){const opt=n('option',people,p.name);opt.value=p.id;}room=r.local;controls.hidden=!r.connected&&!r.local?.view;if(r.connected){const s=await call('status');if(s.ok)room=s.room;}lastRevision=null;draw();await journeyView(r.lobby&&!room?'prepare':'home');if(initialInput)await action(()=>talk(initialInput));chat.focus();}
        if(token===epoch&&opened)timer=setInterval(()=>void poll(),1500);
    }
    window.NativeSharedUI={open,close,get opened(){return opened;},get busy(){return working||playing;},intent(input){return [t('shared.openCommand'),t('shared.findCommand'),t('shared.lobbyCommand'),t('talk.command.create'),t('talk.command.publish'),'shared card room'].some(s=>s.toLocaleLowerCase()===input.trim().toLocaleLowerCase())||window.GameI18n.language==='ja'&&/^(?:(?:他の人|公開).*ルール.*(?:探|見せ|一覧)|(?:保存|自分|この).*ルール.*公開|(?:オンライン.*)?ロビー.*(?:探|開|見せ))/u.test(input.trim());}};
})();
