(function(){
    'use strict';
    const t=(s,...a)=>(window.GAME_I18N_CATALOGS?.[window.GameI18n.language]?.[s]||window.NativeSealedLabels?.[s]||window.GameI18n.translate(s)).replace(/\{\{(\d+)\}\}/g,(_,i)=>String(a[Number(i)]??''));
    let host,key='',noticeKey='';const pictures=new Map();
    function node(tag,parent,text){const n=document.createElement(tag);if(text!==undefined)n.textContent=text;n.dataset.i18nSkip='';parent.append(n);return n;}
    function name(item){return item.card?(item.card.length===9?item.card[2]:t(item.card[2])):t('sealed.hidden');}
    function describe(parent,item){const box=node('article',parent);box.className='sealed-card';box.dataset.instance=item.id;
        node('h4',box,item.id+' · '+name(item));if(item.mode){box.dataset.mode=item.mode;node('small',box,t('sealed.mode.'+item.mode));}if(!item.card){box.classList.add('sealed-back');return box;}
        const d=item.card,canvas=node('canvas',box);canvas.width=240;canvas.height=190;canvas.style.cssText='width:120px;height:95px';canvas.setAttribute('aria-hidden','true');let img=pictures.get(d[1]);
        const paint=()=>{if(!img.complete||!img.naturalWidth)return;const a=window.NativeCasinoArt?.[d[1]];if(!a)return;canvas.getContext('2d').drawImage(img,a.sx,a.sy,a.sw,a.sh,0,0,240,190);};
        if(!img){img=new Image();pictures.set(d[1],img);img.src=d[1]+'_card.png';}if(img.complete)paint();else img.addEventListener('load',paint,{once:true});
        node('p',box,d[3]==='unit'?(d[4]?'★'+d[4]+' · ':'')+'ATK '+d[5]+' / DEF '+d[6]:t('sealed.'+d[3]));
        const detail=node('details',box);node('summary',detail,t('📊 詳細'));node('p',detail,d.length===9&&!/^r[1-9]\d*$/.test(d[0])?window.NativeCasino.cardDisplay([d[0],'',d[2],'0',d[8]]).effect:t('sealed.effect.'+d[7]));if(item.bonus)node('small',box,'ATK '+(item.bonus>0?'+':'')+item.bonus);return box;
    }
    // This visual layer receives only the owner's/public projection. It never
    // joins opaque instances to the saved opponent definitions or deck order.
    function row(parent,items){const n=node('div',parent);n.className='sealed-row';n.tabIndex=0;for(const item of items)describe(n,item);return n;}
    function zone(parent,items,label,kind){const n=node('section',parent);n.className='sealed-zone';n.dataset.zone=kind;node('h4',n,label+' · '+items.length);const r=row(n,items);r.setAttribute('aria-label',label);if(!items.length)node('p',r,t('{{0}}は空です。',label));return n;}
    function render(g){if(!host){host=node('section',document.getElementById('terrarium'));host.id='native-sealed-table';}
        const c=g.casino;host.hidden=!c?.inside||!c?.sealed?.length;document.body.classList.toggle('native-sealed-active',!host.hidden&&!c.sealed.at(-1).b.result);if(host.hidden){key='';return;}
        const list=c.sealed||[],m=list.at(-1);
        const stamp=JSON.stringify([list.length,m?.log.length,document.documentElement.lang]);if(key===stamp)return;key=stamp;host.replaceChildren();
        const heading=node('header',host);heading.className='sealed-heading';node('h3',heading,t('sealed.board'));
        const help=node('details',heading);node('summary',help,t('対戦ルール'));node('p',help,t('sealed.conversation'));node('p',help,m.version>=2?m.rules:t('sealed.rules'));node('p',help,t(m.version>=2?'sealed.authoredTimings':'sealed.timings'));if(noticeKey){const notice=node('p',host,t(noticeKey));notice.id='native-sealed-status';notice.setAttribute('role','status');}
        if(!m||m.b.result){
            if(m)node('p',host,t('sealed.result',t('sealed.result.'+m.b.result)));
        }
        if(m){const v=NativeSealed.view(m,'c');if(!v.result&&v.wait){const waiting=node('div',host);waiting.className='sealed-pending';waiting.setAttribute('role','status');node('p',waiting,v.wait.kind==='draw'?t('sealed.drawWait',v.wait.candidate):t('sealed.wait',v.wait.action.id,v.wait.action.target));node('p',waiting,v.wait.actor==='c'?t(v.wait.kind==='draw'?'sealed.effectRespond':'sealed.respond',v.wait.candidate):t('sealed.npc'));}node('p',host,t('sealed.turn',v.turn,t(v.side==='c'?'この子のデッキ':'相手のデッキ')));
            const opponent=node('header',host);opponent.className='sealed-hud';
            const person=m.source?.rival?.person||'dealer',info=NativeCasino.PEOPLE[person],portrait=node('span',opponent);portrait.className='native-dealer';portrait.setAttribute('role','img');portrait.setAttribute('aria-label',t(info.name));if(person!=='dealer'){portrait.style.backgroundImage='url("'+info.skin+'_battle_enemy.png")';portrait.style.backgroundPosition='center';portrait.style.backgroundSize='contain';portrait.style.backgroundRepeat='no-repeat';}node('strong',opponent,t(info.name)+' · HP '+v.n.hp);node('span',opponent,t('sealed.count',v.n.deck,v.n.hand));
            const backs=node('div',opponent);backs.className='sealed-hidden-hand';backs.setAttribute('aria-label',t('相手の手札は非公開です。'));backs.setAttribute('role','img');for(let i=0;i<Math.min(v.n.hand,8);i++)node('span',backs).className='sealed-hand-back';
            const surface=node('div',host);surface.className='sealed-table-surface';
            for(const side of ['n','c']){const p=v[side],section=node('section',surface);section.className='sealed-side';section.dataset.side=side;zone(section,p.field,t(side==='c'?'この子の場':'相手の場'),'field');zone(section,p.traps,t('sealed.trap'),'traps');}
            const dock=node('section',host);dock.className='sealed-table-dock';const hud=node('header',dock);hud.className='sealed-hud';node('strong',hud,t('この子のデッキ')+' · HP '+v.c.hp);node('span',hud,t('sealed.count',v.c.deck,v.c.hand.length));zone(dock,v.c.hand,t('sealed.hand'),'hand');
            for(const side of ['n','c']){const grave=node('details',host);node('summary',grave,t(side==='c'?'この子の場':'相手の場')+' · '+t('捨て札')+' · '+v[side].grave.length);row(grave,v[side].grave);}
            const publicHistory=node('details',host);node('summary',publicHistory,t('対戦記録'));for(const [i,event]of m.log.entries()){const a=event.a;
                // Decisions contain opaque instances only. Never join a saved
                // hidden action to its private definition for narration/history.
                node('p',publicHistory,t('sealed.record',i+1,t('sealed.move.'+a.kind),[a.id,a.target,...(a.release||[])].filter(Boolean).join(' → '),event.coin===null?(a.kind==='choose'?t(a.use?'sealed.used':'sealed.passed'):'—'):t(event.coin?'sealed.success':'sealed.failure')));}
        }
        const history=node('details',host);node('summary',history,t('sealed.history'));
        // Full slots, order, definitions, decisions and random outcomes are
        // available only after that match has ended. Active referee logs stay out.
        for(const old of list.filter(a=>a.b.result)){const row=node('details',history);node('summary',row,'#'+old.id+' · '+t('sealed.result.'+old.b.result));node('pre',row,JSON.stringify(old,null,2));}
    }
    window.NativeSealedUI={render,text:t,notice(value){noticeKey=value;key='';},reset(){key='';if(host)host.hidden=true;document.body.classList.remove('native-sealed-active');}};
})();
