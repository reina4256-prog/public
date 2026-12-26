(function(root,factory){const api=factory(typeof module==='object'&&module.exports?require('./experimental_word_llm_native_authored'):root.NativeAuthoredFactory);if(typeof module==='object'&&module.exports)module.exports=api;else root.NativeSealed=api;})(typeof globalThis!=='undefined'?globalThis:this,function(authoredFactory){
    'use strict';
    const clone=v=>structuredClone(v),same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
    const RULES='sealed-v1: HP8000;20 cards;5 opening;draw1 each turn after first;empty draw loses. Stars1..6: star1 free, otherwise release own monsters totalling target stars or more. One summon/turn;5 monsters,3 traps. Attack/defence/face-down defence. First turn no attack. Defence: no player damage. Traps only after set turn; oldest first;one response per attack. Decline each candidate or activate one. No chains. Effects once per own turn;bonuses expire at end. See sealed-v1 manual.';
    // All rows are complete new definitions, unrelated to legacy card IDs.
    // id, existing art species, display key, kind, stars, ATK, DEF, ability.
    const C=[['scout','balloon','sealed.scout','unit',1,1000,1200,'rally'],['wall','stone','sealed.wall','unit',1,600,1600,'none'],['knight','bird','sealed.knight','unit',3,2300,1800,'boost'],['titan','robot','sealed.titan','unit',6,3200,2400,'none'],['shield','magician','sealed.shield','trap',0,0,0,'shield'],['mirror','spirit','sealed.mirror','trap',0,0,0,'mirror'],['mend','seed','sealed.mend','support',0,0,0,'mend']];
    const N=[['wager','ghost','sealed.wager','unit',1,1200,900,'wager'],['veil','ghost','sealed.veil','unit',1,300,1800,'none'],['dragon','dragon','sealed.dragon','unit',3,2400,1400,'dragon'],['crown','dragon','sealed.crown','unit',6,3300,2500,'none'],['mirror','ghost','sealed.mirror','trap',0,0,0,'mirror'],['fall','dragon','sealed.fall','trap',0,0,0,'fall'],['stake','ghost','sealed.stake','support',0,0,0,'stake']];
    const slots=['scout','scout','scout','scout','wall','wall','wall','wall','knight','knight','knight','titan','shield','shield','shield','mirror','mirror','mirror','mend','mend'];
    const nslots=['wager','wager','wager','wager','veil','veil','veil','veil','dragon','dragon','dragon','crown','mirror','mirror','mirror','fall','fall','fall','stake','stake'];
    const EFFECTS={none:{timing:'none'},rally:{timing:'own-faceup',target:'self',limit:'own-turn',cost:0,atk:400,expiry:'own-end'},boost:{timing:'own-faceup',target:'self',limit:'own-turn',cost:500,atk:500,expiry:'own-end'},wager:{timing:'own-faceup',target:'self',limit:'own-turn',cost:500,chance:[1,2],atk:1200,fail:'atk-zero',expiry:'own-end'},dragon:{timing:'own-faceup',target:'self',limit:'own-turn',cost:1000,chance:[1,2],atk:1400,fail:'self-destroy',expiry:'own-end'},shield:{timing:'enemy-attack-after-set-turn',target:'attack',limit:'consume',success:'negate'},mirror:{timing:'enemy-attack-after-set-turn',limit:'consume',chance:[1,2],success:'negate-enemy-hp-1000',fail:'own-hp-1000-continue'},fall:{timing:'enemy-attack-after-set-turn',limit:'consume',chance:[1,2],success:'destroy-attacker',fail:'own-hp-1200-continue'},mend:{timing:'own-hand',target:'self',limit:'consume',heal:600},stake:{timing:'own-hand',target:'self',limit:'consume',cost:500,draw:1,empty:'lose'}};
    const SPECIES=Object.freeze(['robot','magician','spirit','ghost','stone','balloon','machine','beetle','seed','bird','dragon']);
    const other=s=>s==='c'?'n':'c',owner=id=>id[0];
    function shuffled(randomInt){const a=Array.from({length:20},(_,i)=>i);for(let i=19;i>0;i--){const j=randomInt(i+1);if(!Number.isSafeInteger(j)||j<0||j>i)throw Error('random');[a[i],a[j]]=[a[j],a[i]];}return a;}
    function definition(m,id){const s=owner(id),i=Number(id.slice(1));return m.cards[s].find(d=>d[0]===m.decks[s][i]);}
    function initial(order){const p=s=>({h:8000,d:order[s].slice(5).map(i=>s+i),a:order[s].slice(0,5).map(i=>s+i),f:[],t:[],g:[],u:0});return {turn:1,side:'c',c:p('c'),n:p('n'),wait:null,result:null};}
    function create(id,randomInt){const decks={c:shuffled(randomInt).map(i=>slots[i]),n:shuffled(randomInt).map(i=>nslots[i])},order={c:shuffled(randomInt),n:shuffled(randomInt)},m={version:1,id,rules:RULES,effects:clone(EFFECTS),cards:{c:clone(C),n:clone(N)},decks,strategy:'Public board only. Build star1 fodder, release for dragons; gamble only with HP above cost+1200; defend with old traps. Never inspect opposing hidden cards.',order,log:[],b:initial(order)};if(!fits(m))throw Error('capacity');return m;}
    function fits(m){return m.rules.length<=500&&Object.values(m.effects).every(e=>JSON.stringify(e).length<=160)&&JSON.stringify(m.b).length<=1000&&JSON.stringify({rules:m.rules,effects:m.effects,cards:m.cards,decks:m.decks,strategy:m.strategy,board:'x'.repeat(1000)}).length<=6000;}
    function field(b,id){return b[owner(id)]?.f.find(f=>f[0]===id);}
    const requireOK=ok=>{if(!ok)throw Error('action');};
    // Monster tuple: [instance, a|d|h, summonedTurn, changedTurn, attackedTurn, abilityTurn, bonus].
    function remove(b,id){const p=b[owner(id)];for(const z of ['f','t']){const i=p[z].findIndex(f=>f[0]===id);if(i>=0){p[z].splice(i,1);p.g.push(id);return;}}throw Error('missing');}
    function draw(b,s){const p=b[s];if(!p.d.length)b.result=other(s);else p.a.push(p.d.shift());}
    function victory(b){if(b.c.h<=0||b.n.h<=0)b.result=b.c.h<=0?(b.n.h<=0?'draw':'n'):'c';}
    function legalAttack(m,b,a){const f=field(b,a.id),s=owner(a.id),o=other(s),target=a.target===o?null:field(b,a.target);requireOK(s===b.side&&f&&f[1]==='a'&&f[4]!==b.turn&&b.turn>1);requireOK(target?owner(a.target)===o:!b[o].f.length&&a.target===o);}
    function candidates(b,s){return b[s].t.filter(t=>t[1]<b.turn).map(t=>t[0]);}
    function damage(m,b,a){const f=field(b,a.id);if(!f)return;const s=owner(a.id),o=other(s),atk=Math.max(0,definition(m,a.id)[5]+f[6]);f[4]=b.turn;
        if(a.target===o){b[o].h-=atk;victory(b);return;}
        const target=field(b,a.target);if(!target)return;const d=definition(m,a.target);if(target[1]==='h')target[1]='d';
        const defence=target[1]!=='a',power=defence?d[6]:Math.max(0,d[5]+target[6]);
        if(atk>power){remove(b,a.target);if(!defence)b[o].h-=atk-power;}
        else if(atk<power&&(!defence||a.battle===1)){if(!defence)remove(b,a.id);b[s].h-=power-atk;}
        else if(atk===power&&!defence){remove(b,a.id);remove(b,a.target);}victory(b);
    }
    function resolve(m,b,a,trap,coin){const s=owner(a.id),o=other(s),f=field(b,a.id);if(f)f[4]=b.turn;
        if(!trap){requireOK(coin===null);damage(m,b,a);return;}
        const effect=definition(m,trap)[7];remove(b,trap);
        if(effect==='shield'){requireOK(coin===null);return;}
        requireOK(coin===0||coin===1);
        if(coin===1){if(effect==='fall'&&field(b,a.id))remove(b,a.id);else b[s].h-=1000;}
        else {b[o].h-=effect==='fall'?1200:1000;if(b[o].h>0)damage(m,b,a);}victory(b);
    }
    function step(m,b,a,coin=null){requireOK(a&&typeof a==='object'&&!Array.isArray(a));b=clone(b);requireOK(!b.result);
        const allowed={summon:['kind','id','mode','release'],set:['kind','id'],cast:['kind','id'],mode:['kind','id','mode'],ability:['kind','id'],attack:['kind','id','target'],choose:['kind','id','use'],pass:['kind','ids'],end:['kind'],stop:['kind']}[a.kind];
        requireOK(!Object.hasOwn(a,'battle')||['attack','choose','pass'].includes(a.kind)&&a.battle===1);requireOK(allowed&&Object.keys(a).every(k=>allowed.includes(k)||k==='battle'));
        if(a.kind==='stop'){requireOK(coin===null);b.result='stopped';b.wait=null;return b;}
        if(b.wait){const w=b.wait;let id=w.ids[w.at];
            if(a.kind==='pass'){requireOK(coin===null&&Array.isArray(a.ids)&&a.ids.length>=2&&JSON.stringify(a.ids)===JSON.stringify(w.ids.slice(w.at,w.at+a.ids.length)));if(a.battle===1)w.action.battle=1;w.no.push(...a.ids);w.at+=a.ids.length;if(w.at===w.ids.length){b.wait=null;damage(m,b,w.action);}return b;}
            requireOK(a.kind==='choose'&&typeof a.use==='boolean');if(a.use&&a.battle===1){const at=w.ids.indexOf(a.id,w.at);requireOK(at>=w.at);w.no.push(...w.ids.slice(w.at,at));w.at=at;id=w.ids[at];}requireOK(a.id===id);if(a.battle===1)w.action.battle=1;
            if(a.use){resolve(m,b,w.action,id,coin);b.wait=null;}
            else {requireOK(coin===null);w.no.push(id);w.at++;if(w.at===w.ids.length){const action=w.action;b.wait=null;damage(m,b,action);}}
            return b;}
        requireOK(a.kind!=='choose');const s=b.side,p=b[s],d=a.id&&definition(m,a.id),f=a.id&&field(b,a.id),has=a.id&&p.a.includes(a.id);
        if(a.kind==='summon'){requireOK(has&&d[3]==='unit'&&p.u!==b.turn&&p.f.length<=5&&['a','d','h'].includes(a.mode)&&Array.isArray(a.release)&&new Set(a.release).size===a.release.length);
            requireOK(a.release.every(id=>owner(id)===s&&field(b,id)));
            requireOK(d[4]===1?a.release.length===0:a.release.reduce((n,id)=>n+definition(m,id)[4],0)>=d[4]);
            requireOK(p.f.length-a.release.length<5);for(const id of a.release)remove(b,id);p.a.splice(p.a.indexOf(a.id),1);p.f.push([a.id,a.mode,b.turn,0,0,0,0]);p.u=b.turn;
        }else if(a.kind==='set'){requireOK(has&&d[3]==='trap'&&p.t.length<3);p.a.splice(p.a.indexOf(a.id),1);p.t.push([a.id,b.turn]);
        }else if(a.kind==='cast'){requireOK(has&&d[3]==='support');if(d[7]==='stake'){requireOK(p.h>500);p.h-=500;draw(b,s);}else p.h+=600;p.a.splice(p.a.indexOf(a.id),1);p.g.push(a.id);
        }else if(a.kind==='mode'){requireOK(f&&owner(a.id)===s&&f[2]<b.turn&&f[3]!==b.turn&&f[4]!==b.turn&&['a','d'].includes(a.mode)&&f[1]!==a.mode);f[1]=a.mode;f[3]=b.turn;
        }else if(a.kind==='ability'){requireOK(f&&owner(a.id)===s&&f[1]!=='h'&&f[5]!==b.turn&&['rally','boost','wager','dragon'].includes(d[7]));const cost=d[7]==='rally'?0:d[7]==='dragon'?1000:500;requireOK(p.h>cost);p.h-=cost;f[5]=b.turn;
            if(['wager','dragon'].includes(d[7])){requireOK(coin===0||coin===1);if(coin)f[6]+=d[7]==='dragon'?1400:1200;else if(d[7]==='dragon')remove(b,a.id);else f[6]=-d[5];}
            else {requireOK(coin===null);f[6]+=d[7]==='rally'?400:500;}
        }else if(a.kind==='attack'){requireOK(coin===null);legalAttack(m,b,a);const ids=candidates(b,other(s));if(ids.length)b.wait={action:clone(a),ids,at:0,no:[]};else damage(m,b,a);
        }else if(a.kind==='end'){requireOK(coin===null);for(const unit of p.f)unit[6]=0;b.side=other(s);b.turn++;draw(b,b.side);
        }else throw Error('action');
        if(!['ability','attack','end'].includes(a.kind))requireOK(coin===null);victory(b);return b;
    }
    function needsCoin(m,a){if(a.kind==='ability')return ['wager','dragon'].includes(definition(m,a.id)?.[7]);if(a.kind==='choose'&&a.use)return ['mirror','fall'].includes(definition(m,a.id)?.[7]);return false;}
    const currentAction=a=>['attack','choose','pass'].includes(a.kind)?{...a,battle:1}:a;
    function apply(m,a,coin=null){a=currentAction(a);const b=step(m,m.b,a,coin);requireOK(JSON.stringify(b).length<=1000);const next=clone(m);next.log.push({a:clone(a),coin});next.b=b;requireOK(fits(next));return next;}
    function at(m,through){requireOK(Number.isSafeInteger(through)&&through>=0&&through<=m.log.length);let b=initial(m.order);for(const e of m.log.slice(0,through))b=step(m,b,e.a,e.coin);return {...clone(m),b,log:clone(m.log.slice(0,through))};}
    function trace(m,a,coin,_visit,replay=false){return step(m,m.b,replay?a:currentAction(a),coin);}
    // Explicit allowlist projection: no deck order, enemy hand identities, hidden
    // definitions/stats/notes, release choices or referee history reach the AI/UI.
    function view(m,s){const b=m.b,project=side=>{const p=b[side],own=side===s;return {hp:p.h,deck:p.d.length,hand:own?p.a.map(id=>({id,card:clone(definition(m,id))})):p.a.length,
            field:p.f.map(f=>({id:f[0],mode:f[1],...(own||f[1]!=='h'?{card:clone(definition(m,f[0])),bonus:f[6]}:{})})),traps:p.t.map(t=>({id:t[0],...(own?{card:clone(definition(m,t[0]))}:{})})),grave:p.g.map(id=>({id,card:clone(definition(m,id))}))};};
        return {id:m.id,revision:m.log.length,turn:b.turn,side:b.side,result:b.result,c:project('c'),n:project('n'),wait:b.wait?{actor:other(owner(b.wait.action.id)),action:{...b.wait.action},candidate:other(owner(b.wait.action.id))===s?b.wait.ids[b.wait.at]:null,...(other(owner(b.wait.action.id))===s?{choices:b.wait.ids.slice(b.wait.at)}:{})}:null};}
    // Enumerate using private data only for the acting side. Legality filtering
    // uses the referee, while strategy receives only its observation + legal moves.
    function legal(m){const b=m.b,s=b.wait?other(owner(b.wait.action.id)):b.side,p=b[s],a=[];
        if(b.result)return [];if(b.wait){const ids=b.wait.ids.slice(b.wait.at),id=ids[0],moves=[{kind:'choose',id,use:true},{kind:'choose',id,use:false}];for(const id of ids.slice(1))moves.push({kind:'choose',id,use:true});for(let n=2;n<=ids.length;n++)moves.push({kind:'pass',ids:ids.slice(0,n)});return moves;}
        for(const id of p.a){const d=definition(m,id);if(d[3]==='unit'){
            const options=d[4]===1?[[]]:Array.from({length:1<<p.f.length},(_,mask)=>p.f.filter((_,i)=>mask&(1<<i)).map(f=>f[0]));
            for(const release of options)for(const mode of ['a','d','h'])a.push({kind:'summon',id,mode,release});
        }else a.push({kind:d[3]==='trap'?'set':'cast',id});}
        for(const f of p.f){for(const mode of ['a','d'])a.push({kind:'mode',id:f[0],mode});a.push({kind:'ability',id:f[0]});for(const target of b[other(s)].f.length?b[other(s)].f.map(f=>f[0]):[other(s)])a.push({kind:'attack',id:f[0],target});}
        a.push({kind:'end'});return a.filter(move=>{try{step(m,b,move,needsCoin(m,move)?1:null);return true;}catch(_){return false;}});
    }
    function strategy(observation,moves){const me=observation.n,enemy=observation.c,byId=id=>[...me.hand,...me.field,...me.traps].find(i=>i.id===id),find=k=>moves.find(a=>a.kind===k);
        if(observation.wait)return trapDecision(observation,moves,'dealer');
        const summon=moves.filter(a=>a.kind==='summon'&&a.mode===(enemy.field.length&&byId(a.id).card[4]===1?'h':'a')).sort((a,b)=>byId(b.id).card[4]-byId(a.id).card[4]||a.release.length-b.release.length)[0];if(summon)return summon;
        if(find('set'))return find('set');if(find('cast'))return find('cast');
        const ability=moves.find(a=>a.kind==='ability'&&me.hp>2200);if(ability)return ability;
        const power=f=>f.mode==='a'?f.card[5]+(f.bonus||0):f.card[6];
        const flip=moves.find(a=>a.kind==='mode'&&a.mode==='a'&&(!enemy.field.length||enemy.field.some(f=>!f.card||byId(a.id).card[5]>=power(f))));if(flip)return flip;
        // Hidden opponents are equivalent choices: no definition lookup here.
        const attack=moves.find(a=>a.kind==='attack'&&(a.target==='c'||!enemy.field.find(f=>f.id===a.target)?.card||byId(a.id).card[5]+byId(a.id).bonus>=power(enemy.field.find(f=>f.id===a.target))));return attack||find('end');
    }
    function ai(m){requireOK(!m.b.result&&(m.b.wait?other(owner(m.b.wait.action.id)):m.b.side)==='n');return strategy(view(m,'n'),legal(m));}
    function valid(m){try{requireOK(m&&Object.keys(m).sort().join(',')==='b,cards,decks,effects,id,log,order,rules,strategy,version'&&m.version===1&&same(m.effects,EFFECTS)&&same(m.cards,{c:C,n:N})&&Number.isSafeInteger(m.id)&&m.id>0&&m.rules===RULES&&Array.isArray(m.log)&&m.strategy.length<=200);
        requireOK(same([...m.decks.c].sort(),[...slots].sort())&&same([...m.decks.n].sort(),[...nslots].sort()));
        requireOK(['c','n'].every(s=>Array.isArray(m.cards[s])&&m.cards[s].length>=6&&m.cards[s].every(d=>Array.isArray(d)&&d.length===8&&SPECIES.includes(d[1])&&typeof d[2]==='string'&&d[2].length<=40&&['unit','trap','support'].includes(d[3])&&Number.isSafeInteger(d[4])&&d[4]>=0&&d[4]<=6&&Number.isSafeInteger(d[5])&&d[5]>=0&&d[5]<=4000&&Number.isSafeInteger(d[6])&&d[6]>=0&&d[6]<=4000&&['none','rally','boost','wager','dragon','shield','mirror','fall','mend','stake'].includes(d[7]))&&m.decks[s].length===20&&m.decks[s].every(id=>m.cards[s].some(d=>d[0]===id))&&m.order[s].length===20&&same([...m.order[s]].sort((a,b)=>a-b),Array.from({length:20},(_,i)=>i))));
        let b=initial(m.order);for(const e of m.log){requireOK(Object.keys(e).sort().join(',')==='a,coin');b=step(m,b,e.a,e.coin);}return same(b,m.b)&&fits(m);
    }catch(_){return false;}}
    function historyValid(list){return list===undefined||Array.isArray(list)&&list.every((m,i)=>m.id===i+1&&valid(m)&&(i===list.length-1||!!m.b.result));}
    // Only owner/public observations enter this policy. No referee simulation,
    // hidden definitions, deck order or prospective coin is available here.
    function trapDecision(v,moves,person){
        if(v.wait.kind==='draw')return moves.find(a=>a.use===true);
        if(v.wait.action.revenge)return moves.find(a=>a.kind==='choose'&&a.use===true)||moves[0];
        const me=v.n,enemy=v.c,a=v.wait.action,attacker=enemy.field.find(f=>f.id===a.id),target=me.field.find(f=>f.id===a.target);
        const atk=attacker?.card?Math.max(0,attacker.card[5]+(attacker.bonus||0)):0;
        const power=target?(target.mode==='a'?Math.max(0,target.card[5]+(target.bonus||0)):target.card[6]):0;
        const incoming=!target?atk+(attacker?.card?.[7]==='direct'?300:0):target.mode==='a'?Math.max(0,atk-power):0;
        const destroyed=!!target&&atk>power,death=attacker?.card?.[7]==='death-damage'?500:0;
        const loss=damage=>damage+(damage>=me.hp?12000:0),pass=loss(incoming)-(destroyed&&target.card[7]==='death-damage'?150:0)+(destroyed?Math.min(800,power/3):0);
        const aversion=person==='dealer'?0.5:person==='building'?0.75:0.65;
        let best=moves.find(a=>a.kind==='choose'&&a.use===false),score=pass;
        for(const move of moves.filter(a=>a.kind==='choose'&&a.use)){
            const effect=me.traps.find(t=>t.id===move.id)?.card?.[7];let risk;
            if(effect==='barrier')risk=loss(500);
            else if(effect==='pit')risk=loss(1000+death);
            else if(effect==='gust')risk=loss(1000)-(1-aversion)*Math.min(800,atk/2);
            else if(effect==='shield'||effect==='gale')risk=0;
            else if(effect==='fall'||effect==='mirror'){
                const failure=effect==='fall'?1200:1000,success=effect==='fall'?loss(death):-Math.min(500,enemy.hp);
                risk=(1-aversion)*success+aversion*loss(failure+incoming);
            }else continue;
            // Keep a consumable when taking the attack is equally safe.
            if(risk+40<score){best=move;score=risk+40;}
        }return best;
    }
    const legacy={RULES,SPECIES,create,apply,at,trace,valid,historyValid,view,legal,ai,strategy,trapDecision,needsCoin,definition,shuffled,fits},authored=authoredFactory(legacy),api={...legacy,authored};
    for(const k of ['apply','at','trace','valid','view','legal','ai','needsCoin','definition','fits'])api[k]=(m,...args)=>([2,3,4].includes(m?.version)?authored[k]:legacy[k])(m,...args);
    api.actor=m=>[2,3,4].includes(m.version)?authored.actor(m):m.b.wait?other(owner(m.b.wait.action.id)):m.b.side;
    // Derived from the saved final action and its saved coin, never persisted or
    // adjudicated again. Works for old saves without adding board/save fields.
    api.outcome=m=>{
        if(!m.b.result)return null;
        const result=m.b.result,entry=m.log.at(-1);let reason='battle';
        if(result==='stopped')reason='stopped';
        else if(m.b.c.h<=0&&m.b.n.h<=0)reason='simultaneous';
        else if(result==='c'||result==='n'){
            const loser=other(result);
            if(m.b[loser].h>0)reason='deck';
            else if(entry){
                const previous=api.at(m,m.log.length-1),points=[],destroyed=new Set();
                api.trace(previous,entry.a,entry.coin,(kind,b,data)=>{if(kind==='destroy')destroyed.add(data.id);if(kind==='hp'&&data.side===loser&&b[loser].h<=0)points.push({...data,trigger:destroyed.has(data.source)});},true);
                const cause=points.at(-1),effect=cause?.source&&api.definition(m,cause.source)?.[7];
                if(cause?.effect===true)return {result,reason:cause.source[0]===loser?'effect-self':'effect',c:m.b.c.h,n:m.b.n.h};
                if(cause&&(['fall','mirror'].includes(effect)||effect==='death-damage'&&cause.trigger))reason=cause.source[0]===loser?'trap-self':'effect';
                else if(cause&&['cast','ability'].includes(entry.a.kind))reason=cause.source?.[0]===loser?'effect-self':'effect';
                else if(m.version===1&&entry.a.kind==='choose'&&entry.a.use&&entry.coin===0&&previous.b[loser].h<= (api.definition(m,entry.a.id)[7]==='fall'?1200:1000))reason='trap-self';
                else if(m.version===1&&entry.a.kind==='choose'&&entry.a.use&&entry.coin===1&&api.definition(m,entry.a.id)[7]==='mirror')reason='effect';
            }
        }
        return {result,reason,c:m.b.c.h,n:m.b.n.h};
    };
    api.historyValid=list=>list===undefined||Array.isArray(list)&&list.every((m,i)=>m.id===i+1&&api.valid(m)&&(i===list.length-1||!!m.b.result));
    return api;
});
