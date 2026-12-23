(function(){
    'use strict';
    const t=(s,...a)=>(window.GAME_I18N_CATALOGS?.[window.GameI18n.language]?.[s]||window.NativeSealedLabels?.[s]||window.GameI18n.translate(s)).replace(/\{\{(\d+)\}\}/g,(_,i)=>String(a[Number(i)]??''));
    let host,key='',pending=false,ready=false,send=null,noticeKey='';const pictures=new Map();
    function node(tag,parent,text){const n=document.createElement(tag);if(text!==undefined)n.textContent=text;n.dataset.i18nSkip='';parent.append(n);return n;}
    function button(parent,label,click){const n=node('button',parent,label);n.type='button';n.disabled=pending||!ready;n.onclick=click;return n;}
    function name(item){return item.card?t(item.card[2]):t('sealed.hidden');}
    function describe(parent,item){const box=node('article',parent);box.className='sealed-card';box.dataset.instance=item.id;
        node('h4',box,item.id+' · '+name(item));if(!item.card){box.classList.add('sealed-back');return box;}
        const d=item.card,canvas=node('canvas',box);canvas.width=240;canvas.height=190;canvas.style.cssText='width:120px;height:95px';canvas.setAttribute('aria-hidden','true');let img=pictures.get(d[1]);
        const paint=()=>{if(!img.complete||!img.naturalWidth)return;const a=window.NativeCasinoArt?.[d[1]];if(!a)return;canvas.getContext('2d').drawImage(img,a.sx,a.sy,a.sw,a.sh,0,0,240,190);};
        if(!img){img=new Image();pictures.set(d[1],img);img.src=d[1]+'_card.png';}if(img.complete)paint();else img.addEventListener('load',paint,{once:true});
        node('p',box,d[3]==='unit'?'★'+d[4]+' · ATK '+d[5]+' / DEF '+d[6]:t('sealed.'+d[3]));
        node('p',box,t('sealed.effect.'+d[7]));if(item.mode)node('small',box,t('sealed.mode.'+item.mode));if(item.bonus)node('small',box,'ATK '+(item.bonus>0?'+':'')+item.bonus);return box;
    }
    async function act(match,revision,action){if(pending)return;pending=true;host.querySelectorAll('button,select,input').forEach(n=>n.disabled=true);
        try{await send({match,revision,action});}finally{pending=false;key='';}}
    function render(g,handler,enabled=true){send=handler;ready=enabled;if(!host){host=node('section',document.getElementById('terrarium'));host.id='native-sealed-table';host.style.cssText='position:relative;max-height:75vh;overflow:auto;padding:16px;background:#10232a;color:#fff;border:1px solid #bc9d5e;border-radius:12px;';}
        const c=g.casino;host.hidden=!c?.inside||!window.nativeMemory?.sealedAction;document.body.classList.toggle('native-sealed-active',!host.hidden&&!!c?.sealed?.at(-1)&&!c.sealed.at(-1).b.result);if(host.hidden){key='';return;}
        const list=c.sealed||[],m=list.at(-1),legacy=NativeCasino.library(c).match;
        const stamp=JSON.stringify([list.length,m?.log.length,legacy?.source,legacy?.finished,document.documentElement.lang,ready]);if(key===stamp)return;key=stamp;host.replaceChildren();
        node('h3',host,t('sealed.title'));node('p',host,t('sealed.intro'));if(noticeKey){const notice=node('p',host,t(noticeKey));notice.id='native-sealed-status';notice.setAttribute('role','status');}
        const match=m?.id||0,revision=m?.log.length||0,run=a=>act(match,revision,a);
        const help=node('details',host);node('summary',help,t('対戦ルール'));node('p',help,t('sealed.rules'));node('p',help,t('sealed.timings'));
        if(!m||m.b.result){if(!legacy||legacy.finished)button(host,t('sealed.start'),()=>run({kind:'start'}));else node('p',host,t('sealed.legacy'));
            if(m)node('p',host,t('sealed.result',t('sealed.result.'+m.b.result)));
        }
        if(m){const v=NativeSealed.view(m,'c');node('p',host,t('sealed.turn',v.turn,t(v.side==='c'?'この子のデッキ':'相手のデッキ')));
            for(const side of ['n','c']){const p=v[side],section=node('section',host);if(side==='n'){const portrait=node('span',section);portrait.className='native-dealer';portrait.setAttribute('role','img');portrait.setAttribute('aria-label',t('ディーラー'));}node('h4',section,t(side==='c'?'この子のデッキ':'相手のデッキ')+' · HP '+p.hp);node('p',section,t('sealed.count',p.deck,Array.isArray(p.hand)?p.hand.length:p.hand));
                const field=node('div',section);field.className='sealed-row';for(const item of [...p.field,...p.traps])describe(field,item);
                if(side==='c'){const hand=node('details',section);hand.open=true;node('summary',hand,t('sealed.hand'));const row=node('div',hand);row.className='sealed-row';for(const item of p.hand)describe(row,item);}
                if(p.grave.length){const grave=node('details',section);node('summary',grave,t('捨て札'));for(const item of p.grave)describe(grave,item);}
            }
            const publicHistory=node('details',host);node('summary',publicHistory,t('対戦記録'));for(const [i,event]of m.log.entries()){const a=event.a;
                // Decisions contain opaque instances only. Never join a saved
                // hidden action to its private definition for narration/history.
                node('p',publicHistory,t('sealed.record',i+1,t('sealed.move.'+a.kind),[a.id,a.target,...(a.release||[])].filter(Boolean).join(' → '),event.coin===null?(a.kind==='choose'?t(a.use?'sealed.used':'sealed.passed'):'—'):t(event.coin?'sealed.success':'sealed.failure')));}
            if(!v.result){const controls=node('section',host);controls.className='sealed-controls';
                if(v.wait)node('p',controls,t('sealed.wait',v.wait.action.id,v.wait.action.target));
                if((v.wait?v.wait.actor:v.side)==='n')button(controls,t('sealed.npc'),()=>run({kind:'ai'}));
                else {const moves=NativeSealed.legal(m),lookup=id=>[...v.c.hand,...v.c.field,...v.c.traps].find(i=>i.id===id),target=id=>[...v.n.field].find(i=>i.id===id),label=a=>{
                    if(a.kind==='end')return t('sealed.end');if(a.kind==='choose')return t(a.use?'sealed.activate':'sealed.decline',name(lookup(a.id)));
                    const own=lookup(a.id),card=own?name(own)+' ('+a.id+')':a.id;
                    if(a.kind==='attack')return t('sealed.attack',card,a.target==='n'?t('ディーラー'):name(target(a.target))+' ('+a.target+')');
                    if(a.kind==='summon')return t('sealed.summon',card,t('sealed.mode.'+a.mode),a.release.join(', ')||'—');
                    return t('sealed.action.'+a.kind,card,a.mode?t('sealed.mode.'+a.mode):'');};
                    if(v.wait){for(const a of moves)button(controls,label(a),()=>run(a));}
                    else {const select=node('select',controls);select.setAttribute('aria-label',t('sealed.action'));moves.forEach((a,i)=>{const o=node('option',select,label(a));o.value=String(i);});button(controls,t('sealed.execute'),()=>run(moves[Number(select.value)]));}
                }
                button(controls,t('sealed.stop'),()=>run({kind:'stop'}));
            }
        }
        const history=node('details',host);node('summary',history,t('sealed.history'));
        // Full slots, order, definitions, decisions and random outcomes are
        // available only after that match has ended. Active referee logs stay out.
        for(const old of list.filter(a=>a.b.result)){const row=node('details',history);node('summary',row,'#'+old.id+' · '+t('sealed.result.'+old.b.result));node('pre',row,JSON.stringify(old,null,2));}
    }
    window.NativeSealedUI={render,text:t,notice(value){noticeKey=value;key='';},reset(){key='';if(host)host.hidden=true;document.body.classList.remove('native-sealed-active');}};
})();
