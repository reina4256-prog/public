(function(root,factory){if(typeof module==='object'&&module.exports)module.exports=factory;else root.NativeAuthoredFactory=factory;})(typeof globalThis!=='undefined'?globalThis:this,function(legacy){
    'use strict';
    const copy=v=>structuredClone(v),same=(a,b)=>JSON.stringify(a)===JSON.stringify(b),ok=v=>{if(!v)throw Error('authored_action');};
    const normalize=s=>String(s).normalize('NFKC').replace(/\s+/gu,''),other=s=>s==='c'?'n':'c',side=id=>id[0];
    // A versioned adapter for the rule actually authored by the player. This is
    // deliberately not a claim that arbitrary prose can be executed privately.
    const RULES='双方HP8000、0以下で敗北。各20枚以上、開始前に双方別々にシャッフルし上から5枚引く。以後、効果以外で順序を変えない。各自ターン開始に1枚引き、引けなければ敗北。通常召喚は毎自ターン1体、表側攻撃・表側守備・裏側守備を選ぶ。攻守の基本範囲0～4000。各体の表示変更は毎自ターン攻撃前に1回。伏せたターンは反転不可、通常操作で裏には戻せない。攻撃表示のみ各自ターン1回攻撃、先攻初回は不可。攻撃同士は低い方を破壊し差をその持ち主へ与え、同値は両方破壊。守備へは攻撃が守備を超えた時だけ守備側を破壊しHP損失なし。相手モンスター不在なら攻撃力分の直接攻撃。破壊は捨札へ。伏せ内容は所有者のみ確認。罠は裏で設置し翌ターン以降に条件成立時、所有者が発動か見送りを選ぶ。罠は古い順に確認し一行動一枚、応酬なし。選択完了前に元行動を解決しない。攻撃無効なら伏せは公開せず、続行なら守備側を公開し反転効果、戦闘、破壊時効果の順に処理。自発反転も反転効果を処理。マナ・進化・勝利点なし。';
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
    const PROFILES={adventurer:{species:['beetle','spirit'],effects:['aid','scout']},building:{species:['machine'],effects:['assembly','repair']}};
    function designContract(person){const p=PROFILES[person];if(!p)return null;return {person,species:copy(p.species),requiredEffects:copy(p.effects),effects:{none:'',...Object.fromEntries(TEMPLATES),...Object.fromEntries(p.effects.map(id=>[id,RIVAL_TEXT[id]]))}};}
    function rivalPlan(c,person,rule,before=Infinity){const history=(c.sealed||[]).filter(m=>m.id<before&&m.version===3&&m.source.rule[0]===rule&&m.source.rival.person===person),last=history.at(-1);if(!last)return null;
        const rival=copy(last.source.rival),plan=rival.plan,completed=history.filter(m=>m.source.rival.plan.seed===plan.seed&&m.id>(plan.cursor||0)&&['c','n','draw'].includes(m.b.result));
        if(completed.length<5)return rival;
        const basis=completed.slice(0,5),preferUnit=basis.filter(m=>m.b.result==='c').length*2>=5,candidates=rival.cards.filter(d=>(parse(['card-'+d[0].slice(1),'memory-1',...d.slice(2)],[['memory-1',d[1]]],true)[3]==='unit')===preferUnit);
        for(let i=Math.max(0,rival.ids.length-4);i<rival.ids.length;i++){if(rival.ids.filter(id=>id===rival.ids[i]).length<=4||!candidates.length)continue;rival.ids[i]=candidates[(i+plan.revision)%candidates.length][0];}
        plan.revision++;plan.basis=basis.map(m=>m.id);plan.cursor=basis.at(-1).id;return rival;
    }
    function matchesRule(r){return typeof r==='string'&&r.length<=500&&normalize(r)===normalize(RULES);}
    function source(c,through=c.commands.length){
        const commands=c.commands.slice(0,through);let rule=null,cards=[],deck=[];
        for(const e of commands){const r=e.request;if(r.kind==='rules'){rule=[e.turn,r.text];cards=[];deck=[];}else if(r.kind==='cards')cards.push(...r.cards);else if(r.kind==='deck')deck=copy(r.ids);}
        return {through,rule,cards:copy(cards),deck,art:c.album.filter(m=>cards.some(d=>d[1]===m.id)).map(m=>[m.id,m.skin])};
    }
    function parse(d,art,rival=false){
        ok(Array.isArray(d)&&d.length===5&&/^card-[1-9]\d*$/.test(d[0])&&/^memory-[1-9]\d*$/.test(d[1])&&typeof d[2]==='string'&&d[2].trim()&&d[2].length<=40&&normalize(d[3])==='0'&&typeof d[4]==='string'&&d[4].length<=160);
        const species=art.find(a=>a[0]===d[1])?.[1];ok(legacy.SPECIES.includes(species));
        const text=normalize(d[4]).replace(/^\[(unit(?::basic)?|support|trap)\]/u,''),stat=/^攻撃力(\d+)[/・]防御力(\d+)。/u.exec(text);
        let kind='unit',atk=0,def=0,effect='none';
        if(stat){atk=Number(stat[1]);def=Number(stat[2]);ok(atk<=4000&&def<=4000);const body=text.slice(stat[0].length);if(body){effect=TEMPLATES.find(a=>normalize(a[1])===body)?.[0]||(rival?Object.entries(RIVAL_TEXT).find(a=>normalize(a[1])===body)?.[0]:null);ok(['flip-heal','entry-draw','death-damage',...(rival?Object.keys(RIVAL_TEXT):[])].includes(effect));}}
        else {kind='trap';effect=TEMPLATES.find(a=>normalize(a[1])===text)?.[0];ok(['barrier','pit'].includes(effect));}
        return [d[0],species,d[2],kind,0,atk,def,effect,d[4]];
    }
    function compile(src){
        ok(src&&Object.keys(src).sort().join(',')===(src.rival?'art,cards,deck,rival,rule,through':'art,cards,deck,rule,through')&&Number.isSafeInteger(src.through)&&src.through>0&&Array.isArray(src.rule)&&src.rule.length===2&&/^turn-[1-9]\d*$/.test(src.rule[0])&&matchesRule(src.rule[1]));
        ok(Array.isArray(src.cards)&&src.cards.length>0&&new Set(src.cards.map(d=>d[0])).size===src.cards.length&&Array.isArray(src.art)&&src.art.every(a=>Array.isArray(a)&&a.length===2)&&new Set(src.art.map(a=>a[0])).size===src.art.length);
        ok(Array.isArray(src.deck)&&src.deck.length>=20&&src.deck.length<=200&&src.deck.every(id=>src.cards.some(d=>d[0]===id)));
        const cards=src.cards.filter(d=>src.deck.includes(d[0])).map(d=>parse(d,src.art));ok(cards.some(d=>d[3]==='unit'));
        if(src.rival){const r=src.rival,p=PROFILES[r.person];ok(p&&Object.keys(r).sort().join(',')==='cards,ids,person,plan,text'&&typeof r.text==='string'&&r.text.trim()&&r.text.length<=200&&Array.isArray(r.cards)&&r.cards.length>=6&&r.cards.length<=12&&Array.isArray(r.ids)&&r.ids.length>=20&&r.ids.length<=200);
            const plan=r.plan;ok(plan&&Object.keys(plan).sort().join(',')==='basis,cursor,revision,seed'&&Number.isSafeInteger(plan.seed)&&plan.seed>0&&Number.isSafeInteger(plan.revision)&&plan.revision>0&&Array.isArray(plan.basis)&&plan.basis.length<=5&&plan.basis.every(Number.isSafeInteger)&&(plan.cursor===null||Number.isSafeInteger(plan.cursor)&&plan.cursor>0));
            const npc=r.cards.map((d,i)=>{ok(Array.isArray(d)&&d.length===5&&d[0]==='r'+(i+1)&&p.species.includes(d[1]));const out=parse(['card-'+(i+1),'memory-1',...d.slice(2)],[['memory-1',d[1]]],true);out[0]=d[0];return out;});
            ok(r.ids.every(id=>npc.some(d=>d[0]===id))&&npc.every(d=>r.ids.includes(d[0]))&&npc.filter(d=>d[3]==='unit').length>=2&&p.species.every(s=>npc.some(d=>d[1]===s))&&p.effects.every(e=>npc.some(d=>d[7]===e)));
            ok(npc.every(d=>!Object.keys(RIVAL_TEXT).includes(d[7])||p.effects.includes(d[7]))&&npc.every(d=>d[7]!=='aid'||d[1]==='spirit'));
            const effects={...copy(PROGRAMS),...Object.fromEntries(p.effects.map(id=>[id,copy(RIVAL_PROGRAMS[id])]))};
            return {cards:{c:cards,n:npc},effects,n:copy(r.ids),strategy:r.text};}
        const base=legacy.create(1,n=>n-1),effects=copy(PROGRAMS);
        for(const d of base.cards.n)effects[d[7]]=base.effects[d[7]];
        return {cards:{c:cards,n:base.cards.n.map(d=>[...d.slice(0,4),0,...d.slice(5)])},effects,n:base.decks.n,strategy:'Use own cards and public board. Summon strongest legal attacker, set traps, gamble only above2200 HP. Attack hidden targets without inspecting them; conserve attacks against stronger public defence.'};
    }
    function readiness(c,person='dealer'){const src=source(c);if(!matchesRule(src.rule?.[1]))return null;
        if(src.deck.length<20)return {ready:false,reason:'deck-required',rule:src.rule[1]};
        const unsupported=[];for(const d of src.cards.filter(d=>src.deck.includes(d[0])))try{parse(d,src.art);}catch(_){unsupported.push(d[0]);}
        if(unsupported.length)return {ready:false,reason:'unsupported-card',ids:unsupported,rule:src.rule[1]};
        try{if(person!=='dealer'){ok(PROFILES[person]);const previous=rivalPlan(c,person,src.rule[0]);if(previous)src.rival=previous;}compile(src);const m=create(1,n=>n-1,src);ok(fits(m));return {ready:true,source:src,rule:src.rule[1],...(person!=='dealer'&&!src.rival?{design:designContract(person),seed:(c.sealed?.at(-1)?.id||0)+1}:{})};}catch(_){return {ready:false,reason:'capacity-or-deck',rule:src.rule[1]};}
    }
    function designedSource(preparation,design){ok(preparation?.ready&&preparation.design&&design&&Object.keys(design).sort().join(',')==='cards,ids,text');const src={...copy(preparation.source),rival:{person:preparation.design.person,...copy(design),plan:{seed:preparation.seed,revision:1,basis:[],cursor:null}}};create(1,n=>n-1,src);return src;}
    function shuffle(n,rng){const a=Array.from({length:n},(_,i)=>i);for(let i=n-1;i>0;i--){const j=rng(i+1);ok(Number.isSafeInteger(j)&&j>=0&&j<=i);[a[i],a[j]]=[a[j],a[i]];}return a;}
    function initial(order){const p=s=>({h:8000,d:order[s].slice(5).map(i=>s+i),a:order[s].slice(0,5).map(i=>s+i),f:[],t:[],g:[],u:0});const b={turn:1,side:'c',c:p('c'),n:p('n'),wait:null,result:null};draw(b,'c');return b;}
    function create(id,rng,src){const spec=compile(src),decks={c:shuffle(src.deck.length,rng).map(i=>src.deck[i]),n:shuffle(spec.n.length,rng).map(i=>spec.n[i])},order={c:shuffle(decks.c.length,rng),n:shuffle(decks.n.length,rng)};
        const m={version:src.rival?3:2,id,rules:src.rule[1],source:copy(src),effects:spec.effects,cards:spec.cards,decks,strategy:spec.strategy,order,log:[],b:initial(order)};ok(fits(m));return m;}
    function definition(m,id){if(typeof id!=='string'||!/^([cn])(0|[1-9]\d*)$/.test(id))return undefined;return m.cards[side(id)]?.find(d=>d[0]===m.decks[side(id)]?.[Number(id.slice(1))]);}
    const field=(b,id)=>typeof id==='string'?b[side(id)]?.f.find(f=>f[0]===id):null;
    function notify(trace,kind,b,data={}){if(trace)trace(kind,copy(b),data);}
    function draw(b,s,trace){if(b[s].d.length)b[s].a.push(b[s].d.shift());else b.result=other(s);notify(trace,'draw',b,{side:s});}
    function victory(b){if(b.c.h<=0||b.n.h<=0)b.result=b.c.h<=0?(b.n.h<=0?'draw':'n'):'c';if(b.result)b.wait=null;}
    // Destruction has one exit point. Releases never call this function.
    function remove(m,b,id,destroyed=false,trace){const p=b[side(id)];for(const zone of ['f','t']){const at=p[zone].findIndex(f=>f[0]===id);if(at>=0){p[zone].splice(at,1);p.g.push(id);notify(trace,destroyed?'destroy':'leave',b,{id,side:side(id)});if(destroyed&&definition(m,id)[7]==='death-damage'){b[other(side(id))].h-=500;notify(trace,'hp',b,{side:other(side(id)),amount:-500,source:id});}return;}}throw Error('missing');}
    function reveal(m,b,f,trace){if(f[1]!=='h')return;f[1]='d';notify(trace,'reveal',b,{id:f[0],side:side(f[0])});if(definition(m,f[0])[7]==='flip-heal'&&f[5]!==b.turn){f[5]=b.turn;b[side(f[0])].h+=500;notify(trace,'hp',b,{side:side(f[0]),amount:500,source:f[0]});}}
    function damage(m,b,a,trace){const f=field(b,a.id);if(!f)return;const s=side(a.id),o=other(s),atk=Math.max(0,definition(m,a.id)[5]+f[6]);
        if(a.target===o){b[o].h-=atk;notify(trace,'hp',b,{side:o,amount:-atk,source:a.id});victory(b);return;}
        const target=field(b,a.target);if(!target)return;reveal(m,b,target,trace);const d=definition(m,a.target),defence=target[1]!=='a',power=defence?d[6]:Math.max(0,d[5]+target[6]);
        // Determine battle damage and simultaneous destruction before triggers.
        const dead=[];if(atk>power){dead.push(a.target);if(!defence){b[o].h-=atk-power;notify(trace,'hp',b,{side:o,amount:power-atk,source:a.id});}}else if(atk<power&&(!defence||a.battle===1)){if(!defence)dead.push(a.id);b[s].h-=power-atk;notify(trace,'hp',b,{side:s,amount:atk-power,source:a.target});}else if(atk===power&&!defence)dead.push(a.id,a.target);
        for(const id of dead)remove(m,b,id,true,trace);victory(b);
    }
    function trapCost(m,id){return {barrier:500,pit:1000}[definition(m,id)?.[7]]||0;}
    function eligible(m,b,id,a){const effect=definition(m,id)[7],t=b[side(id)].t.find(t=>t[0]===id),f=field(b,a.id);return t&&t[1]<b.turn&&b[side(id)].h>trapCost(m,id)&&(effect!=='pit'||f&&definition(m,a.id)[5]+f[6]>=2000);}
    function resolve(m,b,a,id,coin,trace){const s=side(a.id),o=other(s),effect=definition(m,id)[7];ok(eligible(m,b,id,a));b[o].h-=trapCost(m,id);notify(trace,'hp',b,{side:o,amount:-trapCost(m,id),source:id,cost:true});remove(m,b,id,false,trace);
        if(effect==='barrier'||effect==='shield'){ok(coin===null);return;}
        if(effect==='pit'){ok(coin===null);if(field(b,a.id))remove(m,b,a.id,true,trace);victory(b);return;}
        ok(['mirror','fall'].includes(effect)&&(coin===0||coin===1));if(coin){if(effect==='fall'){if(field(b,a.id))remove(m,b,a.id,true,trace);}else {b[s].h-=1000;notify(trace,'hp',b,{side:s,amount:-1000,source:id});}}else {const amount=effect==='fall'?1200:1000;b[o].h-=amount;notify(trace,'hp',b,{side:o,amount:-amount,source:id});if(b[o].h>0)damage(m,b,a,trace);}victory(b);
    }
    function actor(m){return m.b.wait?(m.b.wait.kind==='draw'?side(m.b.wait.ids[0]):other(side(m.b.wait.action.id))):m.b.side;}
    // Per-action rule discriminator preserves every historical replay byte-for-byte.
    const currentAction=a=>['attack','choose','pass'].includes(a.kind)?{...a,battle:1}:a;
    function step(m,board,a,coin=null,trace){const b=copy(board);ok(!b.result&&a&&typeof a==='object'&&!Array.isArray(a));const keys={summon:['kind','id','mode','release'],set:['kind','id'],mode:['kind','id','mode'],ability:['kind','id'],cast:['kind','id'],attack:['kind','id','target'],choose:['kind','id','use'],pass:['kind','ids'],end:['kind'],stop:['kind']}[a.kind];const tagged=Object.hasOwn(a,'battle');ok(!tagged||['attack','choose','pass'].includes(a.kind)&&a.battle===1);ok(keys&&Object.keys(a).length===keys.length+Number(tagged)&&keys.every(k=>Object.hasOwn(a,k)));
        if(a.kind==='stop'){ok(coin===null);b.result='stopped';b.wait=null;return b;}
        if(b.wait){const w=b.wait;let id=w.ids[w.at];
            if(w.kind==='trap'&&a.kind==='pass'){ok(coin===null&&Array.isArray(a.ids)&&a.ids.length>=2&&same(a.ids,w.ids.slice(w.at,w.at+a.ids.length)));if(a.battle===1)w.action.battle=1;w.no.push(...a.ids);w.at+=a.ids.length;if(w.at===w.ids.length){b.wait=null;damage(m,b,w.action,trace);}victory(b);return b;}
            ok(a.kind==='choose'&&typeof a.use==='boolean');
            if(w.kind==='trap'&&a.use&&a.battle===1){const at=w.ids.indexOf(a.id,w.at);ok(at>=w.at);w.no.push(...w.ids.slice(w.at,at));w.at=at;id=w.ids[at];}
            ok(a.id===id);if(w.kind==='trap'&&a.battle===1)w.action.battle=1;
            if(w.kind==='draw'){ok(coin===null);b.wait=null;if(a.use)draw(b,side(id),trace);}
            else if(a.use){resolve(m,b,w.action,id,coin,trace);b.wait=null;}else {ok(coin===null);w.no.push(id);w.at++;if(w.at===w.ids.length){b.wait=null;damage(m,b,w.action,trace);}}
            victory(b);return b;
        }
        const s=b.side,p=b[s],d=definition(m,a.id),f=field(b,a.id),has=p.a.includes(a.id);ok(a.kind!=='choose');
        if(a.kind==='summon'){ok(has&&d[3]==='unit'&&p.u!==b.turn&&['a','d','h'].includes(a.mode)&&Array.isArray(a.release)&&a.release.length===0);p.a.splice(p.a.indexOf(a.id),1);p.f.push([a.id,a.mode,b.turn,0,0,0,0]);p.u=b.turn;
            if(a.mode!=='h'&&d[7]==='entry-draw'){p.f.at(-1)[5]=b.turn;b.wait={kind:'draw',action:copy(a),ids:[a.id],at:0,no:[]};}
        }else if(a.kind==='set'){ok(has&&d[3]==='trap');p.a.splice(p.a.indexOf(a.id),1);p.t.push([a.id,b.turn]);
        }else if(a.kind==='mode'){ok(f&&side(a.id)===s&&f[3]!==b.turn&&f[4]!==b.turn&&['a','d'].includes(a.mode)&&f[1]!==a.mode&&(f[1]!=='h'||f[2]<b.turn));reveal(m,b,f,trace);f[1]=a.mode;f[3]=b.turn;
        }else if(a.kind==='attack'){ok(coin===null&&f&&side(a.id)===s&&f[1]==='a'&&f[4]!==b.turn&&b.turn>1);const o=other(s),target=field(b,a.target);ok(target?side(a.target)===o:a.target===o&&!b[o].f.length);f[4]=b.turn;const ids=b[o].t.map(t=>t[0]).filter(id=>eligible(m,b,id,a));if(ids.length)b.wait={kind:'trap',action:copy(a),ids,at:0,no:[]};else damage(m,b,a,trace);
        }else if(a.kind==='cast'){ok(has&&d[3]==='support'&&d[7]==='stake'&&p.h>500);p.h-=500;notify(trace,'hp',b,{side:s,amount:-500,source:a.id,cost:true});p.a.splice(p.a.indexOf(a.id),1);p.g.push(a.id);draw(b,s,trace);
        }else if(a.kind==='ability'&&m.version===3&&Object.hasOwn(RIVAL_PROGRAMS,d?.[7])){ok(f&&side(a.id)===s&&f[1]!=='h'&&f[5]!==b.turn&&coin===null);const e=d[7];
            if(e==='aid'||e==='repair'){ok(f[4]!==b.turn);if(e==='repair'){ok(p.h<8000);const previous=p.h;p.h=Math.min(8000,p.h+500);notify(trace,'hp',b,{side:s,amount:p.h-previous,source:a.id});}else {const targets=p.f.filter(v=>v!==f&&v[1]!=='h'&&definition(m,v[0])[1]==='beetle');ok(targets.length);for(const v of targets)v[6]+=400;}f[4]=b.turn;}
            else {ok(p.h>500);if(e==='assembly'){ok(p.f.some(v=>v!==f&&v[1]!=='h'&&definition(m,v[0])[1]==='machine'));f[6]+=600;}p.h-=500;notify(trace,'hp',b,{side:s,amount:-500,source:a.id,cost:true});if(e==='scout')draw(b,s,trace);}f[5]=b.turn;
        }else if(a.kind==='ability'){ok(f&&side(a.id)===s&&f[1]!=='h'&&f[5]!==b.turn&&['wager','dragon'].includes(d[7])&&(coin===0||coin===1));const cost=d[7]==='dragon'?1000:500;ok(p.h>cost);p.h-=cost;notify(trace,'hp',b,{side:s,amount:-cost,source:a.id,cost:true});f[5]=b.turn;if(coin)f[6]+=d[7]==='dragon'?1400:1200;else if(d[7]==='dragon')remove(m,b,a.id,true,trace);else f[6]=-d[5];
        }else if(a.kind==='end'){ok(coin===null);for(const f of [...b.c.f,...b.n.f])f[6]=0;b.side=other(s);b.turn++;notify(trace,'turn',b,{side:b.side});draw(b,b.side,trace);
        }else throw Error('authored_action');
        if(a.kind!=='ability')ok(coin===null);victory(b);return b;
    }
    function fits(m){return m.rules.length<=500&&m.strategy.length<=200&&Object.values(m.effects).every(e=>JSON.stringify(e).length<=160)&&JSON.stringify(m.b).length<=1000&&JSON.stringify({rules:m.rules,effects:m.effects,cards:m.cards,decks:m.decks,strategy:m.strategy,board:'x'.repeat(1000)}).length<=6000;}
    function needsCoin(m,a){return a.kind==='ability'&&['wager','dragon'].includes(definition(m,a.id)?.[7])||a.kind==='choose'&&a.use&&['mirror','fall'].includes(definition(m,a.id)?.[7]);}
    function apply(m,a,coin=null){a=currentAction(a);const next=copy(m);next.b=step(m,m.b,a,coin);next.log.push({a:copy(a),coin});ok(fits(next));return next;}
    // Read-only replay of already committed coins. No entropy or gameplay write.
    function at(m,through){ok(Number.isSafeInteger(through)&&through>=0&&through<=m.log.length);let b=initial(m.order);for(const e of m.log.slice(0,through))b=step(m,b,e.a,e.coin);return {...copy(m),b,log:copy(m.log.slice(0,through))};}
    function trace(m,a,coin,visit,replay=false){return step(m,m.b,replay?a:currentAction(a),coin,visit);}
    function legal(m){if(m.b.result)return [];const b=m.b,s=actor(m),p=b[s];if(b.wait){const ids=b.wait.ids.slice(b.wait.at),id=ids[0],moves=[{kind:'choose',id,use:true},{kind:'choose',id,use:false}];if(b.wait.kind==='trap'){for(const id of ids.slice(1))moves.push({kind:'choose',id,use:true});for(let n=2;n<=ids.length;n++)moves.push({kind:'pass',ids:ids.slice(0,n)});}return moves;}const moves=[];
        for(const id of p.a){const d=definition(m,id);if(d[3]==='unit')for(const mode of ['a','d','h'])moves.push({kind:'summon',id,mode,release:[]});else moves.push({kind:d[3]==='trap'?'set':'cast',id});}
        for(const f of p.f){for(const mode of ['a','d'])moves.push({kind:'mode',id:f[0],mode});moves.push({kind:'ability',id:f[0]});for(const target of b[other(s)].f.length?b[other(s)].f.map(f=>f[0]):[other(s)])moves.push({kind:'attack',id:f[0],target});}moves.push({kind:'end'});
        // Do not filter on future secret effects or capacity: that would give a
        // strategy a hidden-information oracle through the available move list.
        return moves.filter(a=>{try{step(m,b,a,needsCoin(m,a)?1:null);return true;}catch(_){return false;}});
    }
    function view(m,s){const b=m.b,project=o=>{const p=b[o],own=o===s;return {hp:p.h,deck:p.d.length,hand:own?p.a.map(id=>({id,card:copy(definition(m,id))})):p.a.length,field:p.f.map(f=>({id:f[0],mode:f[1],...(own||f[1]!=='h'?{card:copy(definition(m,f[0])),bonus:f[6]}:{})})),traps:p.t.map(t=>({id:t[0],...(own?{card:copy(definition(m,t[0]))}:{})})),grave:p.g.map(id=>({id,card:copy(definition(m,id))}))};};
        return {id:m.id,revision:m.log.length,turn:b.turn,side:b.side,result:b.result,c:project('c'),n:project('n'),wait:b.wait?{kind:b.wait.kind,actor:actor(m),action:copy(b.wait.action),candidate:actor(m)===s?b.wait.ids[b.wait.at]:null,...(actor(m)===s?{choices:b.wait.ids.slice(b.wait.at)}:{})}:null};}
    function rivalStrategy(person,observation,moves){const me=observation.n,enemy=observation.c,byId=id=>[...me.hand,...me.field,...me.traps].find(i=>i.id===id),find=k=>moves.find(a=>a.kind===k);
        if(observation.wait)return legacy.trapDecision(observation,moves,person);
        const summon=moves.filter(a=>a.kind==='summon'&&a.mode==='a').sort((a,b)=>{
            const rank=a=>{const d=byId(a.id).card;return d[5]+(person==='adventurer'&&d[7]==='aid'&&me.field.some(f=>f.card[1]==='beetle')?2000:0)+(person==='building'&&d[7]==='repair'&&me.hp<7000?2200:0);};return rank(b)-rank(a);})[0];
        if(summon)return summon;if(find('set'))return find('set');
        const ability=moves.find(a=>a.kind==='ability'&&(byId(a.id).card[7]!=='scout'||me.hp>2200&&me.deck>0));if(ability)return ability;
        return legacy.strategy(observation,moves.filter(a=>a.kind!=='ability'));}
    function ai(m){ok(actor(m)==='n');const observation=view(m,'n'),moves=legal(m);if(m.version===3)return rivalStrategy(m.source.rival.person,observation,moves);if(observation.wait)return legacy.trapDecision(observation,moves,'dealer');const summon=moves.filter(a=>a.kind==='summon'&&a.mode==='a').sort((a,b)=>definition(m,b.id)[5]-definition(m,a.id)[5])[0];if(summon)return summon;return legacy.strategy(observation,moves);}
    function valid(m){try{ok(m&&Object.keys(m).sort().join(',')==='b,cards,decks,effects,id,log,order,rules,source,strategy,version'&&m.version===(m.source.rival?3:2)&&Number.isSafeInteger(m.id)&&m.id>0&&m.rules===m.source.rule[1]);const spec=compile(m.source);ok(same(m.cards,spec.cards)&&same(m.effects,spec.effects)&&m.strategy===spec.strategy);
        for(const s of ['c','n']){const slots=s==='c'?m.source.deck:spec.n;ok(Array.isArray(m.decks[s])&&same([...m.decks[s]].sort(),[...slots].sort())&&same([...m.order[s]].sort((a,b)=>a-b),Array.from({length:slots.length},(_,i)=>i)));}
        let b=initial(m.order);for(const e of m.log){ok(Object.keys(e).sort().join(',')==='a,coin');b=step(m,b,e.a,e.coin);}return same(b,m.b)&&fits(m);
    }catch(_){return false;}}
    function sourceValid(c,m){try{if(![2,3].includes(m.version))return true;const {rival,...base}=m.source;if(m.source.through>c.commands.length||!same(source(c,m.source.through),base))return false;if(m.version!==3)return !rival;const previous=rivalPlan(c,rival.person,base.rule[0],m.id);return previous?same(previous,rival):same(rival.plan,{seed:m.id,revision:1,basis:[],cursor:null});}catch(_){return false;}}
    return {RULES,matchesRule,source,readiness,designContract,designedSource,create,apply,at,trace,valid,view,legal,ai,rivalStrategy,needsCoin,definition,fits,actor,sourceValid};
});
