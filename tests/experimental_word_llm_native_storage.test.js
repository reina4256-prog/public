'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const storage=require('../experimental_word_llm_native_storage');
const make=(types=[],inside=true)=>({inventory:{version:1,open:false,items:types.map((type,n)=>({id:'item:'+n,type,at:n})),spent:[]},
    practices:[],home:{phase:'ready',inside,room:{x:5.5,y:6.5,dir:'up'}}});
function migrate(g){const p=storage.migrationPlan(g);assert.equal(p.ok,true);g.storage=p.storage;assert.equal(storage.valid(g),true);return g;}
test('cell shapes rotate, preserve area and can represent concave future items',()=>{
    assert.deepEqual(storage.shape('wood',1),[[0,0],[0,1]]);assert.equal(storage.shape('bed_frame',1).length,6);
    assert.equal(storage.shape('__proto__'),null);assert.equal(storage.fits('wood',{x:3,y:0,rotation:0},4,3),false);
    storage.SHAPES.fixture_l=[[0,0],[0,1],[1,1]];
    try{assert.deepEqual(storage.shape('fixture_l',1),[[1,0],[0,0],[0,1]]);assert.equal(new Set([0,1,2,3].map(r=>JSON.stringify(storage.shape('fixture_l',r).map(c=>c.join(',')).sort()))).size,4);assert.equal(storage.pack([{id:'a',type:'fixture_l'},{id:'b',type:'stone'}],2,2).overflow.length,0);}finally{delete storage.SHAPES.fixture_l;}
});
test('migration conserves all IDs, source records and full bottle without a separate water cell',()=>{
    const g=make([...Array(8).fill('wood'),'stone','water']);g.practices.push({bottleAward:{source:'fixture'}});const original=structuredClone(g),p=storage.migrationPlan(g);
    assert.deepEqual(g,original);assert.equal(p.ok,true);g.storage=p.storage;
    assert.equal(storage.valid(g),true);assert.equal(Object.keys(g.storage.locations).length,10);
    assert.ok(g.storage.locations[storage.BOTTLE]);assert.equal(g.storage.locations['item:9'],undefined);
    assert.equal(Object.values(g.storage.locations).filter(l=>l.where==='floor').length>0,true);
    assert.deepEqual(g.inventory,original.inventory);assert.equal(storage.migrationPlan(g).reason,'already');
});
test('outside/unfinished/floor shortage fail planning without changing any original data',()=>{
    for(const [types,inside,phase,reason]of [[Array(8).fill('wood'),false,'ready','home-required'],[Array(8).fill('wood'),true,'building','home-required'],[Array(100).fill('wood'),true,'ready','floor-space']]){
        const g=make(types,inside);g.home.phase=phase;const before=structuredClone(g);assert.equal(storage.migrationPlan(g).reason,reason);assert.deepEqual(g,before);
    }
});
test('all fitting later items are packed even when an earlier item does not fit',()=>{
    const p=storage.pack([{id:'frame',type:'bed_frame'},{id:'stone',type:'stone'}],1,1);
    assert.deepEqual(p.overflow,['frame']);assert.deepEqual(p.placements.stone,{x:0,y:0,rotation:0});
});
function chest(g,id,x,level=0){g.storage.furniture.push({id,kind:'chest',state:'placed',x,y:1,rotation:0,level});}
test('two independent boxes preserve expansion and exact item custody on transfer',()=>{
    const g=migrate(make(['wood','stone']));chest(g,'chest:1',1,3);chest(g,'chest:2',4,0);
    g.home.room={x:1.5,y:3.5,dir:'up'};
    g.storage.open='chest:1';assert.equal(storage.transfer(g,'item:0','box','chest:1'),true);
    assert.equal(storage.carried(g,'item:0'),false);assert.equal(storage.transfer(g,'item:1','box','chest:2'),false);
    g.storage.open='chest:2';assert.equal(storage.transfer(g,'item:0','box','chest:2'),false);g.storage.open='chest:1';
    assert.deepEqual(storage.grid(g,'box','chest:1'),{width:6,height:7});assert.deepEqual(storage.grid(g,'box','chest:2'),{width:6,height:4});
    assert.equal(storage.valid(g),true);assert.equal(storage.transfer(g,'item:0','hand'),true);assert.equal(g.inventory.items.length,2);assert.equal(storage.valid(g),true);
});
test('bed parts scatter into four distinct reachable cells and keep original instance',()=>{
    const g=migrate(make());g.home.room={x:7.5,y:3.5,dir:'right'};
    assert.equal(storage.disassemble(g,'bed:original'),true);assert.equal(g.storage.parts.length,4);
    const locations=Object.values(g.storage.locations);assert.equal(new Set(locations.map(l=>l.x+','+l.y)).size,4);
    assert.ok(locations.every(l=>l.where==='floor'));assert.ok(locations.some(l=>Math.abs(l.x-8)+Math.abs(l.y-2)>3));assert.equal(storage.valid(g),true);
    for(const p of g.storage.parts){const l=g.storage.locations[p.id];g.home.room={x:l.x+.5,y:l.y+.5,dir:'up'};storage.pickup(g,p.id);}
    assert.ok(g.storage.parts.some(p=>g.storage.locations[p.id].where==='floor'));assert.equal(storage.valid(g),true);
});
test('nonempty or working box and actively used bed remain intact',()=>{
    const g=migrate(make(['stone']));chest(g,'chest:1',3);g.home.room={x:3.5,y:3.5,dir:'up'};g.storage.open='chest:1';assert.equal(storage.transfer(g,'item:0','box','chest:1'),true);
    const before=structuredClone(g);assert.equal(storage.disassemble(g,'chest:1'),false);assert.deepEqual(g,before);
    g.home.room={x:7.5,y:3.5,dir:'right'};g.home.rest={status:'active'};assert.equal(storage.disassemble(g,'bed:original'),false);
});
test('floor item occupies one tile, but pickup checks the complete carried shape',()=>{
    const g=migrate(make(Array(7).fill('wood'))),floor=Object.entries(g.storage.locations).find(([,l])=>l.where==='floor');assert.ok(floor);
    g.home.room={x:floor[1].x+.5,y:floor[1].y+.5,dir:'up'};const before=structuredClone(g);
    assert.equal(storage.pickup(g,floor[0]),false);assert.deepEqual(g,before);assert.equal(storage.canAcquire(g,'wood'),false);
    g.home.room={x:5.5,y:8.5,dir:'up'};assert.equal(storage.transfer(g,floor[0],'hand'),false);
});
test('transactions reject duplicates, overlap, bad rotation, missing custody, unreachable floor',()=>{
    const g=migrate(make(['stone','stone']));for(const mutate of [d=>d.storage.locations['item:1']=structuredClone(d.storage.locations['item:0']),d=>delete d.storage.locations['item:0'],d=>d.storage.locations['item:0'].rotation=4,d=>d.storage.locations.extra={where:'floor',x:1,y:1},d=>d.storage.locations['item:0']={where:'floor',x:8,y:2}]){
        const before=structuredClone(g);assert.equal(storage.transaction(g,d=>{mutate(d);return true;}),false);assert.deepEqual(g,before);
    }
});
test('acquisition space checks and consumption sync preserve all retained IDs',()=>{
    const g=migrate(make(['wood']));assert.equal(storage.canAcquire(g,'wood'),true);const i={id:'next',type:'wood'};g.inventory.items.push(i);assert.equal(storage.acquired(g,i),true);assert.equal(storage.valid(g),true);
    g.inventory.spent.push({by:'fixture',item:g.inventory.items.shift()});storage.sync(g);assert.equal(g.storage.locations['item:0'],undefined);assert.ok(g.storage.locations.next);assert.equal(storage.valid(g),true);
});
test('assembly plans an actual reachable stop in front, consumes only that instance parts',()=>{
    const g=migrate(make());chest(g,'chest:1',1,3);g.home.room={x:2.5,y:3.5,dir:'up'};
    assert.equal(storage.disassemble(g,'chest:1'),true);
    for(const part of g.storage.parts){const l=g.storage.locations[part.id];g.home.room={x:l.x+.5,y:l.y+.5,dir:'up'};assert.equal(storage.pickup(g,part.id),true);}
    const plan=storage.placementPlan(g,'chest:1','back');assert.ok(plan);assert.ok(plan.path.length);
    assert.ok(!storage.furnitureCells({...g.storage.furniture[1],x:plan.x,y:plan.y,rotation:plan.rotation}).some(([x,y])=>x===plan.stop.x&&y===plan.stop.y));
    g.home.room={x:5.5,y:8.5,dir:'up'};assert.equal(storage.assemble(g,plan),false);g.home.room={...plan.path.at(-1),dir:plan.dir};
    const before=structuredClone(g);assert.equal(storage.transaction(g,d=>storage.assemble(d,{...plan,x:plan.stop.x,y:plan.stop.y})),false);assert.deepEqual(g,before);
    assert.equal(storage.transaction(g,d=>storage.assemble(d,plan)),true);assert.equal(g.storage.parts.length,0);assert.equal(g.storage.furniture[1].level,3);assert.equal(storage.valid(g),true);
    assert.equal(storage.assemble(g,plan),false);
});
test('unsupported state and source-record changes are rejected atomically',()=>{
    const g=migrate(make(['stone'])),before=structuredClone(g);
    assert.equal(storage.transaction(g,d=>{d.inventory.items[0].at=999;return true;}),false);assert.deepEqual(g,before);
    for(const change of [d=>d.storage.orders.push({status:'working'}),d=>d.storage.history.push({kind:'invented'}),d=>d.storage.migration.ids.push('invented'),d=>d.storage.furniture[0].kind='__proto__',d=>d.storage.parts.push(null),d=>d.storage.furniture.push(null)]){
        assert.equal(storage.transaction(g,d=>{change(d);return true;}),false);assert.deepEqual(g,before);
    }
});
test('an old open-box flag never authorizes remote transfer or rotation',()=>{
    const g=migrate(make(['wood']));chest(g,'chest:1',1);g.storage.open='chest:1';const before=structuredClone(g);
    assert.equal(storage.transfer(g,'item:0','box','chest:1'),false);assert.deepEqual(g,before);
    g.home.room={x:1.5,y:3.5,dir:'up'};assert.equal(storage.transfer(g,'item:0','box','chest:1'),true);
    g.home.inside=false;const outside=structuredClone(g);assert.equal(storage.transfer(g,'item:0','hand'),false);assert.equal(storage.rotate(g,'item:0'),false);assert.deepEqual(g,outside);
});

test('whole-room disassembly is atomic when fewer distinct reachable floor cells remain than parts',()=>{
    const g=migrate(make());g.home.room={x:7.5,y:3.5,dir:'right'};
    const slots=storage.floorSlots(g,g.storage.furniture[0],Infinity,'bed:original');
    for(const [n,p]of slots.slice(0,-3).entries()){const item={id:'floor:'+n,type:'stone',at:0};g.inventory.items.push(item);g.storage.locations[item.id]={where:'floor',...p};}
    const original=structuredClone(g);assert.equal(storage.disassemble(g,'bed:original'),false);assert.deepEqual(g,original);
});
