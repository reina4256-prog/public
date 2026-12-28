(function(){
    'use strict';
    const api=window.nativeMemory,t=(key,...args)=>(window.GAME_I18N_CATALOGS?.[window.GameI18n.language]?.[key]||window.NativeSharedLabels?.[key]||window.NativeSealedLabels?.[key]||window.GameI18n.translate(key)).replace(/\{\{(\d+)\}\}/g,(_,i)=>String(args[Number(i)]??''));
    let host=null,body=null,output=null,transfer=null,origin=null,people=null,room=null,approval=null,invitation=null,peerInvitation=false,opened=false,working=false,polling=false,pendingAction=null,playing=false,lastRevision=null,timer=null,suspended=null,stalled=false,epoch=0;
    const n=(tag,parent,text)=>{const el=document.createElement(tag);el.dataset.i18nSkip='';if(text!==undefined)el.textContent=text;parent.append(el);return el;};
    const button=(parent,key,run)=>{const b=n('button',parent,t(key));b.type='button';b.onclick=()=>void run();return b;};
    const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
    function showError(r){if(r.line){output.textContent=r.line.speaker+'\n'+r.line.text+(r.details?.cards?.length?'\n'+r.details.cards.join(' / '):'');void window.NativeVoiceUI.shared(r.line.id);}else output.textContent=t('shared.reason.input');}
    async function call(op,arg={}){const token=epoch,r=await api.sharedCards(op,arg);if(token!==epoch)return {ok:false,cancelled:true};if(!r.ok){stalled=true;showError(r);}return r;}
    async function action(run){if(working){if(polling&&!pendingAction)pendingAction=run;return;}if(playing)return;const token=epoch;working=true;stalled=false;try{await run();}catch(_){if(token===epoch){stalled=true;output.textContent=t('shared.reason.connection');}}finally{if(token===epoch)working=false;}}
    function draw(view=room?.view){if(!room)return;const board=host.querySelector('[data-shared-board]');board.replaceChildren();
        n('h3',board,t('shared.state',t('shared.status.'+room.status),room.used,room.limit));if(room.reason&&room.status!=='result')n('p',board,t('shared.reason.'+room.reason));
        if(room.waitingForAuthority)n('p',board,t('shared.peer.handoff'));
        if(room.status==='result'&&room.resultSeen&&room.allResultsSeen===false)n('p',board,t('shared.reason.receipt-wait'));
        if(!view)return;const own=room.side,enemy=own==='c'?'n':'c';
        for(const s of [enemy,own]){const section=n('section',board);section.className='shared-seat';n('h3',section,(s===own?suspended.character.name:room.opponent?.identity.name||'')+' · HP '+view[s].hp);
            for(const zone of ['field','traps','grave',...(s===own?['hand']:[])]){const row=n('div',section);row.className='sealed-row';row.tabIndex=0;n('strong',row,t('shared.zone.'+zone));
                for(const item of view[s][zone]){const card=n('article',row);card.className='sealed-card';card.dataset.instance=item.id;if(item.mode)card.dataset.mode=item.mode;
                    n('h4',card,item.card?(item.card.length===8?t(item.card[2]):item.card[2]):t('sealed.hidden'));if(item.card){const d=item.card;const img=n('img',card);img.src=d[1]+'_card.png';img.alt='';img.width=90;img.height=70;
                        n('small',card,d[3]==='unit'?'ATK '+d[5]+' / DEF '+d[6]:t('sealed.'+d[3]));const detail=n('details',card);n('summary',detail,t('📊 詳細'));n('p',detail,d[8]||t('sealed.effect.'+d[7]));}
                }
            }
            if(s!==own)n('p',section,t('sealed.count',view[s].deck,view[s].hand));
        }
        if(view.wait)n('p',board,t('shared.wait',view.wait.kind,view.wait.actor===own?suspended.character.name:room.opponent?.identity.name));
        if(view.result)n('h3',board,t('sealed.result',view.result==='draw'?t('sealed.result.draw'):view.result===own?suspended.character.name:room.opponent?.identity.name));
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
    async function poll(){if(opened&&playing&&!document.hidden){void api.sharedCards('status');return;}if(!opened||working||playing||stalled||document.hidden||!room||room.status==='result'&&room.allResultsSeen!==false)return;const token=epoch;working=true;polling=true;
        try{await update(await call('status'),{animate:lastRevision!==null});if(token===epoch&&opened&&!stalled&&!pendingAction&&room.status==='active'&&!room.waitingForAuthority)await update(await call('next',{revision:room.revision}),{animate:true});}
        catch(_){if(token===epoch){stalled=true;output.textContent=t('shared.reason.connection');}}finally{if(token===epoch){working=false;polling=false;const next=pendingAction;pendingAction=null;if(next&&opened&&!stalled)void action(next);}}}
    async function close(){if(!opened)return;if(working||playing){window.NativeVoiceUI.stop();}opened=false;epoch++;working=false;polling=false;pendingAction=null;playing=false;clearInterval(timer);const leaving=api.sharedCards('leave');host.hidden=true;
        for(const [el,old]of suspended.inert)el.inert=old;document.body.classList.remove('native-shared-open');suspended.onClose();suspended.focus?.focus();await leaving;}
    async function open(state,onClose){if(opened)return;const token=++epoch;working=false;polling=false;pendingAction=null;playing=false;stalled=false;room=null;approval=null;invitation=null;peerInvitation=false;window.NativeVoiceUI.stop();suspended={character:state.character,onClose,focus:document.activeElement,inert:[...document.querySelector('main').children].map(el=>[el,el.inert])};
        if(!host){host=n('section',document.body);host.id='native-shared-cards';host.setAttribute('role','dialog');host.setAttribute('aria-modal','true');host.setAttribute('aria-labelledby','native-shared-heading');}
        host.replaceChildren();const header=n('header',host);n('h2',header,t('shared.title')).id='native-shared-heading';button(header,'閉じる',close);
        body=n('div',host);body.className='shared-body';n('p',body,t('shared.privacy'));output=n('p',body);output.setAttribute('role','status');
        const tools=n('section',body);tools.className='shared-controls';
        n('p',tools,t('shared.peer.privacy'));
        const codeLabel=n('label',tools,t('shared.peer.code')),code=n('input',codeLabel);code.type='text';code.maxLength=71;code.autocomplete='off';code.spellcheck=false;
        button(tools,'shared.peer.create',()=>action(async()=>{const r=await call('peer-create',{approval});if(r.ok){room=r.room;code.value=r.code;output.textContent=t('shared.peer.created');lastRevision=null;draw();}}));
        button(tools,'shared.peer.copy',()=>action(async()=>{const r=await call('peer-copy');if(r.ok)output.textContent=t('shared.peer.copied');}));
        button(tools,'shared.peer.receive',()=>action(async()=>{const r=await call('peer-receive',{code:code.value.trim()});if(r.ok){approval=null;peerInvitation=true;output.textContent=t('shared.selected');}}));
        button(tools,'shared.peer.reconnect',()=>action(async()=>{const r=await call('peer-reconnect');if(r.ok){stalled=true;output.textContent=t('shared.peer.connecting');}}));
        const label=n('label',tools,t('shared.transfer'));transfer=n('textarea',label);transfer.rows=4;transfer.maxLength=128*1024;
        button(tools,'shared.export',()=>action(async()=>{const r=await call('export');if(r.ok)transfer.value=JSON.stringify(r.transfer);}));
        button(tools,'shared.import',()=>action(async()=>{const data=JSON.parse(transfer.value);invitation=data.invite?data:null;const r=await call('import',{rule:data.invite?data.rule:data});if(r.ok){approval=null;peerInvitation=false;output.textContent=t('shared.selected');}}));
        button(tools,'shared.build',()=>action(async()=>{const r=await call('build');if(r.ok){approval=r.approval;output.textContent=t('shared.review')+'\n'+JSON.stringify(r.preview,null,2);}}));
        button(tools,'shared.preview',()=>action(async()=>{const r=await call('preview');if(r.ok){approval=r.approval;output.textContent=t('shared.review')+'\n'+JSON.stringify(r.preview,null,2);}}));
        const who=n('label',tools,t('shared.localPerson'));people=n('select',who);
        button(tools,'shared.buildPerson',()=>action(async()=>{const r=await call('build',{person:people.value});if(r.ok)output.textContent=t('shared.review')+'\n'+JSON.stringify(r.preview,null,2);}));
        button(tools,'shared.local',()=>action(async()=>{const r=await call('local',{approval});if(r.ok){room=r.local;lastRevision=null;draw();}}));
        const service=n('details',tools);n('summary',service,t('shared.server'));const url=n('label',service,t('shared.server'));origin=n('input',url);origin.type='url';origin.placeholder='https://';
        button(service,'shared.create',()=>action(async()=>{const r=await call('create',{approval,origin:origin.value});if(r.ok){room=r.room;transfer.value=JSON.stringify(r.invitation);lastRevision=null;draw();}}));
        button(tools,'shared.join',()=>action(async()=>{if(!peerInvitation&&!invitation)invitation=JSON.parse(transfer.value);const r=await call(peerInvitation?'peer-join':'join',{approval,invitation});if(r.ok){room=r.room;lastRevision=null;draw();}}));
        const controls=n('section',body);controls.className='shared-controls';
        const budgetLabel=n('label',controls,t('shared.allowance'));const budget=n('input',budgetLabel);budget.type='number';budget.min='1';budget.max='1000';budget.value='100';
        button(controls,'shared.setAllowance',()=>action(async()=>{const r=await call('allowance',{limit:Number(budget.value),revision:room?.revision});if(r.ok){output.textContent=t('shared.calls',r.calls,r.allowance);if(r.connected)await update(await call('status'));else if(r.local){room=r.local;draw();}}}));
        button(controls,'shared.resume',()=>action(async()=>{const status=await call('status');if(!status.ok)return;await update(status);if(!room||room.waitingForAuthority)return;const r=await call('ack',{sequence:sequence(),result:false});if(!r.ok)return;await update(r);await update(await call(room.status==='active'?'status':'resume',{revision:room.revision}));}));
        button(controls,'shared.pause',async()=>{pendingAction=null;stalled=true;window.NativeVoiceUI.stop();await update(await call('pause'));});
        button(controls,'sealed.resultConfirm',()=>action(async()=>{await update(await call('ack',{sequence:sequence(),result:true}));}));
        const board=n('section',body);board.dataset.sharedBoard='';const records=n('details',body);n('summary',records,t('対戦記録'));n('pre',records).dataset.sharedRecords='';
        suspended.inert.forEach(([el])=>el.inert=true);host.hidden=false;opened=true;document.body.classList.add('native-shared-open');
        host.onkeydown=e=>{if(e.key==='Escape'){e.preventDefault();void close();}if(e.key==='Tab'){const a=[...host.querySelectorAll('button,input,textarea,select,[tabindex]')].filter(x=>!x.disabled),first=a[0],last=a.at(-1);if(e.shiftKey&&document.activeElement===first){e.preventDefault();last.focus();}else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first.focus();}}};
        header.querySelector('button').focus();const r=await call('view');if(r.ok){budget.value=r.allowance;output.textContent=t('shared.calls',r.calls,r.allowance);people.replaceChildren();for(const p of r.people){const opt=n('option',people,p.name);opt.value=p.id;}room=r.local;if(r.connected){const s=await call('status');if(s.ok)room=s.room;}lastRevision=null;draw();}
        if(token===epoch&&opened)timer=setInterval(()=>void poll(),1500);
    }
    window.NativeSharedUI={open,close,get opened(){return opened;},intent(input){return [t('shared.openCommand'),'shared card room'].some(s=>s.toLocaleLowerCase()===input.trim().toLocaleLowerCase());}};
})();
