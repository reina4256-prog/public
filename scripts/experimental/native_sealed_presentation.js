'use strict';
// A read-only projection of a committed batch. Never pass referee snapshots to
// the renderer/voice API, and never recover a hidden name from the card dictionary.
const sealed=require('../../experimental_word_llm_native_sealed');
const copy=v=>structuredClone(v),same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const items=(v,s)=>[...v[s].field,...v[s].traps,...v[s].grave];
const visible=(v,id)=>id&&items(v,id[0]).find(i=>i.id===id&&i.card);
function build(match,from,{turnId,locale,character,style='',opponentName,perspective='c',sharedProfiles=null}){
    if(!Number.isSafeInteger(from)||from<0||from>match.log.length)throw Error('presentation_range');
    const catalog=require('../../locales/'+locale+'.json'),t=(key,...args)=>{const text=catalog[key];if(typeof text!=='string')throw Error('presentation_locale:'+key);return text.replace(/\{\{(\d+)\}\}/g,(_,i)=>String(args[Number(i)]??''));};
    const person=match.source?.rival?.person||'dealer';
    const profile=side=>sharedProfiles?(sharedProfiles[side].deck.person|| (locale==='ja'&&/関西|kansai/iu.test(sharedProfiles[side].speechStyle)?'ck':'c')):side==='n'?person:locale==='ja'&&/関西|kansai/iu.test(style)?'ck':'c';
    const speaker=side=>sharedProfiles?sharedProfiles[side].identity.name:side==='n'?opponentName:character.name;
    const cardName=item=>!item?.card?t('sealed.hidden'):item.card.length===9?item.card[2]:t(item.card[2]);
    const frames=[];let current=sealed.at(match,from),view=sealed.view(current,perspective);const initial=copy(view);
    function add(kind,after,data={},speech=null,card=null){const frame={kind,before:view,after,revision:after.revision,...data,card:card?copy(card):null,speech:speech?{side:speech.side,text:speech.text,speaker:speaker(speech.side)}:null};frames.push(frame);view=after;}
    function declaration(a,before,after,coin){const side=a.id?.[0]||a.ids?.[0]?.[0]||before.side,pubBefore=sealed.view({...current,b:before},null),pubAfter=sealed.view({...current,b:after},null);
        let item=visible(pubAfter,a.id)||visible(pubBefore,a.id),kind=a.kind;
        if(kind==='end'||kind==='stop'||kind==='choose'&&!a.use&&side==='n')return;
        if(kind==='summon'&&a.mode==='h'){kind='hiddenSummon';item=null;}
        if(kind==='set'){item=null;}
        if(kind==='choose')kind=!a.use?'decline':before.wait?.kind==='draw'?'drawEffect':'trap';
        if(kind==='pass')kind='decline';
        const target=a.target==='c'||a.target==='n'?t('sealed.say.player'):cardName(visible(pubBefore,a.target));
        let body=t('sealed.say.'+kind,cardName(item),target);
        if(['cast','ability','trap'].includes(kind)&&(sealed.authored.COMEBACK_TEXT[item?.card?.[7]]||sealed.authored.CONNECT_TEXT[item?.card?.[7]]))body+=' '+t('sealed.effect.'+item.card[7]);
        if(kind==='trap'){const effect=item?.card?.[7],key=['mirror','fall'].includes(effect)?effect+coin:effect;if(['barrier','pit','shield','mirror0','mirror1','fall0','fall1'].includes(key))body+=' '+t('sealed.say.effect.'+key);}
        add('declaration',view,{move:a.kind,id:a.id||null,target:a.target||null,side}, {side,text:t('sealed.say.wrap.'+profile(side),body)},item||a.id?item||{id:a.id,...(a.mode?{mode:a.mode}:{})}:null);
    }
    // V1 has no flip/death triggers. Stage its public differences without
    // guessing identities from a private pre-action board.
    function legacyPoints(before,after,a,publicAfter){let stage=copy(before);const points=[];
        for(const side of ['c','n']){
            for(const item of stage[side].field){const next=visible(publicAfter,item.id);if(item.mode==='h'&&next){Object.assign(item,copy(next),{mode:'d'});points.push({kind:'reveal',view:copy(stage),data:{id:item.id,side}});}}
            if(stage[side].hp!==after[side].hp){const amount=after[side].hp-stage[side].hp;stage[side].hp=after[side].hp;points.push({kind:'hp',view:copy(stage),data:{side,amount}});}
            for(const zone of ['field','traps'])for(const item of [...stage[side][zone]])if(!after[side][zone].some(i=>i.id===item.id)&&after[side].grave.some(i=>i.id===item.id)){
                stage[side][zone]=stage[side][zone].filter(i=>i.id!==item.id);stage[side].grave.push(copy(after[side].grave.find(i=>i.id===item.id)));
                points.push({kind:zone==='field'&&!a.release?.includes(item.id)?'destroy':'leave',view:copy(stage),data:{id:item.id,side}});
            }
        }return points;
    }
    for(let index=from;index<match.log.length;index++){
        const entry=match.log[index],points=[],before=current.b;
        const after=sealed.trace(current,entry.a,entry.coin,(kind,b,data)=>points.push({kind,view:sealed.view({...current,b},perspective),public:sealed.view({...current,b},null),data}),true);
        declaration(entry.a,before,after,entry.coin);
        const end={...current,b:after,log:match.log.slice(0,index+1)},final=sealed.view(end,perspective),publicFinal=sealed.view(end,null);
        const stages=match.version===1?legacyPoints(view,final,entry.a,publicFinal):points;
        for(const point of stages){const pub=point.public||point.view,data=point.data,item=visible(pub,data.id)||(['recycle','leave'].includes(point.kind)?visible(view,data.id):null);
            let speech=point.kind==='destroy'?{side:data.side,text:t('sealed.say.react.'+profile(data.side))}:null;
            if(point.kind==='stance'&&item)speech={side:data.source[0],text:t('sealed.say.wrap.'+profile(data.source[0]),t('sealed.say.stance',cardName(item)))};
            if(point.kind==='draw'&&entry.a.kind!=='end'){const original=visible(pub,entry.a.target)||visible(pub,entry.a.id),count=v=>Array.isArray(v[data.side].hand)?v[data.side].hand.length:v[data.side].hand;if(original?.card?.[7]==='flip-draw'&&count(point.view)>count(view))speech={side:data.side,text:t('sealed.say.wrap.'+profile(data.side),t('sealed.say.flipDraw',cardName(original)))};}
            if(['boost','recycle'].includes(point.kind)&&item){const side=data.source?.[0]||data.side;speech={side,text:t('sealed.say.wrap.'+profile(side),t('sealed.say.'+(data.amount<0?'weaken':point.kind),cardName(item),Math.abs(data.amount||0),data.until))};}
            if(point.kind==='leave'&&entry.a.release?.includes(data.id)&&item)speech={side:data.side,text:t('sealed.say.wrap.'+profile(data.side),t('sealed.say.release',cardName(item)))};
            // Only names public at this exact event may be spoken, including
            // forced flip healing. Trap costs are already in the declaration.
            const source=visible(pub,data.source);
            if(point.kind==='hp'&&source&&data.amount!==0&&!(entry.a.kind==='choose'&&entry.a.use&&before.wait?.kind!=='draw'&&data.source===entry.a.id)){const side=data.source[0],key=data.cost?'cost':data.amount>0?'heal':side===data.side?'selfDamage':'damage';speech={side,text:t('sealed.say.wrap.'+profile(side),t('sealed.say.'+key,cardName(source),Math.abs(data.amount)))};}
            add(point.kind,point.view,data,speech,item);
        }
        add('complete',final,{move:entry.a.kind,id:entry.a.id||null,side:entry.a.id?.[0]||before.side});current=end;
        if(!before.result&&after.result){const outcome=sealed.outcome(end),side=after.result==='n'?'n':'c';
            const result=['c','n'].includes(outcome.result)?t('sealed.say.resultWin',speaker(outcome.result)):t('sealed.result',t('sealed.result.'+outcome.result));
            const body=result+' '+t('sealed.say.resultHp',character.name,outcome.c,opponentName,outcome.n)+' '+t('sealed.reason.'+outcome.reason);
            add('result',final,{side},{side,text:t('sealed.say.wrap.'+profile(side),body)});
        }
    }
    if(!same(current.b,match.b))throw Error('presentation_replay');
    if(frames.some(f=>f.speech&&(f.speech.text.length>1200||!f.speech.text.trim())))throw Error('presentation_text');
    return {turnId,match:match.id,from,to:match.log.length,locale,initial,final:sealed.view(match,perspective),frames};
}
module.exports={build};
