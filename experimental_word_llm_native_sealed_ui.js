(function(){
    'use strict';
    const t=(s,...a)=>(window.GAME_I18N_CATALOGS?.[window.GameI18n.language]?.[s]||window.NativeSealedLabels?.[s]||window.GameI18n.translate(s)).replace(/\{\{(\d+)\}\}/g,(_,i)=>String(a[Number(i)]??''));
    let host,key='',noticeKey='',game=null,playback=null,dismissed='';const pictures=new Map();
    const resultKey=m=>m.id+':'+m.log.length;
    const resultText=m=>m.b.result==='n'?t('sealed.say.resultWin',t(NativeCasino.PEOPLE[m.source?.rival?.person||'dealer'].name)):t('sealed.result.'+m.b.result);
    function visible(g=game){const m=g?.casino?.sealed?.at(-1);return !!g?.casino?.inside&&!NativeCasino.roomMoving(g)&&!!m&&(!!playback||!m.b.result||dismissed!==resultKey(m));}
    function node(tag,parent,text){const n=document.createElement(tag);if(text!==undefined)n.textContent=text;n.dataset.i18nSkip='';parent.append(n);return n;}
    function name(item){return item.card?(item.card.length===9?item.card[2]:t(item.card[2])):t('sealed.hidden');}
    function describe(parent,item){const box=node('article',parent);box.className='sealed-card';box.dataset.instance=item.id;
        node('h4',box,item.id+' · '+name(item));if(item.mode){box.dataset.mode=item.mode;node('small',box,t('sealed.mode.'+item.mode));}if(!item.card){box.classList.add('sealed-back');return box;}
        const d=item.card,canvas=node('canvas',box);canvas.width=240;canvas.height=190;canvas.style.cssText='width:120px;height:95px';canvas.setAttribute('aria-hidden','true');let img=pictures.get(d[1]);
        const paint=()=>{if(!img.complete||!img.naturalWidth)return;const a=window.NativeCasinoArt?.[d[1]];if(!a)return;canvas.getContext('2d').drawImage(img,a.sx,a.sy,a.sw,a.sh,0,0,240,190);};
        if(!img){img=new Image();pictures.set(d[1],img);img.src=d[1]+'_card.png';}if(img.complete)paint();else img.addEventListener('load',paint,{once:true});
        node('p',box,d[3]==='unit'?(d[4]?'★'+d[4]+' · ':'')+'ATK '+d[5]+' / DEF '+d[6]:t('sealed.'+d[3]));
        const detail=node('details',box);node('summary',detail,t('📊 詳細'));node('p',detail,d.length===9&&!/^r[1-9]\d*$/.test(d[0])?window.NativeCasino.cardDisplay([d[0],'',d[2],'0',d[8]]).effect:t('sealed.effect.'+d[7]));if(NativeSealed.authored.COMEBACK_TEXT[d[7]]||NativeSealed.authored.CONNECT_TEXT[d[7]])node('p',detail,t('sealed.appliedEffect',t('sealed.effect.'+d[7])));if(item.bonus)node('small',box,'ATK '+(item.bonus>0?'+':'')+item.bonus);if(item.noDirect)node('small',box,t('sealed.noDirect'));return box;
    }
    // This visual layer receives only the owner's/public projection. It never
    // joins opaque instances to the saved opponent definitions or deck order.
    function row(parent,items){const n=node('div',parent);n.className='sealed-row';n.tabIndex=0;for(const item of items)describe(n,item);return n;}
    function zone(parent,items,label,kind){const n=node('section',parent);n.className='sealed-zone';n.dataset.zone=kind;node('h4',n,label+' · '+items.length);const r=row(n,items);r.setAttribute('aria-label',label);if(!items.length)node('p',r,t('{{0}}は空です。',label));return n;}
    function render(g){game=g;if(!host){host=node('section',document.getElementById('terrarium'));host.id='native-sealed-table';}
        const c=g.casino;host.hidden=!c?.inside||!c?.sealed?.length;if(host.hidden){finish(false);document.body.classList.remove('native-sealed-active');key='';return;}
        const list=c.sealed||[],m=list.at(-1);
        if(playback&&(playback.plan.match!==m.id||playback.plan.to!==m.log.length||playback.plan.locale!==window.GameI18n.language))finish(false);
        const v=playback?playback.view:m.browserView||NativeSealed.view(m,'c');host.hidden=!visible(g);document.body.classList.toggle('native-sealed-active',!host.hidden);
        const stamp=JSON.stringify([list.length,m?.log.length,document.documentElement.lang,playback?.step,dismissed]);if(key===stamp)return;key=stamp;host.replaceChildren();
        const heading=node('header',host);heading.className='sealed-heading';node('h3',heading,t('sealed.board'));
        const help=node('details',heading);node('summary',help,t('対戦ルール'));node('p',help,t('sealed.conversation'));node('p',help,m.version>=2?m.rules:t('sealed.rules'));node('p',help,t(m.version>=2?'sealed.authoredTimings':'sealed.timings'));if(noticeKey){const notice=node('p',host,t(noticeKey));notice.id='native-sealed-status';notice.setAttribute('role','status');}
        node('p',help,t('sealed.battleCorrection'));if(m.version===4)node('p',help,t('sealed.starRule'));
        for(const [id,until]of v.debuffs||[])node('p',host,t('sealed.debuffUntil',id,until));
        if(noticeKey==='sealed.watching'){const stop=node('button',heading,t('sealed.watchStop'));stop.type='button';stop.onclick=()=>document.getElementById('cancel').click();}
        if(!playback&&!v.result&&v.wait&&v.wait.actor==='c'&&v.wait.kind==='trap')node('p',host,t('sealed.choices',v.wait.choices.join(' / ')));
        if(!playback&&v.result){
            const outcome=NativeSealed.outcome(m),result=node('section',host);result.id='native-sealed-result';result.setAttribute('role','status');
            node('h2',result,t('sealed.result',resultText(m)));node('p',result,t('sealed.finalHp',outcome.c,outcome.n));node('p',result,t('sealed.reason.'+outcome.reason));
            const back=node('button',result,t('sealed.resultConfirm'));back.type='button';back.onclick=()=>{dismissed=resultKey(m);key='';render(game);window.NativeCasinoUI.showRoom();};
        }
        if(m){if(!playback&&!v.result&&v.wait){const waiting=node('div',host);waiting.className='sealed-pending';waiting.setAttribute('role','status');if(v.wait.kind==='target')node('p',waiting,v.wait.actor==='c'?t('sealed.targetWait',v.wait.candidate,v.wait.min,v.wait.max,v.wait.choices.join(' / ')):t('sealed.npc'));else {node('p',waiting,v.wait.kind==='draw'?t('sealed.drawWait',v.wait.candidate):t('sealed.wait',v.wait.action.id,v.wait.action.target));node('p',waiting,v.wait.actor==='c'?t(v.wait.kind==='draw'?'sealed.effectRespond':'sealed.respond',v.wait.candidate):t('sealed.npc'));}}node('p',host,t('sealed.turn',v.turn,t(v.side==='c'?'この子のデッキ':'相手のデッキ')));
            const opponent=node('header',host);opponent.className='sealed-hud';opponent.dataset.side='n';
            const person=m.source?.rival?.person||'dealer',info=NativeCasino.PEOPLE[person],portrait=node('span',opponent);portrait.className='native-dealer';portrait.setAttribute('role','img');portrait.setAttribute('aria-label',t(info.name));if(person!=='dealer'){portrait.style.backgroundImage='url("'+info.skin+'_battle_enemy.png")';portrait.style.backgroundPosition='center';portrait.style.backgroundSize='contain';portrait.style.backgroundRepeat='no-repeat';}node('strong',opponent,t(info.name)+' · HP '+v.n.hp);node('span',opponent,t('sealed.count',v.n.deck,v.n.hand));
            const backs=node('div',opponent);backs.className='sealed-hidden-hand';backs.setAttribute('aria-label',t('相手の手札は非公開です。'));backs.setAttribute('role','img');for(let i=0;i<Math.min(v.n.hand,8);i++)node('span',backs).className='sealed-hand-back';
            const surface=node('div',host);surface.className='sealed-table-surface';
            for(const side of ['n','c']){const p=v[side],section=node('section',surface);section.className='sealed-side';section.dataset.side=side;zone(section,p.field,t(side==='c'?'この子の場':'相手の場'),'field');zone(section,p.traps,t('sealed.trap'),'traps');}
            const dock=node('section',host);dock.className='sealed-table-dock';const hud=node('header',dock);hud.className='sealed-hud';hud.dataset.side='c';node('strong',hud,t('この子のデッキ')+' · HP '+v.c.hp);node('span',hud,t('sealed.count',v.c.deck,v.c.hand.length));zone(dock,v.c.hand,t('sealed.hand'),'hand');
            for(const side of ['n','c']){const grave=node('details',host);node('summary',grave,t(side==='c'?'この子の場':'相手の場')+' · '+t('捨て札')+' · '+v[side].grave.length);row(grave,v[side].grave);}
            const publicHistory=node('details',host);node('summary',publicHistory,t('対戦記録'));for(const [i,event]of m.log.slice(0,playback?v.revision:m.log.length).entries()){const a=event.a;
                // Decisions contain opaque instances only. Never join a saved
                // hidden action to its private definition for narration/history.
                node('p',publicHistory,t('sealed.record',i+1,t('sealed.move.'+a.kind),[a.id,a.target,...(a.release||[]),...(a.ids||[])].filter(Boolean).join(' → '),event.coin===null?(['choose','pass'].includes(a.kind)?t(a.use?'sealed.used':'sealed.passed'):'—'):t(event.coin?'sealed.success':'sealed.failure')));}
        }
        const history=node('details',host);node('summary',history,t('sealed.history'));
        // Full slots, order, definitions, decisions and random outcomes are
        // available only after that match has ended. Active referee logs stay out.
        for(const old of list.filter(a=>a.b.result&&!(playback&&a.id===playback.plan.match))){const row=node('details',history);node('summary',row,'#'+old.id+' · '+resultText(old));node('pre',row,JSON.stringify(old,null,2));}
        if(!playback&&v.result)host.scrollTop=0;
    }
    function finish(draw=true){const p=playback;if(!p)return;p.controller.abort();if(p.voice)window.NativeVoiceUI.stop();p.overlay?.remove();playback=null;key='';if(draw&&game)render(game);}
    function prepare(plan){finish(false);if(plan?.frames?.length)playback={plan,view:plan.initial,step:0,controller:new AbortController(),done:null,voice:false,overlay:null};}
    function wait(p,ms){return new Promise(resolve=>{if(p.controller.signal.aborted)return resolve();const end=()=>{clearTimeout(timer);p.controller.signal.removeEventListener('abort',end);resolve();},timer=setTimeout(end,ms);p.controller.signal.addEventListener('abort',end,{once:true});});}
    async function present(turnId,allowed){const p=playback;if(!p||p.plan.turnId!==turnId)return false;if(p.done)return p.done;
        p.done=(async()=>{const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
            try{for(const [index,frame]of p.plan.frames.entries()){
                if(p.controller.signal.aborted||!allowed())break;
                p.view=frame.before;p.step++;key='';render(game);
                if(frame.kind!=='complete'){
                    const overlay=node('div',document.getElementById('terrarium'));p.overlay=overlay;overlay.className='sealed-presentation';overlay.dataset.kind=frame.kind;overlay.dataset.phase='voice';overlay.dataset.index=index;overlay.dataset.side=frame.side||frame.speech?.side||'';overlay.setAttribute('role','status');
                    const cutin=node('section',overlay);cutin.className='sealed-cutin';node('h3',cutin,t(frame.kind==='declaration'?'sealed.move.'+frame.move:'sealed.event.'+frame.kind));
                    if(frame.speech){node('strong',cutin,frame.speech.speaker);node('p',cutin,frame.speech.text);}
                    if(frame.card)describe(cutin,frame.card);
                    if(frame.kind==='hp'){const pop=node('strong',cutin,(frame.amount>0?'+':'')+frame.amount+' HP');pop.className='sealed-hp-pop';pop.dataset.heal=frame.amount>0;}
                    let spoken=false;if(frame.speech&&allowed()){p.voice=true;try{spoken=await window.NativeVoiceUI.sealed(turnId,index,p.plan.to);}finally{p.voice=false;}}
                    if(p.controller.signal.aborted)break;
                    if(frame.speech&&!spoken)await wait(p,reduced?100:700);
                    overlay.dataset.phase='effect';
                    const target=frame.id?[...host.querySelectorAll('[data-instance]')].find(n=>n.dataset.instance===frame.id):host.querySelector('.sealed-hud[data-side="'+frame.side+'"]');
                    if(target){target.scrollIntoView({block:'nearest',inline:'nearest'});target.classList.add('sealed-fx-'+frame.kind);}
                    await wait(p,reduced?60:frame.kind==='destroy'?750:frame.kind==='declaration'?650:400);overlay.remove();p.overlay=null;
                }
                if(p.controller.signal.aborted)break;p.view=frame.after;p.step++;key='';render(game);
                if(frame.kind==='complete'&&['summon','set','mode','cast'].includes(frame.move)){const card=[...host.querySelectorAll('[data-instance]')].find(n=>n.dataset.instance===frame.id);if(card){card.scrollIntoView({block:'nearest',inline:'nearest'});card.classList.add('sealed-fx-arrive');}await wait(p,reduced?30:350);}
            }}finally{if(playback===p)finish();}return true;
        })();return p.done;
    }
    window.NativeSealedUI={render,renderCard:describe,prepare,present,finish,visible,projection(m){return playback?.view||{result:m.b.result,c:{hp:m.b.c.h},n:{hp:m.b.n.h}};},get pending(){return !!playback;},text:t,notice(value){noticeKey=value;key='';},reset(){finish(false);game=null;key='';dismissed='';if(host)host.hidden=true;document.body.classList.remove('native-sealed-active');}};
})();
