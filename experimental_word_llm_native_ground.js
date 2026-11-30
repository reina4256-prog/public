// Visible, bounded floor custody. Acquisition and consumption remain with their owners.
(function(root,factory){const api=factory(typeof module==='object'&&module.exports?require('./experimental_word_llm_native_walk'):root.NativeWalk,
    typeof module==='object'&&module.exports?require('./experimental_word_llm_native_storage'):root.NativeStorage);
    if(typeof module==='object'&&module.exports)module.exports=api;else root.NativeGround=api;
})(typeof globalThis!=='undefined'?globalThis:this,function(walk,storage){
    'use strict';
    const types=['wood','stone','flower'],keys=(o,a)=>!!o&&typeof o==='object'&&!Array.isArray(o)&&Object.keys(o).every(k=>a.includes(k));
    const distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y),point=g=>g.home?.inside?{x:g.home.room.x,y:g.home.room.y}:{x:g.x*800,y:g.y*480};
    const history=g=>g.storage?.history||[];
    function announced(kind,type,text){const noun={wood:/木材|木料|木(?=を|が|は|も|の|[1-2１-２一二]|、|$)|wood|timber|madera|madeira|holz|древесин/iu,stone:/石|stone|piedra|pedra|stein|кам/iu,flower:/花|flower|flor|blum|цвет/iu}[type];
        const verb=kind==='drop'?/置|捨て|放|put down|drop|dejo|dejar|pongo|solt|deix|coloq|larg|leg|полож|остав|выкл/iu:kind==='pickup'?/拾|捡|撿|pick|recog|recolh|peg|aufgeh|heb|подоб|подбер/iu:/渡|納|give|hand over|deliver|entreg|doy|gebe|übergeb|交|递|переда|отда/iu;
        return !!noun&&noun.test(text)&&verb.test(text);}
    function statement(kind,type,text,quote){if(typeof text!=='string'||typeof quote!=='string')return false;
        const direct=text.replace(/「[^」]*」|『[^』]*』|“[^”]*”|"[^"]*"/gu,'');
        const negative=/(?:置か|拾わ|渡さ|捨て)(?:ない|へん|ん)|(?:置き|拾い|渡し|捨て)ません|置けへん|拾えへん|渡せへん|捨てられへん|(?:do not|don't|will not|won't|cannot|can't|never|not)\s+(?:put|drop|pick|give|hand|deliver)|не\s+(?:полож|остав|подбер|отда|переда)|no\s+(?:voy a\s+)?(?:dej|pon|recog|entreg)|não\s+(?:vou\s+)?(?:deix|coloc|larg|peg|recolh|entreg)/iu;
        return direct.includes(quote)&&!negative.test(direct)&&!/[?？]|置ける|拾える|渡せる|できる|できます|できへん|できん|\b(?:can|could|whether)\b/iu.test(quote)&&announced(kind,type,quote);}
    function locations(g,count=history(g).length){const result=structuredClone(g.storage?.locations||{});
        for(const r of history(g))if(!g.storage?.locations[r.item])result[r.item]=r.to;
        for(const r of history(g).slice(count).reverse())result[r.item]=r.from;return result;}
    function slots(g){if(!g.storage)return [];if(g.home?.inside)return storage.floorSlots(g,{x:Math.floor(g.home.room.x),y:Math.floor(g.home.room.y)},1).map(p=>({where:'floor',...p}));
        const pose=point(g),occupied=new Set(Object.values(g.storage.locations).filter(l=>l.where==='ground').map(l=>l.cell));
        const nodes=walk.graph(g),start=nodes.reduce((a,b)=>!a||distance(b,pose)<distance(a,pose)?b:a,null);if(!start||distance(start,pose)>50)return [];
        const connected=new Set([nodes.indexOf(start)]),queue=[nodes.indexOf(start)];for(let n=0;n<queue.length;n++)for(const i of nodes[queue[n]].edges)if(!connected.has(i)){connected.add(i);queue.push(i);}
        return nodes.filter((n,i)=>connected.has(i)&&distance(n,pose)>8&&distance(n,pose)<=51&&!occupied.has(n.key))
            .sort((a,b)=>distance(a,pose)-distance(b,pose)||a.key.localeCompare(b.key)).map(n=>({where:'ground',cell:n.key,x:n.x,y:n.y}));}
    function near(g,l){return l?.where==='floor'?storage.nearby(g,l):!g.home?.inside&&l?.where==='ground'&&distance(point(g),l)<=51;}
    // Only offer preparations that free the requested shape using the same IDs
    // and nearby cells as apply(). Never rearrange or consume the other items.
    function preparations(g){if(!g.storage||g.home?.inside)return [];const cells=slots(g).slice(0,2),hand=storage.handItems(g),result=[];
        for(let target=0;target<types.length;target++){if(storage.canAcquire(g,types[target]))continue;
            for(let dropped=0;dropped<types.length;dropped++){const draft={...g,storage:structuredClone(g.storage)},items=hand.filter(i=>i.type===types[dropped]);
                for(let n=0;n<Math.min(items.length,cells.length);n++){draft.storage.locations[items[n].id]=cells[n];
                    if(storage.canAcquire(draft,types[target])){result.push([target,dropped,n+1]);break;}}}}
        return result;}
    function supply(g,prepare=false){if(!g.storage)return null;const hand=storage.handItems(g),nearby=(g.inventory?.items||[]).filter(i=>near(g,g.storage.locations[i.id]));
        return {hand:types.map(t=>hand.filter(i=>i.type===t).length),near:types.map(t=>{const candidates=nearby.filter(i=>i.type===t);if(!candidates.length)return 0;const draft={...g,storage:structuredClone(g.storage)};let n=0;for(const item of candidates){const to=storage.vacancy(draft,t);if(!to)break;draft.storage.locations[item.id]=to;n++;}return n;}),space:Math.min(2,slots(g).length),...(prepare?{prepare:preparations(g)}:{})};}
    function validSupply(s){return keys(s,['hand','near','space','prepare'])&&[s.hand,s.near].every(a=>Array.isArray(a)&&a.length===3&&a.every(n=>Number.isSafeInteger(n)&&n>=0))&&[0,1,2].includes(s.space)
        &&(s.prepare===undefined||Array.isArray(s.prepare)&&s.prepare.length<=9&&new Set(s.prepare.map(a=>JSON.stringify(a))).size===s.prepare.length&&s.prepare.every(a=>Array.isArray(a)&&a.length===3&&[a[0],a[1]].every(i=>[0,1,2].includes(i))&&[1,2].includes(a[2])&&a[2]<=s.space&&a[2]<=s.hand[a[1]]));}
    function directive(input){if(typeof input!=='string'||/[?？「」『』“”"]|ないで|しない|とは|意味|言って|\b(?:can|could|would|not|never|don't|meaning)\b|不要|别|не |não|nicht|できる|られる|できます|可能|puedes|podrías|pode|poderia|kannst|könntest|能|可以|можешь|можно|значит/iu.test(input))return false;
        return /置いて|捨てて|整理して|拾って|拾い直して|\b(?:drop|put down|tidy|pick up|recoge|deja|recolha|largue|ablegen|aufheben)\b|放下|捡起|положи|подбери/iu.test(input);}
    function validChoice(r,s,text){return r===undefined||r===null||typeof text==='string'&&validSupply(s)&&keys(r,['kind','type','count','quote'])&&['drop','pickup'].includes(r.kind)&&types.includes(r.type)
        &&Number.isInteger(r.count)&&r.count>0&&r.count<=2&&typeof r.quote==='string'&&r.quote.trim().length>=3&&r.quote.length<=120&&text.includes(r.quote)
        &&!/[?？]|ないで|しない|\b(?:not|never|don't)\b/iu.test(r.quote)&&statement(r.kind,r.type,text,r.quote)&&r.count<=s[r.kind==='drop'?'hand':'near'][types.indexOf(r.type)]&&(r.kind!=='drop'||r.count<=s.space);}
    function apply(g,r,text,source,slot){if(!r)return true;if(!validChoice(r,supply(g),text))return false;
        const draft=structuredClone(g),candidates=(draft.inventory?.items||[]).filter(i=>i.type===r.type&&(r.kind==='drop'?storage.carried(draft,i.id):near(draft,draft.storage.locations[i.id]))).slice(0,r.count);
        for(const item of candidates){const from=structuredClone(draft.storage.locations[item.id]),to=r.kind==='drop'?slots(draft)[0]:storage.vacancy(draft,item.type);if(!to)return false;
            draft.storage.locations[item.id]=to;draft.storage.history.push({kind:r.kind,item:item.id,from,to:structuredClone(to),at:g.elapsed,pose:point(g),inside:!!g.home?.inside,source,slot,quote:r.quote});}
        if(!storage.valid(draft)||!valid(draft))return false;g.storage=draft.storage;return true;}
    function valid(g){if(!g.storage)return true;if(g.practices!==undefined&&!Array.isArray(g.practices))return false;const items=[...(g.inventory?.items||[]),...(g.inventory?.spent||[]).map(s=>s.item)],nodes=walk.graph(g),last=new Map();
        const validLocation=l=>l?.where==='hand'||l?.where==='box'||l?.where==='floor'&&storage.floorCell(l.x,l.y)||l?.where==='ground'&&keys(l,['where','cell','x','y'])&&nodes.some(n=>n.key===l.cell&&n.x===l.x&&n.y===l.y);
        for(const r of history(g)){if(r.kind.startsWith('furniture-')){last.set(r.item,r);continue;}const item=items.find(i=>i.id===r.item);if(!keys(r,['kind','item','from','to','at','pose','inside','source','slot','quote'])||!item||!types.includes(item.type)||!['drop','pickup'].includes(r.kind)||!Number.isFinite(r.at)||r.at<item.at||r.at>g.elapsed
                ||!keys(r.pose,['x','y'])||!Number.isFinite(r.pose.x)||!Number.isFinite(r.pose.y)||typeof r.inside!=='boolean'||typeof r.quote!=='string'||r.quote.length<3||r.quote.length>120
                ||!/^turn-[1-9]\d*$|^event-[1-9]\d*$|^gather-turn-[1-9]\d*$/.test(r.source)||!['chat','decision','observe1','observe2','report'].includes(r.slot)||!validLocation(r.from)||!validLocation(r.to))return false;
            if(!announced(r.kind,item.type,r.quote))return false;
            const group=history(g).filter(q=>q.source===r.source&&q.slot===r.slot);if(group.length>2||group.some(q=>q.kind!==r.kind||q.quote!==r.quote||items.find(i=>i.id===q.item)?.type!==item.type))return false;
            const prior=last.get(r.item);if(prior&&(prior.to.where!==r.from.where||prior.to.where!=='hand'&&JSON.stringify(prior.to)!==JSON.stringify(r.from))||!prior&&r.from.where!=='hand')return false;
            const floor=r.kind==='drop'?r.to:r.from;if(r.kind==='drop'?(r.from.where!=='hand'||!['floor','ground'].includes(r.to.where)):(r.to.where!=='hand'||!['floor','ground'].includes(r.from.where)))return false;
            if(r.inside?floor.where!=='floor'||Math.abs(Math.floor(r.pose.x)-floor.x)+Math.abs(Math.floor(r.pose.y)-floor.y)>1:floor.where!=='ground'||distance(r.pose,floor)>51||r.kind==='drop'&&distance(r.pose,floor)<=8)return false;
            if(r.slot!=='chat'){const p=g.practices?.find(p=>p?.id===r.source);if(!Array.isArray(p?.lines)||!Array.isArray(p?.events)||!p.attempts)return false;const line=p.lines.find(l=>l.slot===r.slot),pose=r.slot.startsWith('observe')?p.events.filter(e=>e.kind==='observed')[Number(r.slot.at(-1))-1]:p.home;
                if(!line||!statement(r.kind,item.type,line.text,r.quote)||p.attempts[r.slot]!=='complete'||r.inside||!pose||distance(r.pose,{x:pose.x*800,y:pose.y*480})>.01)return false;}
            last.set(r.item,r);}
        for(const [id,r]of last){if(r.kind.startsWith('furniture-'))continue;const l=g.storage.locations[id];if(l?(l.where!==r.to.where||l.where!=='hand'&&JSON.stringify(l)!==JSON.stringify(r.to)):r.to.where!=='hand')return false;}
        return Object.values(g.storage.locations).every(l=>validLocation(l)||['held','builder'].includes(l.where));}
    const prompt=' VISIBLE FLOOR HANDLING: handling.hand and handling.near are counts in wood,stone,flower order; handling.space is free reachable adjacent floor cells. You may personally select handlingChoice:{kind:"drop"|"pickup",type:"wood"|"stone"|"flower",count:1|2,quote:exact meaningful announcement substring <=120} or null. Drop means placing separate physical items on visible nearby ground for later pickup, never deletion. Protect canteen, compass and water; no hidden storage. Choose unnecessary carried material to free needed space when blocked, or pick up a nearby material only if its real hand shape fits. SAY clearly what material, how many and whether you put it down or picked it up in this SAME spoken line; never a silent action, future promise, bare affirmation, quotation, negation or capability answer. No extra calls/voices. Never claim acquisition from nature for a pickup. Do not combine handling with a gift, task delivery or another action, except a drop plus ordinary gather when the normal-chat preparation protocol explicitly permits it; the game places items before walking. ';
    return {types,history,locations,slots,near,supply,validSupply,directive,validChoice,apply,valid,prompt,announced,statement};
});
