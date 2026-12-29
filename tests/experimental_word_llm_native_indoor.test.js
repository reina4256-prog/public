'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const fixture=path.resolve(__dirname,'experimental_word_llm_native_game.test.js'),mod={exports:{}};
new Function('require','module','__dirname',fs.readFileSync(fixture,'utf8')+'\nmodule.exports={runtime,casinoInsideFixture,bedFixture,homeOrder,response};')(name=>name==='node:test'?{test(){}}:require('node:module').createRequire(fixture)(name),mod,__dirname);
const {runtime,casinoInsideFixture,bedFixture,homeOrder,response}=mod.exports,c=runtime.game.casino,pr=runtime.game.practice;
function order(s,input,kind,extra={}){const b=runtime.begin(s,input,'en'),r={...response(b.packet),terms:[],focus:null,confirmation:null,casino:{kind,quote:input,...extra}};assert.ok(runtime.validResult(r,b.packet));return runtime.finish(b.state,b.packet.id,b.state.revision,r);}
function advance(s,predicate){for(let i=0;i<1000&&predicate();i++){runtime.game.tick(s.game,.1);assert.ok(runtime.game.valid(s.game));}assert.equal(!!predicate(),false);}

test('casino walks from entrance and approaches each real visitor before any conversation request',()=>{
    for(const person of ['adventurer','building']){let s=casinoInsideFixture();s.game.walk.roaming.target=c.ID;s.game.walk.builder.target=c.ID;
        const outside={x:s.game.x,y:s.game.y},roaming=structuredClone(s.game.walk),before=s.game.receipts.length;
        s=order(s,'Talk to the '+(person==='building'?'builder':'adventurer'),'talk',{opponent:person});
        assert.ok(runtime.validState(s));assert.ok(c.roomMoving(s.game));assert.equal(pr.current(s.game).indoor.approach,true);assert.equal(pr.due(pr.current(s.game)),null);assert.equal(pr.supply(s.game),null);
        const origin=structuredClone(s.game.casino.room);runtime.game.tick(s.game,.1);assert.notDeepEqual(s.game.casino.room,origin);
        advance(s,()=>c.roomMoving(s.game));runtime.game.tick(s.game,.1);
        assert.equal(pr.due(pr.current(s.game)),'offer');assert.equal(pr.current(s.game).indoor.approach,undefined);assert.ok(runtime.validState(s));
        assert.deepEqual({x:s.game.x,y:s.game.y},outside);assert.deepEqual(s.game.walk,roaming);assert.equal(s.game.receipts.length,before);
        assert.equal(s.game.casino.room.y,7.5);assert.equal(s.game.casino.room.x,person==='adventurer'?3.5:10.5);
    }
});

test('casino exit walks to the actual doorway and pause never teleports outside',()=>{
    let s=casinoInsideFixture(),outside={x:s.game.x,y:s.game.y};s=order(s,'Exit the casino','exit');assert.ok(s.game.casino.inside);assert.ok(runtime.validState(s));
    runtime.game.tick(s.game,.1);c.pause(s.game);const pose=structuredClone(s.game.casino.room);for(let i=0;i<30;i++)runtime.game.tick(s.game,.1);
    assert.ok(s.game.casino.inside);assert.deepEqual(s.game.casino.room,pose);assert.ok(runtime.validState(s));
    const atDoor=structuredClone(s);Object.assign(atDoor.game.casino.room,c.roomLayout.door);c.pause(atDoor.game);runtime.game.tick(atDoor.game,.1);assert.ok(atDoor.game.casino.inside,'pausing on the exact exit boundary must not auto-exit');assert.ok(runtime.validState(atDoor));
    s=order(s,'Exit the casino','exit');advance(s,()=>s.game.casino.inside);assert.equal(s.game.casino.room,undefined);assert.deepEqual({x:s.game.x,y:s.game.y},outside);assert.ok(runtime.validState(s));
});

