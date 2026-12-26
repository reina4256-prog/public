'use strict';
// Receives owner/public observations and legal moves, never a referee match,
// opposing secrets, entropy or future draws.
function decide(v,moves,trapDecision){
    const me=v.c,enemy=v.n,items=[...me.hand,...me.field,...me.traps,...me.grave,...enemy.field,...enemy.grave];
    const item=id=>items.find(i=>i.id===id),atk=i=>(i?.card?.[5]||0)+(i?.bonus||0),effect=i=>i?.card?.[7],find=k=>moves.filter(a=>a.kind===k);
    if(v.wait){const w=v.wait;
        if(w.kind==='draw')return moves.find(a=>a.use===(me.deck>1));
        if(w.kind==='target'){const rank=id=>{const i=item(id);return atk(i)+(effect(i)==='aid'?2000:0)+(w.effect==='patch'&&effect(i)==='knight'?4000:0);};return [...moves].sort((a,b)=>b.ids.reduce((n,id)=>n+rank(id)+1,0)-a.ids.reduce((n,id)=>n+rank(id)+1,0))[0];}
        return trapDecision({n:me,c:enemy,wait:w},moves,'companion');
    }
    const needle=find('cast').find(a=>effect(item(a.id))==='needle');if(needle)return needle;
    const linkedBoost=find('ability').find(a=>effect(item(a.id))==='boost500');if(linkedBoost)return linkedBoost;
    const patch=find('cast').find(a=>effect(item(a.id))==='patch');if(patch&&me.deck<=4)return patch;
    const summons=find('summon');if(summons.length){const rank=a=>{const i=item(a.id),e=effect(i),power=atk(i)+(e==='knight'&&enemy.field.length>me.field.length+1&&me.hp>500?1000:0),beatable=enemy.field.some(f=>f.card&&power>(f.mode==='a'?atk(f):f.card[6])),max=Math.max(0,...enemy.field.map(atk)),mode=e==='jack'&&enemy.field.length?'h':(v.turn===1||power<max)&&!beatable?'h':'a';return power+(beatable?1500:0)+(e==='entry-draw'?800:0)+(e==='knight'?1400:0)+(a.mode===mode?10000:0)-a.release.reduce((n,id)=>n+atk(item(id))+1200,0);};return [...summons].sort((a,b)=>rank(b)-rank(a))[0];}
    if(find('set').length)return find('set')[0];
    const boost=find('ability').find(a=>['knight','boost','rally','dragon'].includes(effect(item(a.id)))&&enemy.field.some(f=>f.card&&atk(item(a.id))<=(f.mode==='a'?atk(f):f.card[6])&&atk(item(a.id))+ (effect(item(a.id))==='knight'?1000:600)>(f.mode==='a'?atk(f):f.card[6]))&&me.hp>1500);if(boost)return boost;
    const tail=find('cast').find(a=>effect(item(a.id))==='tailwind');if(tail&&me.field.some(f=>f.mode!=='h'&&enemy.field.some(n=>n.card&&atk(f)<=atk(n)&&atk(f)+1000>atk(n))))return tail;
    const mend=find('cast').find(a=>effect(item(a.id))==='mend'&&me.hp<6000);if(mend)return mend;
    const attacks=find('attack').map(a=>{const f=item(a.id),n=item(a.target);let score=-1e6;if(a.target==='n')score=atk(f)+3000;else if(n?.card){const power=n.mode==='a'?atk(n):n.card[6];if(atk(f)>power)score=atk(f)-power+1200+(effect(n)==='aid'?2000:0)+atk(n)*0.2;}else score=50;return {a,score};}).sort((a,b)=>b.score-a.score);
    if(attacks[0]?.score>=0)return attacks[0].a;
    const stance=find('mode').find(a=>{const f=item(a.id);return a.mode==='a'?(!enemy.field.length&&atk(f)>=900||enemy.field.some(n=>n.card&&atk(f)>(n.mode==='a'?atk(n):n.card[6]))):f.mode==='a'&&f.card[6]>atk(f)&&enemy.field.some(n=>n.card&&atk(n)>atk(f));});
    return stance||find('end')[0];
}
module.exports={decide};
