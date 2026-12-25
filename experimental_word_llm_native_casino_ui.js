(function(){
    'use strict';
    const t=(key,...args)=>(window.GAME_I18N_CATALOGS?.[window.GameI18n.language]?.[key]||window.GameI18n.translate(key)).replace(/\{\{(\d+)\}\}/g,(_,n)=>String(args[Number(n)]??'')),pictures=new Map();let panel,key='',battle,battleKey='',last=null,room=false,selected=null,current=null,playback=null;
    function node(tag,parent,value,generated=false){const n=document.createElement(tag);if(value!==undefined)n.textContent=generated?value:t(value);if(generated)n.dataset.i18nSkip='';parent.append(n);return n;}
    function picture(parent,skin){const c=node('canvas',parent);c.width=240;c.height=190;c.setAttribute('aria-hidden','true');let p=pictures.get(skin);
        const paint=()=>{if(!p.complete||!p.naturalWidth)return;const a=window.NativeCasinoArt?.[skin],x=a?.sx||0,y=a?.sy||0,w=a?.sw||p.naturalWidth,h=a?.sh||p.naturalHeight;c.getContext('2d').drawImage(p,x,y,w,h,0,0,240,190);};
        if(!p){p=new Image();pictures.set(skin,p);p.src=skin+'_card.png';}if(p.complete)paint();else p.addEventListener('load',paint,{once:true});}
    function button(parent,label,click){const b=node('button',parent,label);b.type='button';b.onclick=click;return b;}
    const opponentName=()=>NativeCasino.PEOPLE[current?.l.match?.opponent||'dealer'].name;
    function rivalSummary(parent,r){node('p',parent,t('人物専用デッキ：{{0}} · 第{{1}}版',t(NativeCasino.PEOPLE[r.person].name),r.revision),true);node('p',parent,t('定義版：{{0}} · 更新方針：{{1}} · 間隔：{{2}} · 消費済み：{{3}}',r.version,r.policy.id,r.policy.threshold,r.cursor||'—'),true);node('p',parent,t('経験試合：{{0}} · 活動記録：{{1}}',r.basis.join(', ')||'—',r.activities.join(', ')||'—'),true);if(r.version===2)node('p',parent,r.source+' · '+r.strategy,true);}
    function savedDeck(parent,side,duel,g){const group=node('details',parent);node('summary',group,side==='c'?'この子のデッキ':'相手のデッキ');const d=duel[side];node('p',group,d.deck.join(', '),true);
        for(const a of d.cards.filter(a=>d.deck.includes(a[0]))){const item=node('article',group);picture(item,side==='n'?NativeCasino.rivalArt(duel.rival,a[0]):g.casino.album.find(m=>m.id===a[1]).skin);node('h4',item,a[0]+' · '+a[2]+' ×'+d.deck.filter(id=>id===a[0]).length,true);node('p',item,t('コスト：{{0}}',a[3]),true);node('p',item,NativeCasino.cardDisplay(a).effect,true);}}
    function opponentAvatar(parent){const avatar=node('span',parent),id=current?.l.match?.opponent||'dealer';avatar.className='native-dealer';avatar.setAttribute('role','img');avatar.setAttribute('aria-label',t(opponentName()));if(id!=='dealer'){avatar.style.backgroundImage='url("'+NativeCasino.PEOPLE[id].skin+'_battle_enemy.png")';avatar.style.backgroundPosition='center';avatar.style.backgroundSize='contain';avatar.style.backgroundRepeat='no-repeat';}return avatar;}
    function prepare(text){const input=document.getElementById('input');if(!input.value.trim())input.value=text;input.focus();input.scrollIntoView({block:'nearest'});}
    function switchView(){const sealed=current?.g.casino?.sealed?.at(-1),active=!!current?.g.casino?.inside&&!!current?.l.match&&(!sealed||!!sealed.b.result)&&!window.NativeSealedUI?.visible(current?.g);document.body.classList.toggle('native-table-active',active&&!room);if(battle)battle.hidden=!active||room;const back=document.getElementById('native-table-return');if(back){back.hidden=!active||!room;back.textContent=t('対戦画面に戻る');}}
    function inspect(item,canUse){if(playback)return;const a=current.l.cards.find(a=>a[0]===item.definition),groups=current.view?['c','n'].flatMap(s=>NativeCasino.tableStacks(current.view[s].field)):[],group=groups.find(g=>g.item.id===item.id||g.attachments.some(a=>a.item.id===item.id));
        const relation=(host,id)=>{const target=groups.flatMap(g=>[g.item,...g.attachments.map(a=>a.item)]).find(i=>i.id===id),name=current.l.cards.find(a=>a[0]===target?.definition)?.[2]||id;node('p',host,t('装着先：{{0}}',name+' ('+id+')'),true);};
        detail(host=>{const link=group?.attachments.find(a=>a.item.id===item.id);if(link)relation(host,link.parent);card(host,item,false,true);
            if(group?.item.id===item.id&&group.attachments.length){node('h4',host,t('装着カード：{{0}} 枚',group.attachments.length),true);for(const attachment of group.attachments){relation(host,attachment.parent);card(host,attachment.item,false,true);}}
            if(canUse&&!current.l.match.finished)button(host,'このカードを使う指示を書く',()=>{host.close('use');prepare(t('このカードを使って：{{0}}',item.id+(a?' ('+a[0]+')':'')));});});}
    function category(parent,a){const d=NativeCasino.cardDisplay(a),label=({unit:'ユニット',support:'サポート',ongoing:'継続効果',unknown:'種類未確定'})[d.kind],hint=({unit:'場に残るユニットです。',support:'効果の処理後は場に残らないカードです。',ongoing:'場に残って効果を発揮するカードです。',unknown:'元の定義だけでは種類を確定できません。効果文と対戦ルールを確認してください。'})[d.kind];parent.dataset.cardKind=d.kind;const badge=node('span',parent,label);badge.className='native-card-kind';badge.title=t(hint);return {...d,hint};}
    function detail(fill){if(playback)return;const previous=document.activeElement,host=node('dialog',document.body);host.id='native-table-inspector';host.setAttribute('aria-label',t('カードの拡大表示'));fill(host);button(host,'閉じる',()=>host.close());host.addEventListener('close',()=>{host.remove();if(host.returnValue!=='use'&&previous?.isConnected)previous.focus({preventScroll:true});});host.addEventListener('click',e=>{if(e.target===host){const r=host.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)host.close();}});host.showModal();host.tabIndex=-1;host.focus({preventScroll:true});host.scrollTop=0;}
    function card(parent,item,canUse,large=false){const a=current.l.cards.find(a=>a[0]===item.definition),b=node('article',parent);b.className='native-card'+(large?' native-card-large':'');b.dataset.i18nSkip='';b.dataset.instance=item.id;b.setAttribute('aria-label',a?a[2]+' · '+item.id:t('トークン')+' · '+item.id);if(!large){b.onclick=e=>{if(!e.target.closest('button'))inspect(item,canUse);};}
        node('strong',b,a?a[2]:'トークン',!!a);if(a){const m=current.g.casino.album.find(m=>m.id===a[1]);picture(b,NativeCasino.rivalArt(current.l.rival,a[0])||m?.skin);if(/^r[1-9]\d*$/.test(a[0]))node('small',b,t('人物専用カード：{{0}}',t(opponentName())),true);const cost=node('span',b,a[3],true);cost.className='native-card-cost';cost.setAttribute('aria-label',t('コスト：{{0}}',a[3]));cost.title=t('コスト：{{0}}',a[3]);}else node('span',b,'✦',true);
        const display=category(b,a),stats=node('div',b);stats.className='native-card-stats';node('small',stats,item.id,true);if(item.hp!==null){const hp=node('span',stats,t('HP：{{0}}',item.hp),true);hp.className='native-card-hp';}if(item.atk!==null){const atk=node('span',stats,t('攻撃力：{{0}}',item.atk),true);atk.className='native-card-atk';}if(a){const effect=node('p',b,display.effect,true);effect.className='native-card-effect';}if(large)node('p',b,display.hint);if(item.note)node('small',b,item.note,true);if(!large){const zoom=button(b,'',()=>inspect(item,canUse));zoom.className='native-card-zoom';zoom.textContent='🔍';zoom.setAttribute('aria-label',t('カードを拡大：{{0}}',a?a[2]:item.id));}return b;}
    const pages=new Map();
    function row(parent,items,canUse,key,field=false){const wrap=node('div',parent);wrap.className='native-card-row';const nav=node('nav',wrap),list=node('div',wrap);list.className=field?'native-field':'native-hand';if(field)list.dataset.side=key;let page=pages.get(key)||0;
        const groups=field?NativeCasino.tableStacks(items):items.map(item=>({item,attachments:[]}));
        const capacity=()=>field?Math.max(1,Math.floor((wrap.clientWidth-4)/(innerWidth<=760?(groups.some(g=>g.attachments.length)?152:112):148))):Math.max(1,Math.floor((wrap.clientWidth-(innerWidth<=760?112:160)-8)/(innerWidth<=760?58:76))+1);
        function paint(){const size=capacity(),count=Math.max(1,Math.ceil(groups.length/size));page=Math.min(page,count-1);pages.set(key,page);nav.replaceChildren();nav.className='native-row-pages';const back=button(nav,'前のページ',()=>{page--;paint();});back.disabled=!page;node('span',nav,t(field&&groups.some(g=>g.attachments.length)?'{{0}}〜{{1}} / {{2}} 組':'{{0}}〜{{1}} / {{2}} 枚',groups.length?page*size+1:0,Math.min(groups.length,(page+1)*size),groups.length),true);const next=button(nav,'次のページ',()=>{page++;paint();});next.disabled=page>=count-1;list.replaceChildren();list.style.gridTemplateColumns='repeat('+size+',minmax(0,1fr))';const visible=groups.slice(page*size,(page+1)*size);for(const [index,group]of visible.entries()){let holder=list;
                if(group.attachments.length){holder=node('div',list);holder.className='native-card-stack';holder.dataset.host=group.item.id;const rail=node('div',holder);rail.className='native-attachment-rail';const count=button(rail,'',()=>inspect(group.item,canUse));count.textContent=t('装着カード：{{0}} 枚',group.attachments.length);count.className='native-attachment-count';
                    for(const attachment of group.attachments.slice(0,innerWidth<=760?1:2)){const preview=card(rail,attachment.item,canUse);preview.classList.add('native-attached-card');preview.dataset.attachedTo=attachment.parent;}}
                const c=card(holder,group.item,canUse);c.style.setProperty('--hand-index',index);c.style.setProperty('--hand-lean',(index-(visible.length-1)/2)*2+'deg');}if(!items.length)node('p',list,field?'場にカードはありません。':'手札はありません。');}
        paint();let width=wrap.clientWidth;row.reveal.set(key,id=>{const at=groups.findIndex(g=>g.item.id===id||g.attachments.some(a=>a.item.id===id));if(at>=0){page=Math.floor(at/capacity());paint();const group=groups[at],attachment=group.attachments.find(a=>a.item.id===id);if(attachment&&!list.querySelector('[data-instance="'+id+'"]')){const rail=list.querySelector('[data-host="'+group.item.id+'"] .native-attachment-rail');rail.querySelector('.native-attached-card:last-child')?.remove();const preview=card(rail,attachment.item,canUse);preview.classList.add('native-attached-card');preview.dataset.attachedTo=attachment.parent;}}});const observer=new ResizeObserver(()=>{if(width!==wrap.clientWidth){width=wrap.clientWidth;paint();}});observer.observe(wrap);row.observers.push(observer);}
    row.observers=[];
    row.reveal=new Map();
    function clearRows(){for(const observer of row.observers)observer.disconnect();row.observers=[];row.reveal.clear();}
    function effects(events){if(window.matchMedia('(prefers-reduced-motion: reduce)').matches)return;for(const event of events){for(const reveal of row.reveal.values())reveal(event.target);let target=event.target==='c'||event.target==='n'?battle.querySelector('[data-player="'+event.target+'"]'):Array.from(battle.querySelectorAll('[data-instance]')).find(n=>n.dataset.instance===event.target);
        if(event.kind==='destroy'){const row=battle.querySelector('.native-field[data-side="'+event.card.side+'"]');if(!target||!row.contains(target))target=card(row,event.card,false);target.classList.add('native-destroy');target.dataset.fx='destroy';target.scrollIntoView({block:'nearest'});setTimeout(()=>target.remove(),1250);continue;}if(!target)continue;
        if(['hp','score','resource'].includes(event.kind)){const value=(event.amount>0?'+':'')+event.amount,pop=node('b',target,event.kind==='hp'?value:t(event.kind==='score'?'勝利点：{{0}}':'資源：{{0}}',value),true);pop.className='native-damage';pop.dataset.fx=event.kind==='hp'?(event.amount<0?'damage':'heal'):event.kind;if(event.kind!=='hp')pop.classList.add('native-'+event.kind);else if(event.amount<0){const slash=node('i',target,'',true);slash.className='native-slash';setTimeout(()=>slash.remove(),500);target.classList.add('native-hit');}else pop.classList.add('native-heal');setTimeout(()=>{pop.remove();target.classList.remove('native-hit');},1250);}
        else{target.classList.add('native-arrive');target.dataset.fx=event.kind;setTimeout(()=>{target.classList.remove('native-arrive');delete target.dataset.fx;},1250);}}}
    function renderBattle(g,l){if(!battle){battle=node('section',document.getElementById('terrarium'));battle.id='native-table';battle.setAttribute('aria-label',t('カード対戦の盤面'));document.getElementById('terrarium').prepend(battle);const back=button(document.getElementById('terrarium'),'対戦画面に戻る',()=>{room=false;switchView();});back.id='native-table-return';back.hidden=true;}
        if(!g.casino?.inside||!l.match){finish();clearRows();document.getElementById('native-table-inspector')?.close();current={g,l};last=null;room=false;battleKey='';switchView();return;}
        const identity=l.match.source+':'+g.casino.commands.find(e=>e.turn===l.match.source)?.at,next=JSON.stringify([identity,l.match,document.documentElement.lang]);if(next===battleKey){switchView();return;}const entering=!last||last.identity!==identity,advanced=!entering&&l.match.step>last.step;
        const command=g.casino.commands.at(-1),started=entering&&!!current&&command?.request.kind==='start'&&command.turn!==current.g.casino?.commands.at(-1)?.turn;
        if(entering||advanced)room=false;if(entering)selected=null;battleKey=next;
        finish();current={g,l};const view=NativeCasino.table(l.match.board,l.cards,l.deck),plan=advanced&&view?NativeCasino.tableSequence(last.view,l.match.board,l.cards,l.deck):null,animations=advanced&&view?NativeCasino.tableChanges(last.view,view):[];
        const reduced=window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        if(view&&(started||advanced&&(!reduced&&(plan?.frames.length||animations.length)||plan?.say||l.match.finished||view.turn!==last.view?.turn))){playback={plan,animations,reduced,started,result:advanced&&l.match.finished,final:view,initial:last?.view,turn:g.casino.commands.at(-1).turn,controller:new AbortController(),done:null};drawBattle(!reduced&&plan?.frames.length?last.view:view);}
        else drawBattle(view);
        last={identity,view,step:l.match.step};switchView();if(entering||advanced)battle.scrollIntoView({block:'start'});
    }
    function drawBattle(view){const {l}=current;current.view=view;document.getElementById('native-table-inspector')?.close();clearRows();battle.replaceChildren();
        document.body.classList.toggle('native-table-presenting',!!playback);
        const phase=NativeCasino.placementPhase(view,l.rules,l.match.step);
        const head=node('header',battle);node('h3',head,playback?'一手ずつ表示中':l.match.finished?'対戦終了':phase==='placement'?'配置フェーズ':phase==='turn'?'通常ターン':'対戦中');button(head,'室内に戻る',()=>{finish();room=true;switchView();});
        if(l.rival)rivalSummary(head,l.rival);
        if(view)node('span',head,t('ターン {{0}} · {{1}}',view.turn,t(view.active==='companion'?'この子の手番':'相手の手番')),true);
        if(playback)button(head,'演出を終えて盤面を見る',()=>finish());
        if(l.match.finished&&!playback){const result=node('section',battle);result.className='native-match-result';result.setAttribute('role','status');
            node('strong',result,({companion:'この子の勝ち',npc:'相手の勝ち',draw:'引き分け',stopped:'対戦を中止しました。'})[l.match.winner]||'対戦終了');
            node('p',result,'対戦は終了しました。結果を確認したら「室内に戻る」で戻れます。');button(result,'室内に戻る',()=>{room=true;switchView();});}
        if(!view){node('p',battle,'保存された文章の盤面です。カードの盤面を見せて、と頼むと今の状態を表示用に整えます。');button(battle,'盤面表示の指示を書く',()=>prepare(t('カードの盤面を見せて')));const raw=node('details',battle);node('summary',raw,'保存された盤面');node('pre',raw,l.match.board,true);}
        else{
            const opponent=node('section',battle);opponent.className='native-opponent-hud';const surface=node('div',battle);surface.className='native-table-surface';const dock=node('div',battle);dock.className='native-table-dock';const companion=node('section',dock);companion.className='native-companion-hud';
            for(const side of ['n','c']){const p=view[side],area=node('section',surface);area.className='native-side '+(side==='n'?'native-opponent':'native-companion');const profile=side==='n'?opponent:companion,hud=node('div',profile);hud.className='native-player';hud.dataset.player=side;
                if(side==='n')opponentAvatar(hud);node('strong',hud,side==='n'?opponentName():'この子');
                for(const [stat,label]of [['hp','HP：{{0}}'],['vp','勝利点：{{0}}'],['res','資源：{{0}}']])if(p[stat]!==undefined){const value=node('span',hud,t(label,p[stat]),true);value.dataset.stat=stat;}
                for(const [name,value]of Object.entries(p.extra))node('span',hud,name+': '+value,true);
                const counts=node('div',profile);counts.className='native-piles';for(const [zone,label]of [['deck','山札：{{0}} 枚'],['hand','手札：{{0}} 枚'],['discard','捨て札：{{0}} 枚'],['out','除外：{{0}} 枚']]){const value=t(label,p[zone].length);if(['discard','out'].includes(zone)&&p[zone].length){const b=button(counts,'',()=>detail(host=>{node('h4',host,zone==='discard'?'捨て札':'除外');for(const item of p[zone])card(host,item,false,true);}));b.textContent=value;}else node('span',counts,value,true);}
                if(side==='n'){const hidden=node('div',profile);hidden.className='native-hidden-hand';hidden.setAttribute('aria-label',t('相手の手札は非公開です。'));for(let i=0;i<Math.min(p.hand.length,8);i++){const back=node('span',hidden);back.className='native-card-back';back.setAttribute('aria-hidden','true');}}
                node('h4',area,side==='n'?'相手の場':'この子の場');row(area,p.field,side==='c',side,true);}
            const own=node('section',dock);own.className='native-own-hand';node('h4',own,'この子の手札');row(own,view.c.hand,true,'hand');
            if(view.pending.length)button(head,'未解決の効果',()=>detail(host=>{for(const pending of view.pending)node('p',host,pending,true);}));
            const controls=node('div',dock);controls.className='native-table-controls';if(!l.match.finished){button(controls,phase==='placement'?'配置完了の指示を書く':'ターン終了の指示を書く',()=>prepare(t(phase==='placement'?'配置を終えて':'カードのターンを終えて')));button(controls,'この子に任せる指示を書く',()=>prepare(t('カードを使って進めて')));}}
        button(head,'対戦ルール',()=>detail(host=>node('p',host,l.rules||'',true)));
        // Keep the saved line readable with voice off, failed synthesis or reduced motion.
        // Loading this text does not schedule speech or replay an action.
        const say=view&&JSON.parse(l.match.board).say;if(say&&!playback){const line=node('p',battle,say,true);line.className='native-dealer-line';}
    }
    function finish(){const p=playback;if(!p)return;p.controller.abort();playback=null;if(p.voice)window.NativeVoiceUI.stop();if(current?.l.match)drawBattle(p.final);}
    const locate=(view,id)=>['c','n'].includes(id)?null:['c','n'].flatMap(s=>['hand','deck','field','discard','out'].flatMap(z=>view[s][z])).find(i=>i.id===id);
    function cutin(event,view){const stage=node('div',battle);stage.className='native-cutin';stage.dataset.fx=event.kind==='play'?'play':event.kind==='draw'?'draw':'target';
        const bounds=battle.getBoundingClientRect();stage.style.left=Math.max(0,bounds.left)+'px';stage.style.width=Math.min(innerWidth,bounds.width)+'px';
        const caption=node('p',stage);caption.className='native-fx-caption';caption.setAttribute('role','status');
        const label=id=>{if(['c','n'].includes(id))return t(id==='n'?opponentName():'この子');const side=['c','n'].find(s=>['hand','deck','field','discard','out'].some(z=>view[s][z].some(i=>i.id===id))),name=current.l.cards.find(a=>a[0]===locate(view,id)?.definition)?.[2]||id;return t(side==='n'?opponentName():'この子')+' / '+name+' ('+id+')';};
        const show=id=>{const item=locate(view,id);if(item){const b=card(stage,item,false);b.disabled=true;b.dataset.reveal=id;delete b.dataset.instance;return b;}const face=node('div',stage,label(id),true);face.className='native-fx-face';if(id==='n')opponentAvatar(face);return face;};
        if(event.kind==='draw'){caption.textContent=t('カードを1枚引く');if(event.hidden){const back=node('div',stage);back.className='native-card-back native-draw-back';}else show(event.target);}
        else if(event.kind==='play'){caption.textContent=t('カードを出す：{{0}}',label(event.target));show(event.target);}
        else{caption.textContent=t('対象：{{0}} → {{1}}',label(event.source),label(event.target));show(event.source);const arrow=node('span',stage,'➜',true);arrow.className='native-target-arrow';const target=show(event.target);target.classList.add('native-targeted');}
        return stage;
    }
    function wait(p,ms){return new Promise(resolve=>{if(p.controller.signal.aborted)return resolve();const end=()=>{clearTimeout(timer);p.controller.signal.removeEventListener('abort',end);resolve();},timer=setTimeout(end,ms);p.controller.signal.addEventListener('abort',end,{once:true});});}
    async function banner(p,text,kind){if(p.controller.signal.aborted||p.reduced)return;const overlay=node('div',document.body,text,true);overlay.className='native-text-cutin';overlay.dataset.banner=kind;overlay.setAttribute('role','status');overlay.setAttribute('lang',kind==='start'&&current?.l.match?.opponent&&current.l.match.opponent!=='dealer'?document.documentElement.lang:'en');overlay.dataset.i18nSkip='';
        await wait(p,1550);overlay.remove();}
    const turnText=view=>t('TURN {{0}}',view.turn)+'\n'+t(view.active==='companion'?'YOUR TURN':'ENEMY TURN');
    async function present(turn,allowVoice){const p=playback;if(!p||p.turn!==turn)return false;if(p.done)return p.done;
        p.done=(async()=>{let voiced=false;try{
            const frames=p.plan?.frames||[];
            const speeches=p.plan?NativeCasino.tableSpeech(p.plan,current.l.cards,t):[];
            if(p.started)await banner(p,t('BATTLE START !!')+'\n'+(current.l.match.opponent&&current.l.match.opponent!=='dealer'?t('対戦相手：{{0}}',t(opponentName())):t('VS DEALER')),'start');
            if((p.started||p.result)&&!frames.length&&!p.controller.signal.aborted&&allowVoice()){p.voice=true;await window.NativeVoiceUI.reply(turn,true);p.voice=false;}
            if(p.started)await banner(p,turnText(p.final),'turn');
            if(!frames.length){for(const event of p.animations){if(p.controller.signal.aborted)break;effects([event]);await wait(p,1400);}}
            for(const [index,frame]of frames.entries()){if(p.controller.signal.aborted)break;const e=frame.event;drawBattle(frame.before);
                if(e.kind==='turn'){await banner(p,turnText(frame.after),'turn');drawBattle(frame.after);continue;}
                const speech=speeches[index],line=node('p',battle,t(speech.side==='n'?opponentName():'この子')+' · '+speech.text,true);line.className='native-dealer-line native-action-line';line.dataset.speaker=speech.side;line.dataset.speechIndex=index;line.setAttribute('role','status');
                let spoken=false;if(allowVoice()){p.voice=true;spoken=await window.NativeVoiceUI.casino(turn,index);p.voice=false;}if(p.controller.signal.aborted)break;if(!spoken)await wait(p,900);if(p.controller.signal.aborted)break;
                voiced=true;if(p.reduced){drawBattle(frame.after);continue;}
                let overlay;
                if(['play','draw'].includes(e.kind)){overlay=cutin(e,frame.after);await wait(p,e.kind==='play'?1700:1200);if(p.controller.signal.aborted)break;overlay.remove();drawBattle(frame.after);effects([{...e,kind:e.kind==='play'?'summon':'draw'}]);await wait(p,550);}
                else if(e.source){overlay=cutin(e,frame.before);await wait(p,850);if(p.controller.signal.aborted)break;
                    if(e.kind==='hp'){const target=overlay.querySelector('.native-targeted'),pop=node('b',target,(e.amount>0?'+':'')+e.amount,true);pop.className='native-damage'+(e.amount>0?' native-heal':'');pop.dataset.fx=e.amount<0?'damage':'heal';if(e.amount<0){target.classList.add('native-hit');const slash=node('i',target);slash.className='native-slash';}}
                    await wait(p,1250);if(p.controller.signal.aborted)break;overlay.remove();drawBattle(frame.after);}
                else if(e.kind==='destroy'){effects([e]);await wait(p,1250);if(p.controller.signal.aborted)break;drawBattle(frame.after);}
                else{drawBattle(frame.after);effects([e]);await wait(p,1400);}
            }
            if(!p.started&&!frames.some(f=>f.event.kind==='turn')&&p.initial?.turn!==p.final.turn&&!p.result)await banner(p,turnText(p.final),'turn');
            if(p.result){drawBattle(p.final);await banner(p,t(({companion:'YOU WIN!!',npc:'YOU LOSE...',draw:'DRAW',stopped:'MATCH ENDED'})[current.l.match.winner]||'MATCH ENDED'),'result');}
        }finally{if(playback===p){playback=null;drawBattle(p.final);}}
            // Even an interrupted presentation consumes this boundary: never speak a stale recap.
            return p.started||p.result||frames.length>0||voiced||p.controller.signal.aborted;
        })();return p.done;
    }
    function reset(){finish();clearRows();document.getElementById('native-table-inspector')?.close();pages.clear();last=null;current=null;battleKey='';room=false;selected=null;document.body.classList.remove('native-table-active');}
    function render(g){if(!panel){panel=document.createElement('details');panel.id='casino-panel';document.getElementById('terrarium').append(panel);}const c=g.casino;renderBattle(g,c?NativeCasino.battleLibrary(c):{match:null});
        panel.hidden=!c;if(!c)return;const next=JSON.stringify([NativeCasino.visitors(g),c.inside,!!c.travel,c.travel?.paused,c.kit?.id,c.site?.id,c.build?Math.max(0,Math.ceil((c.build.readyAt-c.now)/1000)):null,c.album,c.commands.length,document.documentElement.lang]);if(next===key)return;key=next;const l=NativeCasino.library(c),opened=panel.open,albumOpened=!!panel.querySelector('.casino-album')?.open;panel.replaceChildren();node('summary',panel,'思い出とカード遊び');panel.open=!l.match&&(c.inside||opened);
        if(c.inside)node('p',panel,t('滞在中：{{0}}',['dealer',...NativeCasino.visitors(g)].map(id=>t(NativeCasino.PEOPLE[id].name)).join(' · ')),true);
        const history=NativeCasino.matches(c);if(history.length){const list=node('details',panel);list.className='native-match-history';node('summary',list,'対戦記録');for(const m of history){const row=node('details',list);node('summary',row,t('対戦相手：{{0}}',t(NativeCasino.PEOPLE[m.opponent].name))+' · '+t(({companion:'この子の勝ち',npc:'相手の勝ち',draw:'引き分け',stopped:'対戦を中止しました。'})[m.winner]||'対戦中'),true);node('p',row,t('ルール：{{0}}',m.rules||''),true);node('p',row,m.deck.map(id=>m.cards.find(a=>a[0]===id)?.[2]||id).join(' · '),true);if(m.duel){rivalSummary(row,m.duel.rival);savedDeck(row,'c',m.duel,g);savedDeck(row,'n',m.duel,g);}}}
        if(c.travel)node('p',panel,c.travel.paused?'一時停止':'歩いている');
        if(c.kit&&!c.build)node('p',panel,'カジノ建築資材一式');
        if(c.site&&!c.build)node('p',panel,'場所を確認しました。建築は別の明示依頼で頼んでください。');
        if(c.build)node('p',panel,c.now>=c.build.readyAt?'完成しました。':'建築中です。');
        if(c.build&&c.now<c.build.readyAt)node('p',panel,t('完成まで：約 {{0}} 秒',Math.ceil((c.build.readyAt-c.now)/1000)),true);
        node('p',panel,'操作はこの子への会話で頼んでください。');
        const album=node('details',panel);album.className='casino-album';album.open=albumOpened;node('summary',album,'思い出アルバム');
        if(!c.album.length)node('p',album,'まだ思い出はありません。');
        for(const m of c.album){const item=node('article',album);picture(item,m.skin);node('p',item,m.id+' · '+m.name,true);
            node('p',item,({material:'カジノ建築資材一式',construction:'カジノ',encounter:'出会い',eat:'食事',rest:'休息'})[m.kind]);
            if(m.snapshot.lines)for(const line of m.snapshot.lines)node('p',item,line.text,true);}
        if(!c.inside)return;
        const scope=NativeCasino.ruleLibrary(c);
        node('h3',panel,'TCGテーブル');node('p',panel,t('選択中のルール：{{0}}',scope.current||t('所属ルール不明')),true);node('p',panel,t('デッキ：{{0}} 枚',l.match&&!l.match.finished?l.deck.length:scope.deck.length),true);
        if(!l.match||l.match.finished)for(const id of NativeCasino.visitors(g)){
            const seed=NativeCasino.blueprint(c,id,scope.current);node('p',panel,t('人物専用デッキの準備：{{0}}',t(NativeCasino.PEOPLE[id].name)),true);
            if(seed)node('p',panel,seed.turn+' · '+seed.request.text,true);
            button(panel,'専用デッキを準備する',()=>prepare(t('{{0}}の人物専用デッキを準備して',t(NativeCasino.PEOPLE[id].name))));}
        const parts=node('details',panel);node('summary',parts,'組み合わせられるルール部品');for(const label of ['ターン開始のドロー','資源と支払い','場に残るユニット','ダメージと退場','条件付きの誘発','応答を積む処理','重ねて強化する','勝利点と勝利条件'])node('p',parts,label);
        if(l.rules){node('h4',panel,'対戦ルール');node('p',panel,l.rules,true);}
        if(l.match){node('h4',panel,l.match.finished?'対戦終了':'対戦中');button(panel,'対戦画面に戻る',()=>{room=false;switchView();battle.scrollIntoView({block:'start'});});}
        node('h4',panel,'ルール別のカードとデッキ');
        for(const group of [...scope.groups,...(scope.unknown.length?[{id:null,text:null,cards:scope.unknown,deck:[]}]:[])]){
            const section=node('details',panel);section.className='casino-rule-group';section.dataset.rule=group.id||'';section.open=group.id===scope.current;
            node('summary',section,group.id?t('ルール：{{0}}',group.id):t('所属ルール不明'),true);if(group.text)node('p',section,group.text,true);node('p',section,t('デッキ：{{0}} 枚',group.deck.length),true);
            if(group.deck.length)node('p',section,group.deck.join(', '),true);
            const list=node('div',section);list.className='casino-cards';
            for(const a of group.cards){const item=node('article',list),m=c.album.find(m=>m.id===a[1]);picture(item,m.skin);node('h4',item,a[0]+' · '+a[2],true);const display=category(item,a);node('p',item,t('コスト：{{0}}',a[3]),true);node('p',item,display.effect,true);node('p',item,t('元の思い出：{{0}}',a[1]),true);}
        }
    }
    function draw(ctx,w,h,g){window.NativeCasinoInterior.draw(ctx,w,h,g);}
    window.NativeCasinoUI={showRoom(){finish();room=true;switchView();window.NativeMusic?.sync('play',current?.g,this.music);},render,draw,reset,present,finish,get pending(){return !!playback;},get music(){const m=current?.g.casino?.sealed?.at(-1);if(m&&window.NativeSealedUI?.visible(current.g)){const v=window.NativeSealedUI.projection(m);return {visible:true,finished:!!v.result&&!window.NativeSealedUI.pending,view:v,winner:({c:'companion',n:'npc'})[v.result]};}return {visible:!!current?.l.match&&!room,view:current?.view,finished:!!current?.l.match?.finished&&!playback,winner:current?.l.match?.winner,buildingDeck:!!panel?.open&&!current?.l.match};}};
})();
