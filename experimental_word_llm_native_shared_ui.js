(function(){
    'use strict';
    const api=window.nativeMemory,t=(key,...args)=>(window.GAME_I18N_CATALOGS?.[window.GameI18n.language]?.[key]||window.NativeSharedLabels?.[key]||window.NativeSealedLabels?.[key]||window.GameI18n.translate(key)).replace(/\{\{(\d+)\}\}/g,(_,i)=>String(args[Number(i)]??''));
    let host=null,body=null,output=null,transfer=null,origin=null,people=null,room=null,approval=null,invitation=null,peerInvitation=false,opened=false,working=false,polling=false,pendingAction=null,heartbeat=null,playing=false,lastRevision=null,timer=null,suspended=null,stalled=false,epoch=0;
    const n=(tag,parent,text)=>{const el=document.createElement(tag);el.dataset.i18nSkip='';if(text!==undefined)el.textContent=text;parent.append(el);return el;};
    const button=(parent,key,run)=>{const b=n('button',parent,t(key));b.type='button';b.onclick=()=>void run();return b;};
    const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
    let reconnecting=false,resumeControl=null,candidateApproval=null,candidatePerson=null;
    function showCandidate(r){candidateApproval=r.approval;candidatePerson=r.candidate.profile.deck.person;output.textContent=t('shared.candidateReview')+'\n'+JSON.stringify(r.candidate,null,2);}
    function connectionPending(value){reconnecting=value;if(resumeControl)resumeControl.disabled=value;}
    function showError(r){if(r.line){output.textContent=r.line.speaker+'\n'+r.line.text+(r.details?.cards?.length?'\n'+r.details.cards.join(' / '):'');void window.NativeVoiceUI.shared(r.line.id);}else output.textContent=t('shared.reason.input');}
    async function call(op,arg={}){const token=epoch;if(heartbeat&&!['pause','leave'].includes(op))await heartbeat;if(token!==epoch)return {ok:false,cancelled:true};const r=await api.sharedCards(op,arg);if(token!==epoch)return {ok:false,cancelled:true};if(!r.ok){stalled=true;showError(r);}return r;}
    async function action(run){if(working){if(polling&&!pendingAction)pendingAction=run;return;}if(playing)return;const token=epoch;working=true;stalled=false;try{await run();}catch(_){if(token===epoch){stalled=true;output.textContent=t('shared.reason.connection');}}finally{if(token===epoch)working=false;}}
    function draw(view=room?.view){if(!room)return;const board=host.querySelector('[data-shared-board]'),setup=host.querySelector('.shared-setup'),stage=view?'battle':'setup';
        if(host.dataset.sharedStage!==stage){host.dataset.sharedStage=stage;setup.open=!view;body.scrollTop=0;}host.querySelector('h2').textContent=t(view?'sealed.board':'shared.title');board.hidden=!view;board.replaceChildren();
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
        if(opened&&reconnecting&&!working&&!document.hidden){const token=epoch;working=true;
            try{const r=await call('peer-status');if(token!==epoch||!reconnecting)return;if(!r.ok){connectionPending(false);return;}if(!r.connected)return;
                const status=await call('status');if(token!==epoch||!reconnecting)return;connectionPending(false);if(status.ok){await update(status);output.textContent=t(status.room?.waitingForAuthority?'shared.peer.handoff':'shared.peer.connected');}
            }catch(_){if(token===epoch){connectionPending(false);output.textContent=t('shared.reason.connection');}}finally{if(token===epoch){working=false;stalled=true;}}return;
        }
        if(opened&&playing&&!stalled&&!document.hidden){if(heartbeat)return;const pending=api.sharedCards('status').catch(()=>null);heartbeat=pending;try{await pending;}finally{if(heartbeat===pending)heartbeat=null;}return;}if(!opened||working||playing||stalled||document.hidden||!room||room.status==='result'&&room.allResultsSeen!==false)return;const token=epoch;working=true;polling=true;
        try{await update(await call('status'),{animate:lastRevision!==null});if(token===epoch&&opened&&!stalled&&!pendingAction&&room.status==='active'&&!room.waitingForAuthority)await update(await call('next',{revision:room.revision}),{animate:true});}
        catch(_){if(token===epoch){stalled=true;output.textContent=t('shared.reason.connection');}}finally{if(token===epoch){working=false;polling=false;const next=pendingAction;pendingAction=null;if(next&&opened&&!stalled)void action(next);}}}
    async function close(){if(!opened)return;if(working||playing){window.NativeVoiceUI.stop();}connectionPending(false);opened=false;epoch++;working=false;polling=false;pendingAction=null;playing=false;clearInterval(timer);const leaving=api.sharedCards('leave');host.hidden=true;
        for(const [el,old]of suspended.inert)el.inert=old;document.body.classList.remove('native-shared-open');suspended.onClose();suspended.focus?.focus();await leaving;}
    async function open(state,onClose){if(opened)return;const token=++epoch;connectionPending(false);working=false;polling=false;pendingAction=null;playing=false;stalled=false;room=null;approval=null;invitation=null;peerInvitation=false;window.NativeVoiceUI.stop();suspended={character:state.character,appearance:state.game.origin.appearance,onClose,focus:document.activeElement,inert:[...document.querySelector('main').children].map(el=>[el,el.inert])};
        if(!host){host=n('section',document.body);host.id='native-shared-cards';host.setAttribute('role','dialog');host.setAttribute('aria-modal','true');host.setAttribute('aria-labelledby','native-shared-heading');}
        candidateApproval=null;candidatePerson=null;
        host.replaceChildren();host.dataset.sharedStage='setup';const header=n('header',host);n('h2',header,t('shared.title')).id='native-shared-heading';button(header,'閉じる',close);
        body=n('div',host);body.className='shared-body';const sidebar=n('aside',body);sidebar.className='shared-sidebar';output=n('p',sidebar);output.className='shared-output';output.setAttribute('role','status');n('section',sidebar).dataset.sharedNotes='';
        const setup=n('details',sidebar);setup.className='shared-setup';setup.open=true;n('summary',setup,t('shared.setup'));n('p',setup,t('shared.privacy'));const tools=n('section',setup);tools.className='shared-controls';
        n('p',tools,t('shared.peer.privacy'));
        const codeLabel=n('label',tools,t('shared.peer.code')),code=n('input',codeLabel);code.type='text';code.maxLength=71;code.autocomplete='off';code.spellcheck=false;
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
        const controls=n('section',sidebar);controls.className='shared-controls shared-match-controls';button(controls,'shared.peer.reconnect',()=>action(async()=>{connectionPending(false);const r=await call('peer-reconnect');if(r.ok){connectionPending(true);stalled=true;output.textContent=t('shared.peer.connecting');}}));
        const limits=n('section',setup);limits.className='shared-controls';const budgetLabel=n('label',limits,t('shared.allowance'));const budget=n('input',budgetLabel);budget.type='number';budget.min='1';budget.max='1000';budget.value='100';
        button(limits,'shared.setAllowance',()=>action(async()=>{const r=await call('allowance',{limit:Number(budget.value),revision:room?.revision});if(r.ok){output.textContent=t('shared.calls',r.calls,r.allowance);if(r.connected)await update(await call('status'));else if(r.local){room=r.local;draw();}}}));
        resumeControl=button(controls,'shared.resume',()=>action(async()=>{const status=await call('status');if(!status.ok)return;await update(status);if(!room||room.waitingForAuthority)return;const r=await call('ack',{sequence:sequence(),result:false});if(!r.ok)return;await update(r);await update(await call(room.status==='active'?'status':'resume',{revision:room.revision}));}));
        button(controls,'shared.pause',async()=>{connectionPending(false);pendingAction=null;stalled=true;window.NativeVoiceUI.stop();await update(await call('pause'));});
        button(controls,'sealed.resultConfirm',()=>action(async()=>{await update(await call('ack',{sequence:sequence(),result:true}));}));
        const board=n('section',body);board.dataset.sharedBoard='';board.hidden=true;board.setAttribute('aria-label',t('sealed.board'));const records=n('details',sidebar);n('summary',records,t('対戦記録'));n('pre',records).dataset.sharedRecords='';
        suspended.inert.forEach(([el])=>el.inert=true);host.hidden=false;opened=true;document.body.classList.add('native-shared-open');
        host.onkeydown=e=>{if(e.key==='Escape'){e.preventDefault();void close();}if(e.key==='Tab'){const a=[...host.querySelectorAll('button,input,textarea,select,[tabindex]')].filter(x=>!x.disabled),first=a[0],last=a.at(-1);if(e.shiftKey&&document.activeElement===first){e.preventDefault();last.focus();}else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first.focus();}}};
        header.querySelector('button').focus();const r=await call('view');if(r.ok){budget.value=r.allowance;output.textContent=t('shared.calls',r.calls,r.allowance);people.replaceChildren();for(const p of r.people){const opt=n('option',people,p.name);opt.value=p.id;}room=r.local;if(r.connected){const s=await call('status');if(s.ok)room=s.room;}lastRevision=null;draw();}
        if(token===epoch&&opened)timer=setInterval(()=>void poll(),1500);
    }
    window.NativeSharedUI={open,close,get opened(){return opened;},intent(input){return [t('shared.openCommand'),'shared card room'].some(s=>s.toLocaleLowerCase()===input.trim().toLocaleLowerCase());}};
})();
