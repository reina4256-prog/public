(function(root,factory){if(typeof module==='object'&&module.exports)module.exports=factory;else root.NativeAuthoredFactory=factory;})(typeof globalThis!=='undefined'?globalThis:this,function(legacy){
    'use strict';
    const copy=v=>structuredClone(v),same=(a,b)=>JSON.stringify(a)===JSON.stringify(b),ok=v=>{if(!v)throw Error('authored_action');};
    const normalize=s=>String(s).normalize('NFKC').replace(/\s+/gu,''),other=s=>s==='c'?'n':'c',side=id=>id[0];
    // A versioned adapter for the rule actually authored by the player. This is
    // deliberately not a claim that arbitrary prose can be executed privately.
    const RULES='双方HP8000、0以下で敗北。各20枚以上、開始前に双方別々にシャッフルし上から5枚引く。以後、効果以外で順序を変えない。各自ターン開始に1枚引き、引けなければ敗北。通常召喚は毎自ターン1体、表側攻撃・表側守備・裏側守備を選ぶ。攻守の基本範囲0～4000。各体の表示変更は毎自ターン攻撃前に1回。伏せたターンは反転不可、通常操作で裏には戻せない。攻撃表示のみ各自ターン1回攻撃、先攻初回は不可。攻撃同士は低い方を破壊し差をその持ち主へ与え、同値は両方破壊。守備へは攻撃が守備を超えた時だけ守備側を破壊しHP損失なし。相手モンスター不在なら攻撃力分の直接攻撃。破壊は捨札へ。伏せ内容は所有者のみ確認。罠は裏で設置し翌ターン以降に条件成立時、所有者が発動か見送りを選ぶ。罠は古い順に確認し一行動一枚、応酬なし。選択完了前に元行動を解決しない。攻撃無効なら伏せは公開せず、続行なら守備側を公開し反転効果、戦闘、破壊時効果の順に処理。自発反転も反転効果を処理。マナ・進化・勝利点なし。';
    // Optional saved-rule clause, never appended to a player's source.
    const STAR_RULE='★1はリリース不要、★2〜6は自分の場のモンスターの★合計が召喚対象以上になるようリリース。';
    const starRule=r=>typeof r==='string'&&normalize(r)===normalize(RULES+STAR_RULE);
    const TEMPLATES=[
        ['flip-heal','裏側から表側になった時、自分のHPを500回復する。同じ個体では1ターンに1回。戦闘で公開された場合、回復後に戦闘を処理する。'],
        ['entry-draw','表側で通常召喚に成功した時、山札から1枚引くか選べる。同じ個体では1ターンに1回。裏側で出した時や反転時には発動しない。'],
        ['death-damage','戦闘または効果で破壊され捨札へ置かれた時、相手に500ダメージ。同じ破壊につき1回。リリースや手札へ戻された場合は発動しない。'],
        ['barrier','罠。相手の攻撃宣言時、自分のHPが500を超えていれば発動できる。HPを500支払い、その攻撃を無効にする。発動後は捨札へ。攻撃回数は使用済みのまま。'],
        ['pit','罠。攻撃力2000以上の相手モンスターの攻撃宣言時、自分のHPが1000を超えていれば発動できる。HPを1000支払い、その攻撃モンスターを破壊して攻撃を終了する。発動後は捨札へ。']
    ];
    const PROGRAMS={none:{timing:'none'},'flip-heal':{timing:'hidden-to-faceup-before-battle',target:'self-player',heal:500,limit:'instance-turn'},'entry-draw':{timing:'faceup-normal-summon',target:'self-player',draw:1,optional:true,limit:'instance-turn',empty:'lose'},'death-damage':{timing:'destroyed-to-grave',target:'enemy-player',damage:500,limit:'once-per-destruction',release:false},barrier:{timing:'enemy-attack-after-set-turn',cost:500,require:'hp>500',target:'attack',success:'negate',limit:'consume'},pit:{timing:'enemy-attack-after-set-turn',cost:1000,require:'hp>1000,attacker-atk>=2000',target:'attacker',success:'destroy',limit:'consume'}};
    // V3 is a separate contract: never change the meaning of saved V2 decks.
    const RIVAL_PROGRAMS={
        aid:{timing:'own-turn-faceup-before-attack',cost:'forfeit-own-attack',target:'other-faceup-beetles',atk:400,limit:'instance-turn',expires:'turn-end'},
        scout:{timing:'own-turn-faceup',cost:500,require:'hp>500',target:'self-player',draw:1,limit:'instance-turn',empty:'lose'},
        assembly:{timing:'own-turn-faceup',cost:500,require:'hp>500,other-faceup-machine',target:'self',atk:600,limit:'instance-turn',expires:'turn-end'},
        repair:{timing:'own-turn-faceup-before-attack',cost:'forfeit-own-attack',target:'self-player',heal:500,cap:8000,limit:'instance-turn'}
    };
    const RIVAL_TEXT={
        aid:'自分のターンに表側で攻撃前に1回、この個体の攻撃を放棄し、他の表側の味方カブトムシ全ての攻撃力をターン終了まで400上げる。',
        scout:'自分のターンに表側で1回、自分のHPが500を超えていればHP500を払い山札から1枚引く。引けなければ敗北。',
        assembly:'自分のターンに表側で1回、他の表側の味方ぜんまいがいて自分のHPが500を超えていればHP500を払い、この個体の攻撃力をターン終了まで600上げる。',
        repair:'自分のターンに表側で攻撃前に1回、自分のHPが8000未満ならこの個体の攻撃を放棄し、自分のHPを500回復する。この効果で8000を超えない。'
    };
    const DEALER_TEXT={wager:'表側・自ターンに1回、HP>500で500払う。公平な1/2抽選で成功は自分の攻撃力+1200、失敗は攻撃力0。どちらもターン終了まで。',dragon:'表側・自ターンに1回、HP>1000で1000払う。公平な1/2抽選で成功は自分の攻撃力+1400をターン終了まで、失敗は自分を破壊。'};
    const PROFILES={dealer:{species:['ghost','dragon'],effects:['wager','dragon']},adventurer:{species:['beetle','spirit'],effects:['aid','scout']},building:{species:['machine'],effects:['assembly','repair']}};
    // Explicit execution contract approved for the six authored comeback cards.
    // The original source prose remains immutable; these exact aliases do not
    // make arbitrary prose executable or change any previous match dictionary.
    const COMEBACK_TEXT={
        knight:'相手の場のモンスターが自分より多い時、1ターンに1回HP500を払ってそのターン攻撃力2600にできる。直接攻撃不可。',
        tailwind:'相手の場のモンスターが自分より2体以上多い時、味方モンスター2体までそのターンATK+1000。このターン直接攻撃は不可。発動後捨札へ。',
        gust:'罠。相手モンスターが自分より2体以上多い時、相手の攻撃宣言に自分のHPを1000払い発動可。攻撃モンスターともう1体まで相手の手札へ戻し、攻撃を終了する。発動後は捨札へ。',
        jack:'反転時、相手の場のモンスター数が自分より多ければ、ATK1800以下の表側モンスター1体を破壊できる。',
        needle:'相手の罠が2枚以上ある時、自分のHPを1000払って発動。相手の罠を2枚まで選び破壊し捨札へ送る。伏せた内容は確認しない。',
        patch:'捨て札のモンスター3枚を山札の底へ戻す。対戦中1回限定。発動後は捨札へ。'
    };
    const COMEBACK_PROGRAMS={
        knight:{v:1,op:'knight'},tailwind:{v:1,op:'tailwind'},gust:{v:1,op:'gust'},
        jack:{v:1,op:'jack'},needle:{v:1,op:'needle'},patch:{v:1,op:'patch'}
    };
    const comeback=id=>Object.hasOwn(COMEBACK_PROGRAMS,id);
    // Exact source aliases; the player approved the target/order contract on 2026-12-27.
    const CONNECT_TEXT={
        'flip-draw':'反転時：自分の山札からカードを1枚引く。',
        weaken:'破壊時：相手モンスター1体の攻撃力を次の相手ターン終了時まで500下げる。',
        direct:'このカードは相手プレイヤーへの直接攻撃時、与えるダメージが300増える。',
        burst400:'戦闘で相手モンスターを破壊した時、相手HPに400ダメージ。',
        'turn-def':'反転時：相手の場の攻撃表示モンスター1体を守備表示にする。',
        boost500:'1ターンに1度、自分の場の他のモンスター1体の攻撃力をターン終了時まで500上げる。',
        gale:'罠：相手モンスターの攻撃宣言時に発動できる。その攻撃を無効にし、攻撃モンスターを守備表示にする。',
        revenge:'罠：自分のモンスターが戦闘で破壊された時に発動できる。相手の場のモンスター1体を破壊する。'
    };
    const CONNECT_PROGRAMS=Object.fromEntries(Object.keys(CONNECT_TEXT).map(op=>[op,{v:1,op}]));
    const connected=id=>Object.hasOwn(CONNECT_PROGRAMS,id),connectedMatch=m=>Object.keys(m.effects).some(connected);
    function creationContract(rule){if(!matchesRule(rule))return null;return {rule,unitCost:starRule(rule)?'★1..★6':'0',nonUnitCost:'0',unitFormat:'[unit]攻撃力N／防御力N。',stats:[0,4000],effects:{none:'',...Object.fromEntries(TEMPLATES),...COMEBACK_TEXT,...CONNECT_TEXT},traps:['barrier','pit','gust','gale','revenge'],supports:['tailwind','needle','patch'],constraints:'Other effects are units. knight requires base ATK1600. weaken targets one face-up enemy, stacks at minimum0 until end of next enemy turn strictly after destruction. turn-def selects one attack-position enemy and declared battle continues. boost500 is own-turn before source attacks, one per instance, another face-up ally; source may still attack. revenge selects any enemy field unit without peeking after destruction effects; one activation per battle. All target choices wait for owner. Simultaneous deaths: attacker then defender, burst400, revenge; HP<=0 ends further effects.',policy:'Only exact supported prose. Unsupported proposals use casino:null; explain before saving. Never delete/replace a requested effect, alter slots or retry generation.'};}
    function checkCards(rule,cards,art,rival=false){if(!matchesRule(rule))return null;const ids=[];let units=0;for(const d of cards)try{if(parse(d,art,rival,starRule(rule))[3]==='unit')units++;}catch(_){ids.push(d?.[0]);}return {ready:!ids.length,reason:ids.length?'unsupported-card':null,ids,units};}
    function designContract(person,stars=false){const p=PROFILES[person];if(!p)return null;return {person,species:copy(p.species),requiredEffects:copy(p.effects),effects:{none:'',...Object.fromEntries(TEMPLATES),...COMEBACK_TEXT,...CONNECT_TEXT,...Object.fromEntries(p.effects.map(id=>[id,RIVAL_TEXT[id]||DEALER_TEXT[id]]))},...(stars?{summoning:'stars-1-6-sum',unitCost:'★1..★6'}:{})};}
    function rivalPlan(c,person,rule,before=Infinity){const history=(c.sealed||[]).filter(m=>m.id<before&&[3,4].includes(m.version)&&m.source.rival&&m.source.rule[0]===rule&&m.source.rival.person===person),last=history.at(-1);if(!last)return null;
        const rival=copy(last.source.rival),plan=rival.plan,completed=history.filter(m=>m.source.rival.plan.seed===plan.seed&&m.id>(plan.cursor||0)&&['c','n','draw'].includes(m.b.result));
        if(completed.length<5)return rival;
        const basis=completed.slice(0,5),preferUnit=basis.filter(m=>m.b.result==='c').length*2>=5,candidates=rival.cards.filter(d=>(parse(['card-'+d[0].slice(1),'memory-1',...d.slice(2)],[['memory-1',d[1]]],true,starRule(last.source.rule[1]))[3]==='unit')===preferUnit);
        for(let i=Math.max(0,rival.ids.length-4);i<rival.ids.length;i++){if(rival.ids.filter(id=>id===rival.ids[i]).length<=4||!candidates.length)continue;rival.ids[i]=candidates[(i+plan.revision)%candidates.length][0];}
        plan.revision++;plan.basis=basis.map(m=>m.id);plan.cursor=basis.at(-1).id;return rival;
    }
    function matchesRule(r){return typeof r==='string'&&r.length<=500&&(normalize(r)===normalize(RULES)||starRule(r));}
    function source(c,through=c.commands.length){
        const commands=c.commands.slice(0,through);let rule=null,cards=[],deck=[];
        for(const e of commands){const r=e.request;if(r.kind==='rules'){rule=[e.turn,r.text];cards=[];deck=[];}else if(r.kind==='cards')cards.push(...r.cards);else if(r.kind==='deck')deck=copy(r.ids);}
        return {through,rule,cards:copy(cards),deck,art:c.album.filter(m=>cards.some(d=>d[1]===m.id)).map(m=>[m.id,m.skin])};
    }
    function parse(d,art,rival=false,stars=false){
        ok(Array.isArray(d)&&d.length===5&&/^card-[1-9]\d*$/.test(d[0])&&/^memory-[1-9]\d*$/.test(d[1])&&typeof d[2]==='string'&&d[2].trim()&&d[2].length<=40&&typeof d[3]==='string'&&d[3].length<=40&&typeof d[4]==='string'&&d[4].length<=160);
        const species=art.find(a=>a[0]===d[1])?.[1];ok(legacy.SPECIES.includes(species));
        let text=normalize(d[4]).replace(/^\[(unit(?::basic)?|support|trap)\]/u,'');
        const printed=/^★([1-6])/u.exec(text);if(printed){ok(stars&&normalize(d[3])==='★'+printed[1]);text=text.slice(printed[0].length);}
        const stat=/^(?:攻撃力|攻)(\d+)[/・](?:防御力|守)(\d+)。/u.exec(text);
        let kind='unit',atk=0,def=0,effect='none';
        if(stat){atk=Number(stat[1]);def=Number(stat[2]);ok(atk<=4000&&def<=4000);let body=text.slice(stat[0].length);const release=/^リリース合計★([2-6])以上で召喚。/u.exec(body);if(release){ok(stars&&normalize(d[3])==='★'+release[1]);body=body.slice(release[0].length);}if(body){effect=TEMPLATES.find(a=>normalize(a[1])===body)?.[0]||Object.entries(COMEBACK_TEXT).find(([id,t])=>['knight','jack'].includes(id)&&normalize(t)===body)?.[0]||Object.entries(CONNECT_TEXT).find(([id,t])=>!['gale','revenge'].includes(id)&&normalize(t)===body)?.[0]||(rival?Object.entries({...RIVAL_TEXT,...(stars?DEALER_TEXT:{})}).find(a=>normalize(a[1])===body)?.[0]:null);ok(['flip-heal','entry-draw','death-damage','knight','jack',...Object.keys(CONNECT_TEXT).filter(id=>!['gale','revenge'].includes(id)),...(rival?Object.keys(RIVAL_TEXT):[]),...(rival&&stars?Object.keys(DEALER_TEXT):[])].includes(effect));if(effect==='knight')ok(atk===1600);}}
        else {effect=TEMPLATES.find(a=>normalize(a[1])===text)?.[0]||Object.entries(COMEBACK_TEXT).find(([id,t])=>!['knight','jack'].includes(id)&&normalize(t)===text)?.[0]||Object.entries(CONNECT_TEXT).find(([id,t])=>['gale','revenge'].includes(id)&&normalize(t)===text)?.[0];ok(['barrier','pit','tailwind','gust','needle','patch','gale','revenge'].includes(effect));kind=['tailwind','needle','patch'].includes(effect)?'support':'trap';}
        const level=stars&&kind==='unit'?/^★([1-6])$/.exec(normalize(d[3])):null;ok(stars&&kind==='unit'?!!level:normalize(d[3])==='0'||kind==='trap'&&normalize(d[3])==='罠');
        return [d[0],species,d[2],kind,level?Number(level[1]):0,atk,def,effect,d[4]];
    }
    function compile(src){
        ok(src&&Object.keys(src).sort().join(',')===(src.rival?'art,cards,deck,rival,rule,through':'art,cards,deck,rule,through')&&Number.isSafeInteger(src.through)&&src.through>0&&Array.isArray(src.rule)&&src.rule.length===2&&/^turn-[1-9]\d*$/.test(src.rule[0])&&matchesRule(src.rule[1]));
        ok(Array.isArray(src.cards)&&src.cards.length>0&&new Set(src.cards.map(d=>d[0])).size===src.cards.length&&Array.isArray(src.art)&&src.art.every(a=>Array.isArray(a)&&a.length===2)&&new Set(src.art.map(a=>a[0])).size===src.art.length);
        ok(Array.isArray(src.deck)&&src.deck.length>=20&&src.deck.length<=200&&src.deck.every(id=>src.cards.some(d=>d[0]===id)));
        const stars=starRule(src.rule[1]),cards=src.cards.filter(d=>src.deck.includes(d[0])).map(d=>parse(d,src.art,false,stars));ok(cards.some(d=>d[3]==='unit'));
        if(src.rival){const r=src.rival,p=PROFILES[r.person];ok(p&&Object.keys(r).sort().join(',')==='cards,ids,person,plan,text'&&typeof r.text==='string'&&r.text.trim()&&r.text.length<=200&&Array.isArray(r.cards)&&r.cards.length>=6&&r.cards.length<=12&&Array.isArray(r.ids)&&r.ids.length>=20&&r.ids.length<=200);
            const plan=r.plan;ok(plan&&Object.keys(plan).sort().join(',')==='basis,cursor,revision,seed'&&Number.isSafeInteger(plan.seed)&&plan.seed>0&&Number.isSafeInteger(plan.revision)&&plan.revision>0&&Array.isArray(plan.basis)&&plan.basis.length<=5&&plan.basis.every(Number.isSafeInteger)&&(plan.cursor===null||Number.isSafeInteger(plan.cursor)&&plan.cursor>0));
            const npc=r.cards.map((d,i)=>{ok(Array.isArray(d)&&d.length===5&&d[0]==='r'+(i+1)&&p.species.includes(d[1]));const out=parse(['card-'+(i+1),'memory-1',...d.slice(2)],[['memory-1',d[1]]],true,stars);out[0]=d[0];return out;});
            ok(r.ids.every(id=>npc.some(d=>d[0]===id))&&npc.every(d=>r.ids.includes(d[0]))&&npc.filter(d=>d[3]==='unit').length>=2&&p.species.every(s=>npc.some(d=>d[1]===s))&&p.effects.every(e=>npc.some(d=>d[7]===e)));
            ok(npc.every(d=>!Object.keys({...RIVAL_TEXT,...DEALER_TEXT}).includes(d[7])||p.effects.includes(d[7]))&&npc.every(d=>d[7]!=='aid'||d[1]==='spirit'));
            ok(stars||r.person!=='dealer');const dealer=stars&&r.person==='dealer'?legacy.create(1,n=>n-1):null;
            const effects={...copy(PROGRAMS),...Object.fromEntries(p.effects.map(id=>[id,copy(RIVAL_PROGRAMS[id]||dealer?.effects[id])]))};
            for(const d of [...cards,...npc]){if(comeback(d[7]))effects[d[7]]=copy(COMEBACK_PROGRAMS[d[7]]);if(connected(d[7]))effects[d[7]]=copy(CONNECT_PROGRAMS[d[7]]);}
            return {cards:{c:cards,n:npc},effects,n:copy(r.ids),strategy:r.text};}
        ok(!stars);const base=legacy.create(1,n=>n-1),effects=copy(PROGRAMS);
        for(const d of base.cards.n)effects[d[7]]=base.effects[d[7]];
        for(const d of cards){if(comeback(d[7]))effects[d[7]]=copy(COMEBACK_PROGRAMS[d[7]]);if(connected(d[7]))effects[d[7]]=copy(CONNECT_PROGRAMS[d[7]]);}
        return {cards:{c:cards,n:base.cards.n.map(d=>[...d.slice(0,4),0,...d.slice(5)])},effects,n:base.decks.n,strategy:'Use own cards and public board. Summon strongest legal attacker, set traps, gamble only above2200 HP. Attack hidden targets without inspecting them; conserve attacks against stronger public defence.'};
    }
    function readiness(c,person='dealer'){const src=source(c);if(!matchesRule(src.rule?.[1]))return /★/u.test(src.rule?.[1]||'')?{ready:false,reason:'unsupported-rule',rule:src.rule[1]}:null;
        if(src.deck.length<20)return {ready:false,reason:'deck-required',rule:src.rule[1]};
        const stars=starRule(src.rule[1]),unsupported=[];for(const d of src.cards.filter(d=>src.deck.includes(d[0])))try{parse(d,src.art,false,stars);}catch(_){unsupported.push(d[0]);}
        if(unsupported.length)return {ready:false,reason:'unsupported-card',ids:unsupported,rule:src.rule[1]};
        try{if(person!=='dealer'||stars){ok(PROFILES[person]);const previous=rivalPlan(c,person,src.rule[0]);if(previous)src.rival=previous;}
            if(stars&&!src.rival){ok(JSON.stringify({rules:src.rule[1],cards:{c:src.cards.filter(d=>src.deck.includes(d[0])).map(d=>parse(d,src.art,false,true))},decks:{c:src.deck},effects:PROGRAMS,board:'x'.repeat(1000)}).length<=6000);return {ready:true,source:src,rule:src.rule[1],design:designContract(person,true),seed:(c.sealed?.at(-1)?.id||0)+1};}
            compile(src);const m=create(1,n=>n-1,src);ok(fits(m));return {ready:true,source:src,rule:src.rule[1],...(person!=='dealer'&&!src.rival?{design:designContract(person),seed:(c.sealed?.at(-1)?.id||0)+1}:{})};}catch(_){return {ready:false,reason:'capacity-or-deck',rule:src.rule[1]};}
    }
    function designedSource(preparation,design){ok(preparation?.ready&&preparation.design&&design&&Object.keys(design).sort().join(',')==='cards,ids,text');const src={...copy(preparation.source),rival:{person:preparation.design.person,...copy(design),plan:{seed:preparation.seed,revision:1,basis:[],cursor:null}}};create(1,n=>n-1,src);return src;}
    function shuffle(n,rng){const a=Array.from({length:n},(_,i)=>i);for(let i=n-1;i>0;i--){const j=rng(i+1);ok(Number.isSafeInteger(j)&&j>=0&&j<=i);[a[i],a[j]]=[a[j],a[i]];}return a;}
    function initial(order,extended=false){const p=s=>({h:8000,d:order[s].slice(5).map(i=>s+i),a:order[s].slice(0,5).map(i=>s+i),f:[],t:[],g:[],u:0});const b={turn:1,side:'c',c:p('c'),n:p('n'),wait:null,result:null};if(extended)b.x={t:[],g:[]};draw(b,'c');return b;}
    function create(id,rng,src){const spec=compile(src),decks={c:shuffle(src.deck.length,rng).map(i=>src.deck[i]),n:shuffle(spec.n.length,rng).map(i=>spec.n[i])},order={c:shuffle(decks.c.length,rng),n:shuffle(decks.n.length,rng)};
        const m={version:starRule(src.rule[1])?4:src.rival?3:2,id,rules:src.rule[1],source:copy(src),effects:spec.effects,cards:spec.cards,decks,strategy:spec.strategy,order,log:[],b:initial(order,Object.keys(spec.effects).some(id=>comeback(id)||connected(id)))};ok(fits(m));return m;}
    function definition(m,id){if(typeof id!=='string'||!/^([cn])(0|[1-9]\d*)$/.test(id))return undefined;return m.cards[side(id)]?.find(d=>d[0]===m.decks[side(id)]?.[Number(id.slice(1))]);}
    const field=(b,id)=>typeof id==='string'?b[side(id)]?.f.find(f=>f[0]===id):null;
    const extended=m=>Object.keys(m.effects).some(id=>comeback(id)||connected(id));
    function targets(m,b,w=b.wait){const s=side(w.action.id),o=other(s),e=w.mode;
        if(e==='boost500')return b[s].f.filter(f=>f[0]!==w.action.id&&f[1]!=='h').map(f=>f[0]);
        if(e==='revenge')return b[o].f.map(f=>f[0]);
        if(e==='turn-def')return b[o].f.filter(f=>f[1]==='a').map(f=>f[0]);
        if(e==='tailwind')return b[s].f.filter(f=>f[1]!=='h').map(f=>f[0]);
        if(e==='needle')return b[o].t.map(t=>t[0]);
        if(e==='patch')return b[s].g.filter(id=>definition(m,id)[3]==='unit');
        return b[o].f.filter(f=>f[1]!=='h'&&(e!=='jack'||power(m,b,f)<=1800)).map(f=>f[0]);
    }
    const bounds=e=>e==='patch'?[3,3]:e==='tailwind'||e==='needle'?[1,2]:['weaken','turn-def','boost500','revenge'].includes(e)?[1,1]:[0,1];
    function targetWait(b,id,mode,back){b.wait={kind:'target',action:{kind:'ability',id},ids:[id],at:0,no:[],mode,...(back?{back:copy(back)}:{})};}
    function used(m,b,id,match=false){return (match?b.x.g:b.x.t).some(old=>side(old)===side(id)&&definition(m,old)[2]===definition(m,id)[2]);}
    function returnHand(m,b,id,trace){const p=b[side(id)],at=p.f.findIndex(f=>f[0]===id);ok(at>=0);p.f.splice(at,1);p.a.push(id);if(b.x?.d){b.x.d=b.x.d.filter(d=>d[0]!==id);if(!b.x.d.length)delete b.x.d;}notify(trace,'leave',b,{id,side:side(id)});}
    function select(m,b,a,trace){const w=b.wait,s=side(w.action.id),e=w.mode,[min,max]=bounds(e),choices=targets(m,b,w);ok(a.id===w.action.id&&Array.isArray(a.ids)&&a.ids.length>=min&&a.ids.length<=max&&new Set(a.ids).size===a.ids.length&&a.ids.every(id=>choices.includes(id)));
        b.wait=null;for(const id of a.ids){if(e==='tailwind'){const f=field(b,id);f[6]+=1000;f[7]=b.turn;notify(trace,'boost',b,{id,source:a.id,side:s,amount:1000});}
            else if(e==='boost500'){field(b,id)[6]+=500;notify(trace,'boost',b,{id,source:a.id,side:s,amount:500});}
            else if(e==='weaken'){const expires=b.side===other(s)?b.turn+2:b.turn+1;(b.x.d||(b.x.d=[])).push([id,expires]);notify(trace,'boost',b,{id,source:a.id,side:other(s),amount:-500,until:expires});}
            else if(e==='turn-def'){field(b,id)[1]='d';notify(trace,'stance',b,{id,source:a.id,side:other(s)});}
            else if(e==='gust')returnHand(m,b,id,trace);else if(e==='patch'){b[s].g.splice(b[s].g.indexOf(id),1);b[s].d.push(id);notify(trace,'recycle',b,{id,source:a.id,side:s});}else remove(m,b,id,true,trace);}
        victory(b);if(w.back&&!b.result)damage(m,b,w.back,trace);drain(m,b,trace);
    }
    const power=(m,b,f)=>Math.max(0,definition(m,f[0])[5]+f[6]-500*(b.x?.d||[]).filter(d=>d[0]===f[0]).length);
    function enqueue(b,job){(b.x.q||(b.x.q=[])).push(job);}
    function drain(m,b,trace){if(!connectedMatch(m))return;while(!b.wait&&!b.result&&b.x.q?.length){const [op,id,extra]=b.x.q.shift(),s=side(id),o=other(s);
        if(op==='death'){const effect=definition(m,id)[7];if(effect==='death-damage'){b[o].h-=500;notify(trace,'hp',b,{side:o,amount:-500,source:id,effect:true});}else if(effect==='weaken'&&targets(m,b,{action:{id},mode:'weaken'}).length)targetWait(b,id,'weaken');}
        else if(op==='burst'){b[o].h-=400;notify(trace,'hp',b,{side:o,amount:-400,source:id,effect:true});}
        else if(op==='revenge'){const {traps,...attack}=extra,a={...attack,revenge:s},ids=(traps||b[s].t.map(t=>t[0])).filter(id=>b[s].t.some(t=>t[0]===id)&&definition(m,id)[7]==='revenge'&&eligible(m,b,id,a)&&b[o].f.length);if(ids.length)b.wait={kind:'trap',action:a,ids,at:0,no:[]};}
        victory(b);
    }if(b.result||!b.x.q?.length)delete b.x.q;}
    function notify(trace,kind,b,data={}){if(trace)trace(kind,copy(b),data);}
    function draw(b,s,trace){if(b[s].d.length)b[s].a.push(b[s].d.shift());else b.result=other(s);notify(trace,'draw',b,{side:s});}
    function victory(b){if(b.c.h<=0||b.n.h<=0)b.result=b.c.h<=0?(b.n.h<=0?'draw':'n'):'c';if(b.result)b.wait=null;}
    // Destruction has one exit point. Releases never call this function.
    function remove(m,b,id,destroyed=false,trace){const p=b[side(id)];for(const zone of ['f','t']){const at=p[zone].findIndex(f=>f[0]===id);if(at>=0){p[zone].splice(at,1);p.g.push(id);if(b.x?.d){b.x.d=b.x.d.filter(d=>d[0]!==id);if(!b.x.d.length)delete b.x.d;}notify(trace,destroyed?'destroy':'leave',b,{id,side:side(id)});if(destroyed&&connectedMatch(m))enqueue(b,['death',id]);else if(destroyed&&definition(m,id)[7]==='death-damage'){b[other(side(id))].h-=500;notify(trace,'hp',b,{side:other(side(id)),amount:-500,source:id});}return;}}throw Error('missing');}
    function reveal(m,b,f,trace,back){if(f[1]!=='h')return;f[1]='d';notify(trace,'reveal',b,{id:f[0],side:side(f[0])});if(definition(m,f[0])[7]==='flip-heal'&&f[5]!==b.turn){f[5]=b.turn;b[side(f[0])].h+=500;notify(trace,'hp',b,{side:side(f[0]),amount:500,source:f[0]});}
        if(definition(m,f[0])[7]==='flip-draw')draw(b,side(f[0]),trace);
        if(definition(m,f[0])[7]==='turn-def'&&targets(m,b,{action:{id:f[0]},mode:'turn-def'}).length)targetWait(b,f[0],'turn-def',back);
        if(definition(m,f[0])[7]==='jack'&&f[5]!==b.turn){f[5]=b.turn;const s=side(f[0]);if(b[other(s)].f.length>b[s].f.length){const w={action:{id:f[0]},mode:'jack'};if(targets(m,b,w).length)targetWait(b,f[0],'jack',back);}}}
    function damage(m,b,a,trace){if(a.revenge){drain(m,b,trace);return;}const f=field(b,a.id);if(!f)return;const s=side(a.id),o=other(s),atk=power(m,b,f);
        if(a.target===o){const amount=atk+(definition(m,a.id)[7]==='direct'?300:0);b[o].h-=amount;notify(trace,'hp',b,{side:o,amount:-amount,source:a.id});victory(b);return;}
        const target=field(b,a.target);if(!target)return;reveal(m,b,target,trace,a);if(b.wait||b.result)return;const d=definition(m,a.target),defence=target[1]!=='a',enemyPower=defence?d[6]:power(m,b,target);
        // Determine battle damage and simultaneous destruction before triggers.
        const dead=[];if(atk>enemyPower){dead.push(a.target);if(!defence){b[o].h-=atk-enemyPower;notify(trace,'hp',b,{side:o,amount:enemyPower-atk,source:a.id});}}else if(atk<enemyPower&&(!defence||a.battle===1)){if(!defence)dead.push(a.id);b[s].h-=enemyPower-atk;notify(trace,'hp',b,{side:s,amount:atk-enemyPower,source:a.target});}else if(atk===enemyPower&&!defence)dead.push(a.id,a.target);
        for(const id of dead)remove(m,b,id,true,trace);
        if(connectedMatch(m)){for(const id of [a.id,a.target])if(definition(m,id)[7]==='burst400'&&dead.includes(id===a.id?a.target:a.id))enqueue(b,['burst',id]);if(!a.trapUsed){
            const traps=[...b.c.t,...b.n.t].filter(t=>dead.some(id=>side(id)===side(t[0]))&&definition(m,t[0])[7]==='revenge'&&t[1]<b.turn).sort((a,b)=>a[1]-b[1]),groups=[];
            // A decision never jumps over a different owner's older trap.
            for(const [id]of traps){const owner=side(id),last=groups.at(-1);if(last&&last.owner===owner)last.ids.push(id);else groups.push({owner,ids:[id]});}
            for(const group of groups)enqueue(b,['revenge',dead.find(id=>side(id)===group.owner),{...a,traps:group.ids}]);
        }}
        victory(b);drain(m,b,trace);
    }
    function trapCost(m,id){return {barrier:500,pit:1000,gust:1000}[definition(m,id)?.[7]]||0;}
    function eligible(m,b,id,a){const effect=definition(m,id)[7],t=b[side(id)].t.find(t=>t[0]===id),f=field(b,a.id);return (effect==='revenge'?a.revenge===side(id):!a.revenge)&&t&&t[1]<b.turn&&b[side(id)].h>trapCost(m,id)&&(effect!=='pit'||f&&power(m,b,f)>=2000)&&(effect!=='gust'||b[side(a.id)].f.length>=b[side(id)].f.length+2);}
    function resolve(m,b,a,id,coin,trace){const o=side(id),s=other(o),effect=definition(m,id)[7];ok(eligible(m,b,id,a));b[o].h-=trapCost(m,id);notify(trace,'hp',b,{side:o,amount:-trapCost(m,id),source:id,cost:true});remove(m,b,id,false,trace);
        if(effect==='revenge'){ok(coin===null);if(b.x.q)b.x.q=b.x.q.filter(job=>job[0]!=='revenge');if(targets(m,b,{action:{id},mode:effect}).length)targetWait(b,id,effect);return;}
        if(effect==='gale'){ok(coin===null);const f=field(b,a.id);if(f){f[1]='d';notify(trace,'stance',b,{id:a.id,source:id,side:s});}return;}
        if(effect==='barrier'||effect==='shield'){ok(coin===null);return;}
        if(effect==='pit'){ok(coin===null);if(field(b,a.id))remove(m,b,a.id,true,trace);victory(b);return;}
        if(effect==='gust'){ok(coin===null);returnHand(m,b,a.id,trace);if(targets(m,b,{action:{id},mode:'gust'}).length)targetWait(b,id,'gust');return;}
        ok(['mirror','fall'].includes(effect)&&(coin===0||coin===1));if(coin){if(effect==='fall'){if(field(b,a.id))remove(m,b,a.id,true,trace);}else {b[s].h-=1000;notify(trace,'hp',b,{side:s,amount:-1000,source:id});}}else {const amount=effect==='fall'?1200:1000;b[o].h-=amount;notify(trace,'hp',b,{side:o,amount:-amount,source:id});if(b[o].h>0)damage(m,b,connectedMatch(m)?{...a,trapUsed:true}:a,trace);}victory(b);
    }
    function actor(m){return m.b.wait?side(m.b.wait.ids[m.b.wait.at]):m.b.side;}
    // Per-action rule discriminator preserves every historical replay byte-for-byte.
    const currentAction=a=>['attack','choose','pass'].includes(a.kind)?{...a,battle:1}:a;
    function step(m,board,a,coin=null,trace){const b=copy(board);ok(!b.result&&a&&typeof a==='object'&&!Array.isArray(a));const keys={summon:['kind','id','mode','release'],set:['kind','id'],mode:['kind','id','mode'],ability:['kind','id'],cast:['kind','id'],attack:['kind','id','target'],choose:['kind','id','use'],select:['kind','id','ids'],pass:['kind','ids'],end:['kind'],stop:['kind']}[a.kind];const tagged=Object.hasOwn(a,'battle');ok(!tagged||['attack','choose','pass'].includes(a.kind)&&a.battle===1);ok(keys&&Object.keys(a).length===keys.length+Number(tagged)&&keys.every(k=>Object.hasOwn(a,k)));
        if(a.kind==='stop'){ok(coin===null);b.result='stopped';b.wait=null;return b;}
        if(b.wait){const w=b.wait;let id=w.ids[w.at];
            if(w.kind==='target'){ok(a.kind==='select'&&coin===null);select(m,b,a,trace);return b;}
            if(w.kind==='trap'&&a.kind==='pass'){ok(coin===null&&Array.isArray(a.ids)&&a.ids.length>=2&&same(a.ids,w.ids.slice(w.at,w.at+a.ids.length)));if(a.battle===1)w.action.battle=1;w.no.push(...a.ids);w.at+=a.ids.length;if(w.at===w.ids.length){b.wait=null;damage(m,b,w.action,trace);}victory(b);return b;}
            ok(a.kind==='choose'&&typeof a.use==='boolean');
            if(w.kind==='trap'&&a.use&&a.battle===1){const at=w.ids.indexOf(a.id,w.at);ok(at>=w.at);w.no.push(...w.ids.slice(w.at,at));w.at=at;id=w.ids[at];}
            ok(a.id===id);if(w.kind==='trap'&&a.battle===1)w.action.battle=1;
            if(w.kind==='draw'){ok(coin===null);b.wait=null;if(a.use)draw(b,side(id),trace);}
            else if(a.use){b.wait=null;resolve(m,b,w.action,id,coin,trace);}else {ok(coin===null);w.no.push(id);w.at++;if(w.at===w.ids.length){b.wait=null;damage(m,b,w.action,trace);}}
            victory(b);drain(m,b,trace);return b;
        }
        const s=b.side,p=b[s],d=definition(m,a.id),f=field(b,a.id),has=p.a.includes(a.id);ok(a.kind!=='choose');
        if(a.kind==='summon'){ok(has&&d[3]==='unit'&&p.u!==b.turn&&['a','d','h'].includes(a.mode)&&Array.isArray(a.release));
            if(m.version===4){ok(new Set(a.release).size===a.release.length&&a.release.every(id=>side(id)===s&&field(b,id)));ok(d[4]===1?a.release.length===0:a.release.reduce((n,id)=>n+definition(m,id)[4],0)>=d[4]);for(const id of a.release)remove(m,b,id,false,trace);}
            else ok(a.release.length===0);
            p.a.splice(p.a.indexOf(a.id),1);p.f.push([a.id,a.mode,b.turn,0,0,0,0]);p.u=b.turn;
            if(a.mode!=='h'&&d[7]==='entry-draw'){p.f.at(-1)[5]=b.turn;b.wait={kind:'draw',action:copy(a),ids:[a.id],at:0,no:[]};}
        }else if(a.kind==='set'){ok(has&&d[3]==='trap');p.a.splice(p.a.indexOf(a.id),1);p.t.push([a.id,b.turn]);
        }else if(a.kind==='mode'){ok(f&&side(a.id)===s&&f[3]!==b.turn&&f[4]!==b.turn&&['a','d'].includes(a.mode)&&f[1]!==a.mode&&(f[1]!=='h'||f[2]<b.turn));reveal(m,b,f,trace);f[1]=a.mode;f[3]=b.turn;
        }else if(a.kind==='attack'){ok(coin===null&&f&&side(a.id)===s&&f[1]==='a'&&f[4]!==b.turn&&b.turn>1);const o=other(s),target=field(b,a.target);ok(target?side(a.target)===o:a.target===o&&!b[o].f.length&&f[7]!==b.turn);f[4]=b.turn;const ids=b[o].t.map(t=>t[0]).filter(id=>eligible(m,b,id,a));if(ids.length)b.wait={kind:'trap',action:copy(a),ids,at:0,no:[]};else damage(m,b,a,trace);
        }else if(a.kind==='cast'&&['tailwind','needle','patch'].includes(d?.[7])){ok(has&&coin===null&&b.x);const e=d[7],o=other(s),w={action:a,mode:e};ok(!used(m,b,a.id,e==='patch')&&targets(m,b,w).length>=bounds(e)[0]);
            if(e==='tailwind')ok(b[o].f.length>=p.f.length+2);if(e==='needle'){ok(b[o].t.length>=2&&p.h>1000);p.h-=1000;notify(trace,'hp',b,{side:s,amount:-1000,source:a.id,cost:true});}
            (e==='patch'?b.x.g:b.x.t).push(a.id);p.a.splice(p.a.indexOf(a.id),1);p.g.push(a.id);targetWait(b,a.id,e);
        }else if(a.kind==='cast'){ok(has&&d[3]==='support'&&d[7]==='stake'&&p.h>500);p.h-=500;notify(trace,'hp',b,{side:s,amount:-500,source:a.id,cost:true});p.a.splice(p.a.indexOf(a.id),1);p.g.push(a.id);draw(b,s,trace);
        }else if(a.kind==='ability'&&d?.[7]==='boost500'){ok(f&&side(a.id)===s&&f[1]!=='h'&&f[5]!==b.turn&&f[4]!==b.turn&&coin===null&&targets(m,b,{action:a,mode:'boost500'}).length);f[5]=b.turn;targetWait(b,a.id,'boost500');
        }else if(a.kind==='ability'&&d?.[7]==='knight'){ok(f&&side(a.id)===s&&f[1]!=='h'&&f[5]!==b.turn&&f[4]!==b.turn&&coin===null&&p.h>500&&b[other(s)].f.length>p.f.length);p.h-=500;f[5]=b.turn;f[6]+=1000;f[7]=b.turn;notify(trace,'hp',b,{side:s,amount:-500,source:a.id,cost:true});notify(trace,'boost',b,{id:a.id,source:a.id,side:s,amount:1000});
        }else if(a.kind==='ability'&&m.source.rival&&Object.hasOwn(RIVAL_PROGRAMS,d?.[7])){ok(f&&side(a.id)===s&&f[1]!=='h'&&f[5]!==b.turn&&coin===null);const e=d[7];
            if(e==='aid'||e==='repair'){ok(f[4]!==b.turn);if(e==='repair'){ok(p.h<8000);const previous=p.h;p.h=Math.min(8000,p.h+500);notify(trace,'hp',b,{side:s,amount:p.h-previous,source:a.id});}else {const targets=p.f.filter(v=>v!==f&&v[1]!=='h'&&definition(m,v[0])[1]==='beetle');ok(targets.length);for(const v of targets)v[6]+=400;}f[4]=b.turn;}
            else {ok(p.h>500);if(e==='assembly'){ok(p.f.some(v=>v!==f&&v[1]!=='h'&&definition(m,v[0])[1]==='machine'));f[6]+=600;}p.h-=500;notify(trace,'hp',b,{side:s,amount:-500,source:a.id,cost:true});if(e==='scout')draw(b,s,trace);}f[5]=b.turn;
        }else if(a.kind==='ability'){ok(f&&side(a.id)===s&&f[1]!=='h'&&f[5]!==b.turn&&['wager','dragon'].includes(d[7])&&(coin===0||coin===1));const cost=d[7]==='dragon'?1000:500;ok(p.h>cost);p.h-=cost;notify(trace,'hp',b,{side:s,amount:-cost,source:a.id,cost:true});f[5]=b.turn;if(coin)f[6]+=d[7]==='dragon'?1400:1200;else if(d[7]==='dragon')remove(m,b,a.id,true,trace);else f[6]=-d[5];
        }else if(a.kind==='end'){ok(coin===null);for(const f of [...b.c.f,...b.n.f]){f[6]=0;if(f.length>7)f.length=7;}if(b.x){b.x.t=[];if(b.x.d){b.x.d=b.x.d.filter(d=>d[1]>b.turn);if(!b.x.d.length)delete b.x.d;}}b.side=other(s);b.turn++;notify(trace,'turn',b,{side:b.side});draw(b,b.side,trace);
        }else throw Error('authored_action');
        if(a.kind!=='ability')ok(coin===null);victory(b);drain(m,b,trace);return b;
    }
    function fits(m){return m.rules.length<=500&&m.strategy.length<=200&&Object.values(m.effects).every(e=>JSON.stringify(e).length<=160)&&JSON.stringify(m.b).length<=1000&&JSON.stringify({rules:m.rules,effects:m.effects,cards:m.cards,decks:m.decks,strategy:m.strategy,board:'x'.repeat(1000)}).length<=6000;}
    function needsCoin(m,a){return a.kind==='ability'&&['wager','dragon'].includes(definition(m,a.id)?.[7])||a.kind==='choose'&&a.use&&['mirror','fall'].includes(definition(m,a.id)?.[7]);}
    function apply(m,a,coin=null){a=currentAction(a);const next=copy(m);next.b=step(m,m.b,a,coin);next.log.push({a:copy(a),coin});ok(fits(next));return next;}
    // Read-only replay of already committed coins. No entropy or gameplay write.
    function at(m,through){ok(Number.isSafeInteger(through)&&through>=0&&through<=m.log.length);let b=initial(m.order,extended(m));for(const e of m.log.slice(0,through))b=step(m,b,e.a,e.coin);return {...copy(m),b,log:copy(m.log.slice(0,through))};}
    function trace(m,a,coin,visit,replay=false){return step(m,m.b,replay?a:currentAction(a),coin,visit);}
    function accepts(m,a){try{if(m.b.result||!(m.b.wait?.kind==='target'&&a?.kind==='select'||m.version===4&&!m.b.wait&&a?.kind==='summon'))return false;step(m,m.b,a,null);return true;}catch(_){return false;}}
    // Bounded owner-only candidate search, not a limit on explicit releases.
    // No bit masks: the authored rule has no five-monster field limit.
    function releases(m,p,stars){if(stars===1)return [[]];let options=[{ids:[],sum:0,cost:0}];
        for(const f of p.f){const d=definition(m,f[0]),more=options.filter(x=>x.sum<stars).map(x=>({ids:[...x.ids,f[0]],sum:x.sum+d[4],cost:x.cost+Math.max(d[5]+f[6],d[6])+600+(d[7]==='none'?0:400)})),buckets=new Map();
            for(const x of [...options,...more]){const key=Math.min(stars,x.sum),group=buckets.get(key)||[];group.push(x);buckets.set(key,group);}options=[...buckets.values()].flatMap(group=>group.sort((a,b)=>a.cost-b.cost).slice(0,24));}
        return options.filter(x=>x.sum>=stars).map(x=>x.ids);}
    function legal(m){if(m.b.result)return [];const b=m.b,s=actor(m),p=b[s];if(b.wait){if(b.wait.kind==='target'){const w=b.wait,ids=targets(m,b,w),[min]=bounds(w.mode);return (min===3?[ids.slice(0,3)]:[...(min===0?[[]]:[]),...ids.map(id=>[id])]).map(ids=>({kind:'select',id:w.action.id,ids})).filter(a=>accepts(m,a));}const ids=b.wait.ids.slice(b.wait.at),id=ids[0],moves=[{kind:'choose',id,use:true},{kind:'choose',id,use:false}];if(b.wait.kind==='trap'){for(const id of ids.slice(1))moves.push({kind:'choose',id,use:true});for(let n=2;n<=ids.length;n++)moves.push({kind:'pass',ids:ids.slice(0,n)});}return moves;}const moves=[];
        for(const id of p.a){const d=definition(m,id);if(d[3]==='unit')for(const release of m.version===4?releases(m,p,d[4]):[[]])for(const mode of ['a','d','h'])moves.push({kind:'summon',id,mode,release});else moves.push({kind:d[3]==='trap'?'set':'cast',id});}
        for(const f of p.f){for(const mode of ['a','d'])moves.push({kind:'mode',id:f[0],mode});moves.push({kind:'ability',id:f[0]});for(const target of b[other(s)].f.length?b[other(s)].f.map(f=>f[0]):[other(s)])moves.push({kind:'attack',id:f[0],target});}moves.push({kind:'end'});
        // Do not filter on future secret effects or capacity: that would give a
        // strategy a hidden-information oracle through the available move list.
        return moves.filter(a=>{try{step(m,b,a,needsCoin(m,a)?1:null);return true;}catch(_){return false;}});
    }
    function view(m,s){const b=m.b,project=o=>{const p=b[o],own=o===s;return {hp:p.h,deck:p.d.length,hand:own?p.a.map(id=>({id,card:copy(definition(m,id))})):p.a.length,field:p.f.map(f=>({id:f[0],mode:f[1],...(own||f[1]!=='h'?{card:copy(definition(m,f[0])),bonus:f[6]-500*(b.x?.d||[]).filter(d=>d[0]===f[0]).length,...(f[7]===b.turn?{noDirect:true}:{})}:{})})),traps:p.t.map(t=>({id:t[0],...(own?{card:copy(definition(m,t[0]))}:{})})),grave:p.g.map(id=>({id,card:copy(definition(m,id))}))};};
        const w=b.wait,own=w&&actor(m)===s;
        return {id:m.id,revision:m.log.length,turn:b.turn,side:b.side,result:b.result,c:project('c'),n:project('n'),...(b.x&&s?{limits:{turn:b.x.t.filter(id=>side(id)===s),match:b.x.g.filter(id=>side(id)===s),noDirect:b[s].f.filter(f=>f[7]===b.turn).map(f=>f[0])}}:{}),...(b.x?.d?.length?{debuffs:copy(b.x.d)}:{}),wait:w?{kind:w.kind,actor:actor(m),action:copy(w.action),candidate:own?w.ids[w.at]:null,...(own?{choices:w.kind==='target'?targets(m,b,w):w.ids.slice(w.at),...(w.kind==='target'?{effect:w.mode,min:bounds(w.mode)[0],max:bounds(w.mode)[1]}:{})}:{})}:null};}
    function targetDecision(observation){const w=observation.wait,me=observation[w.actor],enemy=observation[other(w.actor)],rank=id=>{const i=[...me.field,...enemy.field,...me.grave].find(i=>i.id===id);return i?.card?(i.card[5]||0)+(i.bonus||0):0;};
        const choices=[...w.choices].sort((a,b)=>rank(b)-rank(a));return {kind:'select',id:w.candidate,ids:choices.slice(0,w.max)};}
    function rivalStrategy(person,observation,moves){const me=observation.n,enemy=observation.c,byId=id=>[...me.hand,...me.field,...me.traps].find(i=>i.id===id),find=k=>moves.find(a=>a.kind===k);
        if(observation.wait)return observation.wait.kind==='target'?targetDecision(observation):legacy.trapDecision(observation,moves,person);
        if(person==='dealer')return legacy.strategy(observation,moves);
        const summon=moves.filter(a=>a.kind==='summon'&&a.mode==='a').sort((a,b)=>{
            const rank=a=>{const d=byId(a.id).card;return d[5]+(person==='adventurer'&&d[7]==='aid'&&me.field.some(f=>f.card[1]==='beetle')?2000:0)+(person==='building'&&d[7]==='repair'&&me.hp<7000?2200:0)-a.release.reduce((n,id)=>{const f=byId(id);return n+Math.max(f.card[5]+(f.bonus||0),f.card[6])+600;},0);};return rank(b)-rank(a);})[0];
        if(summon)return summon;if(find('set'))return find('set');
        const ability=moves.find(a=>a.kind==='ability'&&(byId(a.id).card[7]!=='scout'||me.hp>2200&&me.deck>0));if(ability)return ability;
        return legacy.strategy(observation,moves.filter(a=>a.kind!=='ability'));}
    function ai(m){ok(actor(m)==='n');const observation=view(m,'n'),moves=legal(m);if(!observation.wait){const boost=moves.find(a=>a.kind==='ability'&&definition(m,a.id)[7]==='boost500');if(boost)return boost;}if(m.source.rival)return rivalStrategy(m.source.rival.person,observation,moves);if(observation.wait)return observation.wait.kind==='target'?targetDecision(observation):legacy.trapDecision(observation,moves,'dealer');const summon=moves.filter(a=>a.kind==='summon'&&a.mode==='a').sort((a,b)=>definition(m,b.id)[5]-definition(m,a.id)[5])[0];if(summon)return summon;return legacy.strategy(observation,moves);}
    function valid(m){try{ok(m&&Object.keys(m).sort().join(',')==='b,cards,decks,effects,id,log,order,rules,source,strategy,version'&&m.version===(starRule(m.source.rule[1])?4:m.source.rival?3:2)&&Number.isSafeInteger(m.id)&&m.id>0&&m.rules===m.source.rule[1]);const spec=compile(m.source);ok(same(m.cards,spec.cards)&&same(m.effects,spec.effects)&&m.strategy===spec.strategy);
        for(const s of ['c','n']){const slots=s==='c'?m.source.deck:spec.n;ok(Array.isArray(m.decks[s])&&same([...m.decks[s]].sort(),[...slots].sort())&&same([...m.order[s]].sort((a,b)=>a-b),Array.from({length:slots.length},(_,i)=>i)));}
        let b=initial(m.order,extended(m));for(const e of m.log){ok(Object.keys(e).sort().join(',')==='a,coin');b=step(m,b,e.a,e.coin);}return same(b,m.b)&&fits(m);
    }catch(_){return false;}}
    function sourceValid(c,m){try{if(![2,3,4].includes(m.version))return true;const {rival,...base}=m.source;if(m.source.through>c.commands.length||!same(source(c,m.source.through),base))return false;if(!rival)return m.version===2;const previous=rivalPlan(c,rival.person,base.rule[0],m.id);return previous?same(previous,rival):same(rival.plan,{seed:m.id,revision:1,basis:[],cursor:null});}catch(_){return false;}}
    // Shared matches have a separate envelope/validator. Never admit them to
    // historical casino saves or substitute the legacy opponent dictionary.
    function sharedSide(rule,pool){
        ok(matchesRule(rule)&&pool&&Array.isArray(pool.cards)&&Array.isArray(pool.art)&&Array.isArray(pool.deck));
        ok(pool.cards.length>0&&pool.deck.length>=20&&pool.deck.length<=200&&new Set(pool.cards.map(d=>d[0])).size===pool.cards.length);
        ok(pool.cards.length<=200&&pool.cards.every(d=>pool.deck.includes(d[0]))&&pool.art.every(a=>Array.isArray(a)&&a.length===2)&&new Set(pool.art.map(a=>a[0])).size===pool.art.length);
        const profile=pool.person?PROFILES[pool.person]:null;ok(!pool.person||profile);
        const cards=pool.cards.filter(d=>pool.deck.includes(d[0])).map(d=>{
            if(d.length===8&&pool.person==='dealer'){
                // Existing dealer dictionaries have no prose source. Accept
                // only their exact known saved definition, with its saved cost.
                const original=legacy.create(1,n=>n-1).cards.n.find(c=>c[0]===d[0]);
                ok(original&&same(d.slice(0,4),original.slice(0,4))&&same(d.slice(5),original.slice(5))&&d[4]===(starRule(rule)?original[4]:0));return copy(d);
            }
            return parse(d,pool.art,!!profile,starRule(rule));
        });
        ok(pool.deck.every(id=>cards.some(d=>d[0]===id))&&cards.some(d=>d[3]==='unit'));
        if(profile)ok(cards.every(d=>profile.species.includes(d[1])&&(!Object.keys({...RIVAL_TEXT,...DEALER_TEXT}).includes(d[7])||profile.effects.includes(d[7])))&&cards.every(d=>d[7]!=='aid'||d[1]==='spirit'));
        return cards;
    }
    function sharedCreate(rule,pools,rng){
        const cards=Object.fromEntries(['c','n'].map(s=>[s,sharedSide(rule,pools[s])])),effects=copy(PROGRAMS);
        const old=legacy.create(1,n=>n-1);
        for(const d of [...cards.c,...cards.n]){const id=d[7];effects[id]=copy(PROGRAMS[id]||COMEBACK_PROGRAMS[id]||CONNECT_PROGRAMS[id]||RIVAL_PROGRAMS[id]||old.effects[id]);ok(effects[id]);}
        const decks={},order={};for(const s of ['c','n']){decks[s]=shuffle(pools[s].deck.length,rng).map(i=>pools[s].deck[i]);order[s]=shuffle(decks[s].length,rng);}
        const m={version:starRule(rule)?4:3,id:1,rules:rule,source:{rival:{}},effects,cards,decks,strategy:'',order,log:[],b:initial(order,Object.keys(effects).some(id=>comeback(id)||connected(id)))};ok(fits(m));return m;
    }
    return {RULES,STAR_RULE,starRule,matchesRule,source,readiness,creationContract,checkCards,designContract,designedSource,create,apply,at,trace,valid,view,legal,accepts,ai,rivalStrategy,needsCoin,definition,fits,actor,sourceValid,COMEBACK_TEXT,CONNECT_TEXT,sharedSide,sharedCreate};
});
