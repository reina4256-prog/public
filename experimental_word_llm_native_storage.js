// Shared cell-set storage. Native hand capacity is connected; chest and furniture
// operations remain groundwork until their authorized interaction flows are wired.
(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.NativeStorage=api;
})(typeof globalThis!=='undefined'?globalThis:this,function(){
    'use strict';
    const copy=x=>structuredClone(x),integer=Number.isSafeInteger;
    const keys=(v,a)=>!!v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).every(k=>a.includes(k));
    const rectangle=(w,h)=>Array.from({length:w*h},(_,n)=>[n%w,Math.floor(n/w)]);
    const SHAPES={compass:[[0,0]],casino_kit:[[0,0]],mat_casino_1:[[0,0]],mat_casino_2:[[0,0]],mat_casino_3:[[0,0]],wood:rectangle(2,1),stone:[[0,0]],flower:[[0,0]],bottle:rectangle(1,2),
        bed_frame:rectangle(2,3),bed_head:rectangle(2,2),bed_linen:rectangle(2,2),bed_legs:rectangle(1,2),
        chest_body:rectangle(2,2),chest_lid:rectangle(2,2),chest_fittings:rectangle(1,2)};
    const PARTS={bed:['bed_frame','bed_head','bed_linen','bed_legs'],chest:['chest_body','chest_lid','chest_fittings']};
    const COSTS=[{wood:4,stone:0,ms:180000},{wood:2,stone:1,ms:60000},{wood:3,stone:1,ms:120000},{wood:4,stone:2,ms:180000}];
    const COMPASS='compass:owned',BOTTLE='bottle:owned',DOOR={x:5,y:8};
    function shape(type,rotation=0){const source=Object.hasOwn(SHAPES,type)?SHAPES[type]:null;if(!source||![0,1,2,3].includes(rotation))return null;
        const rotated=source.map(([x,y])=>{for(let n=0;n<rotation;n++)[x,y]=[-y,x];return [x,y];}),mx=Math.min(...rotated.map(c=>c[0])),my=Math.min(...rotated.map(c=>c[1]));
        return rotated.map(([x,y])=>[x-mx,y-my]);}
    function cells(type,p){return shape(type,p.rotation)?.map(([x,y])=>[x+p.x,y+p.y])||[];}
    const cellKey=(x,y)=>x+','+y;
    function fits(type,p,width,height,occupied=new Set()){return integer(p.x)&&integer(p.y)&&[0,1,2,3].includes(p.rotation)&&!!shape(type,p.rotation)
        &&cells(type,p).every(([x,y])=>x>=0&&y>=0&&x<width&&y<height&&!occupied.has(cellKey(x,y)));}
    function pack(entries,width,height){const placements={},occupied=new Set(),overflow=[];
        for(const item of entries){let chosen=null;
            for(let y=0;y<height&&!chosen;y++)for(let x=0;x<width&&!chosen;x++)for(const rotation of [0,1,2,3])if(fits(item.type,{x,y,rotation},width,height,occupied)){chosen={x,y,rotation};break;}
            if(!chosen){overflow.push(item.id);continue;}placements[item.id]=chosen;for(const [x,y]of cells(item.type,chosen))occupied.add(cellKey(x,y));
        }return {placements,overflow};}
    function bottle(g){return (g.practices||[]).some(p=>p.bottleAward);}
    // Existing acquisition records remain untouched. Locations describe custody,
    // not a second acquisition, and water remains inside the one awarded bottle.
    function owned(g){return [...(g.inventory?.items||[]).filter(i=>i.type!=='water').map(i=>({id:i.id,type:i.type})),
        ...(g.casino?.kit&&!g.casino.build?(g.casino.materials?.items||[{id:g.casino.kit.id,type:'casino_kit'}]):[]),...(bottle(g)?[{id:BOTTLE,type:'bottle'}]:[]),...((g.practices||[]).some(p=>p.linkOffer?.grant&&p.linkAccept)?[{id:COMPASS,type:'compass'}]:[]),...(g.storage?.parts||[]).map(p=>({id:p.id,type:p.type}))];}
    function carried(g,id){return !g.storage||g.storage.locations[id]?.where==='hand';}
    function handItems(g){return (g.inventory?.items||[]).filter(i=>carried(g,i.type==='water'?BOTTLE:i.id));}
    function footprint(f){return f.kind==='bed'?{w:f.rotation?3:2,h:f.rotation?2:3}:{w:2,h:2};}
    function furnitureCells(f){const {w,h}=footprint(f);return rectangle(w,h).map(([x,y])=>[x+f.x,y+f.y]);}
    function solid(g,except=null){const result=new Set();if(g.home?.phase==='ready'&&!g.storage?.furniture.some(f=>f.kind==='bed'))for(const [x,y]of rectangle(2,3))result.add(cellKey(x+8,y+2));for(const f of g.storage?.furniture||[])if(f.state==='placed'&&f.id!==except)for(const [x,y]of furnitureCells(f))result.add(cellKey(x,y));return result;}
    const floorCell=(x,y)=>integer(x)&&integer(y)&&x>=1&&x<=10&&y>=1&&y<=8;
    function reachable(g,start=DOOR,except=null){const blocked=solid(g,except),queue=[start],found=new Set();
        if(!floorCell(start.x,start.y)||blocked.has(cellKey(start.x,start.y)))return found;
        found.add(cellKey(start.x,start.y));for(let n=0;n<queue.length;n++)for(const [dx,dy]of [[0,-1],[-1,0],[1,0],[0,1]]){const x=queue[n].x+dx,y=queue[n].y+dy,k=cellKey(x,y);
            if(floorCell(x,y)&&!found.has(k)&&!blocked.has(k)){found.add(k);queue.push({x,y});}}
        return found;}
    function floorSlots(g,origin,limit=Infinity,except=null){const access=reachable(g,DOOR,except),occupied=new Set(Object.values(g.storage?.locations||{}).filter(l=>l.where==='floor').map(l=>cellKey(l.x,l.y)));
        const room=g.home?.room;if(room)occupied.add(cellKey(Math.floor(room.x),Math.floor(room.y)));
        const list=[];for(let y=1;y<=8;y++)for(let x=1;x<=10;x++){const d=Math.abs(x-origin.x)+Math.abs(y-origin.y);
            if(d<=limit&&access.has(cellKey(x,y))&&!occupied.has(cellKey(x,y))&&!(y===8&&x>=4&&x<=6))list.push({x,y});}
        return list.sort((a,b)=>Math.abs(a.x-origin.x)+Math.abs(a.y-origin.y)-Math.abs(b.x-origin.x)-Math.abs(b.y-origin.y)||a.y-b.y||a.x-b.x);}
    function initial(g){return {version:1,hand:{width:4,height:3},locations:{},parts:[],furniture:g.home?.phase==='ready'?[{id:'bed:original',kind:'bed',state:'placed',x:8,y:2,rotation:0,level:0}]:[],orders:[],history:[],migration:{version:1,status:'pending'}};}
    // Pure plan: when all overflow cannot be represented visibly, keep the entire
    // valid old save. Never commit a partial move or create an overflow container.
    function migrationPlan(g){if(g.storage)return {ok:false,reason:'already'};const draft=copy(g);draft.storage=initial(g);
        const items=owned(draft),packed=pack(items,4,3),overflow=packed.overflow;
        if(overflow.length&&(!g.home?.inside||g.home.phase!=='ready'))return {ok:false,reason:'home-required',overflow:overflow.length};
        const floor=floorSlots(draft,{x:Math.floor(g.home?.room?.x||5),y:Math.floor(g.home?.room?.y||6)});
        if(floor.length<overflow.length)return {ok:false,reason:'floor-space',overflow:overflow.length};
        for(const [id,p]of Object.entries(packed.placements))draft.storage.locations[id]={where:'hand',...p};
        overflow.forEach((id,n)=>draft.storage.locations[id]={where:'floor',...floor[n]});
        draft.storage.migration={version:1,status:'complete',ids:items.map(i=>i.id)};
        return {ok:true,storage:draft.storage};}
    function grid(g,where,box=null){const s=g.storage,f=s?.furniture.find(f=>f.id===box&&f.kind==='chest');
        if(where==='hand')return s?.hand;if(where==='box'&&f?.state==='placed')return {width:6,height:4+f.level};return null;}
    function vacancy(g,type,where='hand',box=null,ignore=null){const size=grid(g,where,box);if(!size)return null;const byId=new Map(owned(g).map(i=>[i.id,i.type])),occupied=new Set();
        for(const [id,l]of Object.entries(g.storage.locations))if(id!==ignore&&l.where===where&&(where!=='box'||l.box===box))for(const [x,y]of cells(byId.get(id),l))occupied.add(cellKey(x,y));
        for(let y=0;y<size.height;y++)for(let x=0;x<size.width;x++)for(const rotation of [0,1,2,3])if(fits(type,{x,y,rotation},size.width,size.height,occupied))return {where,...(box?{box}:{}),x,y,rotation};return null;}
    function canAcquire(g,type){if(!g.storage)return true;if(type==='water')return carried(g,BOTTLE)&&bottle(g)&&!(g.inventory?.items||[]).some(i=>i.type==='water');return !!vacancy(g,type);}
    function sync(g){if(!g.storage)return;const actual=new Set(owned(g).map(i=>i.id));for(const id of Object.keys(g.storage.locations))if(!actual.has(id))delete g.storage.locations[id];}
    function acquired(g,item){if(!g.storage||item.type==='water')return true;const l=vacancy(g,item.type);if(!l)return false;g.storage.locations[item.id]=l;return true;}
    function transfer(g,id,where,box=null){const s=g.storage,item=owned(g).find(i=>i.id===id),from=s?.locations[id];if(!item||!from)return false;
        if(from.where==='floor'&&(where!=='hand'||!nearby(g,from))||from.where==='box'&&where==='box')return false;
        if(where==='box'||from.where==='box'){const target=where==='box'?box:from.box,f=s.furniture.find(f=>f.id===target);if(s.open!==target||!adjacent(g,f))return false;}
        const to=vacancy(g,item.type,where,box,id);if(!to)return false;s.locations[id]=to;return true;}
    function rotate(g,id){const item=owned(g).find(i=>i.id===id),p=g.storage?.locations[id];if(!item||!p||!['hand','box'].includes(p.where))return false;
        if(p.where==='box'&&(g.storage.open!==p.box||!adjacent(g,g.storage.furniture.find(f=>f.id===p.box))))return false;
        const size=grid(g,p.where,p.box),occupied=new Set();for(const other of owned(g)){const l=g.storage.locations[other.id];if(other.id!==id&&l.where===p.where&&l.box===p.box)for(const [x,y]of cells(other.type,l))occupied.add(cellKey(x,y));}
        const next={...p,rotation:(p.rotation+1)%4};if(!fits(item.type,next,size.width,size.height,occupied))return false;g.storage.locations[id]=next;return true;}
    function nearby(g,l,radius=1){const room=g.home?.room;return !!g.home?.inside&&!!room&&Math.abs(Math.floor(room.x)-l.x)+Math.abs(Math.floor(room.y)-l.y)<=radius;}
    function adjacent(g,f){return !!f&&f.state==='placed'&&furnitureCells(f).some(([x,y])=>nearby(g,{x,y},1))&&!furnitureCells(f).some(([x,y])=>nearby(g,{x,y},0));}
    function drop(g,id){const l=g.storage?.locations[id];if(l?.where!=='hand'||!g.home?.inside)return false;const room=g.home.room,slots=floorSlots(g,{x:Math.floor(room.x),y:Math.floor(room.y)},1);if(!slots.length)return false;g.storage.locations[id]={where:'floor',...slots[0]};return true;}
    function pickup(g,id){const l=g.storage?.locations[id];return l?.where==='floor'&&nearby(g,l)&&transfer(g,id,'hand');}
    function disassemble(g,id){const s=g.storage,f=s?.furniture.find(f=>f.id===id);if(!f||!adjacent(g,f)||f.kind==='bed'&&g.home?.rest?.status==='active'
        ||s.orders.some(o=>o.furniture===id&&o.status==='working')||Object.values(s.locations).some(l=>l.where==='box'&&l.box===id))return false;
        const slots=floorSlots(g,f,Infinity,id),types=PARTS[f.kind];if(slots.length<types.length)return false;
        // Spread over the whole reachable room. Ordinary drop/pickup stays local.
        const chosen=[];while(chosen.length<types.length){slots.sort((a,b)=>{
            const score=p=>chosen.length?Math.min(...chosen.map(q=>Math.abs(p.x-q.x)+Math.abs(p.y-q.y))):Math.abs(p.x-f.x)+Math.abs(p.y-f.y);
            return score(b)-score(a)||a.y-b.y||a.x-b.x;});chosen.push(slots.shift());}
        types.forEach((type,n)=>{const part={id:f.id+':part:'+n,type,furniture:f.id};s.parts.push(part);s.locations[part.id]={where:'floor',...chosen[n]};});
        f.state='parts';if(s.open===id)delete s.open;return true;}
    function roomPath(g,target,except=null){const room=g.home?.room;if(!g.home?.inside||!room)return null;
        const start={x:Math.floor(room.x),y:Math.min(8,Math.floor(room.y))},blocked=solid(g,except),queue=[start],previous=new Map([[cellKey(start.x,start.y),null]]);
        if(!floorCell(target.x,target.y)||blocked.has(cellKey(target.x,target.y)))return null;
        for(let n=0;n<queue.length;n++)for(const [dx,dy]of [[0,-1],[-1,0],[1,0],[0,1]]){const x=queue[n].x+dx,y=queue[n].y+dy,k=cellKey(x,y);
            if(floorCell(x,y)&&!previous.has(k)&&!blocked.has(k)){previous.set(k,cellKey(queue[n].x,queue[n].y));queue.push({x,y});}}
        let k=cellKey(target.x,target.y);if(!previous.has(k))return null;const path=[];
        while(k!==null){const [x,y]=k.split(',').map(Number);path.unshift({x:x+.5,y:y+.5});k=previous.get(k);}return path;}
    function placementPlan(g,id,preference='choose'){const f=g.storage?.furniture.find(f=>f.id===id);if(!f||f.state!=='parts'||!g.home?.inside)return null;
        const occupied=solid(g),floor=new Set(Object.values(g.storage.locations).filter(l=>l.where==='floor').map(l=>cellKey(l.x,l.y))),room=g.home.room;
        const candidates=[];for(let y=1;y<=8;y++)for(let x=1;x<=10;x++)for(const rotation of [0,1]){const next={...f,x,y,rotation,state:'placed'},tiles=furnitureCells(next),center={x:Math.floor(room.x),y:Math.floor(room.y)};
            if(tiles.some(([cx,cy])=>!floorCell(cx,cy)||occupied.has(cellKey(cx,cy))||floor.has(cellKey(cx,cy))||cx===center.x&&cy===center.y||cy===8&&cx>=4&&cx<=6))continue;
            const draft=copy(g);Object.assign(draft.storage.furniture.find(a=>a.id===id),next);const access=reachable(draft);
            // Preserve the entrance, access to every floor item and each existing
            // furniture perimeter. Floor items can be walked over, not stacked.
            if(!access.has(cellKey(center.x,Math.min(center.y,8)))||[...floor].some(k=>!access.has(k)))continue;
            if(draft.storage.furniture.some(a=>a.state==='placed'&&!furnitureCells(a).some(([cx,cy])=>[[0,-1],[-1,0],[1,0],[0,1]].some(([dx,dy])=>access.has(cellKey(cx+dx,cy+dy))))))continue;
            for(const [cx,cy]of tiles)for(const [dx,dy,dir]of [[0,-1,'down'],[-1,0,'right'],[1,0,'left'],[0,1,'up']]){
                const stop={x:cx+dx,y:cy+dy};if(!access.has(cellKey(stop.x,stop.y)))continue;
                const path=roomPath(draft,stop);if(!path)continue;
                const parts=g.storage.parts.filter(p=>p.furniture===id);
                if(parts.length!==PARTS[f.kind].length||parts.some(p=>{const l=g.storage.locations[p.id];return l.where!=='hand'&&(l.where!=='floor'||Math.abs(l.x-stop.x)+Math.abs(l.y-stop.y)>2);} ))continue;
                const score=preference==='back'?y*100+path.length:preference==='near'?path.length*100+y:y*5+path.length;
                candidates.push({furniture:id,x,y,rotation,stop,dir,path,score});
            }}
        return candidates.sort((a,b)=>a.score-b.score||a.y-b.y||a.x-b.x||a.rotation-b.rotation)[0]||null;}
    function assemble(g,plan){const s=g.storage,f=s?.furniture.find(f=>f.id===plan?.furniture);if(!f||f.state!=='parts'||!g.home?.inside)return false;
        if(!keys(plan,['furniture','x','y','rotation','stop','dir','path','score'])||!keys(plan.stop,['x','y'])||!floorCell(plan.stop.x,plan.stop.y)||![0,1].includes(plan.rotation))return false;
        const offsets={up:[0,-1],down:[0,1],left:[-1,0],right:[1,0]},offset=offsets[plan.dir];if(!offset)return false;
        const tiles=furnitureCells({...f,x:plan.x,y:plan.y,rotation:plan.rotation});
        if(tiles.some(([x,y])=>x===plan.stop.x&&y===plan.stop.y)||!tiles.some(([x,y])=>x===plan.stop.x+offset[0]&&y===plan.stop.y+offset[1]))return false;
        const room=g.home.room;if(Math.abs(room.x-plan.stop.x-.5)>.001||Math.abs(room.y-plan.stop.y-.5)>.001)return false;
        const parts=s.parts.filter(p=>p.furniture===f.id);if(parts.length!==PARTS[f.kind].length||parts.some(p=>{const l=s.locations[p.id];return l.where!=='hand'&&(l.where!=='floor'||Math.abs(l.x-plan.stop.x)+Math.abs(l.y-plan.stop.y)>2);}))return false;
        const draft=copy(g),df=draft.storage.furniture.find(a=>a.id===f.id);Object.assign(df,{state:'placed',x:plan.x,y:plan.y,rotation:plan.rotation});
        for(const p of parts)delete draft.storage.locations[p.id];draft.storage.parts=draft.storage.parts.filter(p=>p.furniture!==f.id);draft.home.room.dir=plan.dir;
        if(!valid(draft))return false;g.storage=draft.storage;g.home.room.dir=plan.dir;return true;}
    function transaction(g,operation){const draft=copy(g);if(!operation(draft)||!valid(draft))return false;
        // This transaction only owns custody and indoor pose. Inventory source
        // records, costs and other gameplay must be committed by their owners.
        const withoutCustody=v=>{const rest=copy(v);delete rest.storage;if(rest.home)delete rest.home.room;return rest;};
        if(JSON.stringify(withoutCustody(g))!==JSON.stringify(withoutCustody(draft)))return false;
        g.storage=draft.storage;if(draft.home?.room)g.home.room=draft.home.room;return true;}
    function valid(g){const s=g.storage;if(s===undefined)return true;
        if(g.practices!==undefined&&(!Array.isArray(g.practices)||g.practices.some(p=>!p||typeof p!=='object'))||g.inventory?.items!==undefined&&!Array.isArray(g.inventory.items)||g.inventory?.spent!==undefined&&!Array.isArray(g.inventory.spent))return false;
        if(!keys(s,['version','hand','locations','parts','furniture','orders','history','migration','open','actions','motion','page'])||s.version!==1||!keys(s.hand,['width','height'])||s.hand.width!==4||!integer(s.hand.height)||s.hand.height<3||s.hand.height>100
            ||s.page!==undefined&&(!integer(s.page)||s.page<0)||!Array.isArray(s.parts)||!Array.isArray(s.furniture)||!Array.isArray(s.orders)||s.orders.some(o=>!o||typeof o.id!=='string'||!Array.isArray(o.held)||!['requested','working','ready','complete','cancelled'].includes(o.status))||!Array.isArray(s.history)||s.history.some(r=>!keys(r,['kind','item','from','to','at','pose','inside','source','slot','quote'])||!['drop','pickup','furniture-stow','furniture-take','furniture-drop','furniture-pickup','furniture-hold','furniture-pay','furniture-refund','furniture-receive'].includes(r.kind)||typeof r.item!=='string'||!r.from||!r.to||typeof r.quote!=='string')||!keys(s.locations,Object.keys(s.locations||{}))
            ||!keys(s.migration,['version','status','ids'])||s.migration.version!==1||s.migration.status!=='complete'||!Array.isArray(s.migration.ids)||s.migration.ids.some(id=>typeof id!=='string')||new Set(s.migration.ids).size!==s.migration.ids.length)return false;
        const provenance=new Set([...(g.inventory?.items||[]),...(g.inventory?.spent||[]).map(s=>s.item)].filter(i=>i.type!=='water').map(i=>i.id));if(bottle(g))provenance.add(BOTTLE);if((g.practices||[]).some(p=>p.linkOffer?.grant&&p.linkAccept))provenance.add(COMPASS);
        if(s.migration.ids.some(id=>!provenance.has(id)))return false;
        const ids=new Set(),fids=new Set(),blocks=new Set();for(const f of s.furniture){if(!keys(f,['id','kind','state','x','y','rotation','level'])||typeof f.id!=='string'||!f.id||fids.has(f.id)||!Object.hasOwn(PARTS,f.kind)||!['placed','parts'].includes(f.state)||!floorCell(f.x,f.y)||![0,1].includes(f.rotation)||!integer(f.level)||f.level<0||f.level>3||f.kind==='bed'&&f.level!==0)return false;fids.add(f.id);
            if(f.state==='placed')for(const [x,y]of furnitureCells(f)){const k=cellKey(x,y);if(!floorCell(x,y)||blocks.has(k)||x>=4&&x<=6&&y===8)return false;blocks.add(k);}}
        for(const p of s.parts){if(!keys(p,['id','type','furniture']))return false;const f=s.furniture.find(f=>f.id===p.furniture);if(!f||f.state==='placed'||!PARTS[f.kind].includes(p.type)||p.id!==f.id+':part:'+PARTS[f.kind].indexOf(p.type))return false;}
        if(g.home?.inside&&g.home.room&&blocks.has(cellKey(Math.floor(g.home.room.x),Math.floor(g.home.room.y))))return false;
        const occupied=new Map(),access=reachable(g);for(const item of owned(g)){const l=s.locations[item.id];if(ids.has(item.id)||!l)return false;ids.add(item.id);
            if(l.where==='held'||l.where==='builder'){if(!keys(l,['where','order'])||!s.orders.some(o=>o.id===l.order&&(l.where==='held'?['requested','cancelled'].includes(o.status)&&o.held.some(i=>i.id===item.id):o.status==='ready'&&o.furniture===s.parts.find(p=>p.id===item.id)?.furniture)))return false;}
            else if(l.where==='ground'){if(!keys(l,['where','cell','x','y'])||typeof l.cell!=='string'||!Number.isFinite(l.x)||!Number.isFinite(l.y))return false;const k='ground:'+l.cell;if(occupied.has(k))return false;occupied.set(k,true);}
            else if(l.where==='floor'){if(!keys(l,['where','x','y'])||!access.has(cellKey(l.x,l.y))||!floorCell(l.x,l.y)||l.y===8&&l.x>=4&&l.x<=6)return false;
                const k='floor:'+cellKey(l.x,l.y);if(occupied.has(k))return false;occupied.set(k,true);}
            else{if(!keys(l,['where','box','x','y','rotation'])||!['hand','box'].includes(l.where)||l.where==='hand'&&l.box!==undefined)return false;
                const size=grid(g,l.where,l.box);if(!size)return false;const k=l.where+':'+(l.box||''),used=occupied.get(k)||new Set();if(!fits(item.type,l,size.width,size.height,used))return false;
                for(const [x,y]of cells(item.type,l))used.add(cellKey(x,y));occupied.set(k,used);}}
        if(Object.keys(s.locations).length!==ids.size)return false;
        for(const f of s.furniture){const parts=s.parts.filter(p=>p.furniture===f.id);if(f.state==='parts'&&(parts.length!==PARTS[f.kind].length||new Set(parts.map(p=>p.type)).size!==parts.length)||f.state==='placed'&&parts.length)return false;}
        return s.open===undefined||s.furniture.some(f=>f.id===s.open&&f.kind==='chest'&&f.state==='placed');}
    return {SHAPES,PARTS,COSTS,BOTTLE,COMPASS,DOOR,floorCell,rectangle,shape,cells,fits,pack,owned,carried,handItems,footprint,furnitureCells,solid,reachable,floorSlots,migrationPlan,grid,vacancy,canAcquire,sync,acquired,transfer,rotate,nearby,adjacent,drop,pickup,disassemble,roomPath,placementPlan,assemble,transaction,valid};
});