test('home enters at its real door, retains furniture collision paths, stops and supports older roomless saves',()=>{
    let s=bedFixture();s=homeOrder(s,'Leave my house','exit');advance(s,()=>s.game.home.exit);
    s=homeOrder(s,'Enter my house','enter');advance(s,()=>s.game.home.travel);
    assert.deepEqual(s.game.home.room,{...pr.home.ROOM_DOOR,dir:'up'});assert.ok(s.game.home.roomRoute);assert.ok(runtime.validState(s));
    const outside={x:s.game.x,y:s.game.y};runtime.game.tick(s.game,.1);assert.ok(s.game.home.room.y<pr.home.ROOM_DOOR.y);assert.deepEqual({x:s.game.x,y:s.game.y},outside);
    pr.home.stop(s.game);const pose=structuredClone(s.game.home.room);for(let i=0;i<20;i++)runtime.game.tick(s.game,.1);assert.deepEqual(s.game.home.room,pose);assert.ok(runtime.validState(s));
    delete s.game.home.room;assert.ok(runtime.validState(s));s=homeOrder(s,'Leave my house','exit');advance(s,()=>s.game.home.exit);assert.equal(s.game.home.inside,false);
});

test('reload stops indoor approach without changing position or calling services; forged room sources are rejected',()=>{
    const directory=fs.mkdtempSync(path.resolve(__dirname,'../docs/.local-history/verification-runs/indoor-store-'));let s=casinoInsideFixture();s.game.walk.roaming.target=c.ID;
    s=order(s,'Talk to the adventurer','talk',{opponent:'adventurer'});runtime.game.tick(s.game,.1);const pose={x:s.game.casino.room.x,y:s.game.casino.room.y},store=require('../scripts/experimental/native_store').createStore(directory);
    assert.ok(store.save(s).ok);const session=require('../scripts/experimental/native_store').createSession({store,wallClock:()=>s.game.casino.now,responder:{cancel(){},dispose(){}}});const loaded=session.load().state;assert.deepEqual({x:loaded.game.casino.room.x,y:loaded.game.casino.room.y},pose);assert.equal(c.roomMoving(loaded.game),false);assert.equal(pr.current(loaded.game).phase,'stopped');assert.ok(runtime.validState(loaded));session.dispose();
    const bad=structuredClone(loaded);bad.game.casino.room.turn='turn-999999';assert.equal(runtime.validState(bad),false);
    const broken=structuredClone(loaded);broken.game.casino.room.route=[{x:0,y:9.5}];assert.equal(runtime.validState(broken),false);
});

test('sealed matches approach all three real opponents without inventing legacy commands or altering the match',()=>{
    const file=path.resolve(__dirname,'experimental_word_llm_native_sealed.test.js'),fixtureModule={exports:{}};
    new Function('require','module','__dirname',fs.readFileSync(file,'utf8')+'\nmodule.exports={connectionPending};')(name=>name==='node:test'?{test(){}}:require('node:module').createRequire(file)(name),fixtureModule,__dirname);
    for(const person of ['dealer','adventurer','building']){const s=fixtureModule.exports.connectionPending(person),commands=JSON.stringify(s.game.casino.commands),matches=JSON.stringify(s.game.casino.sealed),outside={x:s.game.x,y:s.game.y};
        assert.ok(c.approachTable(s.game,person));assert.equal(s.game.casino.room.tableMatch,s.game.casino.sealed.at(-1).id);assert.ok(c.roomMoving(s.game));assert.ok(runtime.validState(s));
        advance(s,()=>c.roomMoving(s.game));runtime.game.tick(s.game,.1);assert.equal(s.game.casino.room.dir,'up');assert.ok(runtime.validState(s));
        assert.equal(JSON.stringify(s.game.casino.commands),commands);assert.equal(JSON.stringify(s.game.casino.sealed),matches);assert.deepEqual({x:s.game.x,y:s.game.y},outside);
        const bad=structuredClone(s);bad.game.casino.room.tableMatch++;assert.equal(runtime.validState(bad),false);
    }
});

test('pausing before a visitor stops conversation instead of unlocking an offer at the wrong position',()=>{
    let s=casinoInsideFixture();s.game.walk.roaming.target=c.ID;s=order(s,'Talk to the adventurer','talk',{opponent:'adventurer'});runtime.game.tick(s.game,.1);
    const atPerson=structuredClone(s);Object.assign(atPerson.game.casino.room,{x:3.5,y:7.5});c.pause(atPerson.game);runtime.game.tick(atPerson.game,.1);assert.equal(pr.current(atPerson.game).phase,'stopped');assert.equal(pr.due(pr.current(atPerson.game)),null);assert.ok(runtime.validState(atPerson));
    c.pause(s.game);runtime.game.tick(s.game,.1);
    assert.equal(pr.current(s.game).phase,'stopped');assert.equal(pr.due(pr.current(s.game)),null);assert.equal(c.roomMoving(s.game),false);assert.ok(runtime.validState(s));
});
