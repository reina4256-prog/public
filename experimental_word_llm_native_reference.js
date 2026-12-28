(function(root,factory){const native=typeof module==='object'&&module.exports,api=factory(native?require('./experimental_word_llm_native_game'):root.NativeGame);if(native)module.exports=api;else root.NativeReference=api;})(typeof globalThis!=='undefined'?globalThis:this,function(game){
    'use strict';
    const casino=game.casino,practice=game.practice,copy=x=>structuredClone(x);
    // Read-only projections. Never expose rival source, shuffle order or hidden zones.
    function books(g){if(!g.casino)return [];const c=g.casino,s=casino.ruleLibrary(c),groups=s.groups.map(v=>copy(v));
        if(s.unknown.length)groups.push({id:'unknown',text:'',cards:copy(s.unknown),deck:[]});
        const m=c.sealed?.at(-1);if(m?.source)groups.unshift({id:'match-'+m.id,finished:!!m.b.result,text:m.source.rule[1],cards:copy(m.source.cards),deck:copy(m.source.deck)});
        return groups;}
    function counts(group){const byName=new Map();for(const a of group.cards){let row=byName.get(a[2]);if(!row){row={name:a[2],definitions:[],count:0};byName.set(a[2],row);}const count=group.deck.filter(id=>id===a[0]).length;row.definitions.push({card:copy(a),count});row.count+=count;}return [...byName.values()];}
    function chunks(text,size=280){const chars=Array.from(text||'');return Array.from({length:Math.max(1,Math.ceil(chars.length/size))},(_,i)=>chars.slice(i*size,(i+1)*size).join(''));}
    function occupied(g){const c=g.casino,l=c&&casino.library(c),m=c?.sealed?.at(-1);
        return !!(m&&(!m.b.result)||l?.match&&!l.match.finished||g.mode!=='idle'||practice.active(g)||g.walk?.encounter?.phase==='pending'||game.walk.searchActive(g)||g.home?.travel||g.home?.exit||practice.home.resting(g)||practice.furniture.busy(g)||c?.travel||c?.build&&c.now<c.build.readyAt||casino.pending(g)||practice.absence.pending(practice.absence.current(g)));}
    function help(original,{resultPending=true}={}){const g=copy(original),c=g.casino,m=c?.sealed?.at(-1),p=practice.current(g),rows=[];
        const add=(label,example)=>rows.push({label,example});
        add('インベントリ','持ち物を見せて');add('課題','課題を見せて');add('日記','日記');add('星座','星座');
        if(c&&books(g).length){add('対戦ルール','今のルールを見せて');add('この子のデッキ','デッキを見せて');add('ルール別のカードとデッキ','カード一覧を見せて');}
        let waiting=false;
        if(m&&(!m.b.result||resultPending)){
            // Result acknowledgment is renderer-owned; never offer another game here.
            waiting=true;add('対戦中','対戦画面の現在の選択を確認してください。');
        }else if(occupied(g)){waiting=true;add('操作はこの子への会話で頼んでください。',p?.phase==='decision'?'今の提案について相談したい':'現在の進行・選択を優先してください。');}
        if(!waiting){
            if(c?.inside){add('カジノ','カジノを出て');
                add('対戦ルール','新しいルールを作って');
                const s=casino.ruleLibrary(c);if(s.current&&c.album.length)add('ルール別のカードとデッキ','思い出からカードを作って');
                if(s.cards.length)add('この子のデッキ','デッキを組んで');
                for(const id of ['dealer',...casino.visitors(g)])if(sealedReady(c,id))rows.push({label:'対戦相手：{{0}}',person:casino.PEOPLE[id].name,example:'{{0}}さんと新しく対戦をはじめて'});
            }else if(g.home?.inside){add('マイホーム','家を出て');}
            else{
                const bag=practice.possessions(g,false),targets=practice.targets(g);
                for(const type of practice.types)if(g.hunger<.8&&g.fatigue<.8&&practice.storage.canAcquire(g,type)&&targets.some(v=>v.reachable&&v.types.includes(type)))add(({wood:'木材',stone:'石',flower:'花',water:'水'})[type],({wood:'木材を集めて',stone:'石を集めて',flower:'花を集めて',water:'水をくんで'})[type]);
                if(bag.compass)for(const id of practice.compass.contacts(g))if(casino.PEOPLE[id]&&!game.walk.travelling(g,id))rows.push({label:'通信コンパス',person:casino.PEOPLE[id].name,example:'{{0}}さんに連絡して'});
                if(g.home?.phase==='ready')add('マイホーム','家に入って');
            }
        }
        return {place:c?.inside?'カジノ':g.home?.inside?'マイホーム':'島',waiting,rows};
    }
    function sealedReady(c,id){return (typeof window==='undefined'?require('./experimental_word_llm_native_sealed'):window.NativeSealed).authored.readiness(c,id)?.ready===true;}
    // An explicit reading request cannot fall through into creation or duel intent.
    function intent(text,t=s=>s){const input=text.trim().replace(/[。.!！?？]+$/u,'').toLocaleLowerCase();
        const commands={help:['今あなたに頼める指示を教えて','今できることを教えて'],rules:['今のルールを見せて','ルールを見せて'],deck:['デッキを見せて'],cards:['カード一覧を見せて'],close:['カードブックを閉じて'],diary:['日記'],stars:['星座']};
        for(const [kind,values]of Object.entries(commands))if(values.some(s=>[s,t(s)].some(v=>v.toLocaleLowerCase()===input)))return kind;
        const jp=/^(?:(?:今|現在|保存済み)の)?(ルール(?:ブック)?|(?:自分の)?デッキ|カード一覧|カードブック)(?:を)?(?:見せて|みせて|見たい|開いて|表示して|確認したい)(?:ください)?$/u.exec(input);
        if(jp)return /ルール/u.test(jp[1])?'rules':/デッキ/u.test(jp[1])?'deck':'cards';
        return null;}
    function idlePolicy(){let elapsed=0,offered=false;return {tick(dt,ready){if(!ready){elapsed=0;return false;}if(offered)return false;elapsed+=Math.max(0,Math.min(dt,1));if(elapsed<90)return false;offered=true;return true;},touch(){elapsed=0;},get offered(){return offered;}};}
    function mount({t,onRead,onClose,onOfferReply}){
        const el=(tag,parent,text)=>{const n=document.createElement(tag);n.dataset.i18nSkip='';if(text!==undefined)n.textContent=text;parent.append(n);return n;};
        const button=(parent,text,fn)=>{const b=el('button',parent,text);b.type='button';b.onclick=fn;return b;};
        const panel=el('section',document.getElementById('terrarium'));panel.id='native-reference';panel.hidden=true;panel.setAttribute('role','region');panel.setAttribute('aria-label',t('カードブックと現在地の案内'));
        const offer=el('aside',document.body);offer.id='native-help-offer';offer.hidden=true;offer.setAttribute('role','status');
        let state,tab='rules',selected=null,page=0,zoom=null,previousFocus=null,savedSpeech=null;
        function close(){panel.hidden=true;zoom=null;document.body.classList.remove('native-reference-active');onClose();if(previousFocus?.isConnected&&previousFocus!==document.body&&previousFocus.getClientRects().length)previousFocus.focus({preventScroll:true});else document.getElementById('input')?.focus({preventScroll:true});}
        function offerAnchor(){for(const id of ['world-stage','conversation']){const r=document.getElementById(id).getBoundingClientRect(),left=Math.max(8,r.left+8),right=Math.min(innerWidth-8,r.right-8),top=Math.max(8,r.top+8),bottom=Math.min(innerHeight-8,r.bottom-8);if(right-left>=200&&bottom-top>=140)return {left,right,top,bottom};}return null;}
        function showOffer(s){const anchor=offerAnchor();if(!anchor){offer.hidden=true;return;}offer.replaceChildren();el('strong',offer,s.character.name);el('p',offer,t('今、{{0}}ができることをみせよっか？',s.character.self));button(offer,t('見せて'),()=>{offer.hidden=true;onOfferReply(true);});button(offer,t('今はいい'),()=>{offer.hidden=true;onOfferReply(false);});offer.style.width=Math.min(320,anchor.right-anchor.left)+'px';offer.style.maxHeight=(anchor.bottom-anchor.top)+'px';offer.hidden=false;offer.style.left=anchor.left+'px';offer.style.top=Math.max(anchor.top,anchor.bottom-offer.getBoundingClientRect().height)+'px';}
        function nav(parent,pages,paint){page=Math.max(0,Math.min(page,pages.length-1));const n=el('nav',parent);button(n,'‹',()=>{page--;paint();}).disabled=page===0;el('span',n,t('{{0}} / {{1}}',page+1,pages.length));button(n,'›',()=>{page++;paint();}).disabled=page===pages.length-1;return pages[page];}
        function paint(){panel.replaceChildren();const head=el('header',panel);el('strong',head,t(tab==='help'?'現在地で頼めること':'カードブック'));button(head,t('閉じる'),close);
            const tabs=el('nav',panel);for(const [key,label]of [['rules','対戦ルール'],['deck','この子のデッキ'],['cards','カード一覧'],['help','現在地で頼めること']]){const b=button(tabs,t(label),()=>{tab=key;page=0;zoom=null;paint();});b.setAttribute('aria-pressed',String(tab===key));}
            if(savedSpeech){const speech=el('aside',panel);speech.className='native-reference-speech';el('strong',speech,savedSpeech.speaker);el('p',speech,savedSpeech.text);}
            const body=el('div',panel);body.className='native-reference-page';
            if(tab==='help'){const h=help(state.game,{resultPending:!!window.NativeSealedUI?.visible(state.game)});el('p',body,t('現在地：{{0}}',t(h.place)));if(h.waiting)el('p',body,t('現在の進行・選択を優先してください。'));
                const rows=nav(panel,Array.from({length:Math.max(1,Math.ceil(h.rows.length/4))},(_,i)=>h.rows.slice(i*4,i*4+4)),paint);
                for(const row of rows){const n=el('article',body);el('strong',n,t(row.label,t(row.person||'')));const example=t(row.example,t(row.person||''));el('p',n,example);if(!h.waiting&&!['日記','星座'].includes(row.label))button(n,t('入力欄に入れる'),()=>{document.getElementById('input').value=example;document.getElementById('input').dispatchEvent(new Event('input'));document.getElementById('input').focus();});}return;}
            const groups=books(state.game);if(!groups.length){el('p',body,t('保存された内容はまだありません。'));return;}
            if(!groups.some(g=>g.id===selected))selected=groups.find(g=>g.id===casino.ruleLibrary(state.game.casino).current)?.id||groups[0].id;
            const select=el('select',head);select.setAttribute('aria-label',t('対戦ルール'));for(const group of groups){const o=el('option',select,group.id.startsWith('match-')?t(group.finished?'対戦終了':'対戦中')+' · '+group.id:t('ルール：{{0}}',group.id));o.value=group.id;}select.value=selected;select.onchange=()=>{selected=select.value;page=0;zoom=null;paint();};
            const group=groups.find(g=>g.id===selected);el('small',body,t('保存済みの内容です。編集や対戦操作は行いません。'));
            if(zoom){const text=[zoom.name,...zoom.definitions.map(v=>JSON.stringify(v.card)+' ×'+v.count)].join('\n');const skin=state.game.casino.album.find(m=>m.id===zoom.definitions[0].card[1])?.skin;if(skin)window.NativeCasinoUI.picture(body,skin);el('pre',body,nav(panel,chunks(text),paint));button(head,t('カード一覧'),()=>{zoom=null;page=0;paint();});return;}
            if(tab==='rules'){el('p',body,nav(panel,chunks(group.text),paint));return;}
            if(tab==='deck')el('p',body,t('デッキ：{{0}} 枚',group.deck.length));
            const rows=counts(group).filter(row=>tab!=='deck'||row.count>0),pages=Array.from({length:Math.max(1,Math.ceil(rows.length/3))},(_,i)=>rows.slice(i*3,i*3+3));
            if(tab==='deck'){const slots=el('details',body);el('summary',slots,t('全デッキ枠を順に見る'));el('p',slots,group.deck.map((id,i)=>(i+1)+': '+id).join(' · '));}
            for(const row of nav(panel,pages,paint)){const a=el('article',body);el('strong',a,row.name+(tab==='deck'?' ×'+row.count:''));for(const d of row.definitions){const b=button(a,'🔍 '+d.card[0]+' ×'+d.count,()=>{zoom={name:row.name,definitions:[d]};page=0;paint();});b.setAttribute('aria-label',t('カードを拡大：{{0}}',row.name));el('p',a,casino.cardDisplay(d.card).effect);}}
        }
        document.addEventListener('keydown',e=>{if(!panel.hidden&&e.key==='Escape'&&!e.isComposing&&!e.defaultPrevented&&!document.querySelector('dialog[open]')){e.preventDefault();close();}});
        return {open(kind,s,focusIds=[],speech=null){state=s;tab=kind;page=0;zoom=null;selected=null;savedSpeech=speech;previousFocus=document.activeElement;offer.hidden=true;panel.hidden=false;document.body.classList.add('native-reference-active');paint();if(kind==='cards'&&focusIds.length){const group=books(s.game).find(g=>g.id===selected),rows=counts(group),i=rows.findIndex(row=>row.definitions.some(v=>focusIds.includes(v.card[0])));page=Math.floor(Math.max(0,i)/3);paint();}panel.scrollTop=0;panel.querySelector('button')?.focus({preventScroll:true});onRead();},sync(s){state=s;if(!panel.hidden)paint();if(!offer.hidden)showOffer(s);},close,get canOffer(){return !!offerAnchor();},get opened(){return !panel.hidden;},get offered(){return !offer.hidden;},dismiss(){offer.hidden=true;},offer:showOffer};
    }
    return {books,counts,chunks,occupied,help,intent,idlePolicy,mount};
});
