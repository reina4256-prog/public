'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const runtime=require('../experimental_word_llm_native_runtime'),base=require('../experimental_word_llm_native');
const island=require('../scripts/experimental/native_island').createIsland();

test('store-local validation rechecks changed originals, supplies, definitions, slots and provenance',()=>{
    const state=casinoMatchFixture(),bytes=JSON.stringify(state),validator=runtime.createValidator();
    assert.ok(validator.validState(state));assert.ok(validator.validState(structuredClone(state)));
    const changes=[
        s=>s.turns.at(-1).input='A different original',
        s=>s.turns.at(-1).result.casino.quote='A different quote',
        s=>s.turns.at(-1).result.unrecognized=undefined,
        s=>s.turns.at(-1).casino.deck.pop(),
        s=>s.turns.at(-1).casino.cards[0][4]='Changed effect',
        s=>s.game.casino.commands.at(-1).at++,
        s=>s.game.casino.commands.find(e=>e.request.kind==='cards').request.cards[0][4]='Changed historical effect',
        s=>s.game.casino.commands.find(e=>e.request.kind==='deck').request.ids.pop(),
        s=>s.game.casino.inside='false',
        s=>s.game.casino.page=NaN
    ];
    for(const [i,change] of changes.entries()){const s=structuredClone(state);change(s);assert.equal(runtime.validState(s),false,'full mutation '+i);assert.equal(validator.validState(s),false,'cached mutation '+i);assert.ok(validator.validState(state));}
    validator.clear();assert.ok(validator.validState(JSON.parse(bytes)));assert.equal(JSON.stringify(state),bytes);
    const unusual=structuredClone(state),r=unusual.turns.at(-1);
    Object.defineProperty(r,'input',{value:r.input,writable:true,enumerable:false});assert.ok(runtime.validState(unusual));assert.ok(validator.validState(unusual));r.input='';
    assert.equal(runtime.validState(unusual),false);assert.equal(validator.validState(unusual),false);
    const accessor=structuredClone(state),commands=accessor.game.casino.commands;let reads=0;
    Object.defineProperty(accessor.game.casino,'commands',{enumerable:true,get(){reads++;return commands;}});
    assert.ok(validator.validState(accessor));const cold=reads;reads=0;assert.ok(validator.validState(accessor));assert.equal(reads,cold,'projected containers with accessors always take the full check');
    const legacy=structuredClone(state),c=runtime.game.casino,serialized=t=>JSON.stringify(c.unpackSupply(t.casino)),turns=legacy.turns.filter(t=>t.casino);
    const turn=turns.find(t=>!t.casino.inside&&turns.filter(q=>serialized(q)===serialized(t)).length===1);assert.ok(turn);
    turn.practice=null;const p=runtime.packet(legacy,turn),target=serialized(turn),limit=c.combinedLimit;
    const exact=JSON.stringify({casino:turn.casino,practice:p.practice,mentorConversation:p.mentorConversation}).length;
    try{c.combinedLimit=v=>JSON.stringify(v)===target?exact:limit(v);assert.ok(runtime.validCasinoHistory(legacy),'legacy falsy optional supply uses the exact same boundary as packet()');}
    finally{c.combinedLimit=limit;}
});

test('atomic store invalidates pure checks on load, invalid state and failed disk save',()=>{
    const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),{createStore}=require('../scripts/experimental/native_store');
    const directory=fs.mkdtempSync(path.join(os.tmpdir(),'native-validation-')),state=casinoMatchFixture(),check=runtime.game.casino.validRequest;let calls=0;
    runtime.game.casino.validRequest=(...args)=>{calls++;return check(...args);};
    try{const store=createStore(directory);assert.ok(store.save(state).ok);const cold=calls;assert.ok(cold>0);calls=0;assert.ok(store.save(state).ok);assert.ok(calls<cold);
        calls=0;assert.ok(store.load().ok);assert.ok(calls>0);const saved=fs.readFileSync(store.file);
        fs.mkdirSync(store.file+'.tmp');assert.equal(store.save(state).reason,'io');assert.deepEqual(fs.readFileSync(store.file),saved);fs.rmdirSync(store.file+'.tmp');
        calls=0;assert.ok(store.save(state).ok);assert.ok(calls>0);
        const invalid=structuredClone(state);invalid.turns.at(-1).result.unrecognized=undefined;assert.equal(store.save(invalid).reason,'invalid');
        calls=0;assert.ok(store.save(state).ok);assert.ok(calls>0);assert.ok(createStore(directory).load().ok);
        assert.ok(fs.existsSync(store.file+'.backup'));
    }finally{runtime.game.casino.validRequest=check;fs.rmSync(directory,{recursive:true,force:true});}
});

test('dialogue retains its complete final page when a delayed animation frame skips beyond the audio clock',()=>{
    const source=require('node:fs').readFileSync(require('node:path').resolve(__dirname,'../experimental_word_llm_native_mentor_ui.js'),'utf8'),start=source.indexOf('    function startPages('),end=source.indexOf('\n    let encounter=',start);
    assert.ok(start>=0&&end>start);const p={element:{dataset:{}},parts:[Array.from('First page.'),Array.from('Final reply.')],frame:0,started:false};let frame,finished=false,visible='',ticks=0;
    const run=new Function('pageState','line','requestAnimationFrame','cancelPages',source.slice(start,end)+'\nreturn startPages;')(p,(_element,text)=>visible=text,callback=>(frame=callback,1),()=>finished=true);
    run(100,()=>ticks++?100000:0);frame();assert.equal(finished,true);assert.equal(visible,'Final reply.');assert.equal(p.element.dataset.page,'1');
});

test('screen music reuses legacy assets, honors saved mute and has one active player across redraws',()=>{
    const fs=require('node:fs'),vm=require('node:vm'),players=[],listeners={};let volume=.25;
    class Audio{constructor(src){this.src=src;this.paused=true;players.push(this);}play(){this.paused=false;return Promise.resolve();}pause(){this.paused=true;}addEventListener(){}}
    const window={GameSettings:{getBgmVolume:()=>volume},addEventListener:(name,fn)=>listeners[name]=fn},context=vm.createContext({window,Audio,console,document:{addEventListener:(name,fn)=>listeners[name]=fn}});
    for(const file of ['island_shared.js','experimental_word_llm_native_music.js'])vm.runInContext(fs.readFileSync(require('node:path').resolve(__dirname,'..',file),'utf8'),context);
    const music=window.NativeMusic,g={origin:{appearance:'balloon'},casino:{inside:false}},sync=(screen,table)=>music.sync(screen,g,table),track=()=>players.at(-1)?.src;
    sync('logo');assert.equal(players.length,0);sync('title');assert.match(track(),/^\.\/bgm_title_(main|balloon)\.mp3$/);sync('title');assert.equal(players.length,1);
    sync('questions');assert.equal(track(),'./bgm_personality.mp3');sync('setup');assert.equal(players.length,2);sync('play');assert.equal(track(),'./bgm_balloon.mp3');
    g.casino.inside=true;sync('play');assert.equal(track(),'./bgm_card_lobby.mp3');sync('play',{buildingDeck:true});assert.equal(track(),'./bgm_card_deck_build.mp3');
    sync('play',{visible:true,view:{c:{},n:{}}});assert.equal(track(),'./bgm_card_main.mp3');const count=players.length;for(let i=0;i<30;i++)sync('play',{visible:true,view:{c:{},n:{}}});assert.equal(players.length,count);
    for(const [view,type]of [[{c:{hp:30},n:{hp:100}},'pinch'],[{c:{hp:30},n:{hp:40}},'chance']]){sync('play',{visible:true,view});assert.equal(track(),'./bgm_card_'+type+'.mp3');}
    volume=0;sync('play',{visible:true,finished:true,winner:'companion'});assert.equal(track(),'./bgm_card_victory.mp3');assert.equal(players.at(-1).volume,0);
    sync('play',{visible:true,finished:true,winner:'npc'});assert.equal(track(),'./bgm_card_lose.mp3');assert.equal(players.at(-1).volume,0);
    sync('play',{visible:false,finished:true,winner:'npc'});assert.equal(track(),'./bgm_card_lobby.mp3');assert.equal(players.filter(p=>!p.paused).length,1);
    for(const p of players)assert.ok(fs.existsSync(require('node:path').resolve(__dirname,'..',p.src)));
    listeners.pagehide();assert.equal(players.filter(p=>!p.paused).length,0);
});

test('explicit action speakers separate dealer reactions from affected companion points; turn markers are silent',()=>{
    const c=runtime.game.casino,s=casinoMatchFixture(),l=c.library(s.game.casino),before=c.table(l.match.board,l.cards,l.deck),raw=JSON.parse(l.match.board);raw.c.vp++;raw.fx=[['stat','c','vp',1]];raw.talk=[[0,'見事な一手ね、私の負けよ。','n']];
    let plan=c.tableSequence(before,JSON.stringify(raw),l.cards,l.deck);assert.ok(plan);assert.equal(c.tableSpeech(plan,l.cards,k=>k)[0].side,'n');
    const saved=casinoOrder(s,'Use a card','play',{board:JSON.stringify(raw),finished:true,winner:'companion'});assert.ok(runtime.validState(JSON.parse(JSON.stringify(saved))));
    raw.turn=3;raw.fx=[['turn',2,'n'],['stat','c','vp',1],['turn',3,'c']];raw.talk=[[1,'My points increased.','c']];plan=c.tableSequence(before,JSON.stringify(raw),l.cards,l.deck);assert.ok(plan);assert.equal(plan.frames[0].after.active,'npc');assert.deepEqual(c.tableSpeech(plan,l.cards,k=>k).map(l=>l.text),['','My points increased.','']);
    for(const fx of [[['turn',3,'n']],[['turn',2,'c']],[['turn',2,'n']],[['turn',2,'n'],['turn',3,'n']]])assert.equal(c.tableSequence(before,JSON.stringify({...raw,fx,talk:[]}),l.cards,l.deck),null);
    assert.equal(c.tableSequence(before,JSON.stringify({...raw,talk:[[0,'extra voice','n']]}),l.cards,l.deck),null);
    const hidden=JSON.parse(l.match.board);hidden.n.hand.push(hidden.n.deck.shift());hidden.fx=[['draw','n5','n']];hidden.talk=[[0,'secret','c']];assert.equal(c.tableSequence(before,JSON.stringify(hidden),l.cards,l.deck),null);
    for(const character of [{name:'バール',self:'バールくん',player:'きみ'},{name:'Luma',self:'Luma',player:'friend'}]){
        const p={...runtime.begin(s,'Use a card','en').packet,character,speechStyle:'関西弁で話す'},prompt=runtime.prompt(p);assert.ok(prompt.includes(JSON.stringify(character)));assert.match(prompt,/EVERY companion action declaration/);assert.match(prompt,/learned dialect/);assert.ok(prompt.includes('関西弁で話す'));assert.equal(prompt.includes('バール'),character.name==='バール');
    }
});
test('casino card categories are a read-only projection with conservative legacy compatibility',()=>{
    const show=effect=>{const card=Object.freeze(['card-1','memory-1','Same picture','2',effect]);const before=JSON.stringify(card),out=runtime.game.casino.cardDisplay(card);assert.equal(JSON.stringify(card),before);return out;};
    for(const kind of ['unit','support','ongoing'])assert.deepEqual(show('['+kind+'] A completely new mechanic.'),{kind,effect:'A completely new mechanic.'});
    for(const effect of ['場に出た時、カードを1枚引く。耐久1。','攻撃力3・耐久4。倒された時、勝利点を1得る。','このユニットが倒された時、相手ユニット1体に3ダメージ。耐久1。'])assert.equal(show(effect).kind,'unit');
    assert.equal(show('場に残り、毎ターン開始時に勝利点を1得る。耐久2。').kind,'ongoing');
    for(const effect of ['相手ユニット1体に1ダメージ与える。','味方ユニット1体のダメージを2回復する。','次の相手ターン、自分のユニットはダメージを受けない。','次のターン開始時、追加で資源を1つ得る。'])assert.equal(show(effect).kind,'support');
    // A delayed effect is not a permanent card; a buff is not a base combat statistic.
    for(const effect of ['味方の攻撃力2・耐久3。','耐久2を増やす。','場に残るがHPを持たない。','Unknown custom rule.','[custom] A different category.','[unit]x [support]y']){
        const out=show(effect);assert.equal(out.effect,effect.startsWith('[unit]')?effect.slice(6):effect);if(!effect.startsWith('[unit]'))assert.equal(out.kind,'unknown');}
    assert.deepEqual(runtime.game.casino.cardDisplay(null),{kind:'unknown',effect:''});
});
// Preserve the old physical-loop fixtures as compatibility tests for saved history.
const make=()=>({...base.create({name:'Pico',self:'I',player:'you'},'en'),version:2,game:runtime.game.create([0,0,0,0,0,0,0],island)});
const response=(p,action=null)=>({reply:'I will try.',interpretation:{kind:'request',summary:'A request.'},memories:[],references:[],terms:[{word:p.input,quote:p.input}],action});

function casinoOrder(s,input,kind,extra={},at=Date.now()){
    for(let n=0;n<1000&&runtime.game.casino.roomMoving(s.game);n++)runtime.game.tick(s.game,.1);
    const b=runtime.begin(s,input,'en',at);
    // The synthetic referee authors a full independent design in the initial deal,
    // inside the one existing generation. Production uses the actual model here.
    if(kind==='start'&&b.packet.casino.rivalMissing&&extra.opponent){const {opponent,...design}=npcDefinition(extra.opponent);extra={...extra,design};}
    const r={...response(b.packet),terms:[],focus:null,confirmation:null,casino:{kind,quote:input,...extra}};
    assert.ok(runtime.validPacket(b.packet),'casino packet '+JSON.stringify({casino:b.packet.casino,valid:runtime.game.casino.validSupply(b.packet.casino),keys:Object.keys(b.packet)}));assert.ok(runtime.validResult(r,b.packet),'casino result '+kind+' '+JSON.stringify(b.packet.casino));
    const next=runtime.finish(b.state,b.packet.id,b.state.revision,r);assert.ok(runtime.validState(next),'casino state '+kind+' '+JSON.stringify({history:runtime.validCasinoHistory(next),game:runtime.game.valid(next.game),casino:runtime.game.casino.valid(next.game),storage:runtime.game.practice.storage.valid(next.game),ground:runtime.game.practice.ground.valid(next.game),practice:runtime.game.practice.valid(next.game),results:next.turns.filter(t=>t.result&&!runtime.validResult(t.result,runtime.packet(next,t),true)).map(t=>t.id),snapshots:next.turns.filter(t=>t.inventory&&!runtime.game.practice.validInventorySnapshot(next.game,t)).map(t=>t.id)}));for(let n=0;n<1000&&runtime.game.casino.roomMoving(next.game);n++)runtime.game.tick(next.game,.1);if(kind==='exit')runtime.game.tick(next.game,.1);return next;
}
function npcDefinition(npc){const art=npc==='building'?['machine','machine']:['beetle','spirit'];const draft={
    opponent:npc,text:npc==='building'?'Protect the repairer; build a damaged machine into a durable attacker.':'Pair a beetle scout and exposed spirit guide; attack only when supported.',
    cards:[['r1',art[0],'Scout','1','[unit:basic] HP2, attack1. Once per own turn, attack for one resource.'],['r2',art[1],'Guide','1','[unit:basic] HP1, attack1. Once per own turn, exhaust to give one OTHER Scout +1 attack until turn end.'],['r3',art[0],'Reserve','0','[support] Gain one resource; discard this card.'],['r4',art[1],'Shelter','1','[ongoing] HP2. Once per own turn, reduce one damage to a friendly basic unit by one; mark used until next own turn.'],['r5',art[0],'Repair','1','[support] Heal one damage on a friendly unit, up to its printed HP; discard this card.'],['r6',art[1],'Supplies','0','[support] Draw one card then discard one card from own hand; discard this card.']],ids:[...Array(5).fill('r1'),...Array(5).fill('r2'),'r3','r4','r5',...Array(7).fill('r6')]};
    if(npc==='building'){draft.cards[0]=['r1','machine','Chassis','1','[unit:basic] Machine. HP3, attack1. Once per own turn, attack for one resource.'];draft.cards[1]=['r2','machine','Repairer','1','[unit:basic] Machine. HP1, attack0. Once per own turn, exhaust and pay one resource to heal one OTHER friendly machine by1, up to printed HP.'];draft.cards[3]=['r4','machine','Assembly','1','[ongoing] HP1. Attach to a friendly Chassis: +1 attack while attached. When the host leaves the field, discard this card.'];}
    return draft;}
function prepareNpc(s,npc){return casinoOrder(s,'Prepare a personal deck for the '+(npc==='building'?'builder':'adventurer'),'rival',npcDefinition(npc));}
test('independent initial deal authors effects once; legacy running and finished copy snapshots are never migrated or counted',()=>{
    const c=runtime.game.casino;let s=casinoMatchFixture(false);s.game.walk.roaming.target=c.ID;
    const input='Start a card match with the adventurer',b=runtime.begin(s,input,'en'),t=b.state.turns.at(-1),v=t.casino;
    // Reconstruct a historical V1 packet, not a new-production code path.
    delete v.rivalMissing;v.rival=c.packRival(c.legacyRivalPlan(s.game.casino,'adventurer',v.rule,v.cards,v.deck,c.activityEvidence(s.game.casino,'adventurer')),v.deck);
    const p=runtime.packet(b.state,t),result={...response(p),terms:[],focus:null,confirmation:null,casino:{kind:'start',quote:input,opponent:'adventurer',board:casinoBoard(v.deck)}};
    s=runtime.finish(b.state,t.id,b.state.revision,result);assert.ok(runtime.validState(s));const old=structuredClone(c.matches(s.game.casino)[0].duel);
    assert.equal(old.rival.version,1);assert.deepEqual(c.rivalInfo(runtime.begin(s,'Continue the card match','en').packet.casino),old.rival);
    s=casinoOrder(s,'Continue the card match','play',{board:c.library(s.game.casino).match.board,finished:true,winner:'npc'});
    const first=runtime.begin(s,input,'en').packet;assert.ok(first.casino.rivalMissing);assert.equal(c.validRequest({kind:'start',quote:input,opponent:'adventurer',board:casinoBoard(first.casino.deck)},first.casino,input),false);
    s=casinoOrder(s,input,'start',{opponent:'adventurer',board:casinoBoard(first.casino.deck)});const now=c.matches(s.game.casino).at(-1).duel;
    assert.equal(now.rival.version,2);assert.equal(now.rival.revision,1);assert.deepEqual(now.rival.basis,[]);assert.equal(now.rival.cursor,null);assert.deepEqual(c.matches(s.game.casino)[0].duel,old);
    const bytes=JSON.stringify(s);for(let i=0;i<3;i++){const next=runtime.begin(s,'Continue the card match','en').packet;assert.equal(next.casino.encoding,'ids-v2');assert.deepEqual(c.battleContext(next.casino).cards.filter(a=>a[0].startsWith('r')),now.n.cards);}
    assert.equal(JSON.stringify(s),bytes);assert.ok(runtime.validState(JSON.parse(bytes)));
});
test('independent designs preserve all-hold packets, translated preparation aliases and failed initial-save atomicity',async()=>{
    const c=runtime.game.casino;
    for(const opponent of ['__proto__','constructor','toString'])assert.equal(c.validBlueprint({...npcDefinition('adventurer'),opponent}),false);
    for(const locale of runtime.locales)for(const npc of ['adventurer','building']){const catalog=require('../locales/'+locale+'.json'),input=catalog['{{0}}の人物専用デッキを準備して'].replace('{{0}}',catalog[c.PEOPLE[npc].name]);assert.equal(c.directive(input,'rival'),true,input);assert.equal(c.directive(input,'deck'),true,input);assert.equal(c.directive(input+'?','rival'),false);}
    let s=casinoMatchFixture(false);s.game.walk.roaming.target=c.ID;const input='Start a card match with the adventurer',before=structuredClone(s.game.casino);let saved=structuredClone(s),calls=0;
    const session=require('../scripts/experimental/native_store').createSession({wallClock:()=>s.game.casino.now,store:{load:()=>({ok:true,value:structuredClone(saved)}),save:value=>{if(value.game.casino.commands.length>before.commands.length)return {ok:false,error:'save'};saved=structuredClone(value);return {ok:true};}},responder:{cancel(){},dispose(){},async reply(p){calls++;const {opponent,...design}=npcDefinition('adventurer');return {ok:true,proposal:{...response(p),terms:[],focus:null,confirmation:null,casino:{kind:'start',quote:p.input,opponent,design,board:casinoBoard(p.casino.deck)}}};}}});
    const result=await session.submit(input,'en');assert.equal(result.ok,false);assert.equal(calls,1);assert.deepEqual(saved.game.casino,before);session.dispose();
    s=casinoOrder(s,input,'start',{opponent:'adventurer',board:casinoBoard(c.library(s.game.casino).deck)});
    // Exercise the pure supply boundary with a deliberately oversized synthetic
    // frozen snapshot; never write this invalid fixture to a player save.
    const g=structuredClone(s.game),start=g.casino.commands.find(e=>e.duel);start.duel.c.cards=Array.from({length:20},(_,i)=>['card-'+(i+1),'memory-1','Long '.repeat(8),'0'.repeat(40),'[support] '+'x'.repeat(140)]);start.duel.c.deck=start.duel.c.cards.map(a=>a[0]);for(const a of start.duel.n.cards){a[2]='Long '.repeat(8);a[3]='0'.repeat(40);a[4]=(['r1','r2'].includes(a[0])?'[unit:basic] ':'[support] ')+'x'.repeat(140);}start.duel.rival.cards=structuredClone(start.duel.n.cards);
    const full=c.supply(g,'Continue the card match',s.character.name,runtime.game.walk,runtime.game.practice);assert.equal(full.budget,'full');assert.equal(full.encoding,undefined);assert.equal(full.rival,undefined);assert.ok(c.validSupply(full));assert.deepEqual(full.cards,[]);assert.deepEqual(full.deck,[]);assert.equal(g.casino.commands.find(e=>e.duel).duel.n.cards.length,6);
});
test('independent guide attack and machine repair use their own definitions through adjudicated trace, runtime, history and save backup',t=>{
    const c=runtime.game.casino,fs=require('node:fs'),os=require('node:os'),path=require('node:path'),dir=fs.mkdtempSync(path.join(os.tmpdir(),'independent-effects-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
    for(const npc of ['adventurer','building']){let s=casinoMatchFixture(false);(npc==='building'?s.game.walk.builder:s.game.walk.roaming).target=c.ID;
        s=casinoOrder(s,'Create rules','rules',{text:'Start NPC turn1 with companion slot1 (HP3 attack1), NPC slot1 and slot6 on field; NPC slot1 has one damage. Both have one resource. Alternate turns; draw one and gain one resource at turn start. Pay printed costs. Win at ten points. Keep unresolved effects.'});
        s=casinoOrder(s,'Create cards','cards',{cards:[['card-2','memory-1','Target','1','[unit:basic] HP3 attack1. Once per own turn, pay one resource to attack.']]});s=casinoOrder(s,'Build a deck','deck',{ids:Array(20).fill('card-2')});
        const board=JSON.parse(casinoBoard(Array(20).fill('slot')));board.active='npc';board.c.hand=board.c.hand.filter(id=>id!=='c1');board.c.field=[['c1',3,1]];board.n.hand=board.n.hand.filter(id=>id!=='n1');board.n.deck=board.n.deck.filter(id=>id!=='n6');board.n.field=[['n1',npc==='building'?2:1,1],['n6',1,npc==='building'?0:1]];board.pending=['Unrelated delayed effect; retain source and duration.'];
        s=casinoOrder(s,'Start a card match with the '+(npc==='building'?'builder':'adventurer'),'start',{opponent:npc,board:JSON.stringify(board)});
        const saved=c.matches(s.game.casino).at(-1).duel,p=runtime.begin(s,'Continue the card match','en').packet,context=c.battleContext(p.casino);assert.deepEqual(context.cards.find(a=>a[0]==='r2'),saved.n.cards[1]);assert.match(runtime.prompt(p),/independent design|full standalone/);
        const next=structuredClone(board);next.turn=2;next.active='companion';next.n.res=0;next.n.field[1][3]='Used ability on turn1';
        if(npc==='building'){next.n.field[0][1]=3;next.fx=[['stat','n','res',-1],['hit','n6','n1',1],['turn',2,'c']];next.talk=[[1,'I repair the damaged chassis once.','n']];}
        else {next.c.field[0][1]=1;next.fx=[['aim','n6','n1'],['stat','n','res',-1],['hit','n1','c1',-2],['turn',2,'c']];next.talk=[[0,'My guide supports the scout until turn end.','n'],[2,'The scout attacks with its guide.','n']];}
        const trace=c.tableSequence(c.table(board&&JSON.stringify(board),context.cards,context.deck),JSON.stringify(next),context.cards,context.deck);assert.ok(trace);assert.ok(c.tableSpeech(trace,context.cards,k=>k).some(line=>line.text));
        s=casinoOrder(s,'Continue the card match','play',{board:JSON.stringify(next),finished:false,winner:null});assert.deepEqual(c.matches(s.game.casino).at(-1).duel,saved);assert.deepEqual(JSON.parse(c.library(s.game.casino).match.board).pending,board.pending);
        const store=require('../scripts/experimental/native_store').createStore(path.join(dir,npc));assert.ok(store.save(s).ok);assert.ok(store.save(s).ok);assert.deepEqual(store.load().value,s);assert.deepEqual(JSON.parse(fs.readFileSync(store.file+'.backup','utf8')),s);assert.ok(runtime.validState(JSON.parse(JSON.stringify(s))));
    }
});
function casinoBoard(deck,change=()=>{}){const side=s=>({hp:10,vp:0,res:1,hand:deck.slice(0,4).map((_,i)=>s+(i+1)),deck:deck.slice(4).map((_,i)=>s+(i+5)),field:[],discard:[]}),b={turn:1,active:'companion',c:side('c'),n:side('n'),pending:[]};change(b);return JSON.stringify(b);}
function casinoInsideFixture(initial=null){let s=builderMeeting(casinoMaterialFixture(true,initial));builderLine(s,'offer',{text:'Hello.',choice:null});builderLine(s,'decision',{text:'Thank you.',choice:'decline'});builderLine(s,'feedback',{text:'Until next time.',choice:null});s=casinoOrder(s,'Mark a site for the casino','site');s=casinoOrder(s,'Build the casino','build');const at=s.game.casino.build.readyAt+1;runtime.game.casino.refresh(s.game,at,s.character.name);s=casinoOrder(s,'Enter the casino','enter',{},at);for(let n=0;n<5000&&(s.game.casino.travel||runtime.game.casino.roomMoving(s.game));n++)runtime.game.tick(s.game,.1);assert.ok(s.game.casino.inside);assert.ok(runtime.validState(s));return s;}
function casinoMatchFixture(start=true){let s=casinoInsideFixture();s=casinoOrder(s,'Create rules','rules',{text:'Alternate turns; draw one, gain one resource. Win at ten points.'});s=casinoOrder(s,'Create cards','cards',{cards:[['card-1',s.game.casino.album[0].id,'A','1','Gain one point.']]});s=casinoOrder(s,'Build a deck','deck',{ids:Array(20).fill('card-1')});return start?casinoOrder(s,'Start the card match','start',{board:casinoBoard(Array(20).fill('card-1'))}):s;}

test('personal decks freeze real variants and revise once after five completed person/rule matches, excluding stop and old matches',()=>{
    const c=runtime.game.casino;let s=casinoMatchFixture(false);s.game.walk.roaming.target=c.ID;s.game.walk.builder.target=c.ID;
    const start=(state,npc='adventurer')=>casinoOrder(state,'Start a card match with the '+(npc==='building'?'builder':'adventurer'),'start',{opponent:npc,board:casinoBoard(c.library(state.game.casino).deck)});
    const end=(state,winner='companion')=>casinoOrder(state,'Continue the card match','play',{board:c.library(state.game.casino).match.board,finished:true,winner});
    s=start(s);const initial=structuredClone(c.matches(s.game.casino)[0].duel),first=s.game.casino.commands.at(-1).turn;
    assert.notDeepEqual(initial.c.deck,initial.n.deck);assert.equal(initial.rival.version,2);assert.deepEqual(new Set(initial.rival.cards.map(a=>a[1])),new Set(['beetle','spirit']));
    assert.deepEqual(initial.n.cards,initial.rival.cards);assert.ok(initial.n.cards.every(a=>!initial.c.cards.some(c=>c[4]===a[4])));
    for(let i=0;i<4;i++){s=end(s,i===1?'draw':'companion');s=start(s);assert.equal(c.matches(s.game.casino).at(-1).duel.rival.revision,1);}
    s=casinoOrder(s,'Stop the card match','stop');s=start(s,'building');assert.equal(c.matches(s.game.casino).at(-1).duel.rival.revision,1);s=end(s);s=start(s);
    assert.equal(c.matches(s.game.casino).at(-1).duel.rival.revision,1);s=end(s);
    const before=JSON.stringify(s),p=runtime.begin(s,'Start a card match with the adventurer','en').packet,plan=c.rivalInfo(p.casino);
    assert.equal(JSON.stringify(s),before);assert.equal(plan.revision,2);assert.equal(plan.basis.length,5);assert.equal(plan.basis[0],first);assert.equal(plan.cursor,plan.basis.at(-1));
    const variable=c.rivalPlan(s.game.casino,'adventurer',p.casino.rule,p.casino.cards,p.casino.deck,c.activityEvidence(s.game.casino,'adventurer'),{id:'matches-v1',threshold:2});
    assert.equal(variable.revision,2);assert.deepEqual(variable.basis,plan.basis.slice(0,2));assert.equal(variable.cursor,plan.basis[1]);assert.equal(JSON.stringify(s),before,'changing policy consumes original sources without save migration');
    assert.deepEqual(plan.deck.slice(0,-4),initial.rival.deck.slice(0,-4));assert.ok(plan.deck.filter((id,i)=>id!==initial.rival.deck[i]).length<=4);
    s=start(s);assert.equal(c.matches(s.game.casino).at(-1).duel.rival.revision,2);const saved=JSON.stringify(s),resume=JSON.parse(saved);
    assert.ok(runtime.validState(resume));assert.equal(JSON.stringify(resume),saved);assert.deepEqual(c.matches(resume.game.casino)[0].duel,initial);
    for(let i=0;i<3;i++)assert.deepEqual(c.rivalInfo(runtime.begin(resume,'Continue the card match','en').packet.casino),plan);
    for(const edit of [x=>x.game.casino.commands.find(e=>e.duel).duel.n.cards[0][4]='Forged power',x=>x.turns.find(t=>t.casino?.rival).casino.rival.cards[0][4]='Forged effect',x=>x.game.casino.commands.find(e=>e.duel).duel.rival.basis.push('turn-999')]){const bad=JSON.parse(saved);edit(bad);assert.equal(runtime.validState(bad),false);}
    assert.equal(c.recollection(resume.game.casino,'adventurer').winner,'companion');
    let archived=end(resume);const frozen=structuredClone(c.battleLibrary(archived.game.casino));archived=casinoOrder(archived,'Build a deck','deck',{ids:Array(25).fill('card-1')});
    assert.deepEqual(c.battleLibrary(archived.game.casino),frozen);archived=casinoOrder(archived,'Show the card board','layout',{board:frozen.match.board});assert.ok(runtime.validState(archived));assert.deepEqual(c.battleLibrary(archived.game.casino).deck,frozen.deck);
    const historical=casinoMatchFixture();assert.equal(c.matches(historical.game.casino)[0].duel,undefined);
    s=casinoOrder(s,'Stop the card match','stop');s=casinoOrder(s,'Create rules','rules',{text:'A different rule source.'});s=casinoOrder(s,'Create cards','cards',{cards:[['card-2',s.game.casino.album[0].id,'B','1','Gain one point.']]});s=casinoOrder(s,'Build a deck','deck',{ids:Array(20).fill('card-2')});s=start(s);assert.equal(c.matches(s.game.casino).at(-1).duel.rival.revision,1);
});

test('personal table checks unequal side sizes, original owner slots under control changes, and policy changes without migrating history',()=>{
    const c=runtime.game.casino,s=casinoMatchFixture(false);s.game.walk.builder.target=c.ID;
    const prepared=prepareNpc(s,'building');let p=runtime.begin(prepared,'Start a card match with the builder','en').packet,v=p.casino,b=c.battleContext(v),board=JSON.parse(casinoBoard(c.unpackSupply(v).deck));
    b.deck.c=[...b.deck.c,...Array(5).fill('card-1')];board.c.deck.push('c21..c25');board.c.hand.shift();board.n.hand.push('c1');
    assert.ok(c.table(JSON.stringify(board),b.cards,b.deck));board.n.deck.push('n21');assert.equal(c.table(JSON.stringify(board),b.cards,b.deck),null);board.n.deck.pop();board.n.hand.push('c1');assert.equal(c.table(JSON.stringify(board),b.cards,b.deck),null);
    assert.equal(c.experienceDue(Array(4),c.EXPERIENCE_POLICY),false);assert.equal(c.experienceDue(Array(5),c.EXPERIENCE_POLICY),true);assert.equal(c.experienceDue(Array(2),{id:'matches-v1',threshold:2}),true);
    const started=casinoOrder(prepared,p.input,'start',{opponent:'building',board:casinoBoard(c.unpackSupply(v).deck)}),r=c.matches(started.game.casino)[0].duel.rival;
    assert.deepEqual(r.activities,[s.game.casino.build.source]);assert.ok(r.cards.every(a=>a[1]==='machine'));
    for(const malformed of [null,{}, {...r,person:'dealer'}, {...r,basis:null}, {...r,cards:[null]}]){assert.doesNotThrow(()=>c.validRival(malformed,v.cards));assert.equal(c.validRival(malformed,v.cards),false);}
    const full={...v,match:{source:'turn-999',step:0,board:'x',finished:false,winner:null},cards:[...v.cards.map(a=>[a[0],a[1],a[2],a[3],'x'.repeat(160)]),...Array.from({length:100},(_,i)=>['card-'+(i+100),'memory-1','Long','1','x'.repeat(160)])]};assert.ok(c.battleReserve(full)>c.BATTLE_LIMIT);assert.equal(c.validSupply(full),false);
});

test('personal wire descriptor preserves every alias, effect, slot and evidence across different player decks without increasing budgets',()=>{
    const c=runtime.game.casino,cards=Array.from({length:25},(_,i)=>['card-'+(i+1),'memory-1','C'+i,'1','[unit:basic] HP2, attack1.']),original=Array.from({length:60},(_,i)=>cards[i%cards.length][0]);
    for(const npc of ['adventurer','building'])for(const size of [20,60,200]){const plan=c.legacyRivalPlan({commands:[],album:[]},npc,'turn-1',cards,original,['event-3']);plan.revision=2;plan.basis=['turn-9','turn-12','turn-15','turn-18','turn-21'];plan.cursor='turn-21';
        const deck=Array.from({length:size},(_,i)=>cards[(i+3)%cards.length][0]),rival=c.packRival(plan,deck),v={cards,deck,rival};assert.deepEqual(c.rivalInfo(v),plan);assert.ok(c.validRival(rival,cards,deck));
        const b=c.battleContext(v),zone=(side,n)=>({hand:[side+'1'],deck:[side+'2..'+side+n],field:[],discard:[]}),board=JSON.stringify({turn:1,active:'companion',c:zone('c',size),n:zone('n',60),pending:[]});
        const view=c.table(board,b.cards,b.deck);assert.ok(view);assert.equal(view.c.deck.length,size-1);assert.equal(view.n.deck.length,59);assert.equal(view.n.hand[0].definition,plan.deck[0]);
        for(const bad of [{...rival,s:[999]}, {...rival,d:[[0,1],[0,2]]}, {...rival,d:[[60,1]]}, {...rival,d:[[0,999]]}]){assert.doesNotThrow(()=>c.validRival(bad,cards,deck));assert.equal(c.validRival(bad,cards,deck),false);}
        assert.equal(c.rivalInfo({...v,deck:[3]}),null);
    }
});

test('facility visitors use real thirty-minute roaming, complete reachable casino and active opponent hold',()=>{
    const s=casinoMatchFixture(false),g=s.game,w=runtime.game.walk,c=runtime.game.casino;
    for(const [npc,roamer]of [['adventurer',g.walk.roaming],['building',g.walk.builder]]){let now=roamer.nextAt;for(let i=0;i<100&&roamer.target!==c.ID;i++){(npc==='building'?w.roamBuilder:w.roam)(g,now);now+=w.stayMs;}
        assert.equal(roamer.target,c.ID);assert.ok(c.visitors(g).includes(npc));assert.ok(runtime.validState(s));}
    const before=structuredClone(g);g.casino.now=g.casino.build.readyAt-1;assert.deepEqual(c.visitors(g),[]);assert.equal(w.valid(g),false);Object.assign(g,before);
    const started=casinoOrder(s,'Start a card match with the builder','start',{opponent:'building',board:casinoBoard(c.library(g.casino).deck)}),b=started.game.walk.builder;
    assert.equal(w.roamBuilder(started.game,b.nextAt+w.stayMs),false);assert.equal(b.target,c.ID);
    const stopped=casinoOrder(started,'Stop the card match','stop');assert.ok(w.roamBuilder(stopped.game,b.nextAt+w.stayMs));assert.notEqual(stopped.game.walk.builder.target,c.ID);
    const noBuilding=casinoMatchFixture(false).game;delete noBuilding.casino.build;const original=noBuilding.walk.roaming.target;for(let i=0;i<30;i++){w.roam(noBuilding,noBuilding.walk.roaming.nextAt);assert.notEqual(noBuilding.walk.roaming.target,c.ID);}assert.ok(original);
});

test('visitor challenges in seven languages reject absent, ambiguous, quoted and stale presence and never publish a failed save',async()=>{
    const historicalDeck=casinoOrder(casinoMatchFixture(false),'Select cards','deck',{ids:Array(20).fill('card-1')});assert.ok(runtime.validState(JSON.parse(JSON.stringify(historicalDeck))));
    const historicalStart=casinoMatchFixture(),oldTurn=historicalStart.turns.at(-1),oldCommand=historicalStart.game.casino.commands.at(-1);oldTurn.input='Start the match with adventurer cards';oldTurn.supplied=base.packet(historicalStart,oldTurn).memories.map(m=>m.sourceId);oldTurn.result.casino.quote=oldTurn.input;oldCommand.request.quote=oldTurn.input;delete oldTurn.casino.visitors;assert.ok(runtime.validState(historicalStart));assert.equal(runtime.game.casino.matches(historicalStart.game.casino)[0].opponent,'dealer');
    const c=runtime.game.casino;let s=casinoMatchFixture(false);s.game.walk.builder.target=c.ID;s=prepareNpc(s,'building');const g=s.game,board=casinoBoard(c.library(g.casino).deck);
    const inputs=['建築士さんとカード対戦を始めて','Start a card match with the builder','与建筑师开始卡牌对战','Начни карточный матч со строителем','Empieza una partida de cartas con el constructor','Comece uma partida de cartas com o construtor','Starte ein Kartenspiel mit dem Architekten'];
    for(const [i,input]of inputs.entries()){const p=runtime.begin(s,input,runtime.locales[i]).packet,r={kind:'start',quote:input,opponent:'building',board};assert.ok(runtime.validPacket(p));assert.ok(c.validRequest(r,p.casino,input),input);for(const bad of [input+'?', '"'+input+'"'])assert.equal(c.validRequest({...r,quote:bad},p.casino,bad),false);const absent=structuredClone(g);absent.walk.builder.target=g.walk.encounter.target;assert.equal(c.apply(absent,r,'turn-999',Date.now(),input,s.character.name,p.casino,runtime.game.walk),false);}
    const mixed='Start a card match with the builder and adventurer',p=runtime.begin(s,mixed,'en').packet;assert.equal(c.validRequest({kind:'start',quote:mixed,opponent:'building',board},p.casino,mixed),false);for(const visitors of [[null],[{}],[1],[['building',1],['building',2]]]){const bad={...p.casino,visitors};assert.doesNotThrow(()=>c.validSupply(bad));assert.equal(c.validSupply(bad),false);}
    for(const side of ['c','n']){let hidden=casinoMatchFixture();const view=JSON.parse(c.library(hidden.game.casino).match.board),id=view[side].deck.shift();view[side].hand.push(id);view.fx=[['draw',id,side]];hidden=casinoOrder(hidden,'Continue the card match','play',{board:JSON.stringify(view),finished:true,winner:'draw'});assert.equal(c.recollection(hidden.game.casino,'dealer').event,undefined,'a hidden hand draw is never a shared reunion event');}
    for(const mode of ['failure','cancel']){let saved=structuredClone(s),calls=0;const initial=structuredClone(saved.game.casino),{createSession}=require('../scripts/experimental/native_store'),session=createSession({wallClock:()=>g.casino.now,store:{load:()=>({ok:true,value:structuredClone(saved)}),save:v=>{if(mode==='failure'&&v.game.casino.commands.length>initial.commands.length)return {ok:false,error:'save'};saved=structuredClone(v);return {ok:true};}},responder:{cancel(){},dispose(){},async reply(p){calls++;return mode==='cancel'?{ok:false,error:'cancelled'}:{ok:true,proposal:{...response(p),terms:[],focus:null,confirmation:null,casino:{kind:'start',quote:p.input,opponent:'building',board}}};}}});
        const r=await session.submit(inputs[1],'en');assert.equal(r.ok,false);assert.deepEqual(saved.game.casino,initial);assert.deepEqual(c.matches(saved.game.casino),[]);assert.equal(calls,1);session.dispose();}
});

test('named visitor match, immutable facts, save resume and person-specific grounded reunion within existing budgets',()=>{
    const c=runtime.game.casino,pr=runtime.game.practice,packets=require('../scripts/experimental/native_practice');
    for(const npc of ['adventurer','building']){let s=casinoMatchFixture(false),roamer=npc==='building'?s.game.walk.builder:s.game.walk.roaming;roamer.target=c.ID;
        const input='Start a card match with the '+(npc==='building'?'builder':'adventurer'),p=runtime.begin(s,input,'en').packet,board=casinoBoard(c.library(s.game.casino).deck);
        assert.ok(c.personPrompt(p.casino,input).includes(c.personas[npc].speech));assert.ok(runtime.protocol.prompt(p).includes('ACTUAL VISITING OPPONENT'));
        assert.equal(c.validRequest({kind:'start',quote:input,board},p.casino,input),false);
        assert.equal(c.validRequest({kind:'start',quote:input,board,opponent:npc},{...p.casino,visitors:[]},input),false);
        const hearts=npc==='building'?pr.building(s.game).hearts:pr.relationship(s.game).hearts;
        s=casinoOrder(s,input,'start',{opponent:npc,board});const start=s.game.casino.commands.at(-1).turn;
        const winner=npc==='building'?'npc':'companion',winningSide=winner==='npc'?'n':'c',next=JSON.parse(board);next[winningSide].vp=10;next.c.field.push([next.c.hand.shift(),3,1]);next.fx=[['play','c1','c','field',3,1],['stat',winningSide,'vp',10]];next.talk=[[1,'A memorable finish.','n']];
        s=casinoOrder(s,'Continue the card match','play',{board:JSON.stringify(next),finished:true,winner});
        const records=c.matches(s.game.casino),m=records.at(-1);assert.equal(m.opponent,npc);assert.equal(m.source,start);assert.deepEqual(m.deck,Array(20).fill('card-1'));assert.equal(m.actions.length,2);assert.equal(m.winner,winner);
        const memory=c.recollection(s.game.casino,npc);assert.deepEqual(memory.event.action,['play','c1','c','field',3,1]);assert.deepEqual(memory.event.cards,[['card-1','A']]);assert.equal(c.recollection(s.game.casino,'dealer'),null);
        const resumed=JSON.parse(JSON.stringify(s));assert.ok(runtime.validState(resumed));assert.deepEqual(c.matches(resumed.game.casino),records);
        s=casinoOrder(s,'Create rules','rules',{text:'Different rules.'});assert.deepEqual(c.matches(s.game.casino),records);
        assert.equal(npc==='building'?pr.building(s.game).hearts:pr.relationship(s.game).hearts,hearts);
        s=casinoOrder(s,'Leave the casino','exit');roamer=npc==='building'?s.game.walk.builder:s.game.walk.roaming;roamer.target=npc==='building'?s.game.walk.builder.lastMeeting?.target||s.game.walk.encounter.target:s.game.walk.encounter.target;
        if(npc==='adventurer'){s.game.walk.roaming.target=s.game.walk.encounter.target;}
        const g=s.game,target=roamer.target,path=runtime.game.walk.plan(g,target);g.x=path.at(-1).x;g.y=path.at(-1).y;
        const receipt={id:'event-'+(g.receipts.length+1),kind:'walk',target,cause:s.turns.at(-1).id,at:g.elapsed};g.receipts.push(receipt);g.walk.encounter={id:receipt.id,target,phase:'conversation',...(npc==='building'?{npc}:{})};
        const visit=pr.create(g,g.walk.encounter,false,'chat');assert.ok(visit);const packet=packets.packet(s,visit,'offer',Date.now());assert.deepEqual(packet.context.cardMemory,memory);assert.ok(packets.protocol.valid(packet));assert.ok(JSON.stringify(packet.context).length<=1200);assert.match(packets.protocol.prompt(packet),/SAVED ACTUAL CARD MATCH/);
        const other=structuredClone(s);other.game.casino.commands=other.game.casino.commands.filter(e=>e.turn!==start);assert.equal(c.matches(other.game.casino).length,0);
    }
});

function casinoBudgetFixture(){let s=casinoInsideFixture();const memory=s.game.casino.album[0].id;
    s=casinoOrder(s,'Create rules','rules',{text:'Six attributes. Strong attacks deal twice the damage, weak attacks half, once only. Mana attaches to units. Keep all zones and pending effects. '+ 'r'.repeat(250)});
    const cards=Array.from({length:18},(_,i)=>['card-'+(i+1),memory,'Card '+(i+1),'0',i%3===0?'[unit:basic] Attribute F; HP3 ATK2; mana F to attack.':i%3===1?'[ongoing] Attribute F mana; HP2; attach to a unit.':'[support] Deal 2 damage to one card.']);
    s=casinoOrder(s,'Create cards','cards',{cards});return casinoOrder(s,'Build a deck','deck',{ids:Array.from({length:60},(_,i)=>cards[i%18][0])});
}
function casinoBudgetBoard(deck,change=()=>{}){const b=JSON.parse(casinoBoard(deck));for(const side of ['c','n'])b[side].deck=[side+'5..'+side+deck.length];change(b);return JSON.stringify(b);}

function casinoDeckBudgetFixture(){let s=casinoBudgetFixture();const c=runtime.game.casino,deck=c.library(s.game.casino).deck;s=casinoOrder(s,'Start the card match','start',{board:casinoBudgetBoard(deck)});s=casinoOrder(s,'Use a card','play',{board:casinoBudgetBoard(deck,b=>{b.pending=['x'.repeat(650)];}),finished:true,winner:'companion'});return casinoOrder(s,'Create cards','cards',{cards:Array.from({length:4},(_,i)=>['card-'+(19+i),'memory-1','New '+i,'0','[support] Retrieve one chosen mana or evolution card.'])});}

test('deck transport includes new current-rule cards without finished boards and reserves the proposed battle deck',()=>{
    const c=runtime.game.casino,s=casinoDeckBudgetFixture(),original=JSON.stringify(s),p=runtime.begin(s,'Build a deck including the new cards','en').packet;
    assert.ok(runtime.validPacket(p));assert.equal(p.casino.transport,'deck-v1');assert.equal(p.casino.budget,undefined);assert.equal(p.casino.cards.length,22);assert.equal(p.casino.match,null);assert.equal(p.casino.site,null);assert.deepEqual(p.casino.album,[]);assert.equal(p.practice,undefined);assert.equal(p.mentorConversation,undefined);assert.equal(JSON.stringify(s),original);
    const legacy={...p.casino};delete legacy.transport;legacy.match=c.library(s.game.casino).match;legacy.site=s.game.casino.site;legacy.album=s.game.casino.album.slice(0,3).map(m=>[m.id,m.kind,m.name,m.skin]);assert.ok(JSON.stringify(legacy).length>3800);assert.equal(c.validSupply(legacy),false);
    const ids=[...p.casino.deck.slice(4),'card-19','card-20','card-21','card-22'];assert.ok(c.validRequest({kind:'deck',quote:p.input,ids},p.casino,p.input));
    const next=casinoOrder(s,p.input,'deck',{ids}),start=runtime.begin(next,'Start the card match','en').packet;assert.ok(runtime.validState(JSON.parse(JSON.stringify(next))));assert.equal(start.casino.transport,'battle-v1');assert.equal(start.casino.budget,undefined);assert.ok(c.battleReserve(start.casino)<=c.BATTLE_LIMIT);assert.deepEqual(start.casino.deck,ids);assert.ok(start.casino.cards.some(a=>a[0]==='card-22'));assert.deepEqual(next.game.casino.commands.slice(0,-1),s.game.casino.commands);
    const oversized=structuredClone(p.casino);oversized.cards.forEach(a=>a[4]='x'.repeat(160));assert.ok(c.validSupply(oversized));assert.equal(c.validRequest({kind:'deck',quote:p.input,ids:Array.from({length:200},(_,i)=>oversized.cards[i%22][0])},oversized,p.input),false);
    for(const change of [v=>v.active=true,v=>v.match=c.library(s.game.casino).match,v=>v.projects={},v=>v.cards.push(v.cards[0])]){const v=structuredClone(p.casino);change(v);assert.equal(c.validSupply(v),false);}
    assert.equal(runtime.validPacket({...p,input:'Create cards'}),false);assert.equal(runtime.validPacket({...p,practice:{}}),false);assert.equal(c.validRequest({kind:'rules',quote:'Create rules',text:'changed'},p.casino,'Create rules'),false);
    const tampered=structuredClone(next);tampered.turns.at(-1).casino.cards.at(-1)[4]='Invented effect';assert.equal(runtime.validState(tampered),false);
    const specific=runtime.begin(s,'Build a deck with card-22','en').packet;assert.deepEqual(specific.casino.cards,p.casino.cards);assert.ok(c.validRequest({kind:'deck',quote:specific.input,ids:Array(20).fill('card-22')},specific.casino,specific.input));
});

test('deck edits keep full candidates for exclusion IDs in seven locales and preserve the exact request through reload',()=>{
    const s=casinoDeckBudgetFixture(),c=runtime.game.casino,prior=JSON.stringify(s),cards=c.ruleLibrary(s.game.casino).cards;
    const inputs=[['ja','card-2とcard-3を外して、card-21とcard-22を含めたデッキを組んで。'],['en','Build a deck without card-2 and card-3, including card-21 and card-22.'],['zh-CN','组建牌组，移除card-2和card-3，加入card-21和card-22。'],['ru','Собери колоду без card-2 и card-3, включи card-21 и card-22.'],['es-ES','Construye un mazo sin card-2 y card-3, con card-21 y card-22.'],['pt-BR','Monte um baralho sem card-2 e card-3, incluindo card-21 e card-22.'],['de','Stelle ein Deck ohne card-2 und card-3 mit card-21 und card-22 zusammen.']];
    for(const [locale,input] of inputs){const b=runtime.begin(s,input,locale),p=b.packet;assert.ok(runtime.validPacket(p),locale);assert.equal(p.casino.transport,'deck-v1',locale);assert.deepEqual(p.casino.cards,cards);assert.equal(p.input,input);assert.equal(p.casino.budget,undefined);
        const ids=[...p.casino.deck.filter(id=>!['card-2','card-3'].includes(id)),'card-21','card-22'],r={...response(p),terms:[],focus:null,confirmation:null,casino:{kind:'deck',quote:input,ids}};assert.ok(runtime.validResult(r,p),locale);
        const next=runtime.finish(b.state,p.id,b.state.revision,r),reopened=JSON.parse(JSON.stringify(next));assert.ok(runtime.validState(reopened),locale);assert.deepEqual(c.library(reopened.game.casino).deck,ids);assert.deepEqual(c.library(reopened.game.casino).cards,c.library(s.game.casino).cards);assert.deepEqual(reopened.game.casino.commands.slice(0,-1),s.game.casino.commands);assert.deepEqual(reopened.game.storage,s.game.storage);assert.equal(reopened.turns.at(-1).input,input);
    }
    assert.equal(JSON.stringify(s),prior);const inspect=runtime.begin(casinoBudgetFixture(),'Tell me about card-18','en').packet;assert.deepEqual(inspect.casino.cards.map(a=>a[0]),['card-18']);
    const crowded=structuredClone(s);for(const e of crowded.game.casino.commands)if(e.request.kind==='cards')for(const a of e.request.cards){a[2]='N'.repeat(40);a[3]='C'.repeat(40);a[4]='E'.repeat(160);}const p=runtime.begin(crowded,inputs[1][1],'en').packet;assert.equal(p.casino.budget,'full');assert.deepEqual(p.casino.cards,[]);assert.deepEqual(p.casino.deck,[]);assert.equal(c.validRequest({kind:'deck',quote:p.input,ids:Array(20).fill('card-22')},p.casino,p.input),false);
});

test('new deck save failure and cancel retain completed match, new cards and old deck; successful reopen never repeats generation',async()=>{
    const c=runtime.game.casino,initial=casinoDeckBudgetFixture(),{createSession}=require('../scripts/experimental/native_store'),ids=[...c.library(initial.game.casino).deck.slice(4),'card-19','card-20','card-21','card-22'];
    for(const mode of ['success','failure','cancel']){let saved=structuredClone(initial),calls=0;const store={load:()=>({ok:true,value:structuredClone(saved)}),save:s=>{if(mode==='failure'&&s.game.casino.commands.length>initial.game.casino.commands.length)return {ok:false,error:'save'};saved=structuredClone(s);return {ok:true};}},responder={cancel(){},dispose(){},async reply(p){calls++;assert.equal(p.casino.transport,'deck-v1');return mode==='cancel'?{ok:false,error:'cancelled'}:{ok:true,proposal:{...response(p),terms:[],focus:null,confirmation:null,casino:{kind:'deck',quote:p.input,ids}}};}};
        let session=createSession({store,responder});assert.equal((await session.submit('Build a deck including new cards','en')).ok,mode==='success');assert.equal(calls,1);assert.deepEqual(c.library(saved.game.casino).cards,c.library(initial.game.casino).cards);assert.deepEqual(c.library(saved.game.casino).deck,mode==='success'?ids:c.library(initial.game.casino).deck);assert.deepEqual(saved.game.storage,initial.game.storage);assert.deepEqual(saved.game.casino.album,initial.game.casino.album);assert.deepEqual(saved.game.casino.commands.slice(0,initial.game.casino.commands.length),initial.game.casino.commands);
        session.dispose();session=createSession({store,responder});assert.ok(runtime.validState(session.load().state));assert.equal(calls,1);session.dispose();
    }
});

test('battle transport separates saved presentation, omits only preparation, and retains every current fact and selected definition',()=>{
    const c=runtime.game.casino,s=casinoBudgetFixture(),deck=c.library(s.game.casino).deck;
    const started=casinoOrder(s,'Start the card match','start',{board:casinoBudgetBoard(deck)}),raw=JSON.parse(casinoBudgetBoard(deck,b=>{b.c.field=[[b.c.hand.shift(),3,2,'frozen'],[b.c.hand.shift(),2,null,'[attach:c1]']];b.n.field=[[b.n.hand.shift(),3,2]];b.c.extra={moon:7};b.pending=['Resolve a custom trigger.'];b.fx=[['play','c1','c','field',3,2],['play','c2','c','field',2,null,'[attach:c1]'],['play','n1','n','field',3,2]];b.talk=[[0,'My own line.','c'],[2,'Dealer line.','n']];}));
    const state=casinoOrder(started,'Use a card','play',{board:JSON.stringify(raw),finished:false,winner:null}),original=JSON.stringify(state),p=runtime.begin(state,'Use a card','en').packet;
    assert.ok(runtime.validPacket(p));assert.equal(p.casino.transport,'battle-v1');assert.equal(p.casino.budget,undefined);assert.equal(p.casino.cards.length,18);assert.equal(p.casino.deck.length,60);
    assert.deepEqual(p.casino.cards,c.library(state.game.casino).cards);assert.deepEqual(p.casino.deck,deck);assert.equal(p.casino.rules,c.library(state.game.casino).rules);
    const expected=structuredClone(raw);delete expected.fx;delete expected.talk;assert.deepEqual(JSON.parse(p.casino.match.board),expected);assert.deepEqual(p.casino.album,[]);assert.equal(p.casino.site,null);assert.equal(p.casino.projects,undefined);assert.equal(p.practice,undefined);assert.equal(p.mentorConversation,undefined);
    assert.ok(c.battleReserve(p.casino)<=c.BATTLE_LIMIT);assert.ok(JSON.stringify(p.casino).length<c.battleReserve(p.casino));assert.equal(JSON.stringify(state),original);
    assert.deepEqual(JSON.parse(c.library(state.game.casino).match.board).talk,raw.talk);assert.equal(c.tableSequence(c.table(c.library(started.game.casino).match.board,p.casino.cards,deck),JSON.stringify(raw),p.casino.cards,deck).frames.length,3);
    const noTransport={...p.casino};delete noTransport.transport;noTransport.cards=noTransport.cards.map(a=>[...a.slice(0,4),'x'.repeat(160)]);assert.equal(c.validSupply(noTransport),false,'legacy ceiling remains3800');
    assert.equal(runtime.validPacket({...p,practice:{}}),false,'battle allowance cannot carry an NPC conversation');
    for(const change of [v=>v.album.push(['memory-1','material','Injected','seed']),v=>v.site={id:'site:x'},v=>v.projects={},v=>v.match.board=JSON.stringify(raw),v=>v.cards.pop(),v=>v.cards.push(v.cards[0])]){const v=structuredClone(p.casino);change(v);assert.equal(c.validSupply(v),false);}
    assert.match(runtime.prompt(p),/BATTLE TRANSPORT V1/);
});

test('battle reserve admits growth to the complete board limit and refuses a deck without future capacity before starting',()=>{
    const c=runtime.game.casino,prepared=casinoBudgetFixture(),deck=c.library(prepared.game.casino).deck;
    let s=casinoOrder(prepared,'Start the card match','start',{board:casinoBudgetBoard(deck)});
    for(let turn=0;turn<4;turn++){
        const raw=JSON.parse(c.library(s.game.casino).match.board);raw.turn+=2;raw.c.extra={moon:turn};raw.pending=['A\\"'];
        while(JSON.stringify(raw).length+2<=1000)raw.pending[0]+='"';const board=JSON.stringify(raw);assert.ok(board.length>=997&&board.length<=1000);
        s=casinoOrder(s,'Use a card','play',{board,finished:false,winner:null});const p=runtime.begin(s,'Use a card','en').packet;
        assert.equal(p.casino.budget,undefined);assert.ok(runtime.validPacket(p));assert.ok(JSON.stringify(p.casino).length<=c.battleReserve(p.casino));assert.ok(c.battleReserve(p.casino)<=c.BATTLE_LIMIT);assert.equal(p.casino.match.board,board);
    }
    const tooLarge=structuredClone(prepared);tooLarge.game.casino.commands.findLast(e=>e.request.kind==='cards').request.cards.forEach(a=>a[4]='x'.repeat(160));
    const p=runtime.begin(tooLarge,'Start the card match','en').packet;assert.equal(p.casino.transport,'battle-v1');assert.equal(p.casino.budget,'full');assert.equal(c.library(tooLarge.game.casino).match,null);
    const visible=runtime.begin(prepared,'Start the card match','en').packet.casino,border=structuredClone(visible);for(const card of border.cards)while(card[4].length<160&&c.battleReserve(border)<=c.BATTLE_LIMIT)card[4]+='x';
    assert.ok(c.validSupply(border));assert.ok(c.battleReserve(border)>c.BATTLE_LIMIT);assert.ok(JSON.stringify(border).length<c.BATTLE_LIMIT);assert.equal(c.validRequest({kind:'start',quote:'Start the card match',board:casinoBoard(deck)},border,'Start the card match'),false,'actual fit alone does not authorize a start');
    assert.equal(c.validRequest({kind:'rules',quote:'Create rules',text:'Changed'},visible,'Create rules'),false);const packet=runtime.begin(prepared,'Start the card match','en').packet;packet.input='Create rules';assert.equal(runtime.validPacket(packet),false,'battle ceiling cannot be used for preparation');
});

test('legacy full board snapshots coexist with new battle projections and reject altered current facts on reload',()=>{
    const c=runtime.game.casino,s=casinoMatchFixture(),prior={...s.game.casino,commands:s.game.casino.commands.slice(0,-1)};
    for(const t of s.turns.filter(t=>t.casino?.transport)){delete t.casino.transport;t.casino.album=s.game.casino.album.slice(0,3).map(m=>[m.id,m.kind,m.name,m.skin]);t.casino.site=s.game.casino.site;t.casino.marked=true;const commands=s.game.casino.commands.filter(e=>Number(e.turn.slice(5))<Number(t.id.slice(5)));t.casino.match=c.library({...prior,commands}).match;}
    assert.ok(runtime.validState(s));const old=structuredClone(s.game.casino.commands),board=JSON.parse(c.library(s.game.casino).match.board);board.c.vp++;board.fx=[['stat','c','vp',1]];board.talk=[[0,'One point.','c']];
    const next=casinoOrder(s,'Use a card','play',{board:JSON.stringify(board),finished:false,winner:null});assert.deepEqual(next.game.casino.commands.slice(0,-1),old);assert.ok(runtime.validState(JSON.parse(JSON.stringify(next))));
    const changed=structuredClone(next),raw=JSON.parse(changed.turns.at(-1).casino.match.board);raw.c.hp--;changed.turns.at(-1).casino.match.board=JSON.stringify(raw);assert.equal(runtime.validState(changed),false);
});

test('battle projections save new traces atomically, preserve old commands on failure/cancel and do not replay on session reopen',async()=>{
    const c=runtime.game.casino,prepared=casinoBudgetFixture(),deck=c.library(prepared.game.casino).deck,initial=casinoOrder(prepared,'Start the card match','start',{board:casinoBudgetBoard(deck)}),board=casinoBudgetBoard(deck,b=>{b.c.field=[[b.c.hand.shift(),3,2],[b.c.hand.shift(),2,null,'[attach:c1]']];b.fx=[['play','c1','c','field',3,2],['play','c2','c','field',2,null,'[attach:c1]']];b.talk=[[0,'Ready.','c']];});
    const {createSession}=require('../scripts/experimental/native_store');
    for(const mode of ['success','failure','cancel']){let saved=structuredClone(initial),calls=0;const store={load:()=>({ok:true,value:structuredClone(saved)}),save:s=>{if(mode==='failure'&&s.game.casino.commands.length>initial.game.casino.commands.length)return {ok:false,error:'save'};saved=structuredClone(s);return {ok:true};}},responder={cancel(){},dispose(){},async reply(p){calls++;assert.equal(p.casino.transport,'battle-v1');return mode==='cancel'?{ok:false,error:'cancelled'}:{ok:true,proposal:{...response(p),terms:[],focus:null,confirmation:null,casino:{kind:'play',quote:p.input,board,finished:false,winner:null}}};}};
        let session=createSession({store,responder}),result=await session.submit('Use a card','en');assert.equal(result.ok,mode==='success');assert.equal(calls,1);
        if(mode==='success'){assert.equal(c.library(saved.game.casino).match.board,board);assert.deepEqual(saved.game.casino.commands.slice(0,-1),initial.game.casino.commands);assert.equal(JSON.parse(runtime.begin(saved,'Use a card','en').packet.casino.match.board).fx,undefined);}
        else assert.deepEqual(saved.game.casino,initial.game.casino);
        assert.deepEqual(saved.game.storage,initial.game.storage);assert.deepEqual(saved.game.casino.album,initial.game.casino.album);session.dispose();session=createSession({store,responder});assert.ok(session.load().ok);assert.ok(runtime.validState(session.load().state));assert.equal(calls,1);session.dispose();
    }
});

function casinoPlacementFixture(){let s=casinoInsideFixture();s=casinoOrder(s,'Create rules','rules',{text:'[placement:basic] Before each turn, place basic units only. One initial mulligan. Other cards are allowed during normal turns.'});
    const effects=['[unit:basic] HP3 attack2.','[unit] 基本ユニット・HP4・攻撃1。','[unit:evolution] Evolve a basic unit.','[ongoing] Mana.','[ongoing] Field.','[support] Damage.','[unit] Unknown subtype.'];
    s=casinoOrder(s,'Create cards','cards',{cards:effects.map((e,i)=>['card-'+(i+1),s.game.casino.album[0].id,'Type '+i,'0',e])});const deck=Array.from({length:20},(_,i)=>'card-'+(i%7+1));s=casinoOrder(s,'Build a deck','deck',{ids:deck});return casinoOrder(s,'Start the card match','start',{board:casinoBoard(deck,b=>{b.phase='placement';})});}

test('basic placement contract enforces both sides, phase barriers and unknown/evolution exclusions without trace loopholes',()=>{
    const c=runtime.game.casino,s=casinoPlacementFixture(),p=runtime.begin(s,'Use a card','en').packet,prior=JSON.parse(p.casino.match.board);
    const result=(b,input=p.input)=>({...response({...p,input}),terms:[],focus:null,confirmation:null,casino:{kind:'play',quote:input,board:JSON.stringify(b),finished:false,winner:null}});
    const placed=structuredClone(prior);for(const side of ['c','n'])placed[side].field.push([placed[side].hand.shift(),3,2,'']);
    assert.ok(runtime.validResult(result(placed),p));assert.ok(runtime.validResult(result({...placed,fx:[['play','c1','c','field',3,2],['play','n1','n','field',3,2]]}),p));
    for(const effect of ['[unit:evolution] Evolve.','[unit] 進化ユニット・基本ユニットに重ねる。','[ongoing] Mana.','[ongoing] Field.','[ongoing] Artifact.','[support] Free effect.','[unit] Unknown subtype.']){
        for(const side of ['c','n']){const supply=structuredClone(p);supply.casino.cards[0][4]=effect;assert.equal(runtime.validResult(result(placed),supply),false,effect+' '+side);}
    }
    for(const mutate of [b=>{b.phase='turn';},b=>{b.turn=3;},b=>{b.active='npc';},b=>{b.c.hp--;},b=>{b.n.extra={mana:3};},b=>{b.c.hand.push(b.c.deck.shift());},b=>{b.n.field.push([b.n.hand.splice(1,1)[0],2,null,'']);},b=>{b.pending.push('Invented effect');},b=>{b.c.field[0][3]='[attach:n1]';}]){
        const b=structuredClone(placed);mutate(b);assert.equal(runtime.validResult(result(b),p),false,mutate.toString());}
    const fx=structuredClone(placed);fx.fx=[['play','c1','c','field',4,2],['hit','c1','c1',-1],['play','n1','n','field',3,2]];assert.ok(c.tableSequence(c.table(p.casino.match.board,p.casino.cards,p.casino.deck),JSON.stringify(fx),p.casino.cards,p.casino.deck));assert.equal(runtime.validResult(result(fx),p),false);
    for(const input of ['配置を終えて','Finish placement','结束布置','Заверши расстановку','Finaliza la colocación','Finalize a preparação','Beende die Aufstellung']){const next={...prior,phase:'turn'};assert.ok(runtime.validResult(result(next,input),{...p,input}),input);assert.equal(runtime.validResult(result({...placed,phase:'turn'},input),{...p,input}),false);}
    const normal={...p,casino:{...p.casino,match:{...p.casino.match,board:JSON.stringify({...placed,phase:'turn'})}}},b={...placed,phase:'placement',turn:2,active:'npc'};
    assert.equal(runtime.validResult(result(b),normal),false);assert.equal(runtime.validResult(result({...b,phase:'turn'}),normal),false);
    assert.ok(runtime.validResult(result({...b,phase:'turn',turn:3,active:'companion'}),normal));
    assert.ok(runtime.validResult(result({...placed,phase:'turn'}),normal));
    for(const next of [{...b,phase:'turn',turn:4,active:'companion'},{...b,phase:'turn',turn:3,active:'npc'},{...b,phase:'placement',turn:3,active:'companion'}])assert.equal(runtime.validResult(result(next),normal),false);
    const legacyNpc={...p,casino:{...p.casino,match:{...p.casino.match,board:JSON.stringify(b)}}};
    assert.equal(c.placementPhase(c.table(JSON.stringify(b),p.casino.cards,p.casino.deck),p.casino.rules,3),'turn');
    assert.ok(runtime.validResult(result({...b,phase:'turn',turn:3,active:'companion'}),legacyNpc));
    assert.equal(runtime.validResult(result({...b,phase:'turn'}),legacyNpc),false);
    assert.ok(runtime.validResult({...result({...b,phase:'turn'}),casino:{...result({...b,phase:'turn'}).casino,finished:true,winner:'npc'}},legacyNpc));
    const legacy={...p,casino:{...p.casino,match:{...p.casino.match,board:JSON.stringify({...prior,phase:undefined,pending:['配置フェーズ（マリガン可）']})}}};assert.ok(runtime.validResult(result(placed),legacy));
    assert.equal(c.placementRule('Free rules without a setup restriction.'),false);assert.equal(c.placementRule('各ターン開始前の配置フェーズでは手札の基本ユニットのみ配置可（進化不可）。'),true);
    assert.equal(runtime.resultFailure(result({...placed,phase:'turn'}),p),'casino_placement');
    // PHASE BOUNDARY REVIEW: quoted wishes are not completion, and custody is not the ID prefix.
    for(const input of ['Use a card, memo "Finish placement"','カードを使って進めて。メモ「配置を終えて」','Use a card\nFinish placement','Use a card: Finish placement','Do not finish placement','Can you finish placement?'])assert.equal(runtime.validResult(result({...prior,phase:'turn'},input),{...p,input}),false,input);
    const custody=structuredClone(prior);custody.c.hand.push(custody.n.hand.shift());const custodyPacket={...p,casino:{...p.casino,match:{...p.casino.match,board:JSON.stringify(custody)}}},custodyNext=structuredClone(custody);custodyNext.c.hand.splice(custodyNext.c.hand.indexOf('n1'),1);custodyNext.c.field.push(['n1',3,2,'']);assert.ok(runtime.validResult(result(custodyNext),custodyPacket));assert.equal(custodyNext.c.field[0][0],'n1');
    // END PHASE BOUNDARY REVIEW.
    assert.deepEqual(c.cardDisplay(['card-1','memory-1','A','0','[unit:basic] Free effect.']),{kind:'unit',effect:'Free effect.'});
});

test('placement preserves existing units, supports a single initial mulligan and keeps normal custom rules free',()=>{
    const c=runtime.game.casino,initial=casinoPlacementFixture(),v=c.supply(initial.game,'Use a card',initial.character.name,runtime.game.walk,runtime.game.practice),prior=JSON.parse(v.match.board);
    const request=b=>({kind:'play',quote:'Use a card',board:JSON.stringify(b),finished:false,winner:null});
    const mulligan=structuredClone(prior);mulligan.c.hand=[mulligan.c.deck.shift(),...mulligan.c.hand.slice(1)];mulligan.c.deck.push(prior.c.hand[0]);mulligan.redraw=['c'];
    assert.ok(c.validPlacement({...request(mulligan),quote:'Mulligan'},v,'Mulligan'));assert.equal(c.validPlacement(request(mulligan),v,'Use a card'),false);
    const used={...v,match:{...v.match,board:JSON.stringify(mulligan),step:1}};assert.equal(c.validPlacement({...request(mulligan),quote:'Mulligan'},used,'Mulligan'),false);
    const placed=structuredClone(prior);placed.c.field.push([placed.c.hand.shift(),3,2,'status']);const after={...v,match:{...v.match,board:JSON.stringify(placed),step:1}};
    for(const change of [b=>b.c.field[0][1]++,b=>b.c.field[0][2]++,b=>b.c.field[0][3]='changed',b=>b.c.discard.push(b.c.field.shift())]){const b=structuredClone(placed);change(b);assert.equal(c.validPlacement(request(b),after,'Use a card'),false);}
    const unknown={...v,rules:'A wholly custom game without placement.'};assert.ok(c.validPlacement(request({...placed,phase:undefined,turn:7}),unknown,'Use a card'));
    for(const bad of [{phase:'combat'},{phase:1},{redraw:['c','c']},{redraw:['x']}])assert.equal(c.table(JSON.stringify({...prior,...bad}),v.cards,v.deck),null);
});

test('initial-only placement resumes a saved later dealer placement without resetting facts or adding calls',async()=>{
    const c=runtime.game.casino;let s=casinoPlacementFixture(),b=JSON.parse(c.library(s.game.casino).match.board);
    s=casinoOrder(s,'Finish placement','play',{board:JSON.stringify({...b,phase:'turn'}),finished:false,winner:null});
    s=casinoOrder(s,'Use a card','play',{board:JSON.stringify({...b,phase:'turn',turn:3}),finished:false,winner:null});
    // A historical accepted later placement remains readable; only the temporary fixture is changed.
    const legacy=JSON.stringify({...b,phase:'placement',turn:2,active:'npc',pending:['Resolve a custom delayed effect.']});
    s.game.casino.commands.at(-1).request.board=legacy;s.turns.at(-1).result.casino.board=legacy;assert.ok(runtime.validState(s));
    const prior=JSON.stringify(s.game.casino),history=structuredClone(s.game.casino.commands),{createSession}=require('../scripts/experimental/native_store');
    for(const mode of ['success','failure','cancel']){let saved=structuredClone(s),calls=0;
        const store={load:()=>({ok:true,value:structuredClone(saved)}),save:value=>{if(mode==='failure'&&value.turns.at(-1).status==='complete'&&value.turns.length>s.turns.length)return {ok:false,error:'save'};saved=structuredClone(value);return {ok:true};}};
        const responder={cancel(){},dispose(){},async reply(p){calls++;assert.equal(p.casino.match.board,legacy);const board=JSON.parse(legacy);board.phase='turn';board.turn=3;board.active='companion';return mode==='cancel'?{ok:false,error:'cancelled'}:{ok:true,proposal:{...response(p),terms:[],focus:null,confirmation:null,casino:{kind:'play',quote:p.input,board:JSON.stringify(board),finished:false,winner:null}}};}};
        const session=createSession({store,responder,clock:()=>0,wallClock:()=>s.turns.at(-1).at+1}),result=await session.submit('カードを使って進めて','ja');assert.equal(result.ok,mode==='success');assert.equal(calls,1);
        if(mode==='success'){assert.deepEqual(saved.game.casino.commands.slice(0,-1),history);const after=JSON.parse(c.library(saved.game.casino).match.board);assert.equal(after.phase,'turn');assert.equal(after.turn,3);assert.equal(after.active,'companion');assert.deepEqual(after.pending,JSON.parse(legacy).pending);assert.deepEqual(after.c,b.c);assert.deepEqual(after.n,b.n);}else assert.equal(JSON.stringify(saved.game.casino),prior);
        session.dispose();const reopened=createSession({store,responder});assert.ok(reopened.load().ok);assert.ok(runtime.validState(reopened.load().state));assert.equal(calls,1);reopened.dispose();
    }
});

test('placement guards reject before publication and preserve atomic save, cancellation and reopened history',async()=>{
    const c=runtime.game.casino,initial=casinoPlacementFixture(),v=c.library(initial.game.casino),board=JSON.parse(v.match.board);board.c.field.push([board.c.hand.shift(),3,2,'']);const {createSession}=require('../scripts/experimental/native_store');
    for(const mode of ['success','forbidden','failure','cancel']){let saved=structuredClone(initial),calls=0;const candidate=structuredClone(board);if(mode==='forbidden')candidate.c.field.push([candidate.c.hand.splice(2,1)[0],null,null,'']);
        const responder={cancel(){},dispose(){},async reply(p){calls++;return mode==='cancel'?{ok:false,error:'cancelled'}:{ok:true,proposal:{...response(p),terms:[],focus:null,confirmation:null,casino:{kind:'play',quote:p.input,board:JSON.stringify(candidate),finished:false,winner:null}}};}},store={load:()=>({ok:true,value:structuredClone(saved)}),save:s=>{if(mode==='failure'&&c.library(s.game.casino).match.step>0)return {ok:false,error:'save'};saved=structuredClone(s);return {ok:true};}};
        const session=createSession({store,responder,clock:()=>0,wallClock:()=>initial.turns.at(-1).at+1}),r=await session.submit('Use a card','en');assert.equal(r.ok,mode==='success');if(mode==='forbidden')assert.equal(r.reason,'casino_placement');
        if(mode==='success')assert.equal(c.library(saved.game.casino).match.board,JSON.stringify(board));else assert.deepEqual(saved.game.casino,initial.game.casino);
        assert.deepEqual(saved.game.storage,initial.game.storage);assert.deepEqual(saved.game.casino.album,initial.game.casino.album);session.dispose();const reopened=createSession({store,responder});assert.ok(runtime.validState(reopened.load().state));assert.equal(calls,1);reopened.dispose();
    }
});
function casinoEntryFixture(){let s=casinoInsideFixture();s=casinoOrder(s,'Create rules','rules',{text:'[placement:basic] Initial basic units only. Entry statuses resolve on placement. Alternate normal turns.'});
    const memory=s.game.casino.album[0].id;s=casinoOrder(s,'Create cards','cards',{cards:[['card-1',memory,'Plain','0','[unit:basic] HP3 attack2.'],['card-2',memory,'Barrier','0','[unit:basic] [on-entry] Grant each unit currently on either field a barrier absorbing2 until spent. HP3 attack2.'],['card-3',memory,'Spell','0','[support] Deal2.']]});
    const deck=Array.from({length:20},(_,i)=>'card-'+(i%3+1));s=casinoOrder(s,'Build a deck','deck',{ids:deck});s=casinoOrder(s,'Start the card match','start',{board:casinoBoard(deck,b=>b.phase='placement')});const b=JSON.parse(runtime.game.casino.library(s.game.casino).match.board);for(const side of ['c','n'])b[side].field.push([b[side].hand.shift(),3,2,'old status']);return casinoOrder(s,'Use a card','play',{board:JSON.stringify(b),finished:false,winner:null});}
function casinoEntryBoard(s,note='c2 barrier2 until spent'){const b=JSON.parse(runtime.game.casino.library(s.game.casino).match.board);b.c.hand.splice(b.c.hand.indexOf('c2'),1);b.c.field.push(['c2',3,2,'']);for(const side of ['c','n'])for(const item of b[side].field)item[3]=item[3]?item[3]+'; '+note:note;b.entry=['c2'];b.fx=[['play','c2','c','field',3,2]];b.talk=[[0,'I enter and grant the barriers.','c']];return b;}

test('initial entry statuses preserve basic-only placement and require newly deployed declared sources',()=>{
    assert.deepEqual(runtime.game.casino.cardDisplay(['card-1','memory-1','A','0','[unit:basic] [on-entry] Grant a barrier.']),{kind:'unit',effect:'Grant a barrier.'});
    const c=runtime.game.casino,s=casinoEntryFixture(),p=runtime.begin(s,'Use a card','en').packet,b=casinoEntryBoard(s),result=board=>({...response(p),terms:[],focus:null,confirmation:null,casino:{kind:'play',quote:p.input,board:JSON.stringify(board),finished:false,winner:null}});
    assert.ok(runtime.validResult(result(b),p));const plan=c.tableSequence(c.table(p.casino.match.board,p.casino.cards,p.casino.deck),JSON.stringify(b),p.casino.cards,p.casino.deck);assert.ok(plan);assert.equal(plan.frames.length,1);assert.equal(c.tableSpeech(plan,p.casino.cards,k=>k).length,1,'entry adds no event or voice');
    for(const mutate of [x=>delete x.entry,x=>x.entry=[],x=>x.entry=['c1'],x=>x.entry=['n2'],x=>x.entry=['c2','c2'],x=>x.entry=['c20'],x=>x.c.field[0][1]--,x=>x.c.field[0][2]++,x=>x.c.field[0][3]='erased',x=>x.c.field[0][3]='old status; [attach:c2]',x=>x.c.hand.push(x.c.deck.shift()),x=>x.c.res++,x=>x.pending.push('unrelated pending'),x=>x.c.field.push([x.c.hand.pop(),3,2,'']),x=>{for(const side of ['c','n'])for(const item of x[side].field)item[3]=item[0]==='c2'?'':'old status';}]){const bad=structuredClone(b);mutate(bad);assert.equal(runtime.validResult(result(bad),p),false,mutate.toString());}
    const ability=structuredClone(p);ability.casino.cards[1][4]='[unit:basic] Once per turn grant a barrier.';assert.equal(runtime.validResult(result(b),ability),false,'activated abilities cannot masquerade as entry');
    const pending=structuredClone(b);pending.pending=['c2 expires at the END of companion turn1'];assert.ok(runtime.validResult(result(pending),p));const old=structuredClone(p),prior=JSON.parse(old.casino.match.board);prior.pending=['keep me'];old.casino.match.board=JSON.stringify(prior);assert.equal(runtime.validResult(result(pending),old),false);
    const legacyDefinition=structuredClone(p);legacyDefinition.casino.cards[1][4]='[unit:basic] 場に出た時1回だけ、場の全ユニットにダメージを2無効化する結界をはる。';assert.ok(runtime.validResult(result(b),legacyDefinition));
    const omitted=structuredClone(b);delete omitted.fx;delete omitted.talk;assert.equal(runtime.validResult(result(omitted),p),false,'source deployment chronology is required');const short=structuredClone(b);short.entry=['c2'];short.pending=['c20 unrelated'];assert.equal(runtime.validResult(result(short),p),false,'c2 is not c20');
    const saved=runtime.finish(runtime.begin(s,p.input,'en').state,p.id,s.revision+1,result(b));assert.ok(runtime.validState(saved));const next=runtime.begin(saved,'Use a card','en').packet;assert.equal(JSON.parse(next.casino.match.board).entry,undefined);assert.equal(JSON.parse(c.library(saved.game.casino).match.board).entry[0],'c2');assert.match(next.casino.match.board,/barrier2 until spent/);
});

test('multiple entry sources grant only to units present at each play without adding speech events',()=>{
    const c=runtime.game.casino,s=casinoEntryFixture(),p=runtime.begin(s,'Use a card','en').packet,b=casinoEntryBoard(s,'c2 B2 spent');b.n.hand.splice(b.n.hand.indexOf('n2'),1);b.n.field.push(['n2',3,2,'']);for(const side of ['c','n'])for(const f of b[side].field)f[3]=f[3]?f[3]+'; n2 B2 end c1':'n2 B2 end c1';b.entry.push('n2');b.fx.push(['play','n2','n','field',3,2]);const q={...response(p),terms:[],focus:null,confirmation:null,casino:{kind:'play',quote:p.input,board:JSON.stringify(b),finished:false,winner:null}};assert.ok(runtime.validResult(q,p));const plan=c.tableSequence(c.table(p.casino.match.board,p.casino.cards,p.casino.deck),q.casino.board,p.casino.cards,p.casino.deck);assert.equal(plan.frames.length,2);assert.match(plan.frames[0].after.c.field[0].note,/c2 B2/);assert.doesNotMatch(plan.frames[0].after.c.field[0].note,/n2 B2/);assert.equal(c.tableSpeech(plan,p.casino.cards,k=>k).length,2);assert.match(plan.frames[1].after.n.field.at(-1).note,/n2 B2/);
    const early=structuredClone(b);early.fx[0].push('c2 B2 spent; n2 B2 end c1');assert.equal(c.tableSequence(c.table(p.casino.match.board,p.casino.cards,p.casino.deck),JSON.stringify(early),p.casino.cards,p.casino.deck),null,'initial note cannot borrow a future source');
    b.n.field.at(-1)[3]='c2 B2 spent; n2 B2 end c1';assert.equal(c.tableSequence(c.table(p.casino.match.board,p.casino.cards,p.casino.deck),JSON.stringify(b),p.casino.cards,p.casino.deck),null,'a later unit cannot receive an earlier entry grant');
});

test('old accepted entry omissions remain readable but new omissions are rejected',t=>{
    const c=runtime.game.casino,s=casinoEntryFixture(),b=casinoEntryBoard(s);delete b.entry;for(const side of ['c','n'])for(const f of b[side].field)f[3]=f[0]==='c2'?'':'old status';const legacy=casinoOrder(s,'Use a card','play',{board:JSON.stringify(casinoEntryBoard(s)),finished:false,winner:null});legacy.turns.at(-1).result.casino.board=JSON.stringify(b);legacy.game.casino.commands.at(-1).request.board=JSON.stringify(b);assert.ok(runtime.validState(legacy));const json=JSON.stringify(legacy);assert.ok(runtime.validState(JSON.parse(json)));assert.equal(JSON.stringify(legacy),json);const p=runtime.begin(s,'Use a card','en').packet;assert.equal(runtime.validResult({...response(p),terms:[],focus:null,confirmation:null,casino:{kind:'play',quote:p.input,board:JSON.stringify(b),finished:false,winner:null}},p),false);
});

test('entry barrier status survives seven locales, phase completion, damage depletion and exact turn expiry',()=>{
    const notes={ja:'c2由来の結界 残2 消費まで',en:'c2 barrier remaining2 until spent','zh-CN':'c2结界 剩余2 耗尽时消失',ru:'c2 барьер остаток2 до истощения','es-ES':'c2 barrera restante2 hasta agotarse','pt-BR':'c2 barreira restante2 até esgotar','de':'c2 Barriere Rest2 bis verbraucht'};
    for(const locale of runtime.locales){let s=casinoEntryFixture();s=casinoOrder(s,'Use a card','play',{board:JSON.stringify(casinoEntryBoard(s,notes[locale])),finished:false,winner:null});const before=JSON.parse(runtime.game.casino.library(s.game.casino).match.board);const complete=structuredClone(before);complete.phase='turn';delete complete.entry;delete complete.fx;delete complete.talk;s=casinoOrder(s,'Finish placement','play',{board:JSON.stringify(complete),finished:false,winner:null});const p=runtime.begin(s,'Use a card',locale).packet;assert.ok(runtime.validPacket(p));assert.ok(p.casino.match.board.includes(notes[locale]));assert.deepEqual(JSON.parse(p.casino.match.board).c.field,before.c.field);
        const hit=structuredClone(complete);hit.c.field[0][3]='old status; c2 barrier remaining1 until spent';s=casinoOrder(s,'Use a card','play',{board:JSON.stringify(hit),finished:false,winner:null});assert.equal(JSON.parse(runtime.game.casino.library(s.game.casino).match.board).c.field[0][1],3,'one damage absorbed');hit.c.field[0][3]='old status';hit.c.field[0][1]=2;s=casinoOrder(s,'Use a card','play',{board:JSON.stringify(hit),finished:false,winner:null});assert.ok(runtime.validState(s));assert.equal(JSON.parse(runtime.game.casino.library(s.game.casino).match.board).c.field[0][1],2,'next two damage consume remaining1 and deal excess1');
    }
    let timed=casinoEntryFixture(),b=casinoEntryBoard(timed,'c2 barrier2 expires END companion turn1');timed=casinoOrder(timed,'Use a card','play',{board:JSON.stringify(b),finished:false,winner:null});b.phase='turn';delete b.entry;delete b.fx;delete b.talk;timed=casinoOrder(timed,'Finish placement','play',{board:JSON.stringify(b),finished:false,winner:null});b.turn=3;for(const side of ['c','n'])for(const f of b[side].field)f[3]=f[0]==='c2'?'':'old status';timed=casinoOrder(timed,'End the turn','play',{board:JSON.stringify(b),finished:false,winner:null});assert.ok(runtime.validState(timed));assert.ok(!runtime.game.casino.library(timed.game.casino).match.board.includes('barrier2'));
});

test('entry status save failure and cancellation leave the original board; reopening adds no generation',async()=>{
    const initial=casinoEntryFixture(),c=runtime.game.casino,{createSession}=require('../scripts/experimental/native_store');for(const mode of ['success','failure','cancel']){let saved=structuredClone(initial),calls=0;const store={load:()=>({ok:true,value:structuredClone(saved)}),save:s=>{if(mode==='failure'&&c.library(s.game.casino).match.step>c.library(initial.game.casino).match.step)return {ok:false,error:'save'};saved=structuredClone(s);return {ok:true};}},responder={cancel(){},dispose(){},async reply(p){calls++;return mode==='cancel'?{ok:false,error:'cancelled'}:{ok:true,proposal:{...response(p),terms:[],focus:null,confirmation:null,casino:{kind:'play',quote:p.input,board:JSON.stringify(casinoEntryBoard(initial)),finished:false,winner:null}}};}};let session=createSession({store,responder}),r=await session.submit('Use a card','en');assert.equal(r.ok,mode==='success');session.dispose();session=createSession({store,responder});assert.ok(runtime.validState(session.load().state));assert.equal(calls,1);if(mode==='success')assert.match(c.library(session.load().state.game.casino).match.board,/c2 barrier2 until spent/);else assert.deepEqual(saved.game.casino,initial.game.casino);session.dispose();}
});

test('hiragana match-start requests preserve original quotes, seven-locale starts and atomic save boundaries',async()=>{
    const c=runtime.game.casino,initial=casinoMatchFixture(false),input='このデッキで新しく対戦をはじめて',deck=c.library(initial.game.casino).deck,board=casinoBoard(deck);
    for(const command of [input,'カードの対戦をはじめてください。','対戦をはじめてね！','対戦を始めて','Start the card match','开始对战','Начни матч','Empieza la partida','Comece a partida','Starte das Spiel']){
        const b=runtime.begin(initial,command,'ja'),r={...response(b.packet),terms:[],focus:null,confirmation:null,casino:{kind:'start',quote:command,board}};
        assert.ok(c.directive(command,'start'),command);assert.ok(runtime.validPacket(b.packet));assert.ok(runtime.validResult(r,b.packet));const saved=runtime.finish(b.state,b.packet.id,b.state.revision,r);
        assert.ok(runtime.validState(saved));assert.equal(saved.turns.at(-1).input,command);assert.equal(saved.game.casino.commands.at(-1).request.quote,command);
    }
    for(const command of ['対戦をはじめて？','対戦をはじめないで','対戦をはじめてはいけない','「対戦をはじめて」','対戦をはじめてと言いました','昨日対戦をはじめて楽しかった','うん'])assert.equal(c.directive(command,'start'),false,command);
    const v=runtime.begin(initial,input,'ja').packet.casino,request={kind:'start',quote:input,board};
    for(const delta of [{inside:false},{blocked:true},{moving:true},{active:true},{phase:'building'},{deck:[]},{budget:'full'}])assert.equal(c.validRequest(request,{...v,...delta},input),false);
    const {createSession}=require('../scripts/experimental/native_store');
    for(const mode of ['success','failure','cancel']){let saved=structuredClone(initial),calls=0;const n=saved.turns.length,old=structuredClone(saved.game.casino.commands);
        const store={load:()=>({ok:true,value:structuredClone(saved)}),save:value=>{if(mode==='failure'&&value.turns.length>n&&value.turns.at(-1).status==='complete')return {ok:false,error:'save'};saved=structuredClone(value);return {ok:true};}};
        const responder={dispose(){},cancel(){},async reply(p){calls++;return mode==='cancel'?{ok:false,error:'cancelled'}:{ok:true,proposal:{...response(p),terms:[],focus:null,confirmation:null,casino:request}};}};
        const session=createSession({store,responder,clock:()=>0}),r=await session.submit(input,'ja');assert.equal(r.ok,mode==='success');if(mode!=='success')assert.deepEqual(saved.game.casino.commands,old);session.dispose();
        const reopened=createSession({store,responder});assert.ok(reopened.load().ok);assert.ok(runtime.validState(reopened.load().state));assert.equal(!!c.library(reopened.load().state.game.casino).match,mode==='success');assert.equal(calls,1);reopened.dispose();
    }
});
test('fresh starts omit only finished boards from supply without deleting history or bypassing capacity',()=>{
    const c=runtime.game.casino;let s=casinoInsideFixture();
    s=casinoOrder(s,'Create rules','rules',{text:'Alternate turns. '+ 'r'.repeat(240)});
    const cards=Array.from({length:15},(_,i)=>['card-'+(i+1),s.game.casino.album[0].id,'Unit '+i,'0','[unit] '+ 'x'.repeat(65)]),deck=Array.from({length:60},(_,i)=>cards[i%15][0]);
    s=casinoOrder(s,'Create cards','cards',{cards});s=casinoOrder(s,'Build a deck','deck',{ids:deck});
    const initialBoard=JSON.stringify({turn:1,active:'companion',c:{hand:['c1'],deck:['c2..c60'],field:[],discard:[]},n:{hand:['n1'],deck:['n2..n60'],field:[],discard:[]},pending:[]});
    s=casinoOrder(s,'Start the card match','start',{board:initialBoard});
    const b=JSON.parse(initialBoard);b.pending=['x'.repeat(700)];const board=JSON.stringify(b);assert.ok(board.length<=1000);
    const beforeLarge=s;s=casinoOrder(s,'Use a card','play',{board,finished:false,winner:null});
    const ongoing=runtime.begin(s,'Start the card match','en').packet.casino;assert.equal(ongoing.transport,'battle-v1');assert.equal(ongoing.budget,undefined);assert.deepEqual(ongoing.match,c.battleMatch(c.library(s.game.casino).match));
    for(const finished of [casinoOrder(s,'Stop the card match','stop'),casinoOrder(beforeLarge,'Use a card','play',{board,finished:true,winner:'npc'})]){
        const original=JSON.stringify(finished),history=structuredClone(finished.game.casino.commands);
        const layout=runtime.begin(finished,'Show the card match','en').packet;assert.ok(runtime.validPacket(layout));assert.equal(layout.casino.transport,'battle-v1');assert.equal(layout.casino.budget,undefined);assert.deepEqual(layout.casino.match,c.battleMatch(c.library(finished.game.casino).match));assert.deepEqual(layout.casino.cards,cards);assert.deepEqual(layout.casino.deck,deck);assert.deepEqual(JSON.parse(layout.casino.match.board).pending,b.pending);
        for(const [i,input] of ['新しく対戦をはじめて','Start the card match','开始对战','Начни матч','Empieza la partida','Comece a partida','Starte das Spiel'].entries()){
            const p=runtime.begin(finished,input,runtime.locales[i]).packet;
            assert.ok(runtime.validPacket(p));assert.equal(p.casino.budget,undefined);assert.equal(p.casino.match,null);assert.equal(p.casino.active,false);assert.deepEqual(p.casino.cards,cards);assert.deepEqual(p.casino.deck,deck);
            const fresh=casinoOrder(finished,input,'start',{board:initialBoard});assert.ok(runtime.validState(JSON.parse(JSON.stringify(fresh))));assert.deepEqual(fresh.game.casino.commands.slice(0,-1),history);assert.equal(c.library(fresh.game.casino).match.step,0);
        }
        assert.equal(JSON.stringify(finished),original);
        const oversized=structuredClone(finished);oversized.game.casino.commands.find(e=>e.request.kind==='cards').request.cards.forEach(a=>a[4]='x'.repeat(160));
        assert.equal(runtime.begin(oversized,'Start the card match','en').packet.casino.budget,'full');
    }
});

test('rule provenance isolates old cards, retains each deck and supplies only distinct selected definitions for sixty-slot battles',()=>{
    const c=runtime.game.casino;let s=casinoInsideFixture();const memory=s.game.casino.album[0].id;
    s=casinoOrder(s,'Create cards','cards',{cards:[['card-1',memory,'Before rules','0','Unknown ownership.']]});
    s=casinoOrder(s,'Create rules','rules',{text:'Custom rules.'});const first=s.game.casino.commands.at(-1).turn;
    const old=Array.from({length:20},(_,i)=>['card-'+(i+2),memory,'Old '+i,'0','x'.repeat(100)]);
    s=casinoOrder(s,'Create cards','cards',{cards:old});s=casinoOrder(s,'Build a deck','deck',{ids:old.map(a=>a[0])});
    s=casinoOrder(s,'Create rules','rules',{text:'Custom rules.'});const second=s.game.casino.commands.at(-1).turn;
    assert.notEqual(first,second);assert.deepEqual(runtime.begin(s,'Start the card match','en').packet.casino.deck,[]);
    const fresh=Array.from({length:15},(_,i)=>['card-'+(i+22),memory,'New '+i,'0','[unit] HP3. '+ 'x'.repeat(30)]);
    s=casinoOrder(s,'Create cards','cards',{cards:fresh});const ids=Array.from({length:60},(_,i)=>fresh[i%15][0]);
    s=casinoOrder(s,'Build a deck','deck',{ids});const original=JSON.stringify(s),scope=c.ruleLibrary(s.game.casino);
    assert.deepEqual(scope.groups.map(g=>g.cards.length),[20,15]);assert.equal(scope.unknown[0][0],'card-1');assert.equal(scope.groups[0].deck.length,20);assert.deepEqual(scope.deck,ids);
    for(const locale of runtime.locales){const p=runtime.begin(s,'Start the card match',locale).packet;
        assert.ok(runtime.validPacket(p));assert.equal(p.casino.budget,undefined);assert.equal(p.casino.cards.length,15);assert.equal(p.casino.deck.length,60);assert.equal(p.casino.rule,second);assert.ok(JSON.stringify(p.casino).length<=3800);
        assert.equal(c.validRequest({kind:'deck',quote:'Build a deck',ids:Array(20).fill('card-2')},p.casino,'Build a deck'),false);}
    assert.equal(JSON.stringify(s),original);
    const board=JSON.stringify({turn:1,active:'companion',c:{hand:['c1'],deck:['c2..c60'],field:[],discard:[]},n:{hand:['n1'],deck:['n2..n60'],field:[],discard:[]},pending:[]});
    s=casinoOrder(s,'Start the card match','start',{board});assert.ok(c.table(board,fresh,ids));
    const p=runtime.begin(s,'Use a card','en').packet;assert.deepEqual(p.casino.cards,fresh);assert.equal(p.casino.deck.length,60);
    s=casinoOrder(s,'Use a card','play',{board:board.replace('"turn":1','"turn":2'),finished:false,winner:null});
    const restored=JSON.parse(JSON.stringify(s));assert.ok(runtime.validState(restored));assert.deepEqual(c.ruleLibrary(restored.game.casino).deck,ids);
    const forged=structuredClone(s);forged.game.casino.commands.find(e=>e.request.kind==='cards'&&e.rule===second).rule=first;assert.equal(runtime.validState(forged),false);
});
test('legacy ownership is projected from recorded rule creation without mutating history or trusting orphan cards',()=>{
    const c=runtime.game.casino,s=casinoMatchFixture(false);
    for(const e of s.game.casino.commands)delete e.rule;
    for(const t of s.turns)if(t.casino){delete t.casino.rule;delete t.casino.transport;}
    assert.ok(runtime.validState(s));const before=JSON.stringify(s),scope=c.ruleLibrary(s.game.casino);
    assert.equal(scope.cards.length,1);assert.equal(scope.deck.length,20);assert.equal(JSON.stringify(s),before);
    const b=runtime.begin(s,'Start the card match','en');assert.equal(b.packet.casino.cards.length,1);assert.equal(b.packet.casino.deck.length,20);assert.ok(runtime.validPacket(b.packet));
});
test('rule-owned cards and decks remain atomic across completion-save failure and cancellation',async()=>{
    const {createSession}=require('../scripts/experimental/native_store'),c=runtime.game.casino;
    for(const kind of ['rules','cards','deck'])for(const mode of ['success','failure','cancel']){
        let saved=casinoMatchFixture(false),calls=0;const before=c.ruleLibrary(saved.game.casino),commands=structuredClone(saved.game.casino.commands),turnCount=saved.turns.length;
        const store={load:()=>({ok:true,value:structuredClone(saved)}),save:value=>{if(mode==='failure'&&value.turns.length>turnCount&&value.turns.at(-1).status==='complete')return {ok:false,error:'save'};saved=structuredClone(value);return {ok:true};}};
        const responder={cancel(){},dispose(){},async reply(p){calls++;return mode==='cancel'?{ok:false,error:'cancelled'}:{ok:true,proposal:{...response(p),terms:[],focus:null,confirmation:null,casino:{kind,quote:p.input,...(kind==='rules'?{text:'New custom rules.'}:kind==='cards'?{cards:[['card-2',p.casino.album[0][0],'B','0','[support] Custom effect.']]}:{ids:Array(60).fill('card-1')})}}};}};
        const session=createSession({store,responder,clock:()=>0}),r=await session.submit({rules:'Create rules',cards:'Create cards',deck:'Build a deck'}[kind],'en');assert.equal(r.ok,mode==='success');
        if(mode==='success'){assert.equal(saved.game.casino.commands.length,commands.length+1);assert.equal(saved.game.casino.commands.at(-1).rule,kind==='rules'?saved.turns.at(-1).id:before.current);}
        else{assert.deepEqual(saved.game.casino.commands,commands);assert.deepEqual(c.ruleLibrary(saved.game.casino),before);}
        session.dispose();const reopened=createSession({store,responder});assert.ok(reopened.load().ok);assert.ok(runtime.validState(reopened.load().state));assert.equal(calls,1);reopened.dispose();
    }
});
test('rule-authoring wishes add seven-locale forms while preserving existing imperative and rejection boundaries',()=>{
    const c=runtime.game.casino,requests=['新しく対戦ルールを作りたい','オリジナルルールを作りたい','新しいカードゲームのルールを作成したいです。','I want to create custom rules','I would like to create new rules','我想制定新规则','Я хочу создать новые правила','Quiero crear nuevas reglas','Quero criar novas regras','Ich möchte neue Regeln erstellen'];
    for(const input of requests){assert.equal(c.directive(input,'rules'),true,input);assert.equal(c.directive(input+'\n先攻の最初のターンはドローしない。','rules'),true,input);for(const kind of ['build','enter','start'])assert.equal(c.directive(input,kind),false,input+'/'+kind);}
    assert.equal(c.directive('I want to create rules for the next game','rules'),true); // An existing longer imperative must remain readable in saved history.
    for(const input of ['新しく対戦ルールを作りたい？','ルールを作りたいですか','ルールを作りたくない','ルールを作成したくない','「ルールを作りたい」と言って','昨日ルールを作りたいと思った','友達がルールを作りたい','はい','Can I create rules?','Do not create rules','I would not like to create new rules','Я не хочу создать новые правила','不要制定规则','Quiero crear nuevas reglas?','"Quiero crear nuevas reglas"','Não quero criar novas regras','Ich möchte neue Regeln nicht erstellen'])assert.equal(c.directive(input,'rules'),false,input);
});
test('rule-authoring wishes after a finished match preserve old boards, cards and atomic save/cancel boundaries',async()=>{
    const c=runtime.game.casino,started=casinoMatchFixture(),deck=c.library(started.game.casino).deck,input='新しく対戦ルールを作りたい\n先攻の最初のターンはドローしない。勝利点3で勝利。',quote=input.split('\n')[0],text='Draw one at turn start except the first player on turn one. First to three points wins.';
    const request={kind:'rules',quote,text},active=runtime.begin(started,input,'ja');assert.equal(c.validRequest(request,active.packet.casino,input),false);
    const finished=casinoOrder(started,'Use a card and continue the match','play',{board:casinoBoard(deck,b=>{b.turn=2;b.n.vp=10;}),finished:true,winner:'npc'}),prior=structuredClone(finished.game.casino),old=c.library(prior),at=finished.turns.at(-1).at+1;
    const {createSession}=require('../scripts/experimental/native_store');
    for(const mode of ['success','failure','cancel']){
        let saved=structuredClone(finished),calls=0;const store={load:()=>({ok:true,value:structuredClone(saved)}),save:s=>{if(mode==='failure'&&s.game.casino.commands.length>prior.commands.length)return {ok:false,error:'save'};saved=structuredClone(s);return {ok:true};}},responder={cancel(){},dispose(){},async reply(p){calls++;return mode==='cancel'?{ok:false,error:'cancelled'}:{ok:true,proposal:{...response(p),terms:[],focus:null,confirmation:null,casino:request}};}};
        const session=createSession({store,responder,clock:()=>0,wallClock:()=>at}),result=await session.submit(input,'ja');assert.equal(result.ok,mode==='success');const next=c.library(saved.game.casino);assert.equal(calls,1);assert.deepEqual(next.cards,old.cards);assert.deepEqual(next.deck,old.deck);assert.deepEqual(saved.game.casino.album,prior.album);assert.deepEqual(saved.game.storage,finished.game.storage);assert.deepEqual(saved.game.casino.commands.slice(0,prior.commands.length),prior.commands);
        if(mode==='success'){assert.equal(next.rules,text);assert.equal(next.match,null);assert.equal(saved.turns.at(-1).input,input);assert.equal(saved.turns.at(-1).result.casino.quote,quote);assert.ok(saved.game.casino.commands.some(e=>e.request.board===old.match.board));}
        else{assert.equal(next.rules,old.rules);assert.deepEqual(next.match,old.match);assert.deepEqual(saved.game.casino.commands,prior.commands);}
        session.dispose();const reopened=createSession({store,responder,clock:()=>0,wallClock:()=>at});assert.ok(reopened.load().ok);assert.ok(runtime.validState(reopened.load().state));assert.deepEqual(c.library(reopened.load().state.game.casino),next);assert.equal(calls,1);reopened.dispose();
    }
});
function casinoLegacyMatch(){const s=casinoMatchFixture(false),b=runtime.begin(s,'Start the card match','en'),r={...response(b.packet),terms:[],focus:null,confirmation:null,casino:{kind:'start',quote:b.packet.input,board:'Turn 1 companion. Each side hp10, vp0, res1. Companion hand c1..c4; deck c5..c20; NPC hand n1..n4, deck n5..n20. No field, discard or pending effects. IDs refer to the selected deck slots.'}};
    // This fixture represents a historical pre-battle-v1 prose record, not a new response.
    delete b.packet.casino.transport;delete b.state.turns.at(-1).casino.transport;
    assert.equal(runtime.validResult(r,b.packet),false);assert.ok(runtime.validResult(r,b.packet,true));const next=structuredClone(b.state),t=next.turns.at(-1);next.revision++;t.status='complete';t.result=r;t.actionCheck={accepted:true};assert.ok(runtime.game.casino.apply(next.game,r.casino,t.id,t.at,t.input,next.character.name,t.casino,runtime.game.walk));assert.ok(runtime.validState(next));return next;}

test('field stacks preserve every instance and group only explicit same-field attachment links',()=>{
    const c=runtime.game.casino,item=(id,note='')=>({id,definition:'card-1',hp:null,atk:null,note,token:false});
    const field=[item('c3','c29の上'),item('c29','炎マナ1'),item('c47'),item('c4','[attach:c29] equipment'),item('ct1','[attach:c4] counter')],before=structuredClone(field),groups=c.tableStacks(field);
    assert.deepEqual(groups.map(g=>[g.item.id,g.attachments.map(a=>[a.item.id,a.parent])]),[['c29',[['c3','c29'],['c4','c29'],['ct1','c4']]],['c47',[]]]);assert.deepEqual(field,before);
    for(const note of ['c29に攻撃','c29の上ではない','[attach:c99]','[attach:c3]','[attach:c29][attach:c47]','perhaps [attach:c29]','attached to c29?'])assert.equal(c.tableStacks([item('c3',note),item('c29')]).length,2,note);
    assert.equal(c.tableStacks([item('c3','Ｃ２９の上'),item('c29')]).length,1);
    const cyclic=[item('c1','[attach:c2]'),item('c2','[attach:c1]'),item('c3','[attach:c1]')];assert.equal(c.tableStacks(cyclic).length,3);
    const controlled=[item('n1','[attach:ct1]'),item('ct1')];assert.equal(c.tableStacks(controlled)[0].attachments[0].item.id,'n1');
    assert.match(c.prompt,/ATTACHMENTS:/);assert.match(c.prompt,/same field/);
});

test('corrected casino board and attachment notes save atomically without replay after save failure or cancellation',async()=>{
    const c=runtime.game.casino,initial=casinoMatchFixture(),l=c.library(initial.game.casino),board=casinoBoard(l.deck,b=>{b.turn=2;b.c.field=[[b.c.hand.shift(),3,2],[b.c.hand.shift(),null,null,'[attach:c1]']];b.fx=[['play','c1','c','field',3,2],['play','c2','c','field',null,null,'[attach:c1]']];}),at=initial.turns.at(-1).at+1;
    const {createSession}=require('../scripts/experimental/native_store');
    for(const mode of ['success','failure','cancel']){let saved=structuredClone(initial),calls=0;const store={load:()=>({ok:true,value:structuredClone(saved)}),save:s=>{if(mode==='failure'&&c.library(s.game.casino).match.step>0)return {ok:false,error:'save'};saved=structuredClone(s);return {ok:true};}},responder={cancel(){},dispose(){},async reply(p){calls++;return mode==='cancel'?{ok:false,error:'cancelled'}:{ok:true,proposal:{...response(p),terms:[],focus:null,confirmation:null,casino:{kind:'play',quote:p.input,board:board+'}',finished:false,winner:null}}};}};
        const session=createSession({store,responder,clock:()=>0,wallClock:()=>at}),result=await session.submit('Use a card','en');assert.equal(result.ok,mode==='success');assert.deepEqual(saved.game.storage,initial.game.storage);assert.deepEqual(saved.game.casino.album,initial.game.casino.album);assert.deepEqual(c.library(saved.game.casino).cards,l.cards);assert.deepEqual(c.library(saved.game.casino).deck,l.deck);
        if(mode==='success'){const match=c.library(saved.game.casino).match;assert.equal(match.board,board);assert.equal(c.tableStacks(c.table(match.board,l.cards,l.deck).c.field)[0].attachments[0].item.id,'c2');}else assert.deepEqual(saved.game.casino,initial.game.casino);
        session.dispose();const reopened=createSession({store,responder,clock:()=>0,wallClock:()=>at});assert.ok(runtime.validState(reopened.load().state));assert.deepEqual(reopened.load().state.game.casino,saved.game.casino);assert.equal(calls,1);reopened.dispose();}
});

test('deployment notes stack mana on its play frame, retain both sides through later actions and never borrow final links',()=>{
    const c=runtime.game.casino,s=casinoMatchFixture(),l=c.library(s.game.casino),before=c.table(l.match.board,l.cards,l.deck),original=structuredClone(before);
    const raw=JSON.parse(casinoBoard(l.deck,b=>{b.c.field=[[b.c.hand.shift(),3,2],[b.c.hand.shift(),2,null,'[attach:c1]']];b.n.field=[[b.n.hand.shift(),4,1],[b.n.hand.shift(),2,null,'[attach:n1]']];
        b.fx=[['play','c1','c','field',3,2],['play','c2','c','field',2,null,'[attach:c1]'],['play','n1','n','field',4,1],['play','n2','n','field',2,null,'[attach:n1]']];}));
    const plan=c.tableSequence(before,JSON.stringify(raw),l.cards,l.deck);assert.ok(plan);assert.deepEqual(before,original);
    assert.equal(plan.frames[1].before.c.field.length,1);assert.equal(c.tableStacks(plan.frames[1].after.c.field)[0].attachments[0].item.id,'c2');
    assert.equal(c.tableStacks(plan.frames[2].before.c.field)[0].attachments[0].parent,'c1');assert.equal(c.tableStacks(plan.frames[3].after.n.field)[0].attachments[0].item.id,'n2');
    assert.equal(c.tableSpeech(plan,l.cards,k=>k).length,4);assert.ok(runtime.validState(casinoOrder(s,'Use a card','play',{board:JSON.stringify(raw),finished:false,winner:null})));
    const legacy=structuredClone(raw);legacy.fx[1].pop();legacy.fx[3].pop();const old=c.tableSequence(before,JSON.stringify(legacy),l.cards,l.deck);assert.ok(old);assert.equal(c.tableStacks(old.frames[1].after.c.field).length,2);assert.equal(c.tableStacks(old.final.c.field).length,1);
    for(const note of [null,{},1,'\u0000','x'.repeat(1001),'[attach:c3]']){const bad=structuredClone(raw);bad.fx[1][6]=note;assert.equal(c.tableSequence(before,JSON.stringify(bad),l.cards,l.deck),null);}
    for(const note of ['[attach:c3]','[attach:n1]','[attach:c2]','[attach:c1][attach:c3]']){const bad=structuredClone(raw);bad.fx[1][6]=bad.c.field[1][3]=note;assert.equal(c.tableSequence(before,JSON.stringify(bad),l.cards,l.deck),null,'cannot attach to a future, other-field, self or ambiguous host');}
    const outside=structuredClone(raw);outside.fx[1][3]='discard';assert.equal(c.tableSequence(before,JSON.stringify(outside),l.cards,l.deck),null);
    assert.match(c.prompt,/DEPLOYMENT NOTES:/);
});

test('visual table projects all saved slots, public stats and arbitrary counters without inventing or mutating cards',()=>{
    const c=runtime.game.casino,cards=[['card-1','memory-1','A','1','Free effect.'],['card-2','memory-1','B','x','Another free effect.']],deck=Array.from({length:20},(_,i)=>'card-'+(i%2+1));
    const board=casinoBoard(deck,b=>{b.c.field.push([b.c.hand.shift(),3,2,'moon2 until next turn']);b.n.field.push(b.c.hand.shift());b.c.field.push(['ct1',1,0,'Moon token']);b.c.extra={moon:2,phase:'new mechanic'};b.pending=['Resolve the custom moon trigger.'];}),snapshot=JSON.parse(board),p=c.table(board,cards,deck);assert.ok(p);assert.equal(p.c.field[0].definition,'card-1');assert.equal(p.n.field[0].id,'c2');assert.equal(p.c.field[1].token,true);assert.deepEqual(p.c.extra,snapshot.c.extra);assert.equal(JSON.stringify(snapshot),board);
    const long=casinoBoard(deck,b=>{for(const side of ['c','n'])for(const zone of ['hand','deck'])b[side][zone]=b[side][zone].map(id=>id+':'+deck[Number(id.slice(1))-1]);});assert.ok(c.table(long,cards,deck));
    const custom=casinoBoard(deck,b=>{b.c.extra=Object.fromEntries(Array.from({length:14},(_,i)=>['m'+i,i]));b.pending=['x'.repeat(250)];});assert.ok(custom.length<1000);assert.ok(c.table(custom,cards,deck));assert.ok(c.table(casinoBoard(deck,b=>b.c.field.push([b.c.hand.shift(),1,1,'x'.repeat(300)])),cards,deck));
    for(const change of [b=>b.c.hand.push('c1'),b=>b.c.hand.shift(),b=>b.c.hand[0]='c1:card-2',b=>b.c.hand[0]='c999',b=>b.c.field.push(['ct1','bad',1]),b=>b.c.extra=null,b=>b.active='unknown',b=>delete b.n,b=>b.pending=[{}]])assert.equal(c.table(casinoBoard(deck,change),cards,deck),null);
    for(const bad of ['old prose','null','{}','[]',JSON.stringify({turn:1})])assert.equal(c.table(bad,cards,deck),null);
    const before=c.table(casinoBoard(deck,b=>{b.c.field.push([b.c.hand.shift(),3,2]);b.c.field.push([b.c.hand.shift(),1,1]);}),cards,deck),after=c.table(casinoBoard(deck,b=>{b.turn=2;b.c.field.push([b.c.hand.shift(),1,2]);b.c.discard.push(b.c.hand.shift());b.c.field.push([b.c.hand.shift(),2,1]);b.c.hand.push(b.c.deck.shift());b.n.hp=8;b.c.vp=2;b.c.res=0;}),cards,deck),events=c.tableChanges(before,after);
    assert.ok(events.some(e=>e.kind==='score'&&e.amount===2));assert.ok(events.some(e=>e.kind==='resource'&&e.amount===-1));
    assert.ok(events.some(e=>e.kind==='hp'&&e.target==='c1'&&e.amount===-2));assert.ok(events.some(e=>e.kind==='hp'&&e.target==='n'&&e.amount===-2));assert.ok(events.some(e=>e.kind==='draw'&&e.target==='c5'));assert.ok(events.some(e=>e.kind==='summon'&&e.target==='c3'));assert.ok(events.some(e=>e.kind==='destroy'&&e.target==='c2'));assert.deepEqual(c.tableChanges(after,after),[]);
});

function casinoSequenceBoard(deck){return casinoBoard(deck,b=>{b.turn=3;b.c.discard=['c1'];b.c.hand.shift();b.c.hand.push(b.c.deck.shift());b.n.field=[[b.n.hand.shift(),2,1]];b.n.discard=[b.n.hand.shift()];b.c.res=2;b.n.vp=1;b.fx=[['play','c1','c','field',1,null],['draw','c5','c'],['play','n1','n','field',2,1],['play','n2','n','discard',null,null],['hit','n2','c1',-1],['move','c1','c','discard'],['stat','n','vp',1],['stat','c','res',1]];b.say='I play my greeting card and target your balloon.';});}
test('chronological presentation retains a played-then-destroyed card, individual draw, explicit source/target and only the saved final position',()=>{
    const s=casinoMatchFixture(),c=runtime.game.casino,l=c.library(s.game.casino),before=c.table(l.match.board,l.cards,l.deck),board=casinoSequenceBoard(l.deck),original=structuredClone(before),plan=c.tableSequence(before,board,l.cards,l.deck);
    assert.ok(board.length<=1000);assert.ok(plan);assert.deepEqual(before,original);assert.deepEqual(plan.frames.map(f=>f.event.kind),['play','draw','play','play','hp','destroy','score','resource']);assert.equal(plan.frames[0].after.c.field[0].id,'c1');assert.equal(plan.frames[4].before.c.field[0].hp,1);assert.equal(plan.frames[4].after.c.field[0].hp,0);assert.equal(plan.frames[4].event.source,'n2');assert.equal(plan.frames[4].event.target,'c1');assert.equal(plan.final.c.field.length,0);assert.equal(plan.final.c.discard[0].id,'c1');assert.equal(plan.say,JSON.parse(board).say);
    const next=casinoOrder(s,'Use a card','play',{board,finished:false,winner:null});assert.ok(runtime.validState(JSON.parse(JSON.stringify(next))));assert.equal(c.library(next.game.casino).match.board,board);assert.match(runtime.prompt(runtime.begin(s,'Use a card','en').packet),/One TTS per committed event/);
    for(const change of [b=>b.fx[4][1]='n3',b=>b.fx[4][2]='c999',b=>b.fx[4][2]='n1',b=>b.fx.splice(5,1),b=>b.fx[1][1]='c1',b=>b.fx[0][4]='1',b=>b.fx[0].push({invalid:'note'}),b=>b.fx.reverse(),b=>b.say='\u0000',b=>b.fx='script']){const b=JSON.parse(board);change(b);const raw=JSON.stringify(b);assert.equal(!!c.tableSequence(before,raw,l.cards,l.deck),false);const p=runtime.begin(s,'Use a card','en').packet;assert.equal(runtime.validResult({...response(p),terms:[],casino:{kind:'play',quote:p.input,board:raw,finished:false,winner:null}},p),false);}
    assert.deepEqual(c.tableSequence(before,l.match.board,l.cards,l.deck).frames,[],'old boards do not acquire invented chronology');
});

test('dealer uses one saved utterance and fixed female cast voice, ignores old overrides and rejects injected or stale speech',async t=>{
    const fs=require('node:fs'),path=require('node:path'),directory=fs.mkdtempSync(path.resolve(__dirname,'../docs/.local-history/verification-runs/casino-voice-')),voice=require('../scripts/experimental/native_voice'),rules=require('../experimental_word_llm_native_voice');
    const initial=casinoMatchFixture(),deck=runtime.game.casino.library(initial.game.casino).deck;let state=casinoOrder(initial,'Use a card','play',{board:casinoSequenceBoard(deck),finished:false,winner:null});
    const calls=[],wav=Buffer.alloc(4844);wav.write('RIFF');wav.writeUInt32LE(4836,4);wav.write('WAVEfmt ',8);wav.writeUInt32LE(16,16);wav.writeUInt16LE(1,20);wav.writeUInt16LE(1,22);wav.writeUInt32LE(24000,24);wav.writeUInt32LE(48000,28);wav.writeUInt16LE(2,32);wav.writeUInt16LE(16,34);wav.write('data',36);wav.writeUInt32LE(4800,40);
    const make=()=>voice.createVoice({directory,session:{load:()=>({ok:true,state})},key:()=> 'fixture',fetcher:async(_u,o)=>{calls.push(JSON.parse(o.body));return new Response(JSON.stringify({outputs:[{type:'audio',data:wav.toString('base64')}]}));}});let service=make();t.after(()=>service.dispose());
    const request={kind:'casino',turnId:state.turns.at(-1).id};assert.equal((await service.generate({...request,text:'Injected'})).ok,false);assert.equal(calls.length,0);
    assert.ok((await service.generate(request)).ok);assert.equal(calls.length,1);assert.equal(calls[0].generation_config.speech_config[0].voice,rules.defaults.dealer);assert.equal(calls[0].input[0].content[0].text,JSON.parse(state.turns.at(-1).result.casino.board).say);assert.ok((await service.generate(request)).ok);assert.equal(calls.length,1);
    assert.equal(rules.defaults.dealer,'Kore');assert.match(runtime.game.casino.prompt,/adult woman/);assert.ok(service.save({version:1,enabled:true,voices:{dealer:'Orus',balloon:'Puck'}}).ok);service.dispose();service=make();assert.equal(service.load().value.voices.dealer,'Orus');assert.equal(service.load().value.voices.balloon,'Puck');assert.ok((await service.generate(request)).ok);assert.equal(calls.at(-1).generation_config.speech_config[0].voice,'Kore');
    state.turns.at(-1).status='failed';assert.equal((await service.generate(request)).ok,false);state.turns.at(-1).status='complete';state.turns.at(-1).actionCheck.accepted=false;assert.equal((await service.generate(request)).ok,false);state=initial;assert.equal((await service.generate(request)).ok,false);assert.equal(calls.length,2);
});

test('playing a card accepts an empty optional unit status without changing the original board string',()=>{
    const s=casinoMatchFixture(),c=runtime.game.casino,deck=c.library(s.game.casino).deck,board=casinoBoard(deck,b=>{b.turn=3;for(const side of ['c','n']){b[side].field.push([b[side].hand.shift(),1,null,'']);b[side].hand.push(b[side].deck.shift());}});
    for(const input of ['小さな風船を場に出して','ふわふわ気球を場にだして','このカードを使って：c1 (card-1)']){const next=casinoOrder(s,input,'play',{board,finished:false,winner:null}),l=c.library(next.game.casino);assert.equal(l.match.board,board);assert.equal(l.match.step,1);assert.equal(c.table(l.match.board,l.cards,l.deck).c.field[0].note,'');assert.ok(runtime.validState(JSON.parse(JSON.stringify(next))));}
    const cards=c.library(s.game.casino).cards;for(const note of [null,0,{},'\u0000','x'.repeat(1001)])assert.equal(c.table(casinoBoard(deck,b=>b.c.field.push([b.c.hand.shift(),1,null,note])),cards,deck),null);
});

test('per-action dialogue is indexed to the saved trace, preserves dialect, hides NPC draws and never expands budgets',()=>{
    const c=runtime.game.casino,s=casinoMatchFixture(),l=c.library(s.game.casino),b=JSON.parse(casinoSequenceBoard(l.deck));b.talk=[[0,'Aを場にだすで〜！'],[2,'私もAを出すわね。']];const board=JSON.stringify(b),before=c.table(l.match.board,l.cards,l.deck),plan=c.tableSequence(before,board,l.cards,l.deck);assert.ok(plan);assert.ok(board.length<=1000);
    const saved=casinoOrder(s,'ふわふわ気球を場にだして','play',{board,finished:false,winner:null});assert.equal(c.library(saved.game.casino).match.board,board);assert.ok(runtime.validState(JSON.parse(JSON.stringify(saved))));
    for(const locale of runtime.locales){const catalog=require('../locales/'+locale+'.json'),t=(key,...args)=>(catalog[key]||key).replace(/\{\{(\d+)\}\}/g,(_,n)=>String(args[Number(n)]??'')),lines=c.tableSpeech(plan,l.cards,t);assert.deepEqual(lines.map(x=>x.side),['c','c','n','n','n','c','n','c']);assert.equal(lines[0].text,b.talk[0][1]);assert.equal(lines[2].text,b.talk[1][1]);assert.ok(lines.every(x=>x.text&&!x.text.includes('{{')));const drawn=structuredClone(plan);drawn.frames[1].event.hidden=true;drawn.frames[1].event.side='n';drawn.frames[1].speech='A hidden card name must never be spoken';assert.equal(c.tableSpeech(drawn,l.cards,t)[1].text,t('カードを1枚引くよ。'));drawn.frames[1].event={kind:'move',target:'n3',side:'n',zone:'deck'};drawn.frames[1].speech=null;assert.equal(c.tableSpeech(drawn,l.cards,t)[1].text,t("{{0}}を移動するよ。",t("カード")));}
    for(const talk of [[[0,'a'],[0,'b']],[[-1,'a']],[[8,'a']],[[0,'x'.repeat(161)]],[[0,'\u0000']],[[0,'a','dealer']],[[0,'a',null]],[[0,'a','n','extra']],null]){assert.equal(c.table(JSON.stringify({...b,talk}),l.cards,l.deck),null);}
    const noTrace={...b};delete noTrace.fx;assert.equal(c.table(JSON.stringify(noTrace),l.cards,l.deck),null);
    for(const input of ['ふわふわ気球を場にださないで','「ふわふわ気球を場にだして」と言った','ふわふわ気球を場にだして？'])assert.equal(c.directive(input,'play'),false);
});

test('action speech uses the companion cast or fixed dealer, validates the saved event and never retries consumed actions',async t=>{
    const fs=require('fs'),path=require('path'),directory=fs.mkdtempSync(path.resolve(__dirname,'../docs/.local-history/verification-runs/casino-action-voice-')),rules=require('../experimental_word_llm_native_voice'),voice=require('../scripts/experimental/native_voice'),c=runtime.game.casino,initial=casinoMatchFixture(),b=JSON.parse(casinoSequenceBoard(c.library(initial.game.casino).deck));b.talk=[[0,'My A goes onto the field.'],[2,'I shall play A.']];let state=casinoOrder(initial,'Use a card','play',{board:JSON.stringify(b),finished:false,winner:null});
    const wav=Buffer.alloc(4844);wav.write('RIFF');wav.writeUInt32LE(4836,4);wav.write('WAVEfmt ',8);wav.writeUInt32LE(16,16);wav.writeUInt16LE(1,20);wav.writeUInt16LE(1,22);wav.writeUInt32LE(24000,24);wav.writeUInt32LE(48000,28);wav.writeUInt16LE(2,32);wav.writeUInt16LE(16,34);wav.write('data',36);wav.writeUInt32LE(4800,40);const calls=[];
    let fail=false,cancelNext=false;const service=voice.createVoice({directory,session:{load:()=>({ok:true,state})},key:()=> 'fixture',fetcher:async(_u,o)=>{calls.push(JSON.parse(o.body));if(cancelNext)return new Promise((_resolve,reject)=>o.signal.addEventListener('abort',()=>reject(new Error('cancelled')),{once:true}));return fail?new Response('{}',{status:500}):new Response(JSON.stringify({outputs:[{type:'audio',data:wav.toString('base64')}]}));}});t.after(()=>service.dispose());assert.ok(service.save({version:1,enabled:true,voices:{[state.game.origin.appearance]:'Puck',dealer:'Orus'}}).ok);const request={kind:'casino',turnId:state.turns.at(-1).id,index:0};
    assert.equal((await service.generate({...request,text:'injected'})).ok,false);assert.equal((await service.generate({...request,index:999})).ok,false);assert.equal(calls.length,0);
    assert.ok((await service.generate(request)).ok);assert.equal(calls[0].generation_config.speech_config[0].voice,'Puck');assert.equal(calls[0].input[0].content[0].text,b.talk[0][1]);assert.ok((await service.generate(request)).ok);assert.equal(calls.length,1);
    assert.ok((await service.generate({...request,index:2})).ok);assert.equal(calls[1].generation_config.speech_config[0].voice,rules.defaults.dealer);assert.equal(calls[1].input[0].content[0].text,b.talk[1][1]);assert.equal((await service.generate(request)).ok,false);assert.equal(calls.length,2);
    fail=true;assert.equal((await service.generate({...request,index:1})).ok,false);assert.equal(calls.length,3);assert.equal((await service.generate({...request,index:1})).ok,false);assert.equal(calls.length,3);
    fail=false;cancelNext=true;const cancelled=service.generate({...request,index:4});service.cancel();assert.equal((await cancelled).ok,false);assert.equal(calls.length,3,'cancelling during pacing sends no request');assert.equal((await service.generate({...request,index:4})).ok,false);assert.equal(calls.length,3);
    state.turns.at(-1).status='failed';assert.equal((await service.generate({...request,index:3})).ok,false);state.turns.at(-1).status='complete';state.game.casino.commands.at(-1).request.board='forged';assert.equal((await service.generate({...request,index:3})).ok,false);assert.equal(calls.length,3);
});

test('legacy prose matches remain loadable and an explicit layout preserves the turn and all original evidence',()=>{
    const c=runtime.game.casino,old=casinoLegacyMatch(),original=structuredClone(old.game.casino),deck=c.library(original).deck,board=casinoBoard(deck),next=casinoOrder(old,'カードの盤面を見せて','layout',{board});assert.ok(runtime.validState(JSON.parse(JSON.stringify(next))));assert.equal(c.library(next.game.casino).match.source,c.library(original).match.source);assert.equal(c.library(next.game.casino).match.step,0);assert.deepEqual(next.game.casino.commands.slice(0,-1),original.commands);assert.deepEqual(next.game.casino.album,original.album);assert.deepEqual(next.game.storage,old.game.storage);
    for(const input of ['カードの盤面を見せて','Show the card board','显示卡牌对战场面','Покажи поле карточного боя','Muestra el tablero de cartas','Mostre o tabuleiro de cartas','Zeige das Kartenspielfeld']){const b=runtime.begin(next,input,'en');assert.ok(c.validRequest({kind:'layout',quote:input,board},b.packet.casino,input),input);assert.equal(c.validRequest({kind:'layout',quote:input,board:casinoBoard(deck,b=>b.turn++)},b.packet.casino,input),false);}
    for(const input of ['カードのターンを終えて','End the card turn','结束卡牌回合','Заверши карточный ход','Termina el turno de cartas','Termine o turno de cartas','Beende den Kartenzug'])assert.ok(c.directive(input,'play'),input);
    for(const input of ['カードの盤面を見せて？','「カードの盤面を見せて」と言った','Do not show the card board'])assert.equal(c.directive(input,'layout'),false);
    assert.match(runtime.prompt(runtime.begin(next,'Use cards','en').packet),/VISUAL TABLE/);
});

test('visual table preserves the existing two-hundred-slot deck limit with complete lossless instance ranges',()=>{
    const c=runtime.game.casino;let s=casinoMatchFixture(false);s=casinoOrder(s,'Build a deck','deck',{ids:Array(200).fill('card-1')});const deck=c.library(s.game.casino).deck,b=JSON.parse(casinoBoard(deck));b.c.deck=['c5..c200'];b.n.deck=['n5..n200'];const board=JSON.stringify(b);assert.ok(board.length<=1000);const view=c.table(board,c.library(s.game.casino).cards,deck);assert.equal(view.c.deck.length,196);assert.equal(view.n.deck.length,196);assert.equal(view.c.deck.at(-1).id,'c200');
    for(const range of ['c5..c201','c9..c5','c0..c200','c5..n200','c999999999999999999999..c200']){const bad=structuredClone(b);bad.c.deck=[range];assert.equal(c.table(JSON.stringify(bad),c.library(s.game.casino).cards,deck),null);}
    const duplicate=structuredClone(b);duplicate.c.deck.push('c200');assert.equal(c.table(JSON.stringify(duplicate),c.library(s.game.casino).cards,deck),null);
    s=casinoOrder(s,'Start the card match','start',{board});const next=runtime.begin(s,'Use a card','en');assert.ok(runtime.validPacket(next.packet));assert.equal(next.packet.casino.budget,undefined);assert.ok(JSON.stringify(next.packet.casino).length<3800);assert.ok(runtime.validState(JSON.parse(JSON.stringify(s))));
});

test('visual play and legacy layout publish only after atomic success, retain all data on failure or cancel and never replay',async()=>{
    const {createSession}=require('../scripts/experimental/native_store'),c=runtime.game.casino;
    for(const kind of ['play','sequence','layout']){const initial=kind==='layout'?casinoLegacyMatch():casinoMatchFixture(),deck=c.library(initial.game.casino).deck;
        for(const mode of ['success','failure','cancel']){let saved=structuredClone(initial),saves=0,calls=0;const original=structuredClone(initial.game.casino),store={load:()=>({ok:true,value:structuredClone(saved)}),save:s=>{if(++saves===2&&mode==='failure')return {ok:false,error:'save'};saved=structuredClone(s);return {ok:true};}},responder={cancel(){},dispose(){},async reply(p){calls++;return mode==='cancel'?{ok:false,error:'cancelled'}:{ok:true,proposal:{...response(p),terms:[],focus:null,confirmation:null,casino:{kind:kind==='sequence'?'play':kind,quote:p.input,board:kind==='sequence'?casinoSequenceBoard(deck):casinoBoard(deck,b=>{if(kind==='play'){b.turn=2;b.c.hp=8;b.c.field.push([b.c.hand.shift(),2,1,'']);}}),...(kind!=='layout'?{finished:false,winner:null}:{})}}};}};
            const options={store,responder,clock:()=>0,wallClock:()=>initial.turns.at(-1).at+1},session=createSession(options),result=await session.submit(kind!=='layout'?'Use a card':'Show the card board','en');assert.equal(result.ok,mode==='success');assert.deepEqual(saved.game.storage,initial.game.storage);assert.deepEqual(saved.game.casino.album,original.album);assert.deepEqual(saved.game.practices,initial.game.practices);
            if(mode==='success'){assert.equal(saved.game.casino.commands.length,original.commands.length+1);assert.equal(c.library(saved.game.casino).match.step,kind!=='layout'?1:0);assert.ok(c.table(c.library(saved.game.casino).match.board,c.library(saved.game.casino).cards,deck));}else assert.deepEqual(saved.game.casino.commands,original.commands);
            session.dispose();const count=calls,reopened=createSession(options);assert.ok(reopened.load().ok);assert.ok(runtime.validState(reopened.load().state));assert.equal(calls,count);reopened.dispose();}}
});
function casinoMaterialFixture(receive=true,initial=null){let s=initial||introduceFixture(),pr=runtime.game.practice;
    if(!initial)for(const a of Object.values(s.game.island.assets).filter(a=>a.type==='ground')){a.dx-=15;a.dy-=15;a.sw=50;a.sh=50;}
    if(!s.game.storage)s.game.storage=pr.storage.migrationPlan(s.game).storage;
    const target=s.game.practices.findLast(p=>!p.npc&&!p.free&&!p.remote).target;
    runtime.game.walk.roam(s.game,epoch);s.game.walk.roaming.target=target;
    s=directed(s,'Visit the adventurer to chat',{search:{quote:'Visit the adventurer to chat'}});for(let n=0;n<4000&&s.game.mode==='move';n++)runtime.game.tick(s.game,.1);
    const p=pr.create(s.game,s.game.walk.encounter,true,'chat');assert.ok(p);finishLine(s.game,'offer',{text:'Hello again.'});finishLine(s.game,'decision',{text:'Hello, I am glad to see you.',choice:'decline'});finishLine(s.game,'feedback',{text:'Enjoy your visit.'});assert.equal(p.phase,'done');assert.ok(runtime.validState(s));
    return receive?casinoOrder(s,'Receive the casino construction kit','receive'):s;
}
function casinoBuilderDepositFixture(){let s=homeFixture(false);s=freely(s,'wood');completeCollection(s.game);s=casinoMaterialFixture(true,s);s=builderMeeting(s);
    const offer='Let us plan your hut and hold the wood you have.';builderLine(s,'offer',{text:offer,choice:null,homeConsent:{quote:offer}});
    const decision='I want to plan my hut. I hand over two wood now.';builderLine(s,'decision',{text:decision,choice:'decline',homeConsent:{quote:'I want to plan my hut.'},homeDeposit:{wood:2,stone:0,quote:'I hand over two wood now.'}});return s;}
test('failed builder closing reply retains real meeting for casino orders without completing or replaying hut dialogue',()=>{
    const pr=runtime.game.practice,c=runtime.game.casino;
    for(const failed of [false,true]){let s=casinoBuilderDepositFixture(),p=pr.current(s.game);if(failed)p.attempts.feedback='failed';pr.stop(s.game,failed);s.game.walk.encounter.phase='done';assert.ok(runtime.validState(s));
        const home=structuredClone(s.game.home),records=structuredClone(s.game.practices),bag=structuredClone(s.game.inventory),ids=s.game.casino.materials.items.map(i=>i.id),album=structuredClone(s.game.casino.album);
        assert.ok(c.present(s.game,'building'));const away=structuredClone(s);away.game.x+=.2;assert.equal(c.present(away.game,'building'),false);const moved=structuredClone(s);moved.game.walk.builder.target='chip:other';assert.equal(c.present(moved.game,'building'),false);
        const unheard=structuredClone(s);delete pr.current(unheard.game).attempts.offer;assert.equal(c.present(unheard.game,'building'),false);const active=structuredClone(s);pr.current(active.game).phase='feedback';assert.equal(c.present(active.game,'building'),false);
        assert.ok(runtime.validState(JSON.parse(JSON.stringify(s))));s=casinoOrder(s,'カジノを建てる場所に印をつけて','site');s=casinoOrder(s,'カジノを建てて','build');assert.deepEqual(s.game.casino.build.items,ids);assert.deepEqual(s.game.home,home);assert.deepEqual(s.game.inventory,bag);assert.deepEqual(s.game.practices,records);assert.deepEqual(s.game.casino.album,album);assert.ok(runtime.validState(JSON.parse(JSON.stringify(s))));
    }
});
test('accepted builder material task coexists with casino construction without mastery or hut qualification',()=>{
    const pr=runtime.game.practice;let s=builderTaskVisit(casinoMaterialFixture(),'accept');
    const before=structuredClone(pr.building(s.game)),records=structuredClone(s.game.practices),inventory=structuredClone(s.game.inventory);
    const b=runtime.begin(s,'カジノを建てる場所に印をつけて','ja');assert.deepEqual(b.packet.casino.projects,{home:null,builderTask:'accepted'});assert.equal(b.packet.casino.blocked,false);
    s=casinoOrder(s,'カジノを建てる場所に印をつけて','site');s=casinoOrder(s,'カジノを建てて','build');
    assert.deepEqual(pr.building(s.game),before);assert.deepEqual(s.game.practices,records);assert.deepEqual(s.game.inventory,inventory);assert.equal(s.game.home,undefined);assert.ok(runtime.validState(s));
});
test('hut planning and construction remain independent of casino orders and dedicated material consumption',()=>{
    const pr=runtime.game.practice,c=runtime.game.casino;
    for(const building of [false,true]){
        let s=building?homeApprove(homePlan()):homeConsult(homeFixture(false));
        const home=structuredClone(s.game.home),held=structuredClone(pr.home.held(s.game,pr)),spent=structuredClone(s.game.inventory.spent),records=structuredClone(s.game.practices);
        s=casinoMaterialFixture(true,s);
        s=builderMeeting(s);builderLine(s,'offer',{text:'Hello again.',choice:null});builderLine(s,'decision',{text:'Thank you for meeting me.',choice:'decline'});builderLine(s,'feedback',{text:'See you next time.',choice:null});
        const p=runtime.begin(s,'カジノを建てる場所に印をつけて','ja').packet;
        assert.deepEqual(p.casino.projects,{home:building?'building':'planning',builderTask:'done'});assert.equal(p.casino.blocked,false);assert.ok(runtime.validPacket(p));
        const old=structuredClone(p);delete old.casino.projects;assert.ok(runtime.validPacket(old),'old historical packets remain valid');
        const invalid=structuredClone(p);invalid.casino.projects.home='cancelled';assert.equal(runtime.validPacket(invalid),false);
        s=casinoOrder(s,'カジノを建てる場所に印をつけて','site');
        assert.notEqual(s.game.casino.site.id,s.game.home.site?.id);
        const ids=s.game.casino.materials.items.map(i=>i.id);
        s=casinoOrder(s,'カジノを建てて','build');assert.deepEqual(s.game.casino.build.items,ids);
        assert.deepEqual(s.game.home,home);assert.deepEqual(pr.home.held(s.game,pr),held);assert.deepEqual(s.game.inventory.spent,spent);assert.deepEqual(s.game.practices.slice(0,records.length),records);
        const restored=JSON.parse(JSON.stringify(s));assert.ok(runtime.validState(restored));assert.deepEqual(restored.game.home,home);
        for(const id of ids)assert.equal(restored.game.storage.locations[id],undefined);
        c.refresh(restored.game,restored.game.casino.build.readyAt,s.character.name);assert.deepEqual(restored.game.home,home);assert.equal(c.supply(restored.game,'カジノに入って',s.character.name,runtime.game.walk,pr).phase,'ready');
        assert.match(c.prompt,/Never require finishing, cancelling, resuming or paying for the hut\/task first/);
    }
});
function casinoInterruptedFixture(end='failed'){
    let s=casinoMaterialFixture(false);const pr=runtime.game.practice;
    s=directed(s,'Visit the adventurer',{search:{quote:'Visit the adventurer'}});for(let n=0;n<4000&&s.game.mode==='move';n++)runtime.game.tick(s.game,.1);
    const p=pr.create(s.game,s.game.walk.encounter,true,'meet');assert.ok(p);
    if(!s.game.storage)s.game.storage=pr.storage.migrationPlan(s.game).storage;
    finishLine(s.game,'offer',{text:'Please hand over two pieces of wood.',taskOffer:{quote:'Please hand over two pieces of wood.'}});
    finishLine(s.game,'decision',{text:'I will collect two pieces of wood.',choice:'accept'});
    for(let n=0;n<2400&&p.phase!=='report';n++){const slot=pr.due(p);if(slot)finishLine(s.game,slot);runtime.game.tick(s.game,.1);}
    assert.equal(p.phase,'report');assert.equal(pr.carriedItems(s.game).filter(i=>i.type==='wood').length,2);
    if(end==='failed')p.attempts.report='failed';pr.stop(s.game,end==='failed');s.game.walk.encounter.phase='done';assert.ok(runtime.validState(s));return s;
}
function casinoErrandFixture(){const s=casinoMaterialFixture(false);s.game.walk.roaming.target='chip:mountain_gift';return s;}
function casinoLegacyKitFixture(){const s=casinoMaterialFixture(),c=s.game.casino,slot=structuredClone(s.game.storage.locations[c.materials.items[0].id]);for(const item of c.materials.items)delete s.game.storage.locations[item.id];delete c.materials;s.game.storage.locations[c.kit.id]=slot;assert.ok(runtime.validState(s));return s;}
function casinoDeferredLegacyFixture(){let s=casinoErrandFixture();const input='Receive the casino kit',pr=runtime.game.practice;s=directed(s,input,{search:{quote:input}});for(let n=0;n<4000&&s.game.mode==='move';n++)runtime.game.tick(s.game,.1);
    assert.ok(pr.create(s.game,s.game.walk.encounter,true,'chat'));finishLine(s.game,'offer',{text:'Hello again.'});finishLine(s.game,'decision',{text:'Thank you for meeting me.',choice:'decline'});finishLine(s.game,'feedback',{text:'See you next time.'});assert.ok(runtime.game.casino.fulfill(s.game,s.character.name));
    const c=s.game.casino,slot=structuredClone(s.game.storage.locations[c.materials.items[0].id]);for(const item of c.materials.items)delete s.game.storage.locations[item.id];delete c.materials;s.game.storage.locations[c.kit.id]=slot;assert.equal(c.reception.status,'received');assert.ok(runtime.validState(s));return s;}

test('one legacy unpack request revisits after reload and preserves first receipt through atomic success, cancel, load and save failure',async()=>{
    const c=runtime.game.casino,pr=runtime.game.practice,{createSession}=require('../scripts/experimental/native_store'),inputs=['カジノの建築資材を受け取って','Receive the casino kit','领取赌场材料','Получи материалы для казино','Recibe los materiales del casino','Receba os materiais do cassino','Erhalte das Casino-Material'];
    for(const deferred of [false,true])for(const mode of ['success','failure','cancel','load']){let saved=deferred?casinoDeferredLegacyFixture():casinoLegacyKitFixture(),time=0,calls=0;const original=structuredClone(saved),kit=structuredClone(saved.game.casino.kit),firstReception=structuredClone(saved.game.casino.reception),at=Math.max(Date.now(),...saved.turns.map(t=>t.at))+1;
        saved.game.walk.roaming.target=deferred?'chip:palms_gift':'chip:mountain_gift';saved.game.walk.roaming.nextAt=saved.game.walk.builder.nextAt=at+runtime.game.walk.stayMs;
        for(const input of inputs){const b=runtime.begin(saved,input,'en'),r={...response(b.packet),terms:[],focus:null,confirmation:null,search:{quote:input}};assert.equal(b.packet.casino.unpack,true);assert.equal(b.packet.casino.presence.adventurer,null);assert.ok(runtime.validResult(r,b.packet),input);assert.equal(runtime.validResult(r,{...b.packet,casino:{...b.packet.casino,space:false}}),false);assert.equal(runtime.validResult(r,{...b.packet,casino:{...b.packet.casino,unpack:false}}),false);}
        const options={clock:()=>time,wallClock:()=>at,store:{load:()=>({ok:true,value:structuredClone(saved)}),save:s=>{if(mode==='failure'&&s.game.casino.exchange?.status==='received')return {ok:false,error:'save'};saved=structuredClone(s);return {ok:true};}},responder:{cancel(){},dispose(){},async reply(p){calls++;return {ok:true,proposal:{...response(p),terms:[],focus:null,confirmation:null,search:{quote:p.input}}};}},practiceResponder:{cancel(){},dispose(){},async reply(p){calls++;assert.equal(p.context.socialVisit,'chat');assert.equal(p.context.collection,undefined);return {ok:true,proposal:{text:p.stage==='offer'?'Hello again.':p.stage==='decision'?'Thank you for meeting me.':'See you next time.',choice:p.stage==='decision'?'decline':null}};}}};
        const session=createSession(options);assert.ok(session.load().ok);assert.ok((await session.submit(inputs[0],'ja')).ok);const origin=saved.turns.at(-1).id;assert.equal(saved.game.casino.exchange.status,'waiting');assert.deepEqual(saved.game.casino.reception,firstReception);assert.equal(saved.game.casino.materials,undefined);
        if(mode==='load'){session.dispose();const reopened=createSession(options);assert.ok(reopened.load().ok);assert.equal(saved.game.casino.exchange.status,'paused');assert.deepEqual(saved.game.casino.reception,firstReception);assert.deepEqual(saved.game.casino.kit,kit);assert.equal(calls,1);reopened.dispose();continue;}
        for(let n=0;n<4000&&saved.game.mode==='move';n++){time+=100;assert.ok(session.pulse(false).ok);}const id=saved.game.walk.encounter.id;assert.ok(session.mentorIntro(id).ok);assert.ok((await session.practiceNext(id)).ok);
        if(mode==='cancel'){session.cancel();assert.equal(saved.game.casino.exchange.status,'paused');assert.equal(saved.game.casino.materials,undefined);session.dispose();continue;}
        assert.ok((await session.practiceNext(id)).ok);assert.equal((await session.practiceNext(id)).ok,mode==='success');assert.deepEqual(saved.game.casino.kit,kit);assert.deepEqual(saved.game.casino.reception,firstReception);assert.deepEqual(saved.game.inventory,original.game.inventory);assert.equal(saved.game.casino.album.filter(m=>m.kind==='material').length,1);for(const memory of original.game.casino.album)assert.deepEqual(saved.game.casino.album.find(m=>m.id===memory.id),memory);
        if(mode==='success'){assert.equal(saved.game.casino.exchange.source,origin);assert.equal(saved.game.casino.exchange.arrival,id);assert.equal(saved.game.casino.materials.source,origin);assert.ok(c.materialReady(saved.game));assert.equal(saved.game.storage.locations[kit.id],undefined);assert.equal(calls,4);const forged=structuredClone(saved);forged.game.casino.exchange.source=kit.source;assert.equal(runtime.validState(forged),false);const target=structuredClone(saved);target.game.casino.exchange.target='chip:elsewhere';assert.equal(runtime.validState(target),false);}
        else{assert.equal(saved.game.casino.materials,undefined);assert.deepEqual(saved.game.storage.locations,original.game.storage.locations);}
        assert.ok(runtime.validState(saved));session.dispose();const before=calls,reopened=createSession(options);assert.ok(reopened.load().ok);assert.equal(calls,before);assert.deepEqual(saved.game.casino.kit,kit);assert.deepEqual(saved.game.casino.reception,firstReception);reopened.dispose();}
});

test('casino material capacity is atomic for three cells, preserving scattered occupied slots and legacy kit',()=>{
    const c=runtime.game.casino,storage=runtime.game.practice.storage;
    for(const free of [0,1,2,3]){const g={receipts:[],practices:[],inventory:{items:[]},storage:{hand:{width:4,height:3},locations:{},parts:[],furniture:[]}};
        for(let n=0;n<12-free;n++){const item={id:'fixture-flower-'+n,type:'flower'};g.inventory.items.push(item);g.storage.locations[item.id]={where:'hand',x:n%4,y:Math.floor(n/4),rotation:0};}
        const before=structuredClone(g),plan=c.materialPlan(g,'turn-7');assert.deepEqual(g,before);assert.equal(!!plan,free===3);
        if(plan){assert.equal(Object.keys(plan.locations).length,12);assert.deepEqual(plan.materials.items.map(i=>i.type),c.MATERIALS);assert.equal(new Set(plan.materials.items.map(i=>JSON.stringify(plan.locations[i.id]))).size,3);for(const [id,p]of Object.entries(g.storage.locations))assert.deepEqual(plan.locations[id],p);}}
    const s=casinoLegacyKitFixture(),original=structuredClone(s),plan=c.materialPlan(s.game,'turn-99',true);assert.ok(plan);assert.equal(plan.locations[s.game.casino.kit.id],undefined);assert.deepEqual(s,original);
    const packed=structuredClone(s.game);packed.storage.hand={width:1,height:1};assert.equal(c.materialPlan(packed,'turn-99',true),null);assert.deepEqual(storage.owned(s.game).find(i=>i.id===s.game.casino.kit.id).type,'casino_kit');
});

test('legacy casino material exchange retains original receipt and album, never duplicates or replays on save failure',async()=>{
    const c=runtime.game.casino,{createSession}=require('../scripts/experimental/native_store');
    for(const mode of ['success','failure','cancel']){let saved=casinoLegacyKitFixture(),saves=0,calls=0;const original=structuredClone(saved),kit=structuredClone(saved.game.casino.kit),album=structuredClone(saved.game.casino.album);
        const at=Math.max(Date.now(),...saved.turns.map(t=>t.at))+1;saved.game.walk.roaming.nextAt=saved.game.walk.builder.nextAt=at+runtime.game.walk.stayMs;
        const options={clock:()=>0,wallClock:()=>at,store:{load:()=>({ok:true,value:structuredClone(saved)}),save:s=>{saves++;if(mode==='failure'&&saves===2)return {ok:false,error:'save'};saved=structuredClone(s);return {ok:true};}},responder:{cancel(){},dispose(){},async reply(p){calls++;assert.equal(p.casino.unpack,true);assert.equal(p.casino.kit,null);return mode==='cancel'?{ok:false,error:'cancelled'}:{ok:true,proposal:{...response(p),terms:[],focus:null,confirmation:null,casino:{kind:'receive',quote:p.input}}};}}};
        const session=createSession(options);assert.equal((await session.submit('カジノの建築素材を受け取って','ja')).ok,mode==='success');session.dispose();assert.deepEqual(saved.game.casino.kit,kit);assert.deepEqual(saved.game.casino.album,album);assert.deepEqual(saved.game.inventory,original.game.inventory);assert.ok(runtime.validState(saved));
        if(mode==='success'){assert.equal(c.materialReady(saved.game),true);assert.equal(saved.game.storage.locations[kit.id],undefined);const b=runtime.begin(saved,'Receive the casino kit','en');assert.equal(c.validRequest({kind:'receive',quote:b.packet.input},b.packet.casino,b.packet.input),false);const forged=structuredClone(saved);forged.game.casino.materials.source=kit.source;assert.equal(runtime.validState(forged),false);}
        else{assert.equal(saved.game.casino.materials,undefined);assert.deepEqual(saved.game.storage.locations,original.game.storage.locations);}
        const before=calls,reopened=createSession(options);assert.ok(reopened.load().ok);assert.equal(calls,before);reopened.dispose();}
});
test('casino material errands walk to the adventurer and finish without player input inside the NPC modal',async()=>{
    const pr=runtime.game.practice,{createSession}=require('../scripts/experimental/native_store');
    const inputs=['カジノの建築素材を受け取って\n','Receive the casino kit','领取赌场材料','Получи материалы для казино','Recibe los materiales del casino','Receba os materiais do cassino','Erhalte das Casino-Material'];
    const probe=casinoErrandFixture();for(const input of inputs){const b=runtime.begin(probe,input,'en');assert.equal(runtime.game.walk.searchFromPacket(b.packet).npc,'adventurer');assert.equal(runtime.game.walk.visitPurpose(input),'chat');assert.ok(runtime.validResult({...response(b.packet),terms:[],focus:null,confirmation:null,search:{quote:input.trim()}},b.packet),input);}
    for(const input of ['Do not receive the casino kit','Receive the casino kit?','「カジノの素材を受け取って」','カジノの素材を受け取らないで','カジノの素材を受け取らずに待って','カジノの素材は受け取りたくない','カジノの素材を受け取るのはやめて','カジノの素材を受け取った','yes'])assert.equal(runtime.game.casino.receiving(input),false);
    for(const mode of ['success','save-failure','cancel','load']){let saved=casinoErrandFixture(),time=0,calls=0;const original=structuredClone(saved.game.inventory),at=Math.max(Date.now(),...saved.turns.map(t=>t.at))+1;
        saved.game.walk.roaming.nextAt=saved.game.walk.builder.nextAt=at+runtime.game.walk.stayMs;
        const options={clock:()=>time,wallClock:()=>at,store:{load:()=>({ok:true,value:structuredClone(saved)}),save:s=>{if(mode==='save-failure'&&s.game.casino?.reception?.status==='received')return {ok:false,error:'save'};saved=structuredClone(s);return {ok:true};}},responder:{cancel(){},dispose(){},async reply(p){calls++;return {ok:true,proposal:{...response(p),terms:[],focus:null,confirmation:null,search:{quote:p.input}}};}},practiceResponder:{cancel(){},dispose(){},async reply(p){calls++;assert.equal(p.context.socialVisit,'chat');assert.equal(p.context.collection,undefined);return {ok:true,proposal:{text:p.stage==='offer'?'Hello again.':p.stage==='decision'?'Thank you for meeting me.':'See you next time.',choice:p.stage==='decision'?'decline':null}};}}};
        const session=createSession(options);assert.ok((await session.submit(inputs[0],'ja')).ok);assert.equal(saved.game.casino.reception.status,'waiting');const origin=saved.turns.at(-1).id;
        if(mode==='load'){session.dispose();const reopened=createSession(options);assert.ok(reopened.load().ok);assert.equal(saved.game.casino.reception.status,'paused');assert.equal(saved.game.casino.kit,undefined);assert.equal(calls,1);reopened.dispose();continue;}
        for(let n=0;n<4000&&saved.game.mode==='move';n++){time+=100;assert.ok(session.pulse(false).ok);}const id=saved.game.walk.encounter.id;assert.ok(session.mentorIntro(id).ok);assert.ok((await session.practiceNext(id)).ok);
        if(mode==='cancel'){session.cancel();assert.equal(saved.game.casino.reception.status,'paused');assert.equal(saved.game.casino.kit,undefined);session.dispose();continue;}
        assert.ok((await session.practiceNext(id)).ok);const r=await session.practiceNext(id);assert.equal(r.ok,mode==='success');
        if(mode==='success'){assert.equal(saved.game.casino.kit.source,origin);assert.equal(saved.game.casino.kit.arrival,id);assert.equal(saved.game.casino.kit.target,'chip:mountain_gift');assert.equal(saved.game.casino.reception.status,'received');assert.deepEqual(saved.game.inventory,original);assert.equal(calls,4);assert.ok(runtime.validState(saved));const forged=structuredClone(saved);forged.game.casino.reception.source='turn-1';assert.equal(runtime.validState(forged),false);}
        else assert.equal(saved.game.casino.kit,undefined);session.dispose();const before=calls,reopened=createSession(options);assert.ok(reopened.load().ok);assert.equal(calls,before);assert.equal(!!saved.game.casino.kit,mode==='success');reopened.dispose();
    }
});
test('casino receipt snapshots use the actual meeting home rather than a different collection destination',()=>{
    let s=casinoInterruptedFixture();s.game.walk.roaming.target='chip:mountain_gift';const pr=runtime.game.practice;s=directed(s,'Visit the adventurer',{search:{quote:'Visit the adventurer'}});for(let n=0;n<4000&&s.game.mode==='move';n++)runtime.game.tick(s.game,.1);
    const p=pr.create(s.game,s.game.walk.encounter,true,'meet');finishLine(s.game,'offer',{text:'Please hand over two pieces of wood.',taskOffer:{quote:'Please hand over two pieces of wood.'}});assert.notEqual(p.target,p.homeTarget);pr.stop(s.game,true);s.game.walk.encounter.phase='done';
    const b=runtime.begin(s,'カジノの建築素材を受け取って','ja');assert.ok(b.packet.casino.presence.adventurer);assert.ok(runtime.validState(b.state),'input must be atomically saveable before generation');s=casinoOrder(s,'カジノの建築素材を受け取って','receive');assert.equal(s.game.casino.kit.target,p.homeTarget);assert.ok(runtime.validState(JSON.parse(JSON.stringify(s))));
});
test('casino kit follows a real greeting after an interrupted unrelated task, preserving items and failure history',()=>{
    const pr=runtime.game.practice,c=runtime.game.casino;
    for(const end of ['failed','stopped']){let s=casinoInterruptedFixture(end),p=pr.current(s.game);const history=structuredClone(p),items=structuredClone(s.game.inventory),hearts=pr.relationship(s.game).hearts;
        const notMet=structuredClone(s);delete pr.current(notMet.game).attempts.offer;pr.current(notMet.game).lines=pr.current(notMet.game).lines.filter(l=>l.slot!=='offer');
        assert.equal(c.supply(notMet.game,'Receive the casino kit',s.character.name,runtime.game.walk,pr).presence.adventurer,null);
        const remote=structuredClone(s);pr.current(remote.game).remote={};assert.equal(c.supply(remote.game,'Receive the casino kit',s.character.name,runtime.game.walk,pr).presence.adventurer,null);
        const far=structuredClone(s);far.game.x+=.2;assert.equal(c.supply(far.game,'Receive the casino kit',s.character.name,runtime.game.walk,pr).presence.adventurer,null);
        const moved=structuredClone(s);moved.game.walk.roaming.target='chip:elsewhere';assert.equal(c.supply(moved.game,'Receive the casino kit',s.character.name,runtime.game.walk,pr).presence.adventurer,null);
        for(const locale of runtime.locales){const b=runtime.begin(s,'カジノの素材を受け取って',locale);assert.ok(runtime.validPacket(b.packet));assert.ok(b.packet.casino.presence.adventurer);assert.equal(b.packet.casino.blocked,false);}
        s=casinoOrder(s,'カジノの素材を受け取って','receive');assert.equal(s.game.casino.kit.arrival,p.id);assert.deepEqual(pr.current(s.game),history);assert.deepEqual(s.game.inventory,items);assert.equal(pr.relationship(s.game).hearts,hearts);
        assert.ok(runtime.validState(JSON.parse(JSON.stringify(s))));const b=runtime.begin(s,'Receive the casino kit','en');assert.equal(c.validRequest({kind:'receive',quote:b.packet.input},b.packet.casino,b.packet.input),false);
        const forged=structuredClone(s);delete pr.current(forged.game).attempts.offer;pr.current(forged.game).lines=pr.current(forged.game).lines.filter(l=>l.slot!=='offer');assert.equal(c.valid(forged.game),false);
    }
    const active=casinoInterruptedFixture('stopped');const p=pr.current(active.game);p.phase='report';p.events=p.events.filter(e=>e.kind!=='stopped');p.suspended=true;
    assert.equal(c.supply(active.game,'Receive the casino kit',active.character.name,runtime.game.walk,pr).presence.adventurer,null);assert.equal(c.supply(active.game,'Receive the casino kit',active.character.name,runtime.game.walk,pr).blocked,true);
});
test('casino actions reject questions, negation, quotations, unknown sources and over-budget tables in seven locales',()=>{
    const c=runtime.game.casino,inputs=[['カジノの資材を受け取って','この思い出からカードを作って','このカードでデッキを組んで'],['Receive the casino kit','Create cards from this memory','Build a deck from these cards'],['领取赌场材料','创建卡牌','组建牌组'],['Получи материалы для казино','Создай карты','Собери колоду'],['Recibe los materiales del casino','Crea cartas','Construye un mazo'],['Receba os materiais do cassino','Crie cartas','Monte um baralho'],['Erhalte das Casino-Material','Erstelle Karten','Stelle ein Deck zusammen']];
    for(const [receive,cards,deck]of inputs){assert.ok(c.directive(receive,'receive'),receive);assert.ok(c.directive(cards,'cards'),cards);assert.ok(c.directive(deck,'deck'),deck);assert.ok(c.relevant(receive));}
    for(const input of ['Can you build a casino?','Do not build the casino','カジノは建てないで','「カジノを建てて」と言いました','はい','yes'])assert.equal(c.directive(input,'build'),false,input);
    assert.ok(c.directive('カード「月の呪文」を使って','play'));assert.equal(c.directive('「このカードを使って」と言いました','play'),false);
    assert.equal(c.directive('カジノを建ててと頼みました','build'),false);assert.equal(c.directive('I said build a casino','build'),false);assert.ok(c.directive('Create cards:\nThe opponent may not draw.','cards'));
    assert.equal(c.directive('Create cards: Build the casino','build'),false);assert.equal(c.directive('Create rules:\nReceive the casino kit','receive'),false);
    assert.ok(c.directive('Create cards: the opponent may not draw.','cards'));
    const s=casinoMaterialFixture(false),b=runtime.begin(s,'Receive the casino kit','en');
    assert.ok(c.present(s.game,'adventurer'));let away=directed(s,'Which forest?',{focus:{targetId:s.game.walk.builder.target,quote:'Which forest?'}});away=directed(away,'Yes',{confirmation:{targetId:s.game.walk.builder.target,quote:'Yes'}});away=directed(away,'walk there',{action:{kind:'walk',targetId:s.game.walk.builder.target,quote:'walk there'}});for(let n=0;n<18;n++)runtime.game.tick(away.game,.1);away=directed(away,'Stop',{action:{kind:'stop',quote:'Stop'}});assert.equal(away.game.walk.encounter.id,s.game.walk.encounter.id);assert.equal(c.present(away.game,'adventurer'),false);assert.ok(runtime.validState(away));
    const authored=runtime.begin(s,'Create cards: Gather in the forest','en'),target=authored.packet.inventory.targets.find(t=>t.types.includes('wood'));assert.ok(target);assert.equal(runtime.validResult({...response(authored.packet),terms:[],focus:null,confirmation:null,gather:{targetId:target.id,type:'wood',quote:'Gather in the forest'}},authored.packet),false);
    const home=homeFixture(false),cancel=runtime.begin(home,'カジノの建築を取り消して','ja');assert.ok(cancel.packet.inventory.home);assert.ok(runtime.game.practice.home.validRequest({kind:'cancel',quote:cancel.packet.input},cancel.packet));assert.equal(runtime.validResult({...response(cancel.packet),terms:[],focus:null,confirmation:null,home:{kind:'cancel',quote:cancel.packet.input}},cancel.packet),false);assert.equal(home.game.home.phase,'planning');
    for(const locale of runtime.locales){const packet={...b.packet,locale};assert.ok(runtime.validPacket(packet));assert.ok(JSON.stringify(packet.inventory).length<=1200);assert.ok(JSON.stringify(packet.world).length+JSON.stringify(packet.calendar||{}).length<=2000);assert.ok(JSON.stringify({casino:packet.casino,practice:packet.practice,mentorConversation:packet.mentorConversation}).length<=4000);}
    const v={...b.packet.casino,phase:'ready',inside:true,rules:'Free rules',match:null};
    assert.equal(c.validRequest({kind:'cards',quote:'Create cards',cards:[['card-1','memory-999','Fake','0','Win']]},v,'Create cards'),false);
    assert.equal(c.validRequest({kind:'deck',quote:'Build a deck',ids:Array(19).fill('card-1')},v,'Build a deck'),false);
    const one={...v,cards:[['card-1','memory-1','A','0','Gain 1 point.']]};assert.ok(c.validRequest({kind:'deck',quote:'Build a deck',ids:Array(200).fill('card-1')},one,'Build a deck'));assert.equal(c.validRequest({kind:'deck',quote:'Build a deck',ids:Array(201).fill('card-1')},one,'Build a deck'),false);
    assert.equal(c.validRequest({kind:'start',quote:'Start a match',board:'Initial state'},{...v,budget:'full'},'Start a match'),false);
    const occupied=structuredClone(s);occupied.game.storage.hand.height=3;const next=runtime.begin(occupied,'Receive the casino kit','en');const forged=structuredClone(next.packet);forged.casino.presence.adventurer=null;
    assert.equal(c.validRequest({kind:'receive',quote:forged.input},forged.casino,forged.input),false);
});
test('casino kit input cancellation and completion-save failure never grant or replay material',async()=>{
    const {createSession}=require('../scripts/experimental/native_store');
    for(const interrupted of [false,true])for(const mode of ['failure','cancel']){let saved=interrupted?casinoInterruptedFixture():casinoMaterialFixture(false),calls=0,saves=0;
        const store={load:()=>({ok:true,value:structuredClone(saved)}),save:s=>{saves++;if(mode==='failure'&&saves===2)return {ok:false,error:'save'};saved=structuredClone(s);return {ok:true};}};
        const responder={dispose(){},cancel(){},async reply(p){calls++;return mode==='cancel'?{ok:false,error:'cancelled'}:{ok:true,proposal:{...response(p),terms:[],focus:null,confirmation:null,casino:{kind:'receive',quote:p.input}}};}};
        const session=createSession({store,responder}),r=await session.submit('Receive the casino kit','en');assert.equal(r.ok,false);assert.equal(saved.game.casino?.kit,undefined);session.dispose();
        const before=calls,reopened=createSession({store,responder});assert.ok(reopened.load().ok);assert.equal(reopened.load().state.game.casino?.kit,undefined);assert.equal(calls,before);assert.ok(runtime.validState(reopened.load().state));reopened.dispose();}
});
test('casino construction completion is published only with its atomic save, including zero elapsed ticks',()=>{
    let s=casinoMaterialFixture();s=builderMeeting(s);builderLine(s,'offer',{text:'Hello.',choice:null});builderLine(s,'decision',{text:'Thank you for seeing me.',choice:'decline'});builderLine(s,'feedback',{text:'Until next time.',choice:null});s=casinoOrder(s,'Mark a site for the casino','site');s=casinoOrder(s,'Build the casino','build');
    s.game.walk.roaming.nextAt=s.game.walk.builder.nextAt=s.game.casino.build.readyAt+runtime.game.walk.stayMs;
    absence.install(s.game,s.game.casino.build.startedAt);assert.ok(runtime.validState(s));
    const {createSession}=require('../scripts/experimental/native_store');for(const fail of [true,false]){let saved=structuredClone(s),attempts=0;const session=createSession({clock:()=>0,wallClock:()=>s.game.casino.build.readyAt+1,store:{load:()=>({ok:true,value:structuredClone(saved)}),save:value=>{attempts++;if(fail)return {ok:false,error:'save'};saved=structuredClone(value);return {ok:true};}},responder:{cancel(){},dispose(){}}});assert.ok(session.load().ok);const result=session.pulse(false);assert.equal(result.ok,!fail);assert.equal(attempts,1);
        assert.equal(saved.game.casino.album.some(m=>m.kind==='construction'),!fail);const loaded=session.load();assert.equal(loaded.ok,!fail);if(fail){assert.equal(loaded.state,undefined);assert.equal(result.game,undefined);}else assert.ok(loaded.state.game.casino.album.some(m=>m.kind==='construction'));assert.ok(runtime.validState(saved));session.dispose();}
});
test('casino has three separate one-cell materials, separate site/build, five-minute work and real walking entry',()=>{
    let s=casinoMaterialFixture(),c=s.game.casino;assert.equal(c.album.length,1);assert.equal(c.album[0].kind,'material');const kit=c.kit.id,items=c.materials.items,storage=runtime.game.practice.storage;assert.equal(storage.owned(s.game).filter(i=>i.id===kit).length,0);assert.deepEqual(items.map(i=>i.type),['mat_casino_1','mat_casino_2','mat_casino_3']);assert.equal(new Set(items.map(i=>i.id)).size,3);for(const item of items){assert.equal(storage.owned(s.game).filter(i=>i.id===item.id).length,1);assert.equal(storage.shape(item.type).length,1);}
    const b=runtime.begin(s,'Receive the casino construction kit','en'),bad={...response(b.packet),terms:[],focus:null,confirmation:null,casino:{kind:'receive',quote:b.packet.input}};assert.equal(runtime.validResult(bad,b.packet),false);
    s=builderMeeting(s);builderLine(s,'offer',{text:'Hello.',choice:null});builderLine(s,'decision',{text:'Thank you for seeing me.',choice:'decline'});builderLine(s,'feedback',{text:'Until next time.',choice:null});
    s=casinoOrder(s,'Mark a site for the casino','site');assert.ok(s.game.casino.site);
    for(const item of items){const away=structuredClone(s);away.game.storage.locations[item.id]={where:'floor',x:1,y:1};const b=runtime.begin(away,'Build the casino','en');assert.equal(b.packet.casino.kit,null);assert.equal(runtime.validResult({...response(b.packet),terms:[],focus:null,confirmation:null,casino:{kind:'build',quote:b.packet.input}},b.packet),false);const original=structuredClone(away.game.casino);assert.equal(runtime.game.casino.apply(away.game,{kind:'build',quote:b.packet.input},b.packet.id,Date.now(),b.packet.input,s.character.name,{...b.packet.casino,kit:c.kit.id},runtime.game.walk),false);assert.deepEqual(away.game.casino,original);}
    const before=structuredClone(s),at=Date.now();s=casinoOrder(s,'Build the casino','build',{},at);assert.equal(s.game.casino.build.readyAt,at+300000);assert.deepEqual(s.game.casino.build.items,items.map(i=>i.id));for(const item of items){assert.equal(s.game.storage.locations[item.id],undefined);assert.equal(before.game.storage.locations[item.id].where,'hand');}
    runtime.game.casino.refresh(s.game,at+300000,s.character.name);assert.ok(runtime.validState(s));
    const cinput='じゃあ、カジノにはいって\n';
    for(const input of [cinput,'カジノに入って','Enter the casino','进入赌场','Войди в казино','Entra al casino','Entre no cassino','Betritt das Kasino']){const b=runtime.begin(s,input,'en',at+300000),request={kind:'enter',quote:input.trim()};assert.ok(runtime.game.casino.validRequest(request,b.packet.casino,input),input);}
    for(const input of ['カジノにはいって？','カジノにはいってとは','「カジノにはいって」と言った','カジノにはいってと言いました','カジノにはいって、とは言わないで','うん']){const b=runtime.begin(s,input,'en',at+300000);assert.equal(runtime.game.casino.validRequest({kind:'enter',quote:input},b.packet.casino,input),false,input);}
    s=casinoOrder(s,cinput,'enter',{},at+300000);assert.ok(s.game.casino.travel);
    const position=[s.game.x,s.game.y];s=casinoOrder(s,'止まって','pause');runtime.game.tick(s.game,.1);assert.deepEqual([s.game.x,s.game.y],position);assert.ok(runtime.validState(s));
    let other=directed(s,'Which place?',{focus:{targetId:'chip:palms_gift',quote:'Which place?'}});other=directed(other,'Yes',{confirmation:{targetId:'chip:palms_gift',quote:'Yes'}});other=directed(other,'walk there',{action:{kind:'walk',targetId:'chip:palms_gift',quote:'walk there'}});
    for(let n=0;n<30&&other.game.mode==='move';n++)runtime.game.tick(other.game,.1);assert.notDeepEqual([other.game.x,other.game.y],position);assert.equal(other.game.casino.travel.paused,true);assert.ok(runtime.validState(other));
    s=casinoOrder(s,cinput,'enter',{},at+300001);for(let n=0;n<5000&&(s.game.casino.travel||runtime.game.casino.roomMoving(s.game));n++)runtime.game.tick(s.game,.1);assert.ok(s.game.casino.inside);assert.ok(runtime.validState(JSON.parse(JSON.stringify(s))));assert.equal(runtime.game.supply(s.game).location,'casino');
    assert.ok(runtime.game.supply(s.game).visible.some(p=>p.id==='chip:casino_dealer'&&p.kind==='person'));
    const deposits=structuredClone(s.game.storage),practices=structuredClone(s.game.practices),commands=structuredClone(s.game.casino.commands);
    for(const [field,open,close]of [['inventoryView','Open inventory','インベントリを閉じて'],['taskView','Show task','Close task'],['affinityView','Show relationships','Close relationships']]){
        s=directed(s,open,{[field]:{kind:'open',quote:open}});s=directed(s,close,{[field]:{kind:'close',quote:close}});assert.ok(runtime.validState(JSON.parse(JSON.stringify(s))));}
    assert.equal(runtime.game.practice.inventory(s.game).open,false);assert.equal(s.game.taskPanelOpen,false);assert.equal(s.game.affinityPanelOpen,false);assert.deepEqual(s.game.storage,deposits);assert.deepEqual(s.game.practices,practices);assert.deepEqual(s.game.casino.commands,commands);
    const mixed=runtime.begin(s,'カジノから出て、道具を閉じて','ja');assert.equal(runtime.validResult({...response(mixed.packet),terms:[],focus:null,confirmation:null,inventoryView:{kind:'close',quote:'道具を閉じて'},casino:{kind:'exit',quote:'カジノから出て'}},mixed.packet),false);
    s=casinoOrder(s,'カードゲームのルールを作って','rules',{rules:'Take turns. Gain 1 energy and draw 1 card. Win at 10 points.'});
    assert.equal(s.turns.at(-1).result.casino.rules,undefined);assert.equal(typeof s.turns.at(-1).result.casino.text,'string');
    const memory=s.game.casino.album[0].id,cards=Array.from({length:20},(_,i)=>['card-'+(i+1),memory,'Variant '+(i+1),String(i%3),'Gain '+(i+1)+' points. Add a moon counter until next turn.']);
    s=casinoOrder(s,'この思い出から、効果とコストの違うカードを20種類作って','cards',{cards:cards.map(a=>[...a.slice(0,3),Number(a[3]),a[4]])});assert.equal(s.game.casino.album.filter(m=>m.id===memory).length,1);
    assert.deepEqual(runtime.game.casino.library(s.game.casino).cards,cards);assert.deepEqual(s.turns.at(-1).result.casino.cards,cards);
    s=casinoOrder(s,'Build a deck from these cards','deck',{ids:cards.map(a=>a[0])});const deck=runtime.game.casino.library(s.game.casino).deck;s=casinoOrder(s,'Start the card match','start',{board:casinoBoard(deck)});
    s=casinoOrder(s,'Use a card and continue the match','play',{board:casinoBoard(deck,b=>{b.turn=2;b.c.vp=1;b.n.vp=2;b.c.discard.push(b.c.hand.shift());b.n.discard.push(b.n.hand.splice(1,1)[0]);}),finished:false,winner:null});
    assert.equal(runtime.game.casino.library(s.game.casino).match.step,1);assert.ok(runtime.validState(s));
    const forged=structuredClone(s);forged.game.casino.commands.at(-1).request.board='fabricated';assert.equal(runtime.validState(forged),false);
    const changed=structuredClone(s);changed.game.casino.album[0].name='other';assert.equal(runtime.validState(changed),false);
    const moved=structuredClone(s);moved.game.casino.site.x+=.02;assert.equal(runtime.validState(moved),false);
    const large=JSON.parse(runtime.game.casino.library(s.game.casino).match.board);while(JSON.stringify(large).length<980)large.pending.push('x'.repeat(Math.min(200,980-JSON.stringify(large).length)));
    s=casinoOrder(s,'Use a card and continue the match','play',{board:JSON.stringify(large),finished:false,winner:null});
    const full=runtime.begin(s,'Create rules: change the victory condition','en');assert.equal(full.packet.casino.budget,undefined);assert.equal(full.packet.casino.transport,'battle-v1');assert.equal(full.packet.casino.active,true);
    assert.equal(runtime.game.casino.validRequest({kind:'rules',quote:full.packet.input,text:'Change everything'},full.packet.casino,full.packet.input),false);
    assert.equal(runtime.game.casino.library(full.state.game.casino).match.board,runtime.game.casino.library(s.game.casino).match.board);
    s=casinoOrder(s,'Stop the card match','stop');assert.equal(runtime.game.casino.library(s.game.casino).match.winner,'stopped');
    const oldBoard=runtime.game.casino.library(s.game.casino).match.board;s=casinoOrder(s,'Create rules: prepare the next game','rules',{text:'First to 10 points wins.'});assert.equal(runtime.game.casino.library(s.game.casino).match,null);assert.ok(s.game.casino.commands.some(e=>e.request.board===oldBoard));
});

test('casino authoring decoder preserves strict boundaries, costs and original proposals',()=>{
    const c=runtime.game.casino,b=runtime.begin(casinoMaterialFixture(),'Create cards','en'),v={...b.packet.casino,phase:'ready',inside:true},quote='Create cards';
    const card=['card-1',v.album[0][0],'A',0,'Gain 1 point.'],raw={kind:'cards',quote,cards:[card]},before=structuredClone(raw),decoded=c.decodeRequest(raw);
    assert.deepEqual(raw,before);assert.equal(decoded.cards[0][3],'0');assert.ok(c.validRequest(decoded,v,quote));
    for(const value of [-1,1.5,Number.MAX_SAFE_INTEGER+1,null,{},true])assert.equal(c.validRequest(c.decodeRequest({...raw,cards:[[...card.slice(0,3),value,card[4]]]}),v,quote),false);
    for(const bad of [{...raw,extra:true},{...raw,cards:[['card-2',card[1],'A',1,'Effect']]},{...raw,cards:[['card-1','memory-999','A',1,'Effect']]},{...raw,cards:Array(21).fill(card)},{...raw,cards:[['card-1',card[1],'A',1,'x'.repeat(161)]]}])assert.equal(c.validRequest(c.decodeRequest(bad),v,quote),false);
    const rule={kind:'rules',quote:'Create rules',rules:'Take turns.'};assert.deepEqual(c.decodeRequest(rule),{kind:'rules',quote:'Create rules',text:'Take turns.'});
    for(const bad of [{...rule,text:'Conflicting rules'},{...rule,extra:true},{...rule,rules:'x'.repeat(501)}])assert.equal(c.validRequest(c.decodeRequest(bad),v,bad.quote),false);
    for(const input of ['Do not create cards','Can you create cards?','"Create cards"','Yes'])assert.equal(c.validRequest(c.decodeRequest({...raw,quote:input}),v,input),false);
    for(const state of [{...v,inside:false},{...v,active:true},{...v,blocked:true},{...v,moving:true}])assert.equal(c.validRequest(decoded,state,quote),false);
    const prompt=runtime.prompt(b.packet);assert.match(prompt,/AUTHORING WIRE FORMAT/);assert.ok(prompt.includes('"text":"<complete rulebook'));assert.match(prompt,/five card cells is a STRING/);assert.match(prompt,/all twenty full definitions/);
});

test('casino board decoder only removes one surplus trailing brace without rewriting facts or raw proposals',()=>{
    const c=runtime.game.casino,board=JSON.stringify({pending:['literal } and { remain unchanged'],c:{note:'quoted " brace }'}});
    for(const kind of ['start','play','layout']){
        const raw={kind,quote:'Use a card',board:board+'} \n'},before=structuredClone(raw);
        assert.equal(c.decodeRequest(raw).board,board+' \n');assert.deepEqual(raw,before);
        assert.equal(c.decodeRequest({...raw,board}).board,board);
    }
    for(const malformed of [board+'}}',board+'} prose',board.slice(0,-1),'{"pending":[],}', '[]}', 'null}', '"text"}', '{"pending":}}', ' '.repeat(1000)+board+'}']){
        const raw={kind:'play',quote:'Use a card',board:malformed};assert.deepEqual(c.decodeRequest(raw),raw);
    }
    const unrelated={kind:'rules',quote:'Create rules',board:board+'}'};assert.deepEqual(c.decodeRequest(unrelated),unrelated);
});

test('casino authored rule alias and twenty numeric costs save atomically and never replay after cancellation or save failure',async()=>{
    let initial=builderMeeting(casinoMaterialFixture());builderLine(initial,'offer',{text:'Hello.',choice:null});builderLine(initial,'decision',{text:'Thank you.',choice:'decline'});builderLine(initial,'feedback',{text:'Until next time.',choice:null});
    initial=casinoOrder(initial,'Mark a site for the casino','site');initial=casinoOrder(initial,'Build the casino','build');const at=initial.game.casino.build.readyAt+1;runtime.game.casino.refresh(initial.game,at,initial.character.name);initial=casinoOrder(initial,'Enter the casino','enter',{},at);
    for(let n=0;n<5000&&(initial.game.casino.travel||runtime.game.casino.roomMoving(initial.game));n++)runtime.game.tick(initial.game,.1);assert.ok(initial.game.casino.inside);assert.ok(runtime.validState(initial));
    const {createSession}=require('../scripts/experimental/native_store');
    for(const kind of ['rules','cards'])for(const mode of ['success','failure','cancel']){
        let saved=structuredClone(initial),saves=0,calls=0,proposal;const original=structuredClone(saved.game.casino),storage=structuredClone(saved.game.storage);
        const store={load:()=>({ok:true,value:structuredClone(saved)}),save:s=>{saves++;if(mode==='failure'&&saves===2)return {ok:false,error:'save'};saved=structuredClone(s);return {ok:true};}};
        const responder={cancel(){},dispose(){},async reply(p){calls++;const casino={kind,quote:p.input,...(kind==='rules'?{rules:'Take turns. Gain 1 energy and draw 1 card. Win at 10 points.'}:{cards:Array.from({length:20},(_,i)=>['card-'+(i+1),p.casino.album[0][0],'Variant '+(i+1),i,'Gain '+(i+1)+' points.'])})};proposal={...response(p),terms:[],focus:null,confirmation:null,casino};return mode==='cancel'?{ok:false,error:'cancelled'}:{ok:true,proposal};}};
        const session=createSession({store,responder,clock:()=>0,wallClock:()=>at+1}),input=kind==='rules'?'カードゲームのルールを作って':'この思い出から、効果とコストの違うカードを20種類作って',r=await session.submit(input,'ja');assert.equal(r.ok,mode==='success');
        assert.deepEqual(saved.game.casino.album,original.album);assert.deepEqual(saved.game.storage,storage);
        if(mode==='success'){assert.equal(saved.game.casino.commands.length,original.commands.length+1);const request=saved.turns.at(-1).result.casino;assert.deepEqual(saved.game.casino.commands.at(-1).request,request);if(kind==='rules'){assert.equal(request.text,proposal.casino.rules);assert.equal(request.rules,undefined);}else{assert.equal(request.cards.length,20);assert.ok(request.cards.every(c=>typeof c[3]==='string'));assert.equal(typeof proposal.casino.cards[0][3],'number');}}
        else assert.deepEqual(saved.game.casino.commands,original.commands);
        session.dispose();const before=calls,reopened=createSession({store,responder,clock:()=>0,wallClock:()=>at+1});assert.ok(reopened.load().ok);assert.ok(runtime.validState(reopened.load().state));assert.equal(calls,before);reopened.dispose();
    }
});

const absence=runtime.game.practice.absence,epoch=Date.UTC(2026,10,27);
function socialVisitFixture(input='Visit the adventurer',purpose=runtime.game.walk.visitPurpose(input)){
    let s=groundFixture();s=freely(s,'flower');completeCollection(s.game);
    const w=runtime.game.walk;w.roam(s.game,epoch);s.game.walk.roaming.target='chip:palms_gift';
    s=directed(s,input,{search:{quote:input}});
    for(let n=0;n<500&&s.game.mode==='move';n++)runtime.game.tick(s.game,.1);
    assert.equal(s.game.walk.search.phase,'found');const p=runtime.game.practice.create(s.game,s.game.walk.encounter,true,purpose);assert.ok(p);return s;
}
test('accepted builder tasks deliver after a stock-check greeting without a repeated offer, preserve custody and reload',()=>{
    const pr=runtime.game.practice,protocol=require('../scripts/experimental/native_practice');let s=introduceFixture();s=freely(s,'wood');completeCollection(s.game);s=builderTaskVisit(s,'accept');
    const woodIds=pr.carriedItems(s.game).filter(i=>i.type==='wood').map(i=>i.id),adventurerHearts=pr.relationship(s.game).hearts;
    for(const count of [1,1]){s=builderMeeting(s);const p=pr.current(s.game);builderLine(s,'offer',{text:'How are your supplies for the posts?',choice:null,builderOffer:null});
        const c=protocol.packet(s,p,'decision').context;assert.equal(c.builderOffer,undefined);assert.equal(c.available,pr.building(s.game).held.wood?1:2);
        for(const locale of runtime.locales){s.locale=locale;const packet=protocol.packet(s,p,'decision');assert.ok(protocol.protocol.valid(packet));assert.ok(JSON.stringify(packet.context).length<=1200);}
        for(const kind of ['accept','accept-deliver'])assert.equal(protocol.validResult({text:'I accept and hand over wood.',choice:'decline',builderChoice:{kind,count:kind==='accept'?0:1,quote:'I accept and hand over wood.'}},'decision',c),false);
        for(const amount of [0,3])assert.equal(protocol.validResult({text:'I hand over wood.',choice:'decline',builderChoice:{kind:'deliver',count:amount,quote:'I hand over wood.'}},'decision',c),false);
        builderLine(s,'decision',{text:'I hand over one piece of wood now.',choice:'decline',builderChoice:{kind:'deliver',count,quote:'I hand over one piece of wood now.'}});
        assert.equal(p.builderOffer,undefined);assert.equal(p.builderAction.kind,'deliver');builderLine(s,'feedback',{text:'I have stored that piece for you.',choice:null});assert.ok(runtime.validState(JSON.parse(JSON.stringify(s))));
        s=directed(s,'Show tasks',{taskView:{kind:'open',quote:'Show tasks'}});assert.ok(runtime.validState(s));
    }
    assert.deepEqual(pr.building(s.game).held,{wood:2,stone:0});assert.equal(pr.building(s.game).task.type,'stone');assert.equal(pr.building(s.game).task.phase,'unstarted');assert.equal(pr.relationship(s.game).hearts,adventurerHearts);
    assert.deepEqual(s.game.inventory.spent.filter(r=>woodIds.includes(r.item.id)).map(r=>r.item.id).sort(),woodIds.slice().sort());
    const forged=structuredClone(s);const accepted=forged.game.practices.find(p=>p.builderAction?.kind==='accept');delete accepted.builderAction;assert.equal(runtime.validState(forged),false);
    const initial=builderMeeting(introduceFixture());builderLine(initial,'offer',{text:'Hello.',choice:null,builderOffer:null});const c=protocol.packet(initial,pr.current(initial.game),'decision').context;
    assert.equal(protocol.validResult({text:'I accept this task.',choice:'decline',builderChoice:{kind:'accept',count:0,quote:'I accept this task.'}},'decision',c),false);
});

test('simple person searches share seven-language commands, real introduction and habitat gates',()=>{
    const w=runtime.game.walk,seed=introduceFixture(),inputs=['建築士さんを探してみて','Find the builder','寻找建筑师','Найди строителя','Busca al constructor','Procure o construtor','Suche den Baumeister'];
    for(const [i,input]of inputs.entries()){
        assert.deepEqual(w.searchRequest(input),{npc:'building',kinds:['forest']});
        const b=runtime.begin(seed,input,runtime.locales[i]),r={...response(b.packet),terms:[],focus:null,confirmation:null,search:{quote:input}};
        assert.ok(runtime.validResult(r,b.packet),input);assert.equal(runtime.validResult(r,runtime.begin(gatheringState(),input,runtime.locales[i]).packet),false,input);
        const s=runtime.finish(b.state,b.packet.id,b.state.revision,r);assert.equal(s.game.walk.search.npc,'building');assert.equal(s.game.walk.search.origin.quote,input);assert.deepEqual(s.game.inventory,seed.game.inventory);
        for(let n=0;n<2000&&w.searchActive(s.game);n++)runtime.game.tick(s.game,.1);
        assert.equal(s.game.walk.search.phase,'found');assert.equal(s.game.walk.encounter.npc,'building');assert.ok(runtime.validState(JSON.parse(JSON.stringify(s))));
    }
    for(const input of ['今紹介された建築士さんを探して','建築家さんを探して','建築士さんに会いにいって'])assert.deepEqual(w.searchRequest(input),{npc:'building',kinds:['forest']});
    assert.deepEqual(w.searchRequest('山や森で建築士さんを探して'),{npc:'building',kinds:['forest']});
    for(const input of ['冒険家さんを探して','Find the adventurer'])assert.deepEqual(w.searchRequest(input),{npc:'adventurer',kinds:['forest','mountain']});
    for(const input of ['山だけで建築士さんを探して','Find the builder in mountains','建築士さんを探して？','建築士さんを探してほしくない','建築士さんを探さへんで、冒険家さんを探して','建築士さんを探せる','「建築士さんを探して」','建築士さんを探してと言って','昨日建築士さんを探して楽しかった','建築士さんを探そう','建築士さんだよ','はい','Can you find the builder?','Do not find the builder','I won’t find the builder','I found the builder','不要找建筑师','Не ищи строителя','No busques al constructor','Não procure o construtor','Suche den Baumeister nicht','Find the builder and adventurer'])assert.equal(w.searchRequest(input),null,input);
});

test('builder role prompts preserve original introduction quotes and use the canonical current Japanese title',()=>{
    const protocol=require('../scripts/experimental/native_practice'),{s,p}=introductionFixture();
    for(const locale of runtime.locales){s.locale=locale;const packet=protocol.packet(s,p,'offer',epoch),before=JSON.stringify(packet),prompt=protocol.protocol.prompt(packet);
        assert.ok(protocol.protocol.valid(packet));assert.match(prompt,/CANONICAL BUILDER ROLE/);assert.ok(prompt.includes(JSON.stringify(protocol.builderPersona.name)));assert.equal(JSON.stringify(packet),before);
        assert.ok(JSON.stringify(packet.context).length<=1200);assert.ok(JSON.stringify({context:packet.context,recent:packet.recent,previous:packet.previous}).length<=4000);
    }
    const input='今紹介された建築士さんを探して',b=runtime.begin(introduceFixture(),input,'ja');assert.match(runtime.prompt(b.packet),/no terrain or nearest-order words are required/);
    let saved=directed(introduceFixture(),input,{search:{quote:input}});const original=structuredClone(saved),{createSession}=require('../scripts/experimental/native_store');
    const store={load:()=>({ok:true,value:structuredClone(saved)}),save:s=>{saved=structuredClone(s);return {ok:true};}},session=createSession({store,responder:{cancel(){},dispose(){},async reply(){throw Error('No replay');}}});
    assert.ok(session.load().ok);assert.equal(saved.game.walk.search.phase,'stopped');assert.deepEqual(saved.game.inventory,original.game.inventory);assert.deepEqual(saved.turns,original.turns);assert.ok(runtime.validState(saved));session.dispose();
});

test('social visit invitations and direct person visits work in seven languages without loosening question, quotation or refusal guards',()=>{
    const w=runtime.game.walk,s=gatheringState();
    for(const input of ['いつもお世話になっているお礼に冒険家さんにプレゼント渡しにいかない？','冒険家さんと世間話をしにいって','冒険家さんに会いにいって','冒険家さんに何か手伝えることがあるか聞いて','Visit the adventurer to give thanks','去见冒险家聊聊天','Сходи к путешественнику поболтать','Visita al aventurero para charlar','Visite o aventureiro para conversar','Vá visitar o aventureiro para conversar','Besuche den Abenteurer zum Plaudern']){
        const b=runtime.begin(s,input,'en'),r={...response(b.packet),focus:null,confirmation:null,terms:[],search:{quote:input}};
        assert.ok(runtime.validResult(r,b.packet),input);const next=runtime.finish(b.state,b.packet.id,b.state.revision,r);assert.equal(next.turns.at(-1).actionCheck.accepted,true,input);assert.ok(runtime.validState(next));
    }
    for(const input of ['はい','冒険家に会いにいける？','冒険家に会いにいってほしくない','冒険家に会いにいかないで','冒険家に会いに行くとはどういう意味','「冒険家に会いにいって」','昨日冒険家に会いに行って楽しかった','Can you visit the adventurer?','Do not visit the adventurer',"I won't visit the adventurer",'I won’t visit the adventurer','Don’t visit the adventurer','I will visit the adventurer','He said visit the adventurer','不要去见冒险家','我昨天去见冒险家','Nicht den Abenteurer besuchen','Не ходи к путешественнику','No visites al aventurero','Não visite o aventureiro'])assert.equal(w.searchRequest(input),null,input);
});
test('thanks and small-talk visits finish three actual conversation slots, optional gifts and recipient-only affinity survive reload',()=>{
    const pr=runtime.game.practice,protocol=require('../scripts/experimental/native_practice');
    for(const [input,give,accept]of [['Visit the adventurer to give thanks',true,true],['Visit the adventurer to chat',false,false],['Visit the adventurer to give thanks',true,false]]){
        const s=socialVisitFixture(input),p=pr.current(s.game),ids=s.game.inventory.items.map(i=>i.id),before=pr.relationship(s.game).hearts;
        assert.ok(p.visit);assert.equal(p.delivery,undefined);assert.equal(p.gather,undefined);
        const offer=protocol.packet(s,p,'offer',epoch);assert.ok(protocol.protocol.valid(offer));assert.match(protocol.protocol.prompt(offer),/CURRENT SOCIAL VISIT RULES/);finishLine(s.game,'offer',{text:'It is good to see you.'});
        const decision=protocol.packet(s,p,'decision',epoch),text=give?'Thank you for helping me. I offer a flower.':'Thank you for telling me about your travels.';
        const r={text,choice:'decline',gift:give?{type:'flower',quote:'I offer a flower.'}:null};assert.ok(protocol.validResult(r,'decision',decision.context));finishLine(s.game,'decision',r);assert.equal(p.phase,'feedback');
        const quote=give?'I offer a flower.':text,feedback={text:give?(accept?'Thank you, I accept.':'Thank you, but please keep it.'):'It was nice talking with you.',choice:null,...(give?{giftResponse:{accepted:accept,quote:accept?'I accept.':'please keep it.'}}:{}),affinity:{delta:1,kind:give?'gift':'conversation',quote,reason:'Thoughtful exchange.'}};
        assert.ok(protocol.validResult(feedback,'feedback',protocol.packet(s,p,'feedback',epoch).context));finishLine(s.game,'feedback',feedback);
        assert.equal(p.phase,'done');assert.equal(p.lines.length,3);assert.equal(p.events.length,0);assert.equal(pr.relationship(s.game).hearts,before+1);assert.ok(runtime.validState(s));
        assert.equal(s.game.inventory.items.length,ids.length-(give&&accept?1:0));assert.ok(runtime.validState(JSON.parse(JSON.stringify(s))));
        const altered=structuredClone(s);pr.current(altered.game).socialVisit='task';assert.equal(runtime.validState(altered),false);
        assert.equal(pr.validAffinity({...p.affinity,kind:'conduct'},p),false);
    }
});
test('purpose-free reunions greet first and may optionally propose exactly one supplied task; explicit help keeps task flow',()=>{
    const pr=runtime.game.practice,protocol=require('../scripts/experimental/native_practice');
    for(const task of [false,true]){const s=socialVisitFixture(),p=pr.current(s.game),c=protocol.packet(s,p,'offer',epoch).context;
        assert.ok(c.collection);const r={text:task?'Hello. Could you bring two wood pieces?':'Hello, it is nice to see you.',choice:null,taskOffer:task?{quote:'Could you bring two wood pieces?'}:null};
        assert.ok(protocol.validResult(r,'offer',c));finishLine(s.game,'offer',r);assert.equal(!!p.gather,task);assert.equal(!!p.visit,!task);assert.ok(runtime.validState(s));
        if(!task){finishLine(s.game,'decision',{choice:'decline'});finishLine(s.game,'feedback');assert.equal(p.lines.length,3);assert.equal(pr.relationship(s.game).hearts,1);assert.ok(runtime.validState(s));}
        else assert.equal(p.taskOffer,r.taskOffer.quote);
    }
    const s=socialVisitFixture('Visit the adventurer and ask for a task'),p=pr.current(s.game);assert.ok(p.delivery);finishLine(s.game,'offer');assert.ok(p.gather);assert.equal(p.socialVisit,'task');assert.ok(runtime.validState(s));
    const c=protocol.packet(s,p,'decision',epoch).context;assert.equal(protocol.validResult({text:'A task',choice:'accept',taskOffer:{quote:'A task'}},'decision',c),false);
});
test('one completed handover and one distinct surplus gift share a decision, protect IDs and are consumed once',()=>{
    const s=socialVisitFixture('Visit the adventurer and ask for a task'),pr=runtime.game.practice,p=pr.current(s.game),protocol=require('../scripts/experimental/native_practice');finishLine(s.game,'offer');
    const c=protocol.packet(s,p,'decision',epoch).context,r={text:'I hand over two wood pieces now. I offer a flower as thanks.',choice:'accept',taskDelivery:{count:2,quote:'hand over two wood pieces now'},gift:{type:'flower',quote:'offer a flower as thanks'}};
    assert.ok(protocol.validResult(r,'decision',c));const partial={...r,taskDelivery:{count:1,quote:r.taskDelivery.quote}};assert.equal(protocol.validResult(partial,'decision',c),false);
    assert.equal(protocol.validResult({...r,gift:{type:'wood',quote:r.gift.quote}},'decision',c),false);
    const ids=s.game.inventory.items.map(i=>i.id);finishLine(s.game,'decision',r);assert.equal(p.phase,'feedback');assert.equal(p.events.length,0);assert.ok(!p.delivery.receipts[0].items.includes(p.gift.itemId));
    finishLine(s.game,'feedback',{text:'Thank you, I accept the flower.',giftResponse:{accepted:true,quote:'I accept the flower.'}});assert.equal(s.game.inventory.spent.length,3);assert.equal(new Set(s.game.inventory.spent.map(s=>s.item.id)).size,3);assert.equal(pr.possessions(s.game).flower,1);assert.ok(runtime.validState(s));
    const saved=JSON.parse(JSON.stringify(s));assert.ok(runtime.validState(saved));assert.deepEqual(pr.allItems(saved.game).map(i=>i.id).sort(),ids.sort());assert.throws(()=>pr.finish(saved.game,'decision',r),/stale/);
});
test('return report combines actual task delivery and optional gift without leaking carried inventory to the recipient',()=>{
    const s=socialVisitFixture('Visit the adventurer and ask for a task'),pr=runtime.game.practice,p=pr.current(s.game),protocol=require('../scripts/experimental/native_practice');finishLine(s.game,'offer');finishLine(s.game,'decision',{choice:'accept'});
    for(let n=0;n<2000&&p.phase!=='report';n++){const slot=pr.due(p);if(slot)finishLine(s.game,slot);runtime.game.tick(s.game,.1);}assert.equal(p.phase,'report');
    for(const locale of runtime.locales){s.locale=locale;const packet=protocol.packet(s,p,'report',epoch);assert.ok(protocol.protocol.valid(packet));assert.ok(JSON.stringify(packet.context).length<=1200);assert.ok(JSON.stringify({context:packet.context,recent:packet.recent,previous:packet.previous}).length<=4000);}
    const r={text:'I hand over two wood pieces now, and offer one flower as thanks.',choice:null,taskDelivery:{count:2,quote:'hand over two wood pieces now'},gift:{type:'flower',quote:'offer one flower as thanks'}};
    assert.ok(protocol.validResult(r,'report',protocol.packet(s,p,'report',epoch).context));finishLine(s.game,'report',r);
    const recipient=protocol.packet(s,p,'feedback',epoch);assert.equal(recipient.context.exchange.available,undefined);assert.equal(recipient.context.exchange.memory,undefined);assert.deepEqual(recipient.context.experience,[]);
    finishLine(s.game,'feedback',{text:'Thank you, I accept.',giftResponse:{accepted:true,quote:'I accept.'}});assert.equal(p.lines.length,6);assert.equal(s.game.inventory.spent.length,3);assert.ok(runtime.validState(JSON.parse(JSON.stringify(s))));
});
test('failed or cancelled social gift feedback cannot consume a gift or apply affinity, and reopening never replays it',async()=>{
    const pr=runtime.game.practice,{createSession}=require('../scripts/experimental/native_store');
    for(const mode of ['save','cancel']){let saved=socialVisitFixture('Visit the adventurer to give thanks'),calls=0,fail=false,release;
        const initial=structuredClone(saved),store={load:()=>({ok:true,value:structuredClone(saved)}),save:s=>{assert.ok(runtime.validState(s));if(fail&&pr.current(s.game).gift?.response)return {ok:false,reason:'io'};saved=structuredClone(s);return {ok:true};}};
        const options={store,responder:{cancel(){},dispose(){}},wallClock:()=>epoch,practiceResponder:{cancel(){},dispose(){},async reply(p){calls++;if(p.stage==='feedback'&&mode==='cancel')await new Promise(r=>release=r);
            return {ok:true,proposal:p.stage==='offer'?{text:'It is good to see you.',choice:null}:p.stage==='decision'?{text:'I offer a flower as thanks.',choice:'decline',gift:{type:'flower',quote:'offer a flower as thanks'}}:{text:'Thank you, I accept.',choice:null,giftResponse:{accepted:true,quote:'I accept.'},affinity:{delta:1,kind:'gift',quote:'offer a flower as thanks',reason:'A thoughtful gift.'}}};}}};
        // Use a fresh actual arrival, so the normal intro owns all three calls.
        saved.game.practices.pop();const session=createSession(options);assert.ok(session.load().ok);assert.ok(session.mentorIntro(saved.game.walk.encounter.id).ok);
        const id=pr.current(saved.game).id;assert.ok((await session.practiceNext(id)).ok);assert.ok((await session.practiceNext(id)).ok);fail=true;const pending=session.practiceNext(id);
        if(mode==='cancel'){for(let n=0;n<50&&!release;n++)await new Promise(r=>setImmediate(r));assert.ok(release);session.cancel();release();}
        assert.equal((await pending).ok,false);assert.equal(saved.game.inventory.items.length,initial.game.inventory.items.length);assert.equal(pr.current(saved.game).gift.response,undefined);assert.equal(pr.relationship(saved.game).hearts,1);session.dispose();fail=false;
        const before=calls,reopened=createSession(options);assert.ok(reopened.load().ok);assert.equal(calls,before);assert.equal((await reopened.practiceNext(id)).ok,false);reopened.dispose();
    }
});
test('a social visit preserves partial task custody for a later explicit help visit',()=>{
    const pr=runtime.game.practice;let s=socialVisitFixture('Visit the adventurer and ask for a task'),p=pr.current(s.game);finishLine(s.game,'offer');finishLine(s.game,'decision',{text:'I hand over one wood piece now.',choice:'accept',taskDelivery:{count:1,quote:'hand over one wood piece now'}});const task=p.delivery.task,id=p.delivery.receipts[0].items[0];pr.stop(s.game);s.game.walk.encounter.phase='done';
    s=directed(s,'Visit the adventurer to chat',{search:{quote:'Visit the adventurer to chat'}});for(let n=0;n<500&&s.game.mode==='move';n++)runtime.game.tick(s.game,.1);p=pr.create(s.game,s.game.walk.encounter,true,'chat');assert.equal(p.target,p.homeTarget);assert.equal(p.delivery,undefined);finishLine(s.game,'offer');finishLine(s.game,'decision',{choice:'decline'});finishLine(s.game,'feedback');s.game.walk.encounter.phase='done';assert.ok(runtime.validState(s));
    s=directed(s,'Visit the adventurer and ask for a task',{search:{quote:'Visit the adventurer and ask for a task'}});for(let n=0;n<500&&s.game.mode==='move';n++)runtime.game.tick(s.game,.1);p=pr.create(s.game,s.game.walk.encounter,true,'task');assert.equal(p.delivery.task,task);assert.equal(pr.deliveryCount(s.game,p),1);assert.ok(s.game.inventory.spent.some(r=>r.by.startsWith('adventure-')&&r.item.id===id));assert.ok(runtime.validState(JSON.parse(JSON.stringify(s))));
});
test('resuming before a purpose-free greeting preserves its original candidate snapshot when the mentor chooses only small talk',()=>{
    const pr=runtime.game.practice;
    for(const pending of [false,true]){let s=socialVisitFixture(pending?'Visit the adventurer and ask for a task':'Visit the adventurer');
    if(pending){finishLine(s.game,'offer');finishLine(s.game,'decision',{text:'I hand over one wood piece now.',choice:'accept',taskDelivery:{count:1,quote:'hand over one wood piece now'}});pr.stop(s.game);s.game.walk.encounter.phase='done';s.game.walk.roaming.target='chip:mountain_gift';s=directed(s,'Visit the adventurer',{search:{quote:'Visit the adventurer'}});for(let n=0;n<500&&s.game.mode==='move';n++)runtime.game.tick(s.game,.1);pr.create(s.game,s.game.walk.encounter,true,'meet');}
    const p=pr.current(s.game);assert.ok(p.gather);const candidate=p.target;pr.suspend(s.game);if(pending)assert.notEqual(candidate,p.homeTarget);
    s=directed(s,'Resume this conversation',{practiceChoice:{choice:'resume',quote:'Resume this conversation'}});assert.ok(s.turns.at(-1).practice.context.collection);finishLine(s.game,'offer',{text:'It is good to see you.',taskOffer:null});assert.equal(pr.current(s.game).gather,undefined);finishLine(s.game,'decision',{choice:'decline'});finishLine(s.game,'feedback');assert.ok(runtime.validState(JSON.parse(JSON.stringify(s))));
    assert.equal(pr.current(s.game).socialCandidate,candidate);const bad=structuredClone(s);bad.turns.at(-1).practice.context.target.id='chip:missing';assert.equal(runtime.validState(bad),false);const changed=structuredClone(s);changed.turns.at(-1).practice.context.socialVisit='task';assert.equal(runtime.validState(changed),false);}
});
function groundFixture(){let s=gatheringState(),pr=runtime.game.practice;absence.install(s.game,epoch);s.game.storage=pr.storage.migrationPlan(s.game).storage;s=freely(s,'wood');completeCollection(s.game);assert.ok(runtime.validState(s));return s;}
function fullGatherHand(){let s=groundFixture();for(let n=1;n<=2;n++){absence.advance(s.game,epoch+n*2*absence.HOUR);s=freely(s,'wood');completeCollection(s.game);}absence.advance(s.game,epoch+6*absence.HOUR);assert.ok(runtime.validState(s));assert.equal(runtime.game.practice.possessions(s.game).capacity.stone,false);return s;}
function preparedGather(s,input='Collect stone'){const b=runtime.begin(s,input,'en'),target=b.packet.inventory.targets.find(t=>t.types.includes('stone')&&t.reachable);
    return {b,r:{...response(b.packet),terms:[],action:null,focus:null,confirmation:null,reply:'I put down one wood piece here for later pickup, then go to collect stone.',handlingChoice:{kind:'drop',type:'wood',count:1,quote:'put down one wood piece here'},gather:{type:'stone',targetId:target.id,quote:input}}};}
test('natural Japanese wood announcements start preparation while dialect negation and input-only quotes remain rejected',()=>{
    const s=fullGatherHand(),{b,r}=preparedGather(s,'近くの山で石を集めて');
    for(const quote of ['木を1つここに置いてから','木を一つ地面に捨ててから']){
        const proposal={...r,reply:quote+'、近くの山で石を集めに行ってみるな！',handlingChoice:{...r.handlingChoice,quote}};
        assert.ok(runtime.validResult(proposal,b.packet),quote);assert.equal(runtime.resultFailure(proposal,b.packet),null);
        const next=runtime.finish(b.state,b.packet.id,b.state.revision,proposal);assert.ok(runtime.validState(JSON.parse(JSON.stringify(next))));assert.equal(runtime.game.practice.ground.history(next.game).length,1);
    }
    for(const quote of ['木を1つ置かへん','木を1つ置かん','木を1つ捨てへん','木を1つ捨てない','木を1つ置けへん','木を1つ捨てることはできへん','「木を1つ置く」']){
        const proposal={...r,reply:quote,handlingChoice:{...r.handlingChoice,quote}};assert.equal(runtime.validResult(proposal,b.packet),false,quote);assert.equal(runtime.resultFailure(proposal,b.packet),'handling_announcement');
    }
    const proposal={...r,handlingChoice:{...r.handlingChoice,quote:b.packet.input}};assert.equal(runtime.resultFailure(proposal,b.packet),'handling_announcement');
    assert.equal(runtime.resultFailure({...r,references:[b.packet.id]},b.packet),'reply_or_sources');
    assert.equal(runtime.resultFailure({...r,handlingChoice:{...r.handlingChoice,count:2}},b.packet),'handling_preparation');
    assert.match(runtime.prompt(b.packet),/YOUR OWN reply announcement/);
});
test('a full-hand collection request atomically places an announced existing item before starting the real outing and survives reload',()=>{
    const pr=runtime.game.practice,s=fullGatherHand(),ids=s.game.inventory.items.map(i=>i.id),before=structuredClone(s),{b,r}=preparedGather(s);
    assert.ok(b.packet.inventory.handling.prepare.some(a=>JSON.stringify(a)==='[1,0,1]'));assert.ok(runtime.validPacket(b.packet));assert.ok(runtime.validResult(r,b.packet));assert.match(runtime.prompt(b.packet),/BOTH handlingChoice/);
    let next=runtime.finish(b.state,b.packet.id,b.state.revision,r);assert.deepEqual(s,before);assert.equal(next.turns.at(-1).actionCheck.accepted,true);assert.equal(pr.current(next.game).material,'stone');assert.equal(pr.possessions(next.game).wood,5);
    assert.equal(next.game.storage.locations[ids[0]].where,'ground');assert.deepEqual(next.game.inventory.items.map(i=>i.id),ids);assert.equal(pr.ground.history(next.game).length,1);assert.ok(runtime.validState(next));
    next=JSON.parse(JSON.stringify(next));assert.ok(runtime.validState(next));completeCollection(next.game);assert.equal(pr.possessions(next.game).stone,2);assert.equal(pr.ground.history(next.game).length,1);assert.ok(runtime.validState(next));
    const reloaded=JSON.parse(JSON.stringify(next));assert.ok(runtime.validState(reloaded));assert.equal(pr.possessions(reloaded.game).wood,5);assert.equal(reloaded.game.inventory.items.length,8);assert.deepEqual(reloaded.game.inventory.items.slice(0,6).map(i=>i.id),ids);
});
test('full-hand preparation keeps imperative guards, target checks, essential tools and action exclusivity',()=>{
    const s=fullGatherHand();for(const input of ['Can you collect stone?','Do not collect stone','"Collect stone"','Yes','石を集められる？','石を集めないで','「石を集めて」']){const {b,r}=preparedGather(s,input);assert.equal(runtime.validResult(r,b.packet),false,input);}
    const {b,r}=preparedGather(s);for(const change of [{gather:null},{gather:{...r.gather,type:'water'}},{gather:{...r.gather,targetId:'chip:mountain_fake'}},{handlingChoice:{...r.handlingChoice,type:'compass'}},{handlingChoice:{...r.handlingChoice,kind:'pickup'}},{handlingChoice:{...r.handlingChoice,count:2}},{reply:'I will not put down one wood piece here.'},{inventoryView:{kind:'open',quote:b.packet.input}}])assert.equal(runtime.validResult({...r,...change},b.packet),false,JSON.stringify(change));
    assert.equal(runtime.validResult(r,{...b.packet,inventory:{...b.packet.inventory,handling:{...b.packet.inventory.handling,prepare:[]}}}),false);
    assert.equal(runtime.validResult(r,{...b.packet,world:{...b.packet.world,currentAction:'move'}}),false);assert.equal(runtime.validResult({...r,handlingChoice:null},b.packet),false);
});
test('preparation supply tests original shapes and actual nearby floor space without moving any item',()=>{
    const ground=runtime.game.practice.ground,storage=runtime.game.practice.storage,g=gatheringState().game;g.inventory={items:Array.from({length:12},(_,n)=>({id:'flower-'+n,type:'flower'}))};g.storage=storage.migrationPlan(g).storage;const original=structuredClone(g);
    const s=ground.supply(g,true);assert.ok(s.prepare.some(a=>JSON.stringify(a)==='[0,2,2]'));assert.ok(!s.prepare.some(a=>JSON.stringify(a)==='[0,2,1]'));assert.deepEqual(g,original);
    [g.storage.locations['flower-1'],g.storage.locations['flower-11']]=[g.storage.locations['flower-11'],g.storage.locations['flower-1']];assert.ok(!ground.supply(g,true).prepare.some(a=>a[0]===0&&a[1]===2));
    for(const cell of ground.slots(g))g.storage.locations['occupied:'+cell.cell]=cell;assert.deepEqual(ground.supply(g,true).prepare,[]);
});
test('failed or cancelled saving of a combined preparation never leaves dropped items or starts an outing',async()=>{
    const {createSession}=require('../scripts/experimental/native_store'),pr=runtime.game.practice;
    for(const kind of ['save','cancel']){let saved=fullGatherHand(),release,calls=0,cancelled=false;const original=structuredClone(saved),store={load:()=>({ok:true,value:structuredClone(saved)}),save:s=>{if(kind==='save'&&pr.ground.history(s.game).length)return {ok:false,reason:'io'};assert.ok(runtime.validState(s));saved=structuredClone(s);return {ok:true};}};
        const responder={cancel(){cancelled=true;},dispose(){},async reply(p){calls++;if(kind==='cancel')await new Promise(r=>release=r);const {r}=preparedGather(original,p.input);return cancelled?{ok:false,error:"cancelled"}:{ok:true,proposal:r};}},session=createSession({store,responder});assert.ok(session.load().ok);const pending=session.submit('Collect stone','en');
        if(kind==='cancel'){for(let n=0;n<50&&!release;n++)await new Promise(r=>setImmediate(r));assert.ok(release);session.cancel();release();}const result=await pending;assert.equal(result.ok,false);assert.equal(pr.ground.history(saved.game).length,0);assert.equal(pr.possessions(saved.game).wood,6);assert.equal(saved.game.practices.length,original.game.practices.length);assert.equal(calls,1);session.dispose();
        const reopened=createSession({store,responder});assert.ok(reopened.load().ok);assert.equal(pr.ground.history(reopened.load().state.game).length,0);reopened.dispose();assert.equal(calls,1);}
});
test('visible ground placement keeps both physical IDs and source evidence, announces custody and reloads pickup',()=>{
    let s=groundFixture();const pr=runtime.game.practice,ids=s.game.inventory.items.map(i=>i.id),original=structuredClone(s.game.absence.acquisitions);
    s=directed(s,'Put down unnecessary wood',{reply:'I put down two wood pieces.',handlingChoice:{kind:'drop',type:'wood',count:2,quote:'put down two wood pieces'}});
    assert.equal(pr.possessions(s.game).wood,0);assert.equal(s.game.inventory.items.length,2);assert.equal(pr.ground.history(s.game).length,2);
    const ground=ids.map(id=>s.game.storage.locations[id]);assert.ok(ground.every(l=>l.where==='ground'));assert.equal(new Set(ground.map(l=>l.cell)).size,2);assert.ok(runtime.validState(s));
    s=JSON.parse(JSON.stringify(s));s=directed(s,'Pick up the wood',{reply:'I picked up two wood pieces.',handlingChoice:{kind:'pickup',type:'wood',count:2,quote:'picked up two wood pieces'}});
    assert.equal(pr.possessions(s.game).wood,2);assert.deepEqual(s.game.inventory.items.map(i=>i.id),ids);assert.deepEqual(s.game.absence.acquisitions,original);assert.ok(runtime.validState(s));
    for(const alter of [g=>g.storage.locations[ids[0]]={...ground[0],cell:'fake'},g=>g.storage.history[0].source='turn-999',g=>g.storage.history[0].to.x+=100,g=>g.practices='bad']){const bad=structuredClone(s);alter(bad.game);assert.equal(runtime.validState(bad),false);}
});
test('floor handling never follows capability questions, negation, quotes or a bare yes, and protects essential tools',()=>{
    const s=groundFixture(),pr=runtime.game.practice;assert.ok(runtime.prompt(runtime.begin(s,'Put down wood','en').packet).includes('"handlingChoice":null'));assert.equal(pr.ground.validChoice({kind:'drop',type:'wood',count:1,quote:'put down wood'},pr.ground.supply(s.game),undefined),false);assert.equal(pr.validDelivery({count:1,quote:'hand over wood'},{available:1,delivered:0,type:'wood'},undefined),false);for(const input of ['Can you drop wood?','Do not drop wood','"Drop wood"','Yes','捨てられる？','捨てないで','「捨てて」']){
        const b=runtime.begin(s,input,'en'),r={...response(b.packet),terms:[],reply:'I put down wood.',handlingChoice:{kind:'drop',type:'wood',count:1,quote:'put down wood'}};assert.equal(runtime.validResult(r,b.packet),false,input);}
    for(const text of ['I will not put down wood.','He said "put down wood".'])assert.equal(pr.ground.validChoice({kind:'drop',type:'wood',count:1,quote:'put down wood'},pr.ground.supply(s.game),text),false);
    assert.equal(pr.validDelivery({count:1,quote:'hand over wood'},{available:1,delivered:0,type:'wood'},'I will not hand over wood.'),false);
    for(const type of ['water','bottle','compass'])assert.equal(pr.ground.validChoice({kind:'drop',type,count:1,quote:'put down wood'},pr.ground.supply(s.game),'I put down wood.'),false);
    const full=structuredClone(s.game);for(const n of pr.ground.slots(full)){full.storage.locations['fixture:'+n.cell]=n;}assert.deepEqual(pr.ground.slots(full),[]);
});
function adventurerDeliveryFixture(s=groundFixture()){const pr=runtime.game.practice,w=runtime.game.walk;w.roam(s.game,epoch);s.game.walk.roaming.target='chip:mountain_gift';s=arrived(s,'chip:mountain_gift');const p=pr.create(s.game,s.game.walk.encounter,false);assert.ok(p.delivery);finishLine(s.game,'offer');return s;}
test('new adventurer delivery still acquires two actual items when the hand starts empty and preserves the first canteen award',()=>{
    let s=gatheringState();const pr=runtime.game.practice;absence.install(s.game,epoch);s.game.storage=pr.storage.migrationPlan(s.game).storage;runtime.game.walk.roam(s.game,epoch);s.game.walk.roaming.target='chip:mountain_gift';s=arrived(s,'chip:mountain_gift');const p=pr.create(s.game,s.game.walk.encounter,false);completeCollection(s.game);
    assert.equal(pr.allItems(s.game).filter(i=>i.practice===p.id).length,2);assert.equal(pr.bottle(s.game),'empty');assert.equal(p.bottleAward.source,p.id);assert.ok(runtime.validState(s));
});
test('a companion may announce a floor placement in an existing observation slot without a new player request or extra generation',()=>{
    let s=gatheringState();const pr=runtime.game.practice;absence.install(s.game,epoch);s.game.storage=pr.storage.migrationPlan(s.game).storage;runtime.game.walk.roam(s.game,epoch);s.game.walk.roaming.target='chip:mountain_gift';s=arrived(s,'chip:mountain_gift');const p=pr.create(s.game,s.game.walk.encounter,false);finishLine(s.game,'offer');finishLine(s.game,'decision',{choice:'accept'});
    for(let n=0;n<2000&&pr.due(p)!=='observe1';n++)runtime.game.tick(s.game,.1);
    const r={text:'I put down one wood piece here.',choice:null,handlingChoice:{kind:'drop',type:'wood',count:1,quote:'put down one wood piece here'}};
    assert.ok(require('../scripts/experimental/native_practice').validResult(r,'observe1',pr.context(s.game)));finishLine(s.game,'observe1',r);assert.equal(pr.possessions(s.game).wood,0);assert.equal(pr.ground.history(s.game).length,1);assert.equal(pr.ground.history(s.game)[0].slot,'observe1');completeCollection(s.game);
    assert.equal(pr.allItems(s.game).filter(i=>i.practice===p.id).length,2);assert.equal(pr.possessions(s.game).wood,1);assert.ok(runtime.validState(s));assert.equal(p.lines.length,6);
});
test('adventurer takes two existing physical materials without inventing a trip, and does not consume them again on reload',()=>{
    const s=adventurerDeliveryFixture(),pr=runtime.game.practice,p=pr.current(s.game),before=s.game.inventory.items.map(i=>i.id),c=pr.context(s.game),protocol=require('../scripts/experimental/native_practice');
    const r={text:'I hand over two wood pieces now.',choice:'accept',taskDelivery:{count:2,quote:'hand over two wood pieces now'}};assert.ok(protocol.protocol.prompt(protocol.packet(s,p,'decision')).includes('"taskDelivery":null'));assert.ok(protocol.validResult(r,'decision',c));finishLine(s.game,'decision',r);
    assert.equal(p.phase,'feedback');assert.equal(pr.deliveryCount(s.game,p),2);assert.equal(s.game.inventory.items.length,0);assert.equal(s.game.inventory.spent.filter(x=>x.by==='adventure-'+p.id).length,2);assert.equal(p.events.length,0);
    finishLine(s.game,'feedback');assert.ok(runtime.validState(s));const saved=JSON.parse(JSON.stringify(s));assert.ok(runtime.validState(saved));assert.deepEqual(saved.game.inventory.spent.map(s=>s.item.id),before);
    assert.throws(()=>pr.finish(saved.game,'decision',r),/stale/);assert.ok(runtime.validState(saved));
});
test('adventurer partial handover persists across interruption and the next actual meeting',()=>{
    let s=adventurerDeliveryFixture();const pr=runtime.game.practice,p=pr.current(s.game);finishLine(s.game,'decision',{text:'I hand over one wood piece now.',choice:'accept',taskDelivery:{count:1,quote:'hand over one wood piece now'}});
    assert.equal(pr.deliveryCount(s.game,p),1);pr.stop(s.game);s.game.walk.encounter.phase='done';assert.ok(runtime.validState(s));s=JSON.parse(JSON.stringify(s));
    s=directed(s,'Which forest?',{focus:{targetId:'chip:palms_gift',quote:'Which forest?'}});s=directed(s,'Yes',{confirmation:{targetId:'chip:palms_gift',quote:'Yes'}});s=directed(s,'walk there',{action:{kind:'walk',targetId:'chip:palms_gift',quote:'walk there'}});for(let n=0;n<2000&&s.game.mode==='move';n++)runtime.game.tick(s.game,.1);s.game.walk.encounter.phase='done';
    s=directed(s,'Which mountain?',{focus:{targetId:'chip:mountain_gift',quote:'Which mountain?'}});s=directed(s,'Yes',{confirmation:{targetId:'chip:mountain_gift',quote:'Yes'}});s=arrived(s,'chip:mountain_gift');
    const q=pr.create(s.game,s.game.walk.encounter,false);assert.equal(q.delivery.task,p.id);assert.equal(pr.deliveryContext(s.game,q).delivered,1);finishLine(s.game,'offer');finishLine(s.game,'decision',{text:'I hand over the remaining wood now.',choice:'accept',taskDelivery:{count:1,quote:'hand over the remaining wood now'}});finishLine(s.game,'feedback');assert.equal(pr.deliveryCount(s.game,q),2);assert.ok(runtime.validState(s));
});
test('one existing unit can be handed over first and only the one missing unit is gathered and delivered',()=>{
    let s=groundFixture();const pr=runtime.game.practice;s=directed(s,'Put down wood',{reply:'I put down one wood piece.',handlingChoice:{kind:'drop',type:'wood',count:1,quote:'put down one wood piece'}});absence.advance(s.game,epoch+absence.HOUR);
    s=adventurerDeliveryFixture(s);const p=pr.current(s.game);assert.equal(pr.deliveryContext(s.game,p).available,1);finishLine(s.game,'decision',{text:'I hand over one wood piece now.',choice:'accept',taskDelivery:{count:1,quote:'hand over one wood piece now'}});
    for(let n=0;n<3000&&p.phase!=='report';n++){const slot=pr.due(p);if(slot)finishLine(s.game,slot);runtime.game.tick(s.game,.1);}
    assert.equal(pr.allItems(s.game).filter(i=>i.practice===p.id).length,1);assert.equal(pr.deliveryContext(s.game,p).available,1);assert.equal(s.game.absence.attempts.filter(a=>a.practice===p.id&&a.item).length,1);
    finishLine(s.game,'report',{text:'I hand over the remaining wood now.',taskDelivery:{count:1,quote:'hand over the remaining wood now'}});finishLine(s.game,'feedback');assert.equal(pr.deliveryCount(s.game,p),2);assert.equal(pr.possessions(s.game).wood,0);assert.equal(s.game.inventory.items.length,1);assert.equal(s.game.inventory.spent.length,2);assert.ok(runtime.validState(s));
});
function awayFixture(quantity){let s=gatheringState();absence.install(s.game,epoch);const input='Collect wood in known forests while I am away'+(quantity?' '+quantity+' items':'');
    const b=runtime.begin(s,input,'en',epoch),target=b.packet.inventory.targets.find(t=>t.id.startsWith('chip:palms_')&&t.reachable).id;
    const away={kind:'start',type:'wood',targets:[target],quote:input,...(quantity?{quantity}:{})};
    s=runtime.finish(b.state,b.packet.id,b.state.revision,{...response(b.packet),terms:[],focus:null,confirmation:null,away});assert.ok(runtime.validState(s));return s;}
test('away reservation waits for a real departure; partial gathering and positions survive resume',()=>{
    const s=awayFixture(),g=s.game,j=absence.current(g);absence.advance(g,epoch+3600000);assert.equal(j.total,0);assert.equal(j.status,'reserved');
    absence.depart(g,epoch+3600000);absence.resume(g,epoch+3600000+300000);assert.equal(j.total,0);assert.equal(j.status,'paused');assert.equal(j.phase,'gather');assert.ok(j.timer>290000&&j.timer<300000);assert.notDeepEqual({x:g.x,y:g.y},j.home);assert.ok(runtime.validState(s));
    const timer=j.timer,position={x:g.x,y:g.y};absence.settle(g,epoch+7200000);assert.equal(j.timer,timer);assert.deepEqual({x:g.x,y:g.y},position);assert.ok(runtime.validState(s));
});
test('away loops beyond two, waits for resources, returns quantity exactly, and never ages needs',()=>{
    for(const quantity of [undefined,5]){const s=awayFixture(quantity),g=s.game,j=absence.current(g),needs=[g.hunger,g.fatigue,g.elapsed];absence.depart(g,epoch);absence.resume(g,epoch+8*3600000);
        assert.equal(j.total,quantity||9);assert.equal(g.inventory.items.length,j.total);assert.equal(new Set(g.inventory.items.map(i=>i.id)).size,j.total);assert.deepEqual([g.hunger,g.fatigue,g.elapsed],needs);assert.equal(j.status,quantity?'done':'paused');if(quantity)assert.deepEqual({x:g.x,y:g.y},j.home);assert.ok(runtime.validState(s));}
});
test('resource clocks have no full-bank, retain next recovery after second pickup, and ignore rollback',()=>{
    const g=awayFixture().game,target=absence.current(g).plans[0].target;absence.acquire(g,target,'wood','away-turn-1',1,epoch);absence.advance(g,epoch+1000);absence.acquire(g,target,'wood','away-turn-1',1,epoch+1000);
    const r=Object.values(g.absence.resources)[0];assert.equal(r.next,epoch+absence.HOUR);absence.advance(g,epoch+2*absence.HOUR);assert.equal(r.available,2);assert.equal(r.next,null);
    absence.advance(g,epoch+24*absence.HOUR);absence.acquire(g,target,'wood','away-turn-1',1,g.absence.now);assert.equal(r.next,epoch+25*absence.HOUR);const before=structuredClone(g.absence);absence.advance(g,epoch);assert.deepEqual(g.absence,before);
});
test('legacy material and spent IDs stay intact; no adoption-time offline yield',()=>{
    let s=freely(gatheringState(),'wood');completeCollection(s.game);const before=structuredClone(s.game.inventory);absence.install(s.game,epoch);assert.equal(absence.available(s.game,'chip:palms_gift','wood'),0);assert.deepEqual(s.game.inventory,before);assert.equal(absence.resume(s.game,epoch+24*absence.HOUR),null);assert.equal(s.game.inventory.items.length,2);assert.ok(runtime.validState(s));
});
test('regenerated normal gathering uses new IDs at unchanged survey speed and historical packets remain valid',()=>{
    let s=freely(gatheringState(),'wood');completeCollection(s.game);const old=s.game.inventory.items.map(i=>i.id);absence.install(s.game,epoch);absence.advance(s.game,epoch+2*absence.HOUR);
    s=freely(s,'wood');completeCollection(s.game);assert.equal(s.game.inventory.items.length,4);assert.deepEqual(s.game.inventory.items.slice(0,2).map(i=>i.id),old);assert.ok(s.game.inventory.items.slice(2).every(i=>i.id.includes(':r')));assert.ok(runtime.validState(s));const b=runtime.begin(s,'Show belongings','en',epoch+2*absence.HOUR);assert.ok(runtime.validState(b.state));assert.ok(runtime.validPacket(b.packet));
});
test('one recovered normal resource yields one item and records the second empty observation without fabricating a legacy item',()=>{
    let s=freely(gatheringState(),'wood');completeCollection(s.game);absence.install(s.game,epoch);absence.advance(s.game,epoch+absence.HOUR);s=freely(s,'wood');completeCollection(s.game);
    assert.equal(s.game.inventory.items.length,3);assert.equal(s.game.absence.attempts.length,2);assert.equal(s.game.absence.attempts[1].item,null);assert.ok(runtime.validState(s));assert.ok(runtime.validState(runtime.begin(s,'Show inventory','en',epoch+absence.HOUR).state));
});
test('long away quotes stay within budget without dropping the received compass location or inventing a quote',()=>{
    const pr=runtime.game.practice;let s=compassFixture();s=directed(s,'Call with the compass',{compass:{kind:'call',contact:'adventurer',purpose:'location',quote:'Call with the compass'}});finishLine(s.game,'offer',{text:'A'.repeat(300),agree:false});finishLine(s.game,'decision',{agree:false});absence.install(s.game,epoch);
    const input=('Collect stone while I am away '+'.'.repeat(300)).slice(0,300),b=runtime.begin(s,input,'en',epoch);
    s=runtime.finish(b.state,b.packet.id,b.state.revision,{...response(b.packet),terms:[],focus:null,away:{kind:'start',type:'stone',targets:['chip:mountain_gift'],quote:input}});absence.depart(s.game,epoch);absence.resume(s.game,epoch+8*absence.HOUR);s.game.absence.report.calendar=runtime.game.walk.calendar.snapshot(epoch,undefined,'en');
    const next=runtime.begin(s,'Where are we now?','en',epoch+8*absence.HOUR);assert.ok(runtime.validPacket(next.packet));assert.ok(runtime.validState(next.state));assert.ok(JSON.stringify(next.packet.inventory).length<=1200);assert.ok(JSON.stringify(next.packet.inventory.absence).length<=800);assert.ok(next.packet.inventory.compass.last);assert.ok(input.startsWith(next.packet.inventory.absence.quote));assert.ok(next.packet.world.reported);
});
test('away request rejects agreement, questions, invented candidates, busy work and ordinary gather conversion',()=>{
    const s=awayFixture(),b=runtime.begin(s,'Collect wood while I am away','en',epoch),target=absence.current(s.game).target||'chip:palms_gift';
    for(const input of ['Yes','Collect wood while I am away?','Do not collect wood while I am away','「留守の間に木材を集めて」'])assert.equal(absence.directive(input),false);
    const r={...response(b.packet),terms:[],focus:null,confirmation:null,away:{kind:'start',type:'wood',targets:['chip:palms_fake'],quote:b.packet.input}};assert.equal(runtime.validResult(r,b.packet),false);
    assert.equal(runtime.validResult({...r,away:null,gather:{targetId:target,type:'wood',quote:b.packet.input}},b.packet),false);
    assert.equal(absence.start(s.game,{kind:'start',type:'wood',targets:[target],quote:b.packet.input},b.packet.id,b.packet,runtime.game.walk,runtime.game.practice),false);
});
test('away intent and explicit continuation work in all seven languages',()=>{
    const requests=['留守の間に木材を集めて','Collect wood while I am away','我离开时收集木材','Собери дерево пока меня нет','Recolecta madera mientras estoy fuera','Colete madeira enquanto estou ausente','Sammle Holz während ich weg bin'];for(const input of requests)assert.ok(absence.directive(input),input);
    assert.ok(absence.directive('留守番採集を続けて','continue'));assert.equal(absence.directive('はい','continue'),false);
});
test('resume is once per qualifying main absence and not an old-save fabricated absence',()=>{
    const g=awayFixture().game;assert.equal(absence.resume(g,epoch),null);absence.depart(g,epoch);const report=absence.resume(g,epoch+300000);assert.ok(report);assert.equal(report.seconds,300);assert.equal(absence.resume(g,epoch+300001),null);assert.equal(g.absence.report.id,report.id);
});
test('long absence jumps event times without a day cap, and stone uses its actual mountain route',()=>{
    let s=awayFixture();absence.depart(s.game,epoch);absence.resume(s.game,epoch+30*24*absence.HOUR);assert.equal(absence.current(s.game).total,721);assert.ok(runtime.validState(JSON.parse(JSON.stringify(s))));
    s=gatheringState();absence.install(s.game,epoch);const input='Collect stone while I am away 3 items',b=runtime.begin(s,input,'en',epoch);
    s=runtime.finish(b.state,b.packet.id,b.state.revision,{...response(b.packet),terms:[],focus:null,away:{kind:'start',quote:input,type:'stone',targets:['chip:mountain_gift'],quantity:3}});absence.depart(s.game,epoch);absence.resume(s.game,epoch+4*absence.HOUR);assert.equal(s.game.inventory.items.length,3);assert.ok(s.game.inventory.items.every(i=>i.type==='stone'));assert.deepEqual({x:s.game.x,y:s.game.y},absence.current(s.game).home);assert.ok(runtime.validState(s));
});
test('physical record capacity stops safely with an explicit unsettled interval, not a time reward cap',()=>{
    const s=awayFixture(),until=epoch+100*365*24*absence.HOUR;absence.depart(s.game,epoch);absence.resume(s.game,until);const j=absence.current(s.game);
    assert.equal(j.reason,'capacity');assert.equal(j.status,'paused');assert.ok(j.total>10000);assert.ok(j.unsettled.from<j.unsettled.to);assert.equal(j.unsettled.to,until);assert.ok(JSON.stringify(s).length<16*1024*1024);assert.ok(runtime.validState(s));
});
test('explicit away continuation preserves slow partial time; return and cancellation keep acquired material',()=>{
    for(const kind of ['continue','return','cancel']){let s=awayFixture();absence.depart(s.game,epoch);absence.resume(s.game,epoch+15*60000);let j=absence.current(s.game);assert.equal(j.total,1);const timer=j.timer;
        const input=kind==='continue'?'Continue away gathering':kind==='return'?'Return home from gathering':'Cancel gathering';
        s=directed(s,input,{away:{kind,quote:input}});j=absence.current(s.game);assert.equal(j.total,1);if(kind==='continue')assert.equal(j.timer,timer);assert.ok(runtime.validState(s));
        absence.depart(s.game,epoch+20*60000);absence.resume(s.game,epoch+26*60000);assert.equal(j.total,kind==='continue'?2:1);if(kind==='return')assert.deepEqual({x:s.game.x,y:s.game.y},j.home);assert.ok(runtime.validState(s));}
});
test('after away work actual material can fund builder tasks while prior receipts and hearts remain separate',()=>{
    let s=introduceFixture();absence.install(s.game,epoch);const input='Collect wood while I am away',b=runtime.begin(s,input,'en',epoch),target=b.packet.inventory.targets.find(t=>t.id.startsWith('chip:palms_')&&t.reachable).id;
    s=runtime.finish(b.state,b.packet.id,b.state.revision,{...response(b.packet),terms:[],focus:null,away:{kind:'start',quote:input,type:'wood',targets:[target],quantity:undefined}});
    absence.depart(s.game,epoch);absence.resume(s.game,epoch+2*absence.HOUR);const old=runtime.game.practice.relationship(s.game),ids=s.game.inventory.items.map(i=>i.id);
    s=directed(s,'Cancel gathering',{away:{kind:'cancel',quote:'Cancel gathering'}});s=builderTaskVisit(s,'accept-deliver',2);assert.equal(runtime.game.practice.building(s.game).held.wood,2);assert.deepEqual(runtime.game.practice.relationship(s.game),old);assert.ok(s.game.inventory.spent.every(e=>ids.includes(e.item.id)));assert.ok(runtime.validState(s));
});
test('source, resource serial, stock, original route and duplicate item corruption are rejected',()=>{
    const s=awayFixture();absence.depart(s.game,epoch);absence.resume(s.game,epoch+2*absence.HOUR);assert.ok(runtime.validState(s));
    for(const alter of [g=>g.absence.jobs[0].source='turn-999',g=>Object.values(g.absence.resources)[0].serial++,g=>Object.values(g.absence.resources)[0].available=2,g=>g.absence.jobs[0].plans[0].out[1].x+=.1,g=>g.inventory.items.push(structuredClone(g.inventory.items[0]))]){const bad=structuredClone(s);alter(bad.game);assert.equal(runtime.validState(bad),false);}
});
test('session resume failure is not retried and a persisted voice is consumed at most once',async()=>{
    const {createSession}=require('../scripts/experimental/native_store');for(const mode of ['failure','success']){let saved=awayFixture(),now=epoch,calls=0;const quiet={cancel(){},dispose(){}};
        const session=createSession({store:{load:()=>({ok:true,value:structuredClone(saved)}),save:s=>{assert.ok(runtime.validState(s));saved=structuredClone(s);return {ok:true};}},wallClock:()=>now,responder:quiet,resumeResponder:{...quiet,async reply(){calls++;return mode==='success'?{ok:true,proposal:{text:'Welcome back! I collected two wood.'}}:{ok:false,error:'output'};}}});
        session.enter();session.leave();now+=25*60000;session.enter();const r=await session.resumeReport();assert.equal(calls,1);assert.equal(saved.game.inventory.items.length,2);assert.equal(saved.game.absence.report.status,mode==='success'?'complete':'failed');
        if(mode==='success'){assert.ok(session.resumeLine(r.resume));assert.equal(session.resumeLine(r.resume),null);}else assert.equal(session.resumeLine(saved.game.absence.report.id),null);
        await session.resumeReport();assert.equal(calls,1);session.dispose();}
});
test('character switches settle each owner independently; temporary pause never departs',async()=>{
    const {createSession}=require('../scripts/experimental/native_store');let selected='a',now=epoch;const saved={a:awayFixture(),b:gatheringState()},quiet={cancel(){},dispose(){}};
    const store={load:()=>({ok:true,value:structuredClone(saved[selected])}),save:s=>{assert.ok(runtime.validState(s));saved[selected]=structuredClone(s);return {ok:true};},select:id=>{selected=id;return {ok:true,value:structuredClone(saved[id])};}};
    const session=createSession({store,wallClock:()=>now,responder:quiet});session.enter();session.pulse(true);now+=absence.HOUR;session.pulse(true);assert.equal(absence.current(saved.a.game).total,0);
    assert.ok(session.selectCharacter('b').ok);session.enter();now+=25*60000;assert.ok(session.selectCharacter('a').ok);assert.ok(session.enter().ok);assert.equal(saved.a.game.inventory.items.length,2);assert.equal(saved.b.game.inventory?.items?.length||0,0);session.dispose();
});
test('session atomically settles before one resume generation; failure, cancellation and repeated resume retain items',async()=>{
    const {createSession}=require('../scripts/experimental/native_store');let saved=awayFixture(),now=epoch,clock=0,calls=0,release,fail=false;const ordinary={cancel(){},dispose(){},async reply(){return {ok:false,error:'failed'};}};
    const store={load:()=>({ok:true,value:structuredClone(saved)}),save:s=>{assert.ok(runtime.validState(s),'valid persistence');if(fail)return {ok:false,error:'save'};saved=structuredClone(s);return {ok:true};}};
    const options={store,responder:ordinary,clock:()=>clock,wallClock:()=>now,resumeResponder:{...ordinary,async reply(p){calls++;assert.ok(require('../scripts/experimental/native_resume').valid(p));assert.ok(saved.game.inventory.items.length>0,'settlement committed before generation');await new Promise(r=>release=r);return {ok:true,proposal:{text:'Welcome back. I collected two wood and paused.'}};}}};
    let session=createSession(options);assert.ok(session.enter().ok);clock+=10000;now+=10000;session.pulse(false);assert.equal(absence.current(saved.game).total,0);assert.ok(session.leave().ok);now+=1500000;
    fail=true;assert.equal(session.enter().ok,false);assert.equal(saved.game.inventory?.items?.length||0,0);fail=false;assert.ok(session.enter().ok);assert.equal(saved.game.inventory.items.length,2);
    const pending=session.resumeReport();assert.equal(calls,1);session.cancel();release();await pending;assert.equal(saved.game.inventory.items.length,2);assert.ok((await session.resumeReport()).ok);assert.equal(calls,1);session.dispose();
    session=createSession(options);assert.ok(session.enter().ok);await session.resumeReport();assert.equal(calls,1);assert.equal(saved.game.inventory.items.length,2);session.dispose();
});
test('failed acceptance save never establishes an away reservation or yields materials after reload',async()=>{
    const {createSession}=require('../scripts/experimental/native_store');let saved=gatheringState(),now=epoch,fail=true;const quiet={cancel(){},dispose(){}};
    const options={wallClock:()=>now,store:{load:()=>({ok:true,value:structuredClone(saved)}),save:s=>{if(fail&&s.game.absence?.jobs.length)return {ok:false,error:'save'};saved=structuredClone(s);return {ok:true};}},responder:{...quiet,async reply(p){return {ok:true,proposal:{...response(p),terms:[],focus:null,away:{kind:'start',quote:p.input,type:'wood',targets:['chip:palms_gift']}}};}}};
    let session=createSession(options);session.enter();const r=await session.submit('Collect wood while I am away','en');assert.equal(r.ok,false);assert.equal(saved.game.absence.jobs.length,0);session.dispose();fail=false;now+=8*absence.HOUR;session=createSession(options);session.enter();assert.equal(saved.game.absence.jobs.length,0);assert.equal(saved.game.inventory?.items.length||0,0);session.dispose();
});
test('partial outbound movement is saved and crash fallback uses only a saved activity checkpoint',()=>{
    const s=awayFixture();absence.depart(s.game,epoch);absence.resume(s.game,epoch+1000);const j=absence.current(s.game);assert.equal(j.phase,'outbound');assert.ok(j.route.length>0);assert.equal(j.total,0);assert.notDeepEqual({x:s.game.x,y:s.game.y},j.home);assert.ok(runtime.validState(s));
    const {createSession}=require('../scripts/experimental/native_store');let saved=awayFixture(),now=epoch,clock=0;const quiet={cancel(){},dispose(){}},store={load:()=>({ok:true,value:structuredClone(saved)}),save:s=>{assert.ok(runtime.validState(s));saved=structuredClone(s);return {ok:true};}};
    let session=createSession({store,wallClock:()=>now,clock:()=>clock,responder:quiet});session.enter();clock+=11000;now+=11000;session.pulse(false);const checkpoint=saved.game.absence.lastActivity;assert.equal(saved.game.absence.left,null);
    now+=25*60000;session=createSession({store,wallClock:()=>now,responder:quiet});assert.ok(session.enter().ok);assert.equal(saved.game.inventory.items.length,2);assert.equal(saved.game.absence.report.from,checkpoint);session.dispose();
});

const searchInput='Walk through mountains and forests nearest first and find the adventurer';
test('go-around search request preserves terrain, personal acceptance and negative/question/quotation boundaries',()=>{
    const input='近い順に山をまわって、冒険家さんを探してみて',w=runtime.game.walk;
    assert.deepEqual(w.searchRequest(input),{npc:'adventurer',kinds:['mountain']});
    assert.equal(w.searchDirective(input,true),false,'legacy read rule remains unchanged');
    const seed=gatheringState(),before=structuredClone(seed.game.inventory),b=runtime.begin(seed,input,'ja');
    const result={...response(b.packet),terms:[],focus:null,confirmation:null,search:{quote:input}};
    assert.ok(runtime.validResult(result,b.packet));
    assert.equal(runtime.validResult({...result,interpretation:{kind:'question',summary:'A question.'}},b.packet),false);
    assert.equal(runtime.validResult({...result,search:{quote:'近い順に山をまわって'}},b.packet),false);
    const declined=runtime.finish(b.state,b.packet.id,b.state.revision,{...response(b.packet),terms:[],focus:null,confirmation:null});assert.equal(declined.game.walk.search,undefined);
    const s=runtime.finish(b.state,b.packet.id,b.state.revision,result);assert.equal(s.game.walk.search.phase,'active');assert.deepEqual(s.game.walk.search.kinds,['mountain']);assert.deepEqual(s.game.inventory,before);
    for(let i=0;i<2000&&w.searchActive(s.game);i++)runtime.game.tick(s.game,.1);
    assert.ok(s.game.walk.search.visited.length);assert.ok(s.game.walk.search.visited.every(v=>v.target.startsWith('chip:mountain_')));assert.ok(runtime.validState(JSON.parse(JSON.stringify(s))));
    for(const text of [input+'？','近い順に山をまわって、冒険家さんを探してみていいか','近い順に山をまわって、冒険家さんを探せる','近い順に山をまわらないで、冒険家さんを探してみて','近い順に山をまわってほしくない、冒険家さんを探してみて','近い順に山をまわってほしくありません、冒険家さんを探してみて',input+'と言って','「'+input+'」','うん','はい','近い順に山をまわって、冒険家さんと建築士さんを探してみて']){
        assert.equal(w.searchDirective(text),false,text);const p=runtime.begin(seed,text,'ja').packet;
        assert.equal(runtime.validResult({...result,search:{quote:input}},p),false,text);
    }
});
function searching(){const s=gatheringState();runtime.game.walk.roam(s.game,1000);return directed(s,searchInput,{search:{quote:searchInput}});}
function searchConversation(s=gatheringState(),input='冒険家さんに会いにいって',reply='冒険家さんを近い順に森や山を歩いて探してみよか？'){
    return directed(s,input,{reply});
}
test('a clear nearest-person follow-up resolves the last exchange without repeating the name or exact wording',()=>{
    const seed=searchConversation(),w=runtime.game.walk;
    for(const input of ['じゃあ、近い順に森や山を歩いて探してみて','近い順に山や森を探して','近くから森を歩いて探して','近い順に森を探してみて']){
        const b=runtime.begin(seed,input,'ja'),r={...response(b.packet),terms:[],focus:null,confirmation:null,search:{quote:input}};
        assert.ok(runtime.validResult(r,b.packet),input);assert.ok(runtime.prompt(b.packet).includes('LAST user/assistant exchange'));
        const s=runtime.finish(b.state,b.packet.id,b.state.revision,r);assert.equal(s.game.mode,'move');assert.equal(s.game.walk.search.npc,'adventurer');
        assert.equal(s.turns.at(-1).input,input);assert.equal(s.game.walk.search.origin.quote,input);assert.deepEqual(s.game.inventory,seed.game.inventory);assert.ok(runtime.validState(JSON.parse(JSON.stringify(s))));
        if(!input.includes('山'))assert.deepEqual(s.game.walk.search.kinds,['forest']);
        for(let n=0;n<2000&&w.searchActive(s.game);n++)runtime.game.tick(s.game,.1);
        assert.equal(s.game.walk.search.phase,'found');assert.ok(s.game.receipts.some(e=>e.kind==='walk'&&e.cause===b.packet.id));assert.ok(runtime.validState(s));
    }
});
test('contextual search supports seven-language follow-ups but never guesses from missing, conflicting or old context',()=>{
    const seed=searchConversation(),inputs=['近い順に森や山を歩いて探して','Walk through forests and mountains nearest first and look for her','请从最近的森林和山走起，找找她','Обойди ближайшие леса и горы и найди её','Camina por los bosques y montañas más cercanos y búscala','Caminhe pelas florestas e montanhas mais perto e procure por ela','Gehe zu den nächsten Wäldern und Bergen und suche sie'];
    for(const [i,input]of inputs.entries()){
        const b=runtime.begin(seed,input,runtime.locales[i]),r={...response(b.packet),terms:[],focus:null,confirmation:null,search:{quote:input}};
        assert.ok(runtime.validResult(r,b.packet),input);assert.equal(runtime.finish(b.state,b.packet.id,b.state.revision,r).game.walk.search.npc,'adventurer');
    }
    const input=inputs[0];
    for(const s of [gatheringState(),searchConversation(gatheringState(),'冒険家さんと建築士さんに会いたい','二人を探そう'),searchConversation(gatheringState(),'冒険家さんに会いたい','建築士さんを探そう'),searchConversation(seed,'ありがとう','どういたしまして')]){
        const b=runtime.begin(s,input,'ja'),r={...response(b.packet),terms:[],focus:null,confirmation:null,search:{quote:input}};assert.equal(runtime.validResult(r,b.packet),false);
    }
    for(const input of ['うん','はい','近い順に森や山を歩いて探して？','近い順に森や山を歩いて探してほしくない','近い順に森や山を歩いて探してほしくありません','近い順に森や山を歩いて探せるかな','「近い順に森や山を歩いて探して」','Do not walk through forests nearest first and find her']){
        const b=runtime.begin(seed,input,'ja'),r={...response(b.packet),terms:[],focus:null,confirmation:null,search:{quote:input}};assert.equal(runtime.validResult(r,b.packet),false,input);
    }
});
test('contextual builder search keeps introduction, habitat, original-quote and saved-person proof checks',()=>{
    const input='近い順に森や山を歩いて探して',unknown=searchConversation(gatheringState(),'建築士さんに会いにいって','建築士さんを森で探そう');
    let b=runtime.begin(unknown,input,'ja'),r={...response(b.packet),terms:[],focus:null,confirmation:null,search:{quote:input}};assert.equal(runtime.validResult(r,b.packet),false);
    const seed=searchConversation(introduceFixture(),'建築士さんに会いにいって','建築士さんを森で探そう');b=runtime.begin(seed,input,'ja');r={...response(b.packet),terms:[],focus:null,confirmation:null,search:{quote:input}};
    assert.ok(runtime.validResult(r,b.packet));let s=runtime.finish(b.state,b.packet.id,b.state.revision,r);assert.deepEqual(s.game.walk.search.kinds,['forest']);assert.equal(s.game.walk.search.npc,'building');assert.ok(runtime.validState(s));
    const forged=structuredClone(s);forged.game.walk.search.npc='adventurer';assert.equal(runtime.validState(forged),false);
    for(let n=0;n<2000&&runtime.game.walk.searchActive(s.game);n++)runtime.game.tick(s.game,.1);assert.equal(s.game.walk.search.phase,'found');assert.equal(s.game.walk.encounter.npc,'building');assert.ok(runtime.validState(s));
    const switched='近い順に森を歩いて冒険家さんを探して',a=runtime.begin(seed,switched,'ja'),proposal={...response(a.packet),terms:[],focus:null,confirmation:null,search:{quote:switched}};
    assert.ok(runtime.validResult(proposal,a.packet));assert.equal(runtime.finish(a.state,a.packet.id,a.state.revision,proposal).game.walk.search.npc,'adventurer');
    assert.equal(runtime.validResult({...proposal,search:{quote:'近い順に森を歩いて'}},a.packet),false);
});
test('nearest search needs explicit terrain, order, adventurer and walking in all seven languages',()=>{
    const inputs=['近い順に山か森に歩いて行って、冒険家さんがいたら教えて',searchInput,'请从最近的山和森林走起，寻找冒险家','Обойди ближайшие горы и леса и найди путешественника','Camina por las montañas y bosques más cercanos y busca al aventurero','Caminhe pelas montanhas e florestas mais perto e procure o aventureiro','Gehe zu den nächsten Bergen und Wäldern und suche den Abenteurer'];
    for(const input of inputs){assert.ok(runtime.game.walk.searchDirective(input),input);const b=runtime.begin(gatheringState(),input,'en'),r={...response(b.packet),terms:[],focus:null,confirmation:null,search:{quote:input}};assert.ok(runtime.validResult(r,b.packet),input);}
    for(const input of ['Yes','冒険家を探そう','近い順に山か森に歩いて行かないで、冒険家さんを探さないで','「近い順に山か森に歩いて行って、冒険家さんがいたら教えて」',searchInput+'?','Do not '+searchInput,'What does '+searchInput+' mean'])assert.equal(runtime.game.walk.searchDirective(input),false,input);
});
test('search starts without circle, follows real nearest route and ends at actual encounter only',()=>{
    const s=searching(),g=s.game,w=runtime.game.walk;
    assert.equal(g.walk.confirmed,null);assert.equal(g.walk.search.target,'chip:palms_gift');assert.equal(g.mode,'move');assert.ok(runtime.validState(s));
    g.walk.roaming.target='chip:mountain_gift';
    for(let i=0;i<1000&&w.searchActive(g);i++){runtime.game.tick(g,.1);assert.ok(runtime.validState(s));}
    assert.equal(g.walk.search.phase,'found');assert.equal(g.mode,'idle');assert.deepEqual(g.walk.search.visited.map(v=>v.target),['chip:palms_gift','chip:mountain_gift']);assert.equal(g.walk.encounter.id,g.walk.search.visited.at(-1).arrival);
    const supply=runtime.game.supply(g);assert.deepEqual(supply.search,{phase:'found',target:'chip:mountain_gift',visited:2,npc:'adventurer'});assert.equal(supply.adventurer,undefined);assert.equal(supply.search.candidates,undefined);
    const b=runtime.begin(s,'Tell me what happened','en',2000);assert.ok(runtime.validPacket(b.packet));assert.ok(JSON.stringify(b.packet.world).length+JSON.stringify(b.packet.calendar).length<=2000);
    assert.match(runtime.prompt(b.packet),/NEAREST PERSON SEARCH IS IMPLEMENTED/);
});
test('shared person search accepts the builder in seven languages only after the real introduction',()=>{
    const inputs=['近い順に森に歩いて行って、建築士さんがいたら教えて','Walk through forests nearest first and find the builder','请从最近的森林走起，寻找建筑师','Обойди ближайшие леса и найди строителя','Camina por los bosques más cercanos y busca al constructor','Caminhe pelas florestas mais perto e procure o construtor','Gehe zu den nächsten Wäldern und suche den Baumeister'];
    const introduced=introduceFixture();
    for(const input of inputs){assert.deepEqual(runtime.game.walk.searchRequest(input),{npc:'building',kinds:['forest']});
        const b=runtime.begin(introduced,input,'en'),r={...response(b.packet),terms:[],focus:null,confirmation:null,search:{quote:input}};assert.ok(runtime.validResult(r,b.packet),input);
        const noIntro=runtime.begin(gatheringState(),input,'en');assert.equal(runtime.validResult(r,noIntro.packet),false,input);
        assert.deepEqual(runtime.game.walk.searchOptions(noIntro.packet).map(p=>p.npc),['adventurer']);assert.deepEqual(runtime.game.walk.searchOptions(b.packet).map(p=>p.npc),['adventurer','building']);assert.ok(runtime.game.walk.searchOptions(b.packet).every(p=>Object.keys(p).sort().join(',')==='kinds,name,npc'));
    }
    for(const input of ['近い順に森に歩いて行かないで、建築士さんを探さないで','「近い順に森に歩いて行って、建築士さんがいたら教えて」','近い順に森に歩いて行って、建築士さんがいたら教えて？','Walk through forests nearest first to find the builder and adventurer','Walk through forests nearest first to find the cook','Walk through mountains nearest first to find the builder'])assert.equal(runtime.game.walk.searchDirective(input),false,input);
});
test('builder search visits forests by real distance, ignores the adventurer and opens only the real builder encounter',()=>{
    const w=runtime.game.walk,input='近い順に山か森に歩いて行って、建築士さんがいたら教えて';let s=introduceFixture(),g=s.game;
    w.roam(g,1000);g.walk.roaming.target='chip:palms_gift';
    s=directed(s,searchInput,{search:{quote:searchInput}});g=s.game;for(let i=0;i<1000&&w.searchActive(g);i++)runtime.game.tick(g,.1);
    assert.equal(g.walk.search.phase,'found');assert.equal(g.walk.search.npc,'adventurer');g.walk.encounter.phase='done';g.walk.builder.target='chip:palms_survey';
    const bag=structuredClone(g.inventory),intro=structuredClone(runtime.game.practice.introduction(g));
    s=directed(s,input,{search:{quote:input}});g=s.game;assert.equal(g.mode,'move');assert.equal(g.walk.search.target,'chip:palms_gift');assert.equal(g.walk.confirmed,null);
    for(let i=0;i<2000&&w.searchActive(g);i++){runtime.game.tick(g,.1);assert.ok(runtime.validState(s));}
    assert.equal(g.walk.search.phase,'found');assert.equal(g.walk.search.npc,'building');assert.deepEqual(g.walk.search.kinds,['forest']);assert.deepEqual(g.walk.search.visited.map(v=>v.target),['chip:palms_gift','chip:palms_survey']);
    assert.ok(g.walk.search.candidates.every(w.forest));assert.equal(g.walk.encounter.npc,'building');assert.equal(g.walk.encounter.id,g.walk.search.visited.at(-1).arrival);
    assert.deepEqual(g.inventory,bag);assert.deepEqual(runtime.game.practice.introduction(g),intro);assert.ok(runtime.validState(JSON.parse(JSON.stringify(s))));
    const b=runtime.begin(s,'Tell me what happened','en',2000);assert.ok(runtime.validPacket(b.packet));assert.equal(b.packet.world.search.npc,'building');assert.equal(b.packet.world.search.candidates,undefined);assert.ok(JSON.stringify(b.packet.world).length+JSON.stringify(b.packet.calendar).length<=2000);
    const p=runtime.game.practice.create(g,g.walk.encounter);assert.equal(p.npc,'building');assert.equal(p.phase,'offer');assert.ok(runtime.validState(s),'the builder conversation saves after a real search arrival');
    finishLine(g,'offer',{text:'Hello, I am the builder.'});finishLine(g,'decision',{text:'Good to meet you.',choice:'decline'});finishLine(g,'feedback',{text:'See you again.'});assert.equal(p.phase,'done');assert.equal(g.walk.builder.met,true);assert.ok(runtime.validState(s));
});
test('person search preserves requested terrain, validates recipient and scope quotes, and reads old adventurer saves',()=>{
    const input='Walk through forests nearest first to find the adventurer',w=runtime.game.walk;
    let s=directed(gatheringState(),input,{search:{quote:input}});assert.deepEqual(s.game.walk.search.kinds,['forest']);assert.ok(s.game.walk.search.candidates.every(w.forest));
    const b=runtime.begin(introduceFixture(),'Walk through forests nearest first to find the builder, then walk through mountains nearest first to find the adventurer','en');
    assert.equal(runtime.validResult({...response(b.packet),terms:[],search:{quote:'walk through mountains nearest first to find the adventurer'}},b.packet),false);
    const scope=runtime.begin(gatheringState(),searchInput+'; Walk through forests nearest first to find the adventurer','en');
    assert.equal(runtime.validResult({...response(scope.packet),terms:[],search:{quote:'Walk through forests nearest first to find the adventurer'}},scope.packet),false);
    const forged=structuredClone(s);forged.game.walk.search.npc='building';assert.equal(runtime.validState(forged),false);
    const builderInput='Walk through forests nearest first to find the builder',builder=directed(introduceFixture(),builderInput,{search:{quote:builderInput}});
    const stopped=directed(builder,'stop');assert.equal(stopped.game.walk.search.phase,'stopped');assert.equal(stopped.game.walk.search.npc,'building');assert.ok(runtime.validState(stopped));
    s=searching();delete s.game.walk.search.npc;delete s.game.walk.search.kinds;assert.ok(runtime.validState(s));assert.equal(runtime.game.supply(s.game).search.npc,undefined);
    const legacyInput=searchInput+' before visiting the builder';s.turns.at(-1).input=legacyInput;s.turns.at(-1).result.search.quote=legacyInput;s.game.walk.search.origin.quote=legacyInput;
    assert.ok(runtime.validState(s),'old adventurer search wording remains readable under its original rule');
    const live=runtime.begin(gatheringState(),legacyInput,'en');assert.equal(runtime.validResult({...response(live.packet),terms:[],search:{quote:legacyInput}},live.packet),false,'legacy reading does not permit an ambiguous new search');
    const fresh=directed(directed(s,'stop'),searchInput,{search:{quote:searchInput}});assert.ok(runtime.validState(fresh),'new search preserves old original input without rewriting it');
    const {createSession}=require('../scripts/experimental/native_store');let saved=s,calls=0;const session=createSession({store:{load:()=>({ok:true,value:structuredClone(saved)}),save:value=>{saved=structuredClone(value);return {ok:true};}},responder:{cancel(){},dispose(){},reply(){calls++;}}});
    assert.equal(session.load().state.game.walk.search.reason,'load');assert.equal(session.load().state.game.mode,'idle');assert.equal(calls,0);assert.ok(runtime.validState(session.load().state));session.dispose();
});
test('search exhausts known candidates once without reporting an island-wide absence',()=>{
    const s=searching(),g=s.game,w=runtime.game.walk;
    for(let i=0;i<1000&&w.searchActive(g);i++){g.walk.roaming.target=g.destination==='chip:palms_gift'?'chip:mountain_gift':'chip:palms_gift';runtime.game.tick(g,.1);}
    assert.equal(g.walk.search.phase,'exhausted');assert.equal(g.walk.encounter,null);assert.equal(g.walk.search.visited.length,2);assert.equal(g.mode,'idle');assert.ok(runtime.validState(s));
    const before=g.receipts.length;for(let i=0;i<10;i++)runtime.game.tick(g,.1);assert.equal(g.receipts.length,before);
});
test('explicit stop, failed reply and reload interrupt searches without new movement or generation',()=>{
    let s=searching();s=directed(s,'stop');assert.equal(s.game.walk.search.phase,'stopped');assert.equal(s.game.mode,'idle');assert.ok(runtime.validState(s));
    const b=runtime.begin(searching(),'Hello','en');s=runtime.finish(b.state,b.packet.id,b.state.revision,null);assert.equal(s.game.walk.search.phase,'stopped');assert.ok(runtime.validState(s));
    const {createSession}=require('../scripts/experimental/native_store');let saved=searching(),calls=0;
    const session=createSession({store:{load:()=>({ok:true,value:structuredClone(saved)}),save:value=>{assert.ok(runtime.validState(value));saved=structuredClone(value);return {ok:true};}},responder:{cancel(){},dispose(){},reply(){calls++;throw Error('unexpected');}}});
    assert.equal(session.load().state.game.walk.search.reason,'load');session.pulse(false);assert.equal(calls,0);assert.equal(session.load().state.game.mode,'idle');session.dispose();
});
test('search rejects forged quotes, simultaneous actions and resuming through bare agreement',()=>{
    const b=runtime.begin(gatheringState(),searchInput,'en'),r={...response(b.packet),terms:[],focus:null,confirmation:null,search:{quote:searchInput}};
    assert.equal(runtime.validResult({...r,search:{quote:'Yes'}},b.packet),false);
    assert.equal(runtime.validResult({...r,inventoryView:{kind:'open',quote:searchInput}},b.packet),false);
    const active=searching(),p=runtime.begin(active,searchInput,'en');assert.equal(runtime.validResult({...r},p.packet),false);
    const bad=structuredClone(active);bad.game.walk.search.visited.push({target:bad.game.destination,arrival:'event-999999'});assert.equal(runtime.validState(bad),false);
    for(const value of [null,{},[],{...active.game.walk.search,visited:null},{...active.game.walk.search,visited:[null]}]){const broken=structuredClone(active);broken.game.walk.search=value;assert.equal(runtime.validState(broken),false);}
});
test('search adds only newly visible actual candidates and uses no shortcut across missing ground',()=>{
    const s=gatheringState(),g=s.game;
    for(let x=700;x<=1150;x+=50)g.island.assets['ground_'+x]={...g.island.assets.ground_650,dx:x-10};
    g.island.assets.palms_distant={...g.island.assets.palms_gift,dx:920};
    g.island.assets.mountain_unreachable={...g.island.assets.mountain_gift,dx:400,dy:-40};
    runtime.game.walk.roam(g,1000);g.walk.roaming.target='chip:palms_distant';
    const next=directed(s,searchInput,{search:{quote:searchInput}}),n=next.game;
    assert.equal(n.walk.search.candidates.includes('chip:palms_distant'),false);
    assert.equal(n.walk.search.candidates.includes('chip:mountain_unreachable'),true);
    for(let i=0;i<2000&&runtime.game.walk.searchActive(n);i++)runtime.game.tick(n,.1);
    assert.equal(n.walk.search.phase,'found');assert.equal(n.walk.search.target,'chip:palms_distant');assert.ok(n.seen.includes('chip:palms_distant'));
    assert.equal(n.walk.search.visited.some(v=>v.target==='chip:mountain_unreachable'),false);assert.ok(runtime.validState(next));
});
test('search session saves before departure, emits no per-stop generations and arms only fresh real encounter',async()=>{
    const {createSession}=require('../scripts/experimental/native_store');let saved=gatheringState(),calls=0,clock=0;
    runtime.game.walk.roam(saved.game,1000);saved.game.walk.roaming.target='chip:mountain_gift';
    const session=createSession({clock:()=>clock,wallClock:()=>1000,store:{load:()=>({ok:true,value:structuredClone(saved)}),save:value=>{assert.ok(runtime.validState(value));saved=structuredClone(value);return {ok:true};}},responder:{cancel(){},dispose(){},async reply(p){calls++;return {ok:true,proposal:{...response(p),terms:[],focus:null,confirmation:null,search:{quote:p.input}}};}},practiceResponder:{cancel(){},dispose(){}}});
    assert.ok((await session.submit(searchInput,'en')).ok);assert.equal(saved.game.mode,'move');
    for(let i=0;i<1000&&runtime.game.walk.searchActive(saved.game);i++){clock+=100;assert.ok(session.pulse(false).ok);}
    assert.equal(calls,1);assert.equal(saved.game.walk.search.phase,'found');assert.equal(saved.game.walk.search.visited.length,2);
    const intro=session.mentorIntro(saved.game.walk.encounter.id);assert.ok(intro.ok);assert.equal(intro.automatic,true);session.dispose();
    let writes=0;const failed=createSession({store:{load:()=>({ok:true,value:gatheringState()}),save:()=>({ok:++writes!==4})},responder:{cancel(){},dispose(){},async reply(p){return {ok:true,proposal:{...response(p),terms:[],focus:null,confirmation:null,search:{quote:p.input}}};}}});
    const result=await failed.submit(searchInput,'en');assert.equal(result.ok,false);assert.equal(result.error,'save');assert.equal(result.state.game.mode,'idle');failed.dispose();
});

function directed(s,input,extra={}){const b=runtime.begin(s,input,'en'),r={...response(b.packet),terms:[],focus:null,confirmation:null,...extra};assert.ok(runtime.validResult(r,b.packet));return runtime.finish(b.state,b.packet.id,b.state.revision,r);}
function confirmed(s){const target=runtime.game.supply(s.game).visible.find(v=>/^chip:(mountain_|palms_)/.test(v.id)&&runtime.game.walk.plan(s.game,v.id));assert.ok(target);
    s=directed(s,'Which place?',{focus:{targetId:target.id,quote:'Which place?'}});assert.equal(s.game.walk.confirmed,null);assert.equal(s.game.mode,'idle');
    s=directed(s,'Yes',{confirmation:{targetId:target.id,quote:'Yes'}});return {state:s,target:target.id};}

function arrived(s,target){if(s.game.walk.confirmed?.targetId!==target){s=directed(s,'Which place?',{focus:{targetId:target,quote:'Which place?'}});s=directed(s,'Yes',{confirmation:{targetId:target,quote:'Yes'}});}
    s=directed(s,'walk there',{action:{kind:'walk',targetId:target,quote:'walk there'}});
    for(let i=0;i<2000&&s.game.mode==='move';i++)runtime.game.tick(s.game,.1);
    assert.equal(s.game.mode,'idle');assert.equal(s.game.walk.encounter.phase,'pending');assert.ok(runtime.validState(s));return s;}

function completeCollection(g){const practice=runtime.game.practice,p=practice.current(g);
    for(let i=0;i<2400&&p.phase!=='done';i++){const slot=practice.due(p);if(slot){p.attempts[slot]='pending';practice.finish(g,slot,{text:'Actual '+slot,choice:slot==='decision'?'accept':null});}
        runtime.game.tick(g,.1);}assert.equal(p.phase,'done');return p;}

function gatheringState(offset={x:0,y:0}){const assets={};for(let x=100;x<=650;x+=50)assets['ground_'+x]={dx:x-10,dy:190,sx:0,sy:0,sw:20,sh:20,scale:1,img:'fixture',type:'ground'};
    assets.palms_gift={dx:420,dy:75,sx:0,sy:0,sw:60,sh:80,scale:1,img:'fixture',type:'nature'};
    assets.mountain_gift={dx:550,dy:75,sx:0,sy:0,sw:60,sh:80,scale:1,img:'fixture',type:'mountain'};
    for(const a of Object.values(assets)){a.dx+=offset.x;a.dy+=offset.y;}
    return runtime.create({name:'Collector',self:'I',player:'you'},'en',[0,0,0,0,0,0,0],{version:1,assets,spawn:{x:(300+offset.x)/800,y:(200+offset.y)/480},places:[
        {id:'berry:1',meaning:'berry',assetKey:'palms_gift',x:(450+offset.x)/800,y:(200+offset.y)/480},{id:'shade',meaning:'rest',assetKey:'palms_gift',x:(500+offset.x)/800,y:(200+offset.y)/480},{id:'path',meaning:'walk',x:(600+offset.x)/800,y:(200+offset.y)/480}]});}
function freely(s,type,input='Gather in the forest'){const target=runtime.game.practice.targets(s.game).find(t=>t.types.includes(type)&&t.reachable);assert.ok(target,'available '+type);
    return directed(s,input,{gather:{type,targetId:target.id,quote:input}});}
function finishLine(g,slot,extra={}){const p=runtime.game.practice.current(g);p.attempts[slot]='pending';runtime.game.practice.finish(g,slot,{text:'Actual '+slot,choice:null,...extra});}
test('compass proposal continues once into an independently validated acceptance or refusal and survives serialization',()=>{
    for(const accept of [true,false]){let s=gatheringState();const pr=runtime.game.practice,w=runtime.game.walk;w.roam(s.game,Date.now());const target=s.game.walk.roaming.target;
        s=directed(s,'Which forest?',{focus:{targetId:target,quote:'Which forest?'}});s=directed(s,'Yes',{confirmation:{targetId:target,quote:'Yes'}});s=arrived(s,target);
        const p=pr.create(s.game,s.game.walk.encounter,true);s.game.storage=pr.storage.migrationPlan(s.game).storage;
        for(let n=0;n<4000&&p.phase!=='receive';n++){const slot=pr.due(p);if(slot)finishLine(s.game,slot,{choice:slot==='decision'?'accept':null,...(slot==='feedback'?{text:'Take my spare compass.',linkOffer:{quote:'Take my spare compass.'}}:{})});runtime.game.tick(s.game,.1);}
        assert.equal(p.phase,'receive');assert.equal(pr.due(p),'receive');assert.equal(pr.compass.received(s.game),false);assert.ok(runtime.validState(s));
        const protocol=require('../scripts/experimental/native_practice'),packet=protocol.packet(s,p,'receive');assert.ok(protocol.protocol.valid(packet));assert.match(protocol.protocol.prompt(packet),/Independently accept or decline/);
        const r={text:accept?'I will receive your compass.':'I decline for now.',choice:accept?'accept':'decline',linkAccept:accept?{quote:'receive your compass'}:null};
        assert.ok(protocol.validResult(r,'receive',packet.context));assert.equal(protocol.validResult({...r,linkAccept:{quote:'unspoken'}},'receive',packet.context),false);
        finishLine(s.game,'receive',r);assert.equal(p.phase,'done');assert.equal(pr.due(p),null);assert.equal(pr.compass.received(s.game),accept);assert.ok(runtime.validState(JSON.parse(JSON.stringify(s))));
        assert.equal(!!s.game.storage.locations[pr.storage.COMPASS],accept);assert.equal(p.lines.filter(l=>l.slot==='receive').length,1);
    }
});

test('native hand capacity preserves acquisition evidence and returns an away collector when twelve cells are full',()=>{
    const s=awayFixture(),g=s.game,pr=runtime.game.practice;g.storage=pr.storage.migrationPlan(g).storage;absence.depart(g,epoch);absence.resume(g,epoch+30*3600000);
    assert.equal(g.inventory.items.length,6);assert.equal(absence.current(g).status,'done');assert.deepEqual({x:g.x,y:g.y},absence.current(g).home);assert.ok(pr.storage.valid(g));assert.ok(runtime.validState(s));
    assert.ok(absence.current(g).cursor-g.absence.acquisitions.at(-1).utc<60000,'full hand returns without an extra ten-minute attempt');
    const count=g.absence.acquisitions.length,ids=g.inventory.items.map(i=>i.id);assert.equal(pr.storage.canAcquire(g,'wood'),false);
    assert.equal(absence.acquire(g,absence.current(g).target,'wood','extra',1,g.absence.now),null);assert.equal(g.absence.acquisitions.length,count);assert.deepEqual(g.inventory.items.map(i=>i.id),ids);
    const restored=JSON.parse(JSON.stringify(s));assert.deepEqual(restored.game.storage,g.storage);assert.ok(runtime.validState(restored));
});
test('a same-response bottle award reserves its footprint before a compass proposal',()=>{
    const pr=runtime.game.practice,p={id:'event-1',gather:true,exchange:true,linkEnabled:true,events:[{kind:'observed'},{kind:'observed'},{kind:'returned'}]},g={practices:[p],inventory:{items:Array.from({length:5},(_,n)=>({id:'wood-'+n,type:'wood',practice:n<2?p.id:'other'}))}};
    g.storage=pr.storage.migrationPlan(g).storage;assert.ok(pr.storage.canAcquire(g,'bottle'));assert.ok(pr.storage.canAcquire(g,'compass'));
    const before=JSON.stringify(g);assert.equal(pr.compass.face(g,p,'feedback'),null);assert.equal(JSON.stringify(g),before);
    const contacts={mode:'idle',receipts:[],inventory:{items:[]},practices:[{id:'event-1',linkOffer:{grant:true},linkAccept:{}},{id:'event-2',npc:'building',homeTarget:'forest',phase:'done',linkOffer:{grant:false}}],walk:{encounter:{id:'event-2'},builder:{target:'forest'}}};
    contacts.storage=pr.storage.migrationPlan(contacts).storage;const compass=structuredClone(contacts.storage.locations[pr.storage.COMPASS]);
    assert.ok(pr.compass.create(contacts,{kind:'receive',quote:'Exchange contacts'},'turn-1',0));assert.deepEqual(contacts.storage.locations[pr.storage.COMPASS],compass,'exchanging another contact must not move the existing compass');
});
function compassFixture(){let s=gatheringState();const w=runtime.game.walk,pr=runtime.game.practice;w.roam(s.game,Date.now());const target=s.game.walk.roaming.target;
    s=directed(s,'Which forest?',{focus:{targetId:target,quote:'Which forest?'}});s=directed(s,'Yes',{confirmation:{targetId:target,quote:'Yes'}});s=arrived(s,target);const p=pr.create(s.game,s.game.walk.encounter);assert.ok(p);
    for(let i=0;i<3000&&p.phase!=='done';i++){const slot=pr.due(p);if(slot)finishLine(s.game,slot,{choice:slot==='decision'?'accept':null,...(slot==='feedback'?{text:'Take my spare compass and exchange contacts.',linkOffer:{quote:'Take my spare compass and exchange contacts.'}}:{})});runtime.game.tick(s.game,.1);}
    assert.ok(p.linkOffer);assert.equal(pr.compass.received(s.game),false);assert.ok(runtime.validState(s));
    s=directed(s,'Receive the compass',{compass:{kind:'receive',contact:'adventurer',quote:'Receive the compass'}});assert.ok(runtime.validState(s));return s;}

function casinoInvitationFixture(exchange=true,water=false){let s=compassFixture();const pr=runtime.game.practice,first=s.game.practices[0];
    if(water){s=freely(s,'water','Fetch water in the forest');completeCollection(s.game);assert.equal(pr.bottle(s.game),'full');}
    s.game.island.assets.palms_survey={...s.game.island.assets.palms_gift,dx:270};runtime.game.perception.observe(s.game);
    for(let i=0;i<2;i++){s=arrived(s,first.homeTarget);pr.create(s.game,s.game.walk.encounter);finishLine(s.game,'offer');finishLine(s.game,'decision',{text:'Thank you.',choice:'decline',affinity:{delta:1,kind:'conversation',quote:'Thank you.',reason:'Kind direct reply.'}});}
    s=arrived(s,first.homeTarget);pr.create(s.game,s.game.walk.encounter);finishLine(s.game,'offer',{text:'The builder visits that forest.',introduction:{quote:'The builder visits that forest.'}});finishLine(s.game,'decision',{choice:'decline'});
    if(exchange){s=builderMeeting(s);finishLine(s.game,'offer',{text:'Let us exchange compass contacts.',linkOffer:{quote:'Let us exchange compass contacts.'}});finishLine(s.game,'decision',{text:'Let us exchange contacts.',choice:'decline',linkAccept:{quote:'Let us exchange contacts.'}});finishLine(s.game,'feedback');}
    for(const a of Object.values(s.game.island.assets).filter(a=>a.type==='ground')){a.dx-=15;a.dy-=15;a.sw=50;a.sh=50;}
    s=casinoInsideFixture(s);s.game.walk.encounter.phase='done';assert.deepEqual(pr.compass.contacts(s.game),exchange?['adventurer','building']:['adventurer']);assert.ok(runtime.validState(s));return s;
}

test('indoor conversation opens only for an actual unoccupied visitor and exchanges contacts through original dialogue evidence',()=>{
    const c=runtime.game.casino,pr=runtime.game.practice,protocol=require('../scripts/experimental/native_practice');let s=casinoInvitationFixture(false);s.game.walk.builder.target=c.ID;
    const old={matches:c.matches(s.game.casino),inventory:structuredClone(s.game.inventory),encounter:structuredClone(s.game.walk.encounter)};
    const inputs=['建築士さんに話しかけて','Talk to the builder','和建筑师交谈','Поговори со строителем','Habla con el constructor','Fale com o construtor','Sprich mit dem Architekten'];
    for(const [i,input] of inputs.entries()){const {packet}=runtime.begin(s,input,runtime.locales[i]),request={kind:'talk',opponent:'building',quote:input};assert.ok(c.validRequest(request,packet.casino,input),input);assert.match(runtime.prompt(packet),/INDOOR FACE-TO-FACE/);
        for(const text of [input+'?', '"'+input+'"'])assert.equal(c.validRequest({...request,quote:text},packet.casino,text),false);
        assert.equal(c.validRequest(request,{...packet.casino,visitors:[]},input),false);assert.equal(c.validRequest(request,{...packet.casino,active:true},input),false);
    }
    s=casinoOrder(s,'建築士さんとコンパスで連絡先を交換して','talk',{opponent:'building'});const p=pr.current(s.game);assert.ok(p.indoor);assert.ok(runtime.validState(s));
    for(const [slot,text] of [['offer','Let us exchange compass contacts.'],['decision','I accept your compass contact.'],['feedback','Now we can keep in touch.']]){
        const request=protocol.packet(s,p,slot);assert.ok(protocol.protocol.valid(request));assert.equal(request.context.place,'casino');assert.equal(request.mentor.id,'building');assert.equal(JSON.stringify(request).includes('memories'),false);
        const result={text,choice:null,...(slot==='offer'?{linkOffer:{quote:text}}:slot==='decision'?{linkAccept:{quote:text}}:{})};assert.ok(protocol.validResult(result,slot,request.context));
        assert.equal(protocol.validResult({...result,builderChoice:{kind:'accept'}},slot,request.context),false);finishLine(s.game,slot,result);assert.ok(runtime.validState(JSON.parse(JSON.stringify(s))),slot);
    }
    assert.deepEqual(pr.compass.contacts(s.game),['adventurer','building']);assert.equal(p.lines.length,3);assert.equal(pr.due(p),null);assert.deepEqual(s.game.inventory,old.inventory);assert.deepEqual(s.game.walk.encounter,old.encounter);assert.deepEqual(c.matches(s.game.casino),old.matches);
    const probe=structuredClone(s.game);probe.casino.album=[];probe.casino.baseline={practices:probe.practices.length-1,receipts:probe.receipts.length};c.collect(probe,s.character.name);assert.deepEqual(probe.casino.album,[],'indoor dialogue never becomes a fabricated outdoor encounter card source');
    const bad=structuredClone(s);bad.game.practices.at(-1).indoor.contact='adventurer';assert.equal(runtime.validState(bad),false);
    assert.throws(()=>pr.finish(s.game,'feedback',{text:'Duplicate',choice:null}),/stale/);
});

test('indoor audit snapshots preserve water and exchanged contacts across normal chat, invitations and casino exit without supplying NPC dialogue',()=>{
    const c=runtime.game.casino,pr=runtime.game.practice;
    for(const npc of Object.keys(c.PEOPLE).filter(id=>id!=='dealer')){
        let s=casinoInvitationFixture(false,true);(npc==='building'?s.game.walk.builder:s.game.walk.roaming).target=c.ID;
        s=casinoOrder(s,'Talk to the '+(npc==='building'?'builder':'adventurer'),'talk',{opponent:npc});
        const earlier=[];
        for(const slot of ['offer','decision','feedback','done']){
            const b=runtime.begin(s,'Hello','en'),t=b.state.turns.at(-1);assert.ok(runtime.validState(b.state),npc+' '+slot);
            assert.equal(t.practice.context.goal,'indoor-talk');assert.equal(t.practice.context.phase,slot);assert.equal(t.inventory.water,1);assert.equal(t.inventory.bottle,'full');
            assert.equal(b.packet.practice,undefined);assert.ok(runtime.validPacket(b.packet));assert.ok(!JSON.stringify(b.packet).includes('Private indoor '+npc));
            s=runtime.finish(b.state,b.packet.id,b.state.revision,{...response(b.packet),terms:[],focus:null,confirmation:null});earlier.push(s.turns.at(-1).id);
            assert.ok(runtime.validState(JSON.parse(JSON.stringify(s))));
            if(slot!=='done'){const text='Private indoor '+npc+' '+slot;finishLine(s.game,slot,{text,...(npc==='building'?(slot==='offer'?{linkOffer:{quote:text}}:slot==='decision'?{linkAccept:{quote:text}}:{}):{})});}
        }
        assert.ok(runtime.validState(s),'later dialogue does not invalidate earlier prefixes');
        assert.ok(pr.compass.contacts(s.game).includes(npc));
        for(const input of ['コンパスで冒険家さんをカジノに誘って','コンパスで建築士さんをカジノに誘って','Start a new match with the dealer']){
            const b=runtime.begin(s,input,'ja');assert.ok(runtime.validState(b.state));assert.equal(b.packet.practice,undefined);assert.equal(b.packet.inventory.water,1);
        }
        for(const mutate of [t=>t.inventory.water=0,t=>t.inventory.bottle='none',t=>t.inventory.compass.contacts=[],t=>t.practice.context.contact=npc==='building'?'adventurer':'building',t=>t.practice.speech.reverse(),t=>t.practice.context.hearts=0]){
            const bad=structuredClone(s);mutate(bad.turns.at(-1));assert.equal(runtime.validState(bad),false,'changed inventory or audit remains rejected');
        }
        const future=structuredClone(s);future.turns.find(t=>t.id===earlier[0]).practice.speech=structuredClone(pr.current(s.game).lines);assert.equal(runtime.validState(future),false,'future lines cannot fill an earlier snapshot');
        const legacy=structuredClone(s);delete legacy.turns.find(t=>t.id===earlier[0]).practice;assert.equal(runtime.validState(legacy),false,'missing acquisition evidence is not silently accepted');
        s=casinoOrder(s,'Exit the casino','exit');const outside=runtime.begin(s,'Hello outside','en');assert.equal(outside.packet.practice,undefined);assert.ok(runtime.validState(outside.state));
    }
});

test('stopped and failed indoor prefixes keep inventory audit evidence and reject terminal phase forgery',()=>{
    const pr=runtime.game.practice,c=runtime.game.casino;
    for(const npc of ['adventurer','building'])for(const failed of [false,true]){
        let s=casinoInvitationFixture(false);(npc==='building'?s.game.walk.builder:s.game.walk.roaming).target=c.ID;
        s=casinoOrder(s,'Talk to the '+(npc==='building'?'builder':'adventurer'),'talk',{opponent:npc});finishLine(s.game,'offer');pr.stop(s.game,failed);
        const b=runtime.begin(s,'Hello','en');assert.ok(runtime.validState(b.state));assert.equal(b.packet.practice,undefined);
        const bad=structuredClone(b.state);bad.turns.at(-1).practice.context.phase=failed?'stopped':'failed';assert.equal(runtime.validState(bad),false);
    }
});

test('indoor dialogue cancels late responses, stops on load and publishes no exchange on failed atomic save',async()=>{
    const {createSession}=require('../scripts/experimental/native_store'),pr=runtime.game.practice,c=runtime.game.casino;
    for(const mode of ['load','cancel','save']){let saved=casinoInvitationFixture(false);saved.game.walk.builder.target=c.ID;const now=saved.game.walk.builder.nextAt-1;let pending,requests=0,fail=false,time=0;
        const options={clock:()=>time,wallClock:()=>now,store:{load:()=>({ok:true,value:structuredClone(saved)}),save:value=>{assert.ok(runtime.validState(value));if(fail)return {ok:false,error:'save'};saved=structuredClone(value);return {ok:true};}},
            responder:{cancel(){},dispose(){},async reply(p){return {ok:true,proposal:{...response(p),terms:[],focus:null,confirmation:null,casino:{kind:'talk',opponent:'building',quote:p.input}}};}},
            practiceResponder:{cancel(){},dispose(){},async reply(){requests++;if(mode==='cancel')return new Promise(resolve=>pending=resolve);return {ok:true,proposal:{text:'Exchange contacts?',choice:null,linkOffer:{quote:'Exchange contacts?'}}};}}};
        const session=createSession(options);assert.ok(session.load().ok);const result=await session.submit('Talk to the builder','en');assert.ok(result.ok);const id=pr.current(saved.game).id;
        if(mode!=='load')for(let i=0;i<500&&c.roomMoving(saved.game);i++){time+=100;assert.ok(session.pulse(false).ok);}
        if(mode==='load'){const restored=createSession(options);assert.ok(restored.load().ok);assert.equal(pr.current(saved.game).phase,'stopped');assert.equal((await restored.practiceNext(id)).ok,false);assert.equal(requests,0);restored.dispose();}
        else if(mode==='cancel'){const request=session.practiceNext(id);await new Promise(resolve=>setImmediate(resolve));session.cancel();pending({ok:true,proposal:{text:'Exchange contacts?',choice:null,linkOffer:{quote:'Exchange contacts?'}}});assert.equal((await request).error,'cancelled');assert.equal(pr.current(saved.game).lines.length,0);assert.equal(pr.current(saved.game).phase,'stopped');}
        else{const count=options.store.save;options.store.save=value=>{if(pr.current(value.game)?.lines.length)fail=true;return count(value);};assert.equal((await session.practiceNext(id)).error,'save');assert.equal(pr.current(saved.game).lines.length,0);assert.deepEqual(pr.compass.contacts(saved.game),['adventurer']);}
        assert.ok(runtime.validState(saved));session.dispose();
    }
});
function inviteCasino(s,npc,at,agree=true){const pr=runtime.game.practice,input='Contact the '+(npc==='building'?'builder':'adventurer')+' with the compass and invite them to the casino';
    const b=runtime.begin(s,input,'en',at),r={...response(b.packet),terms:[],focus:null,confirmation:null,compass:{kind:'call',contact:npc,purpose:'invite',quote:input}};
    assert.ok(runtime.validResult(r,b.packet));s=runtime.finish(b.state,b.packet.id,b.state.revision,r);const p=pr.current(s.game);assert.equal(p.remote.purpose,'invite');
    const protocol=require('../scripts/experimental/native_practice'),packet=protocol.packet(s,p,'offer',at);assert.ok(protocol.protocol.valid(packet));assert.ok(JSON.stringify(packet.context).length<=1200);assert.match(protocol.protocol.prompt(packet),/CASINO INVITATION/);
    p.attempts.offer='pending';pr.finish(s.game,'offer',{text:agree?'I will head to the casino.':'I cannot come now.',choice:null,agree},at);
    assert.equal(p.remote.trip,undefined);p.attempts.decision='pending';pr.finish(s.game,'decision',{text:'Thank you for your answer.',choice:null,agree},at+1);assert.ok(runtime.validState(s));return s;}

test('casino invitations move multiple exchanged people independently and preserve actual presence and history',()=>{
    let s=casinoInvitationFixture();const w=runtime.game.walk,pr=runtime.game.practice,c=w.casino,at=s.game.casino.now+1;
    const hearts=['adventurer','building'].map(npc=>pr.relationship(s.game,npc==='building'?{npc}:undefined).hearts);
    s=inviteCasino(s,'adventurer',at);const first=pr.current(s.game),trip=structuredClone(first.remote.trip);assert.ok(trip.arriveAt>trip.departAt);assert.equal(w.location(s.game,'adventurer'),null);assert.deepEqual(c.visitors(s.game),[]);
    assert.equal(w.roam(s.game,trip.arriveAt+10),false);const duplicate=structuredClone(s.game);assert.equal(pr.compass.create(duplicate,{kind:'call',contact:'adventurer',purpose:'invite',quote:'Contact the adventurer and invite her to the casino'},'turn-999',at+2),false);assert.deepEqual(first.remote.trip,trip);
    s=inviteCasino(s,'building',at+3);const second=pr.current(s.game);assert.ok(second.remote.trip);assert.equal(w.location(s.game,'building'),null);assert.deepEqual(w.invitationVisits(s.game).map(v=>v.status),['moving','moving']);
    const serialized=JSON.parse(JSON.stringify(s));assert.ok(runtime.validState(serialized));assert.deepEqual(serialized.game.practices,s.game.practices);
    assert.equal(w.arrivals(s.game,Math.min(trip.arriveAt,second.remote.trip.arriveAt)-1),false);
    const arrival=Math.max(trip.arriveAt,second.remote.trip.arriveAt);assert.equal(w.arrivals(s.game,arrival),true);assert.deepEqual(c.visitors(s.game),['adventurer','building']);assert.equal(w.arrivals(s.game,arrival),false);assert.ok(runtime.validState(s));
    const next=runtime.begin(s,'How are things?','en',arrival+1);assert.ok(runtime.validState(next.state),'history and compass snapshot remain valid after both arrivals');
    for(const mutate of [q=>q.remote.trip.arriveAt++,q=>q.remote.invitation.duration++,q=>q.remote.invitation.route[0].x+=.01,q=>q.remote.invitation.route[0]=null]){const bad=structuredClone(s);mutate(bad.game.practices.find(p=>p.id===first.id));assert.equal(runtime.validState(bad),false);}
    assert.deepEqual(['adventurer','building'].map(npc=>pr.relationship(s.game,npc==='building'?{npc}:undefined).hearts),hearts);
});

test('casino invitation requires one explicit current recipient, mutual agreement, real path and available contact',()=>{
    const s=casinoInvitationFixture(),c=runtime.game.practice.compass,w=runtime.game.walk,at=s.game.casino.now+1;
    for(const input of ['Can you contact the adventurer and invite her to the casino?','Do not contact the adventurer and invite her to the casino','Contact the adventurer and builder and invite them to the casino','Say "contact the adventurer and invite her to the casino"','Yes']){const b=runtime.begin(s,input,'en',at);assert.equal(c.validRequest({kind:'call',contact:'adventurer',purpose:'invite',quote:input},b.packet),false);}
    let declined=inviteCasino(s,'adventurer',at,false);assert.equal(runtime.game.practice.current(declined.game).remote.trip,undefined);assert.equal(w.travelling(declined.game,'adventurer'),false);
    const outside=structuredClone(s);outside.game.casino.inside=false;const input='Contact the adventurer and invite her to the casino',b=runtime.begin(outside,input,'en',at);assert.equal(c.validRequest({kind:'call',contact:'adventurer',purpose:'invite',quote:input},b.packet),false);
    const noPath=structuredClone(s.game);noPath.island.assets=Object.fromEntries(Object.entries(noPath.island.assets).filter(([,a])=>a.type!=='ground'));assert.equal(w.invitation(noPath,'adventurer',at).status,'unreachable');
    assert.equal(c.inviteDirective('Use a bússola e convide o aventureiro ao cassino','adventurer'),true);
    for(const [locale,input] of [['ja','コンパスで冒険家に連絡してカジノへ誘って'],['en','Contact the adventurer and invite her to the casino'],['zh-CN','用指南针联系冒险家，邀请她来赌场'],['ru','Свяжись через компас с путешественником и пригласи в казино'],['es-ES','Contacta con el aventurero e invita al casino'],['pt-BR','Use a bússola e convide o aventureiro ao casino'],['de','Kontaktiere den Abenteurer mit dem Kompass und lade ihn ins Casino ein']])assert.equal(c.inviteDirective(input,'adventurer'),true,locale);
});

test('casino invitations preserve travel on exit, stop incomplete calls, hold only the playing visitor, and expire without extending',()=>{
    let s=casinoInvitationFixture(),w=runtime.game.walk,pr=runtime.game.practice,c=w.casino,at=s.game.casino.now+1;
    s=inviteCasino(s,'adventurer',at);const p=pr.current(s.game),arrival=p.remote.trip.arriveAt;
    s=casinoOrder(s,'Leave the casino','exit',{},at+2);for(let n=0;n<5000&&(s.game.casino.travel||runtime.game.casino.roomMoving(s.game));n++)runtime.game.tick(s.game,.1);assert.equal(s.game.casino.inside,false);
    assert.equal(w.arrivals(s.game,arrival),true);assert.equal(w.location(s.game,'adventurer'),c.ID);assert.ok(runtime.validState(s));
    s=casinoOrder(s,'Enter the casino','enter',{},arrival+1);for(let n=0;n<5000&&(s.game.casino.travel||runtime.game.casino.roomMoving(s.game));n++)runtime.game.tick(s.game,.1);
    s=casinoOrder(s,'Create rules','rules',{text:'Alternate turns; win at ten points.'});s=casinoOrder(s,'Create cards','cards',{cards:[['card-1',s.game.casino.album[0].id,'A','1','Gain one point.']]});s=casinoOrder(s,'Build a deck','deck',{ids:Array(20).fill('card-1')});
    s=casinoOrder(s,'Start a card match with the adventurer','start',{opponent:'adventurer',board:casinoBoard(Array(20).fill('card-1'))});
    const deadline=s.game.walk.roaming.nextAt;assert.equal(deadline,arrival+w.stayMs);assert.equal(w.roam(s.game,deadline+1),false);assert.equal(s.game.walk.roaming.nextAt,deadline);
    s=casinoOrder(s,'Stop the card match','stop');assert.equal(w.roam(s.game,deadline+1),true);assert.notEqual(w.location(s.game,'adventurer'),c.ID);assert.deepEqual(w.invitationVisits(s.game),[]);assert.ok(runtime.validState(s));
    const input='Contact the builder and invite him to the casino';s=directed(s,input,{compass:{kind:'call',contact:'building',purpose:'invite',quote:input}});const pending=pr.current(s.game);pr.stop(s.game);assert.equal(pending.remote.trip,undefined);assert.ok(runtime.validState(s));
});

test('casino arrival save failure keeps the original journey and a fresh session publishes arrival once without generation',()=>{
    const {createSession}=require('../scripts/experimental/native_store');let saved=casinoInvitationFixture(),now=saved.game.casino.now+1,fail=false;
    saved=inviteCasino(saved,'adventurer',now);const options={wallClock:()=>now,store:{load:()=>({ok:true,value:structuredClone(saved)}),save:s=>{if(fail)return {ok:false};saved=structuredClone(s);return {ok:true};}},responder:{cancel(){},dispose(){},reply(){throw Error('No generation on arrival');}}};
    const session=createSession(options);assert.ok(session.load().ok);const before=structuredClone(saved),r=runtime.game.practice.current(saved.game).remote;now=r.trip.arriveAt;fail=true;assert.equal(session.pulse(false).error,'save');assert.deepEqual(saved,before);session.dispose();
    fail=false;const resumed=createSession(options);assert.ok(resumed.load().ok);assert.deepEqual(runtime.game.casino.visitors(saved.game),['adventurer']);assert.ok(runtime.validState(saved));const trip=structuredClone(runtime.game.practice.current(saved.game).remote.trip);resumed.pulse(false);assert.deepEqual(runtime.game.practice.current(saved.game).remote.trip,trip);resumed.dispose();
});

test('compass requires completed collection, proposed spare, personal acceptance and separate contacts',()=>{
    const pr=runtime.game.practice,c=pr.compass,s=compassFixture();assert.equal(c.received(s.game),true);assert.deepEqual(c.contacts(s.game),['adventurer']);
    assert.equal(pr.bottle(s.game),'empty');assert.equal(s.game.inventory.items.length,2);assert.equal(runtime.game.supply(s.game).reported,undefined);
    const fresh=gatheringState();assert.equal(c.received(fresh.game),false);assert.equal(c.source(fresh.game),undefined);
    for(const change of [q=>q.linkOffer.quote='unspoken',q=>q.linkAccept.quote='unspoken',q=>delete q.linkOffer]){const bad=structuredClone(s);change(bad.game.practices[0]);assert.equal(runtime.validState(bad),false);}
    for(const input of ['Yes','Do not call with the compass','Say "call with the compass"']){const b=runtime.begin(s,input,'en'),r={...response(b.packet),terms:[],focus:null,confirmation:null,compass:{kind:'call',contact:'adventurer',purpose:'meet',quote:input}};assert.equal(runtime.validResult(r,b.packet),false);}
    const b=runtime.begin(s,'Call the builder with the compass','en'),r={...response(b.packet),terms:[],focus:null,confirmation:null,compass:{kind:'call',contact:'building',purpose:'location',quote:b.packet.input}};assert.equal(runtime.validResult(r,b.packet),false);
    const next=runtime.begin(s,'Hello','en');assert.ok(runtime.validState(next.state));assert.ok(JSON.stringify(next.packet.inventory).length<=1200);assert.deepEqual(next.packet.inventory.compass.contacts,['adventurer']);assert.match(runtime.prompt(next.packet),/,"compass":null/);
});

test('compass location call is bounded, private, saved, and never starts movement or waiting',()=>{
    let s=compassFixture();const pr=runtime.game.practice,protocol=require('../scripts/experimental/native_practice');s=directed(s,'Call with the compass',{compass:{kind:'call',contact:'adventurer',purpose:'location',quote:'Call with the compass'}});
    const p=pr.current(s.game);assert.ok(runtime.validState(s));const before=structuredClone(s.game.inventory),at=Date.now();
    const packet=protocol.packet(s,p,'offer',at);assert.ok(protocol.protocol.valid(packet));assert.equal(packet.recent.length+packet.previous.length,0);assert.equal(packet.context.relationship,undefined);assert.equal(packet.context.collection,undefined);
    assert.equal(packet.context.location.target,s.game.walk.roaming.target);assert.ok(JSON.stringify(packet.context).length<=1200);assert.ok(JSON.stringify(packet).length<4000);
    assert.equal(protocol.validResult({text:'Wait.',choice:null,agree:true},'offer',packet.context),false);
    p.attempts.offer='pending';pr.finish(s.game,'offer',{text:'I am at this forest now.',choice:null,agree:false},at);assert.ok(runtime.validState(s));
    p.attempts.decision='pending';pr.finish(s.game,'decision',{text:'Thank you for telling me.',choice:null,agree:false},at+1);assert.ok(runtime.validState(s));
    assert.equal(p.phase,'done');assert.equal(p.remote.until,undefined);assert.equal(s.game.mode,'idle');assert.deepEqual(s.game.inventory,before);assert.deepEqual(pr.compass.contacts(s.game),['adventurer']);
    const t=runtime.begin(s,'Where was the reply from?','en',at+2);assert.ok(runtime.validState(t.state));assert.equal(t.packet.world.reported.id,p.remote.target);assert.equal(t.packet.inventory.compass.last.at,at);
    assert.ok(JSON.stringify(t.packet.world).length+JSON.stringify(t.packet.calendar).length<=2000);assert.ok(runtime.validState(JSON.parse(JSON.stringify(s))));
    for(const change of [c=>c.contact='building',c=>c.location.target='chip:mountain_gift',c=>c.answer='Unspoken answer']){const bad=structuredClone(t.state);change(bad.turns.at(-1).practice.context);assert.equal(runtime.validState(bad),false);}
});

test('compass meeting waits exactly ten real minutes after both decisions, not the location answer',()=>{
    let s=compassFixture();const pr=runtime.game.practice,w=runtime.game.walk;s=directed(s,'Call with the compass to meet',{compass:{kind:'call',contact:'adventurer',purpose:'meet',quote:'Call with the compass to meet'}});const p=pr.current(s.game),at=Date.now();
    p.attempts.offer='pending';pr.finish(s.game,'offer',{text:'Yes, we can meet here.',choice:null,agree:true},at);assert.equal(p.remote.until,undefined);
    p.attempts.decision='pending';pr.finish(s.game,'decision',{text:'I agree to meet.',choice:null,agree:true},at+1234);assert.equal(p.remote.until,at+1234+600000);assert.equal(s.game.mode,'idle');assert.ok(runtime.validState(s));
    const target=p.remote.target;assert.equal(w.roam(s.game,p.remote.until-1),false);assert.equal(s.game.walk.roaming.target,target);assert.equal(w.roam(s.game,p.remote.until),true);assert.notEqual(s.game.walk.roaming.target,target);
    assert.equal(pr.compass.snapshot(s.game).last.target,target,'last answer remains historical after patrol');assert.ok(runtime.validState(s));
});

test('old completed saves offer only at a new real meeting, decline preserves items, and introductions share slots',()=>{
    const pr=runtime.game.practice,protocol=require('../scripts/experimental/native_practice');let s=compassFixture();const first=s.game.practices[0];delete first.linkAccept;delete first.linkOffer;delete first.linkEnabled;s.turns.pop();first.affinity={slot:'feedback',delta:1,kind:'conduct',quote:'Actual report',reason:'Actual return.'};
    assert.ok(runtime.validState(s));assert.equal(pr.compass.face(s.game,first,'feedback'),null,'old completed speech is never replayed as a grant');
    const target=first.homeTarget;s=arrived(s,target);const p=pr.create(s.game,s.game.walk.encounter);const packet=protocol.packet(s,p,'offer');assert.equal(packet.context.link.grant,true);
    finishLine(s.game,'offer',{text:'You may have my spare compass.',linkOffer:{quote:'You may have my spare compass.'}});finishLine(s.game,'decision',{text:'Not this time. Thank you.',choice:'decline',affinity:{delta:1,kind:'conversation',quote:'Thank you.',reason:'Polite direct reply.'}});assert.equal(pr.compass.received(s.game),false);assert.ok(runtime.validState(s));
    s.game.island.assets.palms_survey={...s.game.island.assets.palms_gift,dx:270};runtime.game.perception.observe(s.game);s=arrived(s,target);const next=pr.create(s.game,s.game.walk.encounter),combined=protocol.packet(s,next,'offer');assert.ok(combined.context.introduce);assert.equal(combined.context.link.grant,true);assert.ok(JSON.stringify(combined.context).length<=1200);
    const offer={text:'The builder surveys that forest. My spare compass is yours if you want it.',choice:null,introduction:{quote:'The builder surveys that forest.'},linkOffer:{quote:'My spare compass is yours if you want it.'}};assert.ok(protocol.validResult(offer,'offer',combined.context));finishLine(s.game,'offer',offer);finishLine(s.game,'decision',{text:'I accept your compass and contact.',choice:'decline',linkAccept:{quote:'I accept your compass and contact.'}});
    assert.equal(pr.compass.received(s.game),true);assert.equal(next.lines.length,2);assert.equal(pr.allItems(s.game).length,2);assert.ok(runtime.validState(s));
});

test('actual builder meeting can exchange only his own contact after compass acquisition',()=>{
    const pr=runtime.game.practice,protocol=require('../scripts/experimental/native_practice');let s=compassFixture();const first=s.game.practices[0];s.game.island.assets.palms_survey={...s.game.island.assets.palms_gift,dx:270};runtime.game.perception.observe(s.game);
    // Two considerate direct conversations establish the existing introduction threshold.
    for(let i=0;i<2;i++){s=arrived(s,first.homeTarget);pr.create(s.game,s.game.walk.encounter);finishLine(s.game,'offer');finishLine(s.game,'decision',{text:'Thank you.',choice:'decline',affinity:{delta:1,kind:'conversation',quote:'Thank you.',reason:'Kind direct reply.'}});}
    s=arrived(s,first.homeTarget);const intro=pr.create(s.game,s.game.walk.encounter);assert.ok(intro.introduce);finishLine(s.game,'offer',{text:'The builder visits that forest.',introduction:{quote:'The builder visits that forest.'}});finishLine(s.game,'decision',{choice:'decline'});
    assert.deepEqual(pr.compass.contacts(s.game),['adventurer']);const target=s.game.walk.builder.target;
    s=directed(s,'Which forest?',{focus:{targetId:target,quote:'Which forest?'}});s=directed(s,'Yes',{confirmation:{targetId:target,quote:'Yes'}});s=directed(s,'Walk to meet the builder',{action:{kind:'walk',targetId:target,quote:'Walk to meet the builder'}});
    for(let i=0;i<2000&&s.game.mode==='move';i++)runtime.game.tick(s.game,.1);const p=pr.create(s.game,s.game.walk.encounter);assert.equal(p.npc,'building');
    const packet=protocol.packet(s,p,'offer');assert.deepEqual(packet.context.link,{grant:false,contact:'building'});assert.equal(packet.context.relationship,undefined);
    finishLine(s.game,'offer',{text:'Let us exchange compass contacts.',linkOffer:{quote:'Let us exchange compass contacts.'}});finishLine(s.game,'decision',{text:'Yes, let us exchange contacts.',choice:'decline',linkAccept:{quote:'Yes, let us exchange contacts.'}});finishLine(s.game,'feedback');assert.deepEqual(pr.compass.contacts(s.game),['adventurer','building']);assert.equal(p.lines.length,3);assert.ok(runtime.validState(s));
    s=directed(s,'Call the builder with the compass',{compass:{kind:'call',contact:'building',purpose:'location',quote:'Call the builder with the compass'}});finishLine(s.game,'offer',{text:'PRIVATE BUILDER ANSWER',agree:false});finishLine(s.game,'decision',{agree:false});assert.ok(runtime.validState(s));
    s=arrived(s,first.homeTarget);const reunion=pr.create(s.game,s.game.walk.encounter);assert.ok(reunion);assert.doesNotMatch(JSON.stringify(protocol.packet(s,reunion,'offer').previous),/PRIVATE BUILDER ANSWER/,'another person never receives this private call as adventurer history');
});

test('received offscreen location is one real chip, circle and agreement never walk, later explicit walk follows real ground',()=>{
    const pr=runtime.game.practice;let s=compassFixture();for(let x=700;x<=1300;x+=50)s.game.island.assets['ground_'+x]={dx:x-10,dy:190,sx:0,sy:0,sw:20,sh:20,scale:1,img:'fixture',type:'ground'};
    s.game.island.assets.palms_far={...s.game.island.assets.palms_gift,dx:1220};s.game.walk.roaming.target='chip:palms_far';
    s=directed(s,'Call with the compass',{compass:{kind:'call',contact:'adventurer',purpose:'location',quote:'Call with the compass'}});finishLine(s.game,'offer',{agree:false});finishLine(s.game,'decision',{agree:false});
    assert.equal(runtime.game.perception.chips(s.game).some(p=>p.id==='chip:palms_far'),false);
    const direct=directed(s,'受信した場所へ歩いて',{action:{kind:'walk',targetId:'chip:palms_far',quote:'受信した場所へ歩いて'}});
    assert.equal(direct.game.mode,'move');assert.deepEqual(direct.game.walk.confirmed,s.game.walk.confirmed);assert.ok(runtime.validState(JSON.parse(JSON.stringify(direct))));
    const wrong=directed(s,'受信した場所へ歩いて',{action:{kind:'walk',targetId:'chip:palms_gift',quote:'受信した場所へ歩いて'}});
    assert.equal(wrong.game.mode,'idle');assert.equal(wrong.turns.at(-1).actionCheck.accepted,false);
    s=directed(s,'Show the received location',{focus:{targetId:'chip:palms_far',quote:'Show the received location'}});assert.equal(s.game.mode,'idle');s=directed(s,'Yes',{confirmation:{targetId:'chip:palms_far',quote:'Yes'}});assert.equal(s.game.mode,'idle');assert.ok(runtime.validState(s));
    s=directed(s,'walk there',{action:{kind:'walk',targetId:'chip:palms_far',quote:'walk there'}});assert.equal(s.game.mode,'move');for(let i=0;i<4000&&s.game.mode==='move';i++)runtime.game.tick(s.game,.1);assert.equal(s.game.walk.encounter.target,'chip:palms_far');assert.ok(runtime.validState(s));
    const bad=structuredClone(s);bad.turns.at(-1).world.reported.id='chip:mountain_gift';assert.equal(runtime.validState(bad),false);
});

test('compass session saves two remote lines, cancels late replies, rejects failed persistence and never restarts a call on load',async()=>{
    const {createSession}=require('../scripts/experimental/native_store'),pr=runtime.game.practice;const initial=compassFixture();let now=Date.now(),saved=structuredClone(initial),calls=0,release,fail=false;
    const store={load:()=>({ok:true,value:structuredClone(saved)}),save:s=>{assert.ok(runtime.validState(s));if(fail)return {ok:false,reason:'fixture'};saved=structuredClone(s);return {ok:true};}};
    const responder={cancel(){},dispose(){},async reply(p){return {ok:true,proposal:{...response(p),terms:[],focus:null,confirmation:null,compass:{kind:'call',contact:'adventurer',purpose:'meet',quote:p.input}}};}};
    const practiceResponder={cancel(){},dispose(){},async reply(p){calls++;if(release!==false)await new Promise(r=>release=r);return {ok:true,proposal:{text:p.stage==='offer'?'We can meet at this forest.':'I agree.',choice:null,agree:true}};}};
    const options={store,responder,practiceResponder,wallClock:()=>now};let session=createSession(options);assert.ok(session.load().ok);assert.ok((await session.submit('Call with the compass','en')).ok);const id=pr.current(saved.game).id;
    const pending=session.practiceNext(id);await new Promise(r=>setImmediate(r));session.cancel();release();assert.equal((await pending).ok,false);assert.equal(pr.current(saved.game).remote.target,undefined);assert.equal(pr.current(saved.game).remote.until,undefined);session.dispose();
    release=false;session=createSession(options);session.load();assert.equal(calls,1);assert.ok((await session.submit('Call with the compass','en')).ok);const nextId=pr.current(saved.game).id;assert.ok((await session.practiceNext(nextId)).ok);now+=500;assert.ok((await session.practiceNext(nextId)).ok);assert.equal(calls,3);const until=pr.current(saved.game).remote.until;assert.equal(until,now+600000);assert.equal(pr.current(saved.game).lines.length,2);session.dispose();
    session=createSession(options);session.load();assert.equal(calls,3);assert.equal(pr.current(saved.game).remote.until,until);assert.equal((await session.practiceNext(nextId)).ok,false);
    assert.ok((await session.submit('Call with the compass','en')).ok);const failureId=pr.current(saved.game).id;fail=true;assert.equal((await session.practiceNext(failureId)).ok,false);assert.equal(calls,3,'failure to save input prevents generation');session.dispose();
});
function builderMeeting(s){const pr=runtime.game.practice,target=s.game.walk.builder.target;
    if(pr.active(s.game))pr.stop(s.game);s.game.walk.encounter.phase='done';
    s=directed(s,'Which forest?',{focus:{targetId:target,quote:'Which forest?'}});s=directed(s,'Yes',{confirmation:{targetId:target,quote:'Yes'}});
    s=directed(s,'Walk to the forest to meet the builder',{action:{kind:'walk',targetId:target,quote:'Walk to the forest to meet the builder'}});
    for(let i=0;i<2000&&s.game.mode==='move';i++)runtime.game.tick(s.game,.1);
    const p=pr.create(s.game,s.game.walk.encounter);assert.equal(p.npc,'building');return s;}

function contactVisitFixture(){let s=casinoInvitationFixture(false);s=directed(s,'Exit the casino',{casino:{kind:'exit',quote:'Exit the casino'}});for(let i=0;i<500&&s.game.casino.inside;i++)runtime.game.tick(s.game,.1);return s;}
test('contact-purpose visits preserve the actual request, avoid builder work, and exchange only with original consent',()=>{
    const pr=runtime.game.practice,w=runtime.game.walk,protocol=require('../scripts/experimental/native_practice');
    const inputs=['コンパスの連絡先を建築士さんと交換したいから、建築士さんを探して','建築士さんとコンパスの連絡先を交換しに会いに行って','Find the builder to exchange compass contacts','找建筑师交换指南针联系方式','Найди строителя для обмена контактами компаса','Busca al arquitecto para intercambiar contactos de brújula','Procure o construtor para trocar contatos da bússola','Suche den Baumeister zum Austausch der Kompasskontakte'];
    for(const input of inputs){assert.equal(w.visitPurpose(input),'contact',input);assert.ok(w.searchDirective(input),input);}
    for(const input of ['建築士さんを探して、コンパスの連絡先を交換して','建築士さんと連絡先を交換しに会いに行って']){assert.equal(w.visitPurpose(input),'contact');assert.ok(w.searchDirective(input));}
    for(const input of ['建築士さんとコンパスの連絡先を交換できる？','「建築士さんを探してコンパスの連絡先を交換して」と言った','建築士さんを探さないで、コンパスの連絡先を交換して'])assert.equal(w.searchDirective(input),false,input);
    for(const input of ['コンパスの連絡先を交換しないで建築士さんを探して','Find the builder but do not exchange compass contacts'])assert.notEqual(w.visitPurpose(input),'contact');
    const initial=contactVisitFixture();
    const legacy=socialVisitFixture('Find the adventurer to exchange compass contacts','meet');assert.ok(runtime.validState(legacy),'old meeting purpose is validated with the original classifier');assert.equal(pr.current(legacy.game).contactVisit,undefined);
    for(const input of inputs.slice(0,2)){
        let s=structuredClone(initial);
        if(pr.active(s.game))pr.stop(s.game);s.game.walk.encounter.phase='done';
        s=directed(s,input,{search:{quote:input}});for(let i=0;i<2000&&s.game.mode==='move';i++)runtime.game.tick(s.game,.1);
        const p=pr.create(s.game,s.game.walk.encounter,true,w.visitPurpose(input));assert.ok(p.contactVisit);assert.equal(p.builderEnabled,undefined);
        const before=JSON.stringify(pr.building(s.game)),home=JSON.stringify(s.game.home),items=JSON.stringify(s.game.inventory);
        for(const locale of runtime.locales){s.locale=locale;const packet=protocol.packet(s,p,'offer',epoch);assert.ok(protocol.protocol.valid(packet));assert.equal(packet.context.contactVisit,true);assert.equal(packet.context.construction,undefined);assert.equal(packet.context.building,undefined);assert.equal(packet.context.craft,undefined);assert.ok(!protocol.protocol.prompt(packet).includes('proactively propose building'));assert.ok(JSON.stringify(packet.context).length<=1200);}
        const offer='Would you like to exchange my compass contact?';builderLine(s,'offer',{text:offer,choice:null,linkOffer:{quote:offer}});
        const accept='Yes, I would like to exchange contacts with you.';builderLine(s,'decision',{text:accept,choice:'decline',linkAccept:{quote:accept}});
        builderLine(s,'feedback',{text:'Now we can contact each other.',choice:null});assert.ok(pr.compass.contacts(s.game).includes('building'));
        assert.equal(JSON.stringify(pr.building(s.game)),before);assert.equal(JSON.stringify(s.game.home),home);assert.equal(JSON.stringify(s.game.inventory),items);
        assert.ok(runtime.validState(JSON.parse(JSON.stringify(s))));
        const bad=structuredClone(s);bad.turns.find(t=>t.input===input).input='建築士さんを探して';assert.equal(runtime.validState(bad),false);
    }
    const a=socialVisitFixture('Find the adventurer to exchange compass contacts');const p=pr.current(a.game);assert.ok(p.contactVisit);assert.equal(p.gather,undefined);assert.equal(p.delivery,undefined);assert.equal(p.introduce,undefined);assert.ok(runtime.validState(a));
    const packet=protocol.packet(a,p,'offer');assert.equal(protocol.validResult({text:'Bring wood.',choice:null,builderOffer:{quote:'Bring wood.'}},'offer',packet.context),false);
    finishLine(a.game,'offer',{text:'Hello, I prefer not to exchange contacts.',choice:null});finishLine(a.game,'decision',{text:'I understand.',choice:'decline'});finishLine(a.game,'feedback',{text:'See you.',choice:null});assert.equal(p.linkAccept,undefined);assert.ok(runtime.validState(a));
});
function builderLine(s,slot,result){const pr=runtime.game.practice,protocol=require('../scripts/experimental/native_practice'),p=pr.current(s.game),packet=protocol.packet(s,p,slot);
    assert.ok(protocol.protocol.valid(packet));assert.ok(protocol.validResult(result,slot,packet.context),JSON.stringify(result));finishLine(s.game,slot,result);assert.ok(runtime.validState(s),'builder '+slot);return packet;}

test('contact visit leaves a qualified house consultation intact and loading an unfinished visit does not generate or speak',()=>{
    const pr=runtime.game.practice,w=runtime.game.walk,protocol=require('../scripts/experimental/native_practice');let s=homeFixture(false);
    pr.stop(s.game);s.game.walk.encounter.phase='done';const input='建築士さんと連絡先を交換しに会いに行って';
    s=directed(s,input,{search:{quote:input}});for(let i=0;i<2000&&s.game.mode==='move';i++)runtime.game.tick(s.game,.1);
    const p=pr.create(s.game,s.game.walk.encounter,true,w.visitPurpose(input)),before=structuredClone(s.game.home),held=pr.building(s.game).held;
    assert.equal(pr.building(s.game).task.phase,'done');const c=protocol.packet(s,p,'offer').context;assert.equal(c.construction,undefined);assert.equal(c.building,undefined);assert.equal(c.link,undefined,'builder cannot award the initial compass');
    builderLine(s,'offer',{text:'Hello again.',choice:null});assert.equal(protocol.packet(s,p,'decision').context.handling,undefined);
    let saved=structuredClone(s),calls=0;const session=require('../scripts/experimental/native_store').createSession({store:{load:()=>({ok:true,value:structuredClone(saved)}),save:v=>{saved=structuredClone(v);return {ok:true};}},responder:{cancel(){},dispose(){},async reply(){calls++;throw Error('No automatic generation');}},practiceResponder:{cancel(){},dispose(){},async reply(){calls++;throw Error('No automatic conversation');}}});
    const loaded=session.load();assert.ok(loaded.ok);session.pulse(false);assert.equal(calls,0);assert.equal(pr.current(loaded.state.game).phase,'decision');assert.equal(pr.current(loaded.state.game).suspended,true);assert.deepEqual(loaded.state.game.home,before);assert.deepEqual(pr.building(loaded.state.game).held,held);assert.ok(runtime.validState(loaded.state));session.dispose();
});
function builderTaskVisit(s,kind,count=0,delta=0){s=builderMeeting(s);const pr=runtime.game.practice,type=pr.building(s.game).task.type;
    const offer='Please bring the remaining '+type+' for this task.';builderLine(s,'offer',{text:offer,choice:null,builderOffer:{quote:offer}});
    const text=kind==='accept'?'I accept this materials task.':kind==='accept-deliver'?'I accept the task and hand over '+count+' '+type+' now.':kind==='deliver'?'I hand over '+count+' '+type+' for the task.':'I prefer to leave it for now.';
    builderLine(s,'decision',{text,choice:'decline',builderChoice:{kind,count,quote:text}});
    builderLine(s,'feedback',{text:'Thank you for telling me.',choice:null,affinity:{delta,kind:pr.builderDelivery({kind})?'conduct':'conversation',quote:text,reason:'A thoughtful exchange.'}});return s;}

function homeFixture(materials=true){const pr=runtime.game.practice;let s=introduceFixture();
    // Retain the existing graph centres; supply contiguous actual grass for this fixture.
    for(const a of Object.values(s.game.island.assets).filter(a=>a.type==='ground')){a.dx-=15;a.dy-=15;a.sw=50;a.sh=50;}
    for(const type of ['wood','stone']){s=freely(s,type);completeCollection(s.game);s=builderTaskVisit(s,'accept-deliver',2,1);}
    pr.home.refresh(s.game,epoch,pr);assert.ok(s.game.home);absence.install(s.game,epoch);
    if(!materials)return s;
    for(let n=1;n<=3;n++){absence.advance(s.game,epoch+n*2*absence.HOUR);s=freely(s,'wood');completeCollection(s.game);}
    s=freely(s,'stone');completeCollection(s.game);assert.ok(runtime.validState(s));return s;}
function homeOrder(s,input,kind){for(let n=0;n<1000&&s.game.home?.inside&&s.game.home?.roomRoute;n++)runtime.game.tick(s.game,.1);const b=runtime.begin(s,input,'en');assert.ok(runtime.game.practice.home.validRequest({kind,quote:input},b.packet),JSON.stringify({kind,home:b.packet.inventory.home,action:b.packet.world.currentAction,phase:b.packet.practice?.context.phase}));return directed(s,input,{home:{kind,quote:input}});}
test('capacity installation never hides excess current-save possessions on an unrendered floor or overwrites their save',()=>{
    const fs=require('node:fs'),path=require('node:path'),{createStore,createSession}=require('../scripts/experimental/native_store');
    for(const inside of [false,true]){let s=inside?bedFixture():homeFixture();const pr=runtime.game.practice;
        if(inside){s=homeOrder(s,'Leave my house','exit');for(let n=0;n<500&&s.game.home.exit;n++)runtime.game.tick(s.game,.1);
            for(let n=0;n<7;n++){absence.advance(s.game,s.game.absence.now+2*absence.HOUR);s=freely(s,'wood');completeCollection(s.game);}
            s=homeOrder(s,'Enter my house','enter');for(let n=0;n<2000&&(!s.game.home.inside||s.game.home.roomRoute);n++)runtime.game.tick(s.game,.1);assert.ok(s.game.home.inside);assert.ok(pr.storage.migrationPlan(s.game).ok);
        }
        const folder=fs.mkdtempSync(path.resolve('docs/.local-history/verification-runs/capacity-guard-')),store=createStore(folder);assert.ok(store.save(s).ok);const before=fs.readFileSync(store.file);
        const session=createSession({store,handCapacity:true,responder:{cancel(){},dispose(){}}});assert.equal(session.enter().error,'save');assert.deepEqual(fs.readFileSync(store.file),before);assert.equal(store.load().value.game.storage,undefined);session.dispose();
    }
});
test('small hand builds a home through real partial deposits without losing IDs or charging deposits twice',()=>{
    const pr=runtime.game.practice;let s=homeFixture(false);s.game.storage=pr.storage.migrationPlan(s.game).storage;
    for(const [type,quantity]of [['wood',2],['wood',2],['wood',2],['stone',2]]){
        absence.advance(s.game,s.game.absence.now+2*absence.HOUR);s=freely(s,type);completeCollection(s.game);assert.ok(pr.storage.valid(s.game));
        s=builderMeeting(s);const offer='I agree to hold these materials for your house.';builderLine(s,'offer',{text:offer,choice:null,homeConsent:{quote:offer}});
        const answer='I hand over these materials now for my house.',deposit={wood:type==='wood'?quantity:0,stone:type==='stone'?quantity:0,quote:answer};
        builderLine(s,'decision',{text:answer,choice:'decline',homeDeposit:deposit});pr.storage.sync(s.game);
        builderLine(s,'feedback',{text:'I am holding your materials. No construction has started.',choice:null});assert.equal(s.game.home.phase,'planning');assert.ok(runtime.validState(s));
        s=directed(s,'Hello',{terms:[]});assert.ok(runtime.validState(s));
    }
    assert.deepEqual(pr.home.held(s.game,pr),{wood:8,stone:4});assert.equal(s.game.home.deposits.length,4);
    const paid=s.game.home.deposits.flatMap(d=>d.items);assert.equal(new Set(paid).size,8);assert.ok(paid.every(id=>!s.game.inventory.items.some(i=>i.id===id)));
    s=homeConsult(s);s=homeOrder(s,'Mark a place for my house','site');s=homeOrder(s,'Yes','confirm');s=homeApprove(s);
    assert.equal(s.game.home.phase,'building');assert.deepEqual(s.game.home.payment.items,[]);assert.deepEqual(s.game.home.payment.held,{wood:8,stone:4});assert.ok(runtime.validState(JSON.parse(JSON.stringify(s))));
    const negative=structuredClone(s);negative.game.home.deposits[0].at=-1;assert.equal(runtime.validState(negative),false);
    s=freely(s,'flower');completeCollection(s.game);assert.ok(runtime.validState(s));
    const hidden=structuredClone(s),i=hidden.game.inventory.items.findIndex(i=>i.type==='flower'),flower=hidden.game.inventory.items.splice(i,1)[0],d=hidden.game.home.deposits[0];
    d.items.push(flower.id);hidden.game.inventory.spent.push({by:'house-deposit-'+d.practice,item:flower});pr.storage.sync(hidden.game);
    assert.equal(runtime.validState(hidden),false,'construction custody cannot become hidden storage for non-building items');
});
function homePlan(){let s=homeFixture();s=homeOrder(s,'Mark a place for my house','site');s=homeOrder(s,'Yes','confirm');s=homeOrder(s,'Build my house','build');assert.equal(s.game.home.phase,'planning');assert.ok(runtime.validState(s));return s;}
function homeApprove(s,accept=true){s=builderMeeting(s);
    const offer='I approve this hut: total 8 wood and 4 stone, including your deposits; ten minutes, no cancellation after start.';
    builderLine(s,'offer',{text:offer,choice:null,homeConsent:accept?{quote:offer}:null});
    const answer=accept?'I agree to spend the additional six wood and two stone and start construction here.':'I will think about this.';
    builderLine(s,'decision',{text:answer,choice:'decline',homeConsent:accept?{quote:answer}:null});
    builderLine(s,'feedback',{text:accept?'Construction has started.':'No construction started.',choice:null});return s;}

function homeConsult(s,accept=true){s=builderMeeting(s);const offer='Would you like a hut? Total wood8 stone4 includes your deposits; ten minutes to build.';
    const packet=builderLine(s,'offer',{text:offer,choice:null,homeConsent:{quote:offer}});assert.equal(packet.context.construction.mode,'consult');
    const answer=accept?'I would like to plan my home and choose an empty site with my player.':'I prefer not to plan a home yet.';
    builderLine(s,'decision',{text:answer,choice:'decline',homeConsent:accept?{quote:answer}:null});
    builderLine(s,'feedback',{text:'Choose and confirm an empty site, collect any missing materials, then visit me again to decide.',choice:null});return s;}

test('qualified builder proactively proposes a home without a private build command, then the companion decides within three lines',()=>{
    const pr=runtime.game.practice;let s=homeFixture(),bag=structuredClone(s.game.inventory);s=homeConsult(s);
    assert.ok(pr.home.consultation(s.game));assert.equal(pr.current(s.game).lines.length,3);assert.equal(s.game.home.phase,'planning');assert.equal(s.game.home.request,undefined);assert.deepEqual(s.game.inventory,bag);
    s=JSON.parse(JSON.stringify(s));s=homeOrder(s,'Mark a place for my house','site');s=homeOrder(s,'Yes','confirm');
    assert.equal(s.game.home.phase,'planning','a circle and yes never start work');assert.deepEqual(s.game.inventory,bag);
    s=homeApprove(s);assert.equal(s.game.home.request,undefined);assert.equal(s.game.home.phase,'building');assert.equal(s.game.home.payment.source,s.game.home.confirmed.turn);assert.equal(s.game.home.payment.items.length,8);
    assert.ok(runtime.validState(s));const forged=structuredClone(s),c=pr.home.consultation(forged.game);delete c.homeConsent.decision;assert.equal(runtime.validState(forged),false,'payment needs the actual prior mutual planning proposal');
});

test('home consultation supports a material shortfall and refusal, without charging, auto-gathering or expanding seven-locale packets',()=>{
    const pr=runtime.game.practice,protocol=require('../scripts/experimental/native_practice');let s=homeFixture(false),bag=structuredClone(s.game.inventory);s=homeConsult(s,false);assert.equal(pr.home.consultation(s.game),undefined);
    s=homeConsult(s);assert.ok(pr.home.consultation(s.game));assert.deepEqual(s.game.inventory,bag);assert.equal(s.game.home.phase,'planning');
    s=homeOrder(s,'Mark a place for my house','site');s=homeOrder(s,'Yes','confirm');s=builderMeeting(s);
    for(const locale of runtime.locales){s.locale=locale;const p=protocol.packet(s,pr.current(s.game),'offer');assert.ok(protocol.protocol.valid(p));assert.equal(p.context.construction.mode,'build');
        assert.equal(protocol.validResult({text:'I approve building now.',choice:null,homeConsent:{quote:'I approve building now.'}},'offer',p.context),false);
        assert.ok(JSON.stringify(p.context).length<=1200);assert.ok(protocol.protocol.prompt(p).includes('Do not stop at saying the materials are ready'));
        const b=runtime.begin(s,'Hello',locale);assert.ok(JSON.stringify(b.packet.inventory).length<=1200);assert.ok(runtime.validPacket(b.packet));}
    assert.deepEqual(s.game.inventory,bag);assert.equal(s.game.home.phase,'planning');assert.equal(s.game.mode,'idle');
});

test('home proposal, separate confirmation/request and actual builder/companion consent charge only remaining real materials once',()=>{
    const pr=runtime.game.practice;let s=homePlan();const ids=pr.allItems(s.game).map(i=>i.id),held=structuredClone(pr.building(s.game).held),hearts=pr.relationship(s.game).hearts;
    s=homeApprove(s);assert.equal(s.game.home.phase,'building');assert.equal(s.game.home.payment.items.length,8);assert.deepEqual(pr.building(s.game).held,held);assert.deepEqual(held,{wood:2,stone:2});assert.equal(pr.relationship(s.game).hearts,hearts);
    assert.equal(s.game.inventory.spent.filter(i=>i.by.startsWith('house-')).length,8);assert.deepEqual([...pr.allItems(s.game).map(i=>i.id)].sort(),[...ids].sort());
    assert.equal(pr.home.commit(s.game,pr.current(s.game),pr),false);assert.ok(runtime.validState(s));
    const b=runtime.begin(s,'Show inventory','en');assert.ok(runtime.validState(b.state));assert.ok(runtime.validPacket(b.packet));assert.ok(JSON.stringify(b.packet.inventory).length<=1200);
});

test('polite exit requests require personal acceptance and save; capability, negative, quoted and bare replies never exit',async()=>{
    const pr=runtime.game.practice;let inside=homeApprove(homePlan());pr.home.refresh(inside.game,inside.game.home.readyAt,pr);inside=homeOrder(inside,'Enter my house','enter');
for(let i=0;i<2000&&(inside.game.home.travel||inside.game.home.roomRoute);i++)runtime.game.tick(inside.game,.1);
    assert.ok(inside.game.home.inside);const bag=structuredClone(inside.game.inventory);
    const inputs=['一旦家の外にでてほしいんだけど、できる？','家の外にでてくれる？'];
    for(const input of inputs){
        const b=runtime.begin(inside,input,'ja'),r={...response(b.packet),terms:[],focus:null,confirmation:null,home:{kind:'exit',quote:input}};
        assert.ok(runtime.validResult(r,b.packet),input);
        assert.equal(runtime.validResult({...r,interpretation:{kind:'question',summary:'A question.'}},b.packet),false);
        const refusal=runtime.finish(b.state,b.packet.id,b.state.revision,{...response(b.packet),terms:[],focus:null,confirmation:null});assert.equal(refusal.game.home.exit,undefined);
        let saved=structuredClone(inside),calls=0;const store={load:()=>({ok:true,value:structuredClone(saved)}),save:s=>{assert.ok(runtime.validState(s));saved=structuredClone(s);return {ok:true};}};
        const session=require('../scripts/experimental/native_store').createSession({store,wallClock:()=>inside.game.home.now,responder:{cancel(){},dispose(){},async reply(p){calls++;return {ok:true,proposal:{...r,home:{kind:'exit',quote:p.input}}};}}});
        assert.ok(session.enter().ok);assert.ok((await session.submit(input,'ja')).ok);assert.equal(calls,1);assert.equal(saved.game.home.exit.phase,'walk');
        const s=JSON.parse(JSON.stringify(saved));session.dispose();for(let i=0;i<100&&s.game.home.exit;i++)runtime.game.tick(s.game,.1);
        assert.equal(s.game.home.inside,false);assert.deepEqual(s.game.inventory,bag);assert.ok(runtime.validState(s));
        const old=structuredClone(s);old.turns.at(-1).input='外に';old.turns.at(-1).result.home.quote='外に';old.game.home.history.at(-1).quote='外に';
        assert.ok(runtime.validState(old),'legacy accepted exits remain readable without changing original evidence');
        assert.equal(pr.home.validRequest({kind:'exit',quote:'外に'},runtime.begin(inside,'外に','ja').packet),false);
    }
    for(const input of ['外に出られる？','外に出られる','家の外に出ることはできる','家の外にでてくれるか知りたい','家の外にでてほしくない','家の外にでてくれないで','家の外に出ないで','「家の外にでてくれる？」','家の外にでてくれる？と言って','うん','はい','外に','Can I exit the house']){
        assert.equal(pr.home.directive(input,'exit'),false,input);const p=runtime.begin(inside,input,'ja').packet;
        assert.equal(runtime.validResult({...response(p),terms:[],home:{kind:'exit',quote:input}},p),false,input);
        if(input.includes('家の外にでてくれる？'))assert.equal(pr.home.validRequest({kind:'exit',quote:'家の外にでてくれる？'},p),false,'substring cannot bypass whole input guard');
    }
});

function bedFixture(){const pr=runtime.game.practice;let s=homeApprove(homePlan());pr.home.refresh(s.game,s.game.home.readyAt,pr);s=homeOrder(s,'Enter my house','enter');
    for(let i=0;i<2000&&(s.game.home.travel||s.game.home.roomRoute);i++)runtime.game.tick(s.game,.1);assert.ok(s.game.home.inside);return s;}
function reachBed(s){for(let i=0;i<300&&s.game.home.rest.stage==='walk';i++)runtime.game.tick(s.game,.1);assert.equal(s.game.home.rest.stage,'sleep');assert.ok(runtime.validState(s));return s;}

function furnitureOrder(s,input,kind,target,preference){const pr=runtime.game.practice;
    // Page changes are themselves explicit accepted turns, never hidden supply.
    for(let n=0;target&&target!=='hand'&&!pr.furniture.supply(s.game).entries.some(e=>e[0]===target)&&n<100;n++)s=directed(s,'Show next furniture page',{furnitureChoice:{kind:'next',quote:'Show next furniture page'}});
    s=directed(s,input,{furnitureChoice:{kind,quote:input,...(target?{target}:{}),...(preference?{preference}:{})}});assert.ok(s.turns.at(-1).actionCheck.accepted,input);assert.ok(runtime.validState(s),'furniture '+kind);return s;}
function furnitureVisit(s,kind,wood=0,stone=0){s=builderMeeting(s);const q='I offer to handle this actual chest order.';builderLine(s,'offer',{text:q,choice:null,craft:{kind:'offer',quote:q}});
    const text={deposit:'I hand over '+wood+' wood and '+stone+' stone for this chest order.',start:'I agree to spend the entrusted materials and start this chest order.',receive:'I receive the finished chest parts I can carry.',refund:'I take back my entrusted materials.',decline:'I leave this order for now.'}[kind];
    builderLine(s,'decision',{text,choice:'decline',craft:{kind,wood,stone,quote:text}});builderLine(s,'feedback',{text:'Thank you for your decision.',choice:null});return s;}
function furnitureWalk(s){for(let n=0;n<1000&&s.game.storage.motion;n++){runtime.game.tick(s.game,.1);assert.ok(runtime.validState(s),'furniture walking '+n);}assert.equal(s.game.storage.motion,undefined);return s;}
function chestFixture(){
    const pr=runtime.game.practice;let s=bedFixture();s.game.storage=pr.storage.migrationPlan(s.game).storage;s=homeOrder(s,'Leave my house','exit');for(let n=0;n<500&&s.game.home.exit;n++)runtime.game.tick(s.game,.1);
    for(let n=0;n<2;n++){absence.advance(s.game,s.game.absence.now+2*absence.HOUR);s=freely(s,'wood');completeCollection(s.game);}const ids=s.game.inventory.items.map(i=>i.id),original=structuredClone(s.game.inventory.items);
    s=furnitureOrder(s,'Make a storage chest','order');s=furnitureVisit(s,'deposit',2);assert.equal(pr.furniture.pending(s.game).status,'requested');assert.equal(pr.possessions(s.game).wood,2);
    s=furnitureVisit(s,'deposit',2);assert.equal(pr.furniture.pending(s.game).status,'requested');assert.equal(pr.possessions(s.game).wood,0);
    s=furnitureVisit(s,'start');const o=pr.furniture.pending(s.game);assert.equal(o.status,'working');assert.equal(o.readyAt-o.startedAt,180000);assert.deepEqual(o.held,original);
    assert.equal(pr.furniture.refresh(s.game,o.readyAt-1),false);assert.equal(pr.furniture.refresh(s.game,o.readyAt),true);assert.equal(o.status,'ready');assert.equal(s.game.storage.parts.length,0);assert.ok(runtime.validState(JSON.parse(JSON.stringify(s))));
    s=furnitureVisit(s,'receive');assert.equal(s.game.storage.parts.length,3);assert.ok(s.game.storage.parts.every(p=>s.game.storage.locations[p.id].where==='hand'));const f=s.game.storage.furniture.find(f=>f.kind==='chest');
    s=homeOrder(s,'Enter my house','enter');for(let n=0;n<2000&&s.game.home.travel;n++)runtime.game.tick(s.game,.1);s=furnitureOrder(s,'Assemble the chest near the entrance','assemble',f.id,'near');s=furnitureWalk(s);assert.equal(s.game.storage.furniture.find(a=>a.id===f.id).state,'placed');assert.equal(s.game.storage.parts.length,0);assert.ok(runtime.validState(JSON.parse(JSON.stringify(s))));
    assert.deepEqual(s.game.inventory.spent.filter(a=>a.by==='craft-'+o.id).map(a=>a.item.id),ids);assert.equal(s.game.inventory.items.length,0);return {s,id:f.id};
}
test('chest split deposits, explicit start, elapsed manufacture, physical receipt and same-instance assembly preserve current saves',()=>{
    assert.ok(runtime.validState(chestFixture().s));
});
function craftMaterials(s,type){if(s.game.home.inside){s=homeOrder(s,'Leave my house','exit');for(let n=0;n<1000&&s.game.home.exit;n++)runtime.game.tick(s.game,.1);}absence.advance(s.game,s.game.absence.now+2*absence.HOUR);s=freely(s,type);completeCollection(s.game);return s;}
function payChestOrder(s){const pr=runtime.game.practice;for(const type of ['wood','stone']){let o=pr.furniture.pending(s.game),needed=pr.storage.COSTS[o.level][type]-o.held.filter(i=>i.type===type).length;
    while(needed>0){if(!pr.carriedItems(s.game).some(i=>i.type===type))s=craftMaterials(s,type);const n=Math.min(2,needed,pr.carriedItems(s.game).filter(i=>i.type===type).length);assert.ok(n);s=furnitureVisit(s,'deposit',type==='wood'?n:0,type==='stone'?n:0);needed-=n;}}
    s=furnitureVisit(s,'start');const o=pr.furniture.pending(s.game);pr.furniture.refresh(s.game,o.readyAt);assert.ok(runtime.validState(s));return s;}
test('three paid expansions preserve existing box cells and multiple crafted boxes retain distinct contents and positions',()=>{
    const pr=runtime.game.practice;let {s,id}=chestFixture();
    s=craftMaterials(s,'stone');s=homeOrder(s,'Enter my house','enter');for(let n=0;n<2000&&s.game.home.travel;n++)runtime.game.tick(s.game,.1);s=furnitureOrder(s,'Open this chest','open',id);s=furnitureWalk(s);const stored=pr.carriedItems(s.game).find(i=>i.type==='stone').id;s=furnitureOrder(s,'Stow this stone','stow',stored);const oldCell=structuredClone(s.game.storage.locations[stored]);
    for(let level=1;level<=3;level++){s=furnitureOrder(s,'Expand this chest','expand',id);s=payChestOrder(s);const f=s.game.storage.furniture.find(f=>f.id===id);assert.equal(f.level,level);assert.deepEqual(pr.storage.grid(s.game,'box',id),{width:6,height:4+level});assert.deepEqual(s.game.storage.locations[stored],oldCell);}
    s=furnitureOrder(s,'Make another storage chest','order');s=payChestOrder(s);s=furnitureVisit(s,'receive');const second=s.game.storage.furniture.find(f=>f.kind==='chest'&&f.id!==id);s=homeOrder(s,'Enter my house','enter');for(let n=0;n<2000&&s.game.home.travel;n++)runtime.game.tick(s.game,.1);
    if(s.game.storage.parts.some(p=>s.game.storage.locations[p.id].where==='builder')){s=furnitureOrder(s,'Open this chest','open',id);s=furnitureWalk(s);for(const item of pr.carriedItems(s.game))s=furnitureOrder(s,'Stow this material','stow',item.id);s=homeOrder(s,'Leave my house','exit');for(let n=0;n<1000&&s.game.home.exit;n++)runtime.game.tick(s.game,.1);s=furnitureVisit(s,'receive');s=homeOrder(s,'Enter my house','enter');for(let n=0;n<2000&&s.game.home.travel;n++)runtime.game.tick(s.game,.1);}
    s=furnitureOrder(s,'Assemble this chest at the back','assemble',second.id,'back');s=furnitureWalk(s);s=craftMaterials(s,'stone');s=homeOrder(s,'Enter my house','enter');for(let n=0;n<2000&&s.game.home.travel;n++)runtime.game.tick(s.game,.1);
    s=furnitureOrder(s,'Open this chest','open',id);s=furnitureWalk(s);const item=pr.carriedItems(s.game).find(i=>i.type==='stone'),beforeStone=pr.possessions(s.game).stone;assert.ok(item);s=furnitureOrder(s,'Stow this stone','stow',item.id);const position=structuredClone(s.game.storage.locations[item.id]);
    assert.equal(position.box,id);assert.equal(pr.possessions(s.game).stone,beforeStone-1);assert.equal(pr.storage.transfer(s.game,item.id,'box',second.id),false);
    s=furnitureOrder(s,'Open the other chest','open',second.id);s=furnitureWalk(s);assert.deepEqual(s.game.storage.locations[item.id],position);assert.notDeepEqual(pr.storage.furnitureCells(s.game.storage.furniture.find(f=>f.id===id)),pr.storage.furnitureCells(s.game.storage.furniture.find(f=>f.id===second.id)));assert.ok(runtime.validState(JSON.parse(JSON.stringify(s))));
});
test('cancelled split deposits return the same originals only on an actual builder revisit',()=>{
    const pr=runtime.game.practice;let {s}=chestFixture();s=craftMaterials(s,'wood');const originals=structuredClone(pr.carriedItems(s.game));s=furnitureOrder(s,'Make another chest','order');s=furnitureVisit(s,'deposit',2);assert.equal(pr.possessions(s.game).wood,0);
    s=furnitureOrder(s,'Cancel this chest order','cancel');assert.equal(pr.possessions(s.game).wood,0);s=furnitureVisit(s,'refund');assert.deepEqual(pr.carriedItems(s.game),originals);assert.ok(runtime.validState(JSON.parse(JSON.stringify(s))));
});
test('a failed furniture movement save rolls back pose and custody; reopen stops without replay',async()=>{
    const {createSession}=require('../scripts/experimental/native_store');let {s,id}=chestFixture(),saved=structuredClone(s),clock=0,fail=false;
    const store={load:()=>({ok:true,value:structuredClone(saved)}),save(v){if(fail)return {ok:false,error:'save'};saved=structuredClone(v);return {ok:true};}},responder={cancel(){},dispose(){},async reply(p){return {ok:true,proposal:{...response(p),terms:[],focus:null,confirmation:null,furnitureChoice:{kind:'open',target:id,quote:p.input}}};}};
    const session=createSession({store,responder,handCapacity:true,clock:()=>clock,wallClock:()=>s.game.absence.now});assert.ok(session.load().ok);assert.ok(session.enter().ok);assert.ok((await session.submit('Open this chest','en')).ok);const before=structuredClone(saved);fail=true;clock+=100;assert.equal(session.pulse(false).ok,false);assert.deepEqual(saved,before);session.dispose();
    fail=false;const reopened=createSession({store,responder,handCapacity:true});assert.ok(reopened.load().ok);assert.equal(reopened.load().state.game.storage.motion,undefined);assert.deepEqual(reopened.load().state.game.home.room,before.game.home.room);reopened.dispose();
});
test('furniture imperative guards cover seven languages and reject questions, negation, quotation and bare agreement',()=>{
    const f=runtime.game.practice.furniture;for(const [kind,inputs]of Object.entries({order:['収納箱を作って','Make a storage chest','制作储物箱','Сделай сундук','Fabrica un cofre','Fabrique um baú','Baue eine Truhe'],disassemble:['ベッドを分解して','Disassemble the bed','拆解床','Разбери кровать','Desmonta la cama','Desmonte a cama','Zerlege das Bett'],carry:['部品を奥へ運んで','Carry the part to the back','搬运零件','Перенеси деталь','Lleva la pieza','Leve a peça','Trage das Teil']}))for(const input of inputs)assert.equal(f.directive(input,kind),true,input);
    for(const input of ['はい','Yes','収納箱を作れる？','収納箱を作らないで','「収納箱を作って」と言って','Can you make a chest','Do not make a chest','不要制作储物箱','Не сделай сундук','Não fabrique um baú','Baue keine Truhe'])assert.equal(f.directive(input,'order'),false,input);
    for(const reply of ['うん','わかった','Yes','OK','Sure','分解せえへんで','収納箱は作らへん','I will not open it.','ベッドを分解する？','「箱を開ける」'])assert.equal(f.willing(reply),false,reply);
});
test('dismantling uses the whole room, floor items remain walkable and no automatic pickup occurs',()=>{
    const pr=runtime.game.practice;let s=bedFixture();s.game.storage=pr.storage.migrationPlan(s.game).storage;const original=structuredClone(s.game.inventory);
    s=furnitureOrder(s,'Disassemble the bed','disassemble','bed:original');s=furnitureWalk(s);assert.equal(s.game.storage.parts.length,4);const parts=structuredClone(s.game.storage.locations);
    assert.ok(Object.values(parts).some(l=>Math.abs(l.x-8)+Math.abs(l.y-2)>3));assert.equal(pr.storage.reachable(s.game).size,80);for(let n=0;n<50;n++)runtime.game.tick(s.game,.1);assert.deepEqual(s.game.storage.locations,parts);assert.deepEqual(s.game.inventory,original);
    s=directed(s,'Assemble the bed',{furnitureChoice:{kind:'assemble',target:'bed:original',quote:'Assemble the bed'}});assert.equal(s.turns.at(-1).actionCheck.accepted,false);
    for(const part of s.game.storage.parts){s=furnitureOrder(s,'Carry this bed part to the back','carry',part.id,'back');s=furnitureWalk(s);}
    assert.equal(s.game.storage.parts.length,4);assert.ok(s.game.storage.parts.every(p=>s.game.storage.locations[p.id].where==='floor'));
    s=furnitureOrder(s,'Assemble the bed at the back','assemble','bed:original','back');s=furnitureWalk(s);assert.equal(s.game.storage.parts.length,0);s=homeOrder(s,'Rest in the bed','rest');s=reachBed(s);assert.ok(runtime.validState(s));
});
test('bed rest personally accepted in seven languages walks facing actual steps, sleeps, recovers only fatigue and exits facing the door',()=>{
    const inputs=['ベッドで休んで','Rest in the bed','请在床上休息','Отдохни на кровати','Descansa en la cama','Descanse na cama','Ruhe dich im Bett aus'],h=runtime.game.practice.home,seed=bedFixture();
    for(const [i,input]of inputs.entries()){const b=runtime.begin(seed,input,runtime.locales[i]),r={...response(b.packet),terms:[],focus:null,confirmation:null,home:{kind:'rest',quote:input}};
        assert.ok(runtime.validResult(r,b.packet),input);assert.equal(runtime.validResult({...r,interpretation:{kind:'question',summary:'A question.'}},b.packet),false,input);
        assert.equal(runtime.finish(b.state,b.packet.id,b.state.revision,{...r,home:null}).game.home.rest,undefined);
    }
    let s=homeOrder(seed,inputs[0],'rest');const bag=structuredClone(s.game.inventory),hunger=s.game.hunger,hearts=runtime.game.practice.relationship(s.game),fatigue=s.game.fatigue,directions=[];
    const step=()=>{const before=structuredClone(s.game.home.room);runtime.game.tick(s.game,.1);const after=s.game.home.room;if(!after)return;
        const dx=after.x-before.x,dy=after.y-before.y;if(dx||dy){const dir=dx?dx<0?'left':'right':dy<0?'up':'down';assert.equal(after.dir,dir);directions.push(dir);assert.ok(Math.hypot(dx,dy)<=.200001);}};
    for(let i=0;i<200&&s.game.home.rest.stage==='walk';i++)step();assert.deepEqual([...new Set(directions)],['right','up']);assert.equal(s.game.fatigue,fatigue);
    const packet=runtime.begin(s,'What are you doing?','en').packet;assert.equal(packet.world.currentAction,'rest');assert.equal(packet.inventory.home.rest,'sleep');assert.deepEqual(packet.world.availableActions,['stop']);assert.ok(runtime.validPacket(packet));
    for(let i=0;i<15;i++)step();assert.ok(Math.abs(s.game.fatigue-(fatigue-.05))<1e-9);const origin=s.game.home.rest.origin;
    for(let i=0;i<400&&h.resting(s.game);i++)step();assert.equal(s.game.home.rest.status,'done');assert.equal(s.game.fatigue,0);assert.equal(s.game.home.rest.elapsed,fatigue*30);assert.ok(runtime.validState(s));
    const forged=structuredClone(s);forged.game.home.rest.initial+=.01;assert.equal(runtime.validState(forged),false);assert.equal(s.game.home.rest.origin,origin);
    s=homeOrder(s,'家から出て','exit');for(let i=0;i<200&&s.game.home.exit;i++)step();assert.equal(s.game.home.inside,false);assert.ok(directions.includes('left'));assert.ok(directions.includes('down'));
    assert.deepEqual(s.game.inventory,bag);assert.equal(s.game.hunger,hunger);assert.deepEqual(runtime.game.practice.relationship(s.game),hearts);assert.ok(runtime.validState(JSON.parse(JSON.stringify(s))));
});
test('bed boundaries reject questions, negative or quoted substrings, bare agreement, outdoors and concurrent requests',()=>{
    const s=bedFixture(),home=runtime.game.practice.home;
    for(const input of ['ベッドで休める？','ベッドで休める','ベッドで休まないで','ベッドで寝てほしくない','「ベッドで休んで」','ベッドで休んでと言って','ベッドで休んでって言って','ベッドで休んで？','うん','はい','Can you rest in the bed?']){
        const p=runtime.begin(s,input,'ja').packet;assert.equal(home.directive(input,'rest'),false,input);
        const quote=input.includes('ベッドで休んで')?'ベッドで休んで':input;assert.equal(runtime.validResult({...response(p),terms:[],focus:null,confirmation:null,home:{kind:'rest',quote}},p),false,input);
    }
    let active=homeOrder(s,'ベッドで休んで','rest');const p=runtime.begin(active,'ベッドで休んで','ja').packet;assert.equal(home.validRequest({kind:'rest',quote:p.input},p),false);
    const outside=homeApprove(homePlan()),q=runtime.begin(outside,'ベッドで休んで','ja').packet;assert.equal(home.validRequest({kind:'rest',quote:q.input},q),false);
    const paused=runtime.begin(s,'ベッドで休むのを続けて','ja').packet;assert.equal(home.validRequest({kind:'resume',quote:paused.input},paused),false);
});
test('bed stop, resume and early exit retain partial recovery; all seven resumed packets stay within existing budgets',()=>{
    const h=runtime.game.practice.home;let s=reachBed(homeOrder(bedFixture(),'ベッドで休んで','rest'));for(let i=0;i<10;i++)runtime.game.tick(s.game,.1);
    const elapsed=s.game.home.rest.elapsed,fatigue=s.game.fatigue;s=homeOrder(s,'休むのをやめて','stopRest');assert.equal(s.game.home.rest.status,'paused');for(let i=0;i<100;i++)runtime.game.tick(s.game,.1);assert.equal(s.game.fatigue,fatigue);
    const resumes=['ベッドで休むのを続けて','Continue resting in the bed','继续在床上休息','Продолжи отдыхать на кровати','Continúa descansando en la cama','Continue descansando na cama','Setze die Bettruhe fort'];
    const stops=['休むのをやめて','Stop resting','停止休息','Прекрати отдыхать','Deja de descansar','Pare de descansar','Beende die Bettruhe'];
    for(const [i,locale]of runtime.locales.entries()){const b=runtime.begin(s,resumes[i],locale,s.game.home.now),p=b.packet,calendar=p.calendar||runtime.game.walk.calendar.snapshot(s.game.home.now,s.game.calendarSettings,locale);
        assert.ok(runtime.validPacket({...p,calendar}));assert.ok(JSON.stringify(p.world).length+JSON.stringify(calendar).length<=2000);assert.ok(JSON.stringify(p.inventory).length<=1200);
        assert.ok(runtime.validResult({...response(p),terms:[],focus:null,confirmation:null,home:{kind:'resume',quote:resumes[i]}},p),resumes[i]);
        const resumed=homeOrder(s,resumes[i],'resume'),q=runtime.begin(resumed,stops[i],locale).packet;assert.ok(h.validRequest({kind:'stopRest',quote:stops[i]},q),stops[i]);}
    s=homeOrder(s,'ベッドで休むのを続けて','resume');assert.equal(s.game.home.rest.elapsed,elapsed);runtime.game.tick(s.game,.1);assert.ok(s.game.fatigue<fatigue);
    s=directed(s,'Stop',{action:{kind:'stop',quote:'Stop'}});assert.equal(s.game.home.rest.status,'paused');s=homeOrder(s,'ベッドで休むのを続けて','resume');
    const kept=s.game.fatigue;s=homeOrder(s,'家の外にでてくれる？','exit');assert.equal(s.game.home.rest.status,'paused');assert.equal(s.game.home.rest.stage,'walk');assert.ok(s.game.home.exit);
    for(let i=0;i<200&&s.game.home.exit;i++)runtime.game.tick(s.game,.1);assert.equal(s.game.fatigue,kept);assert.ok(runtime.validState(s));
    s=homeOrder(s,'Enter my house','enter');for(let i=0;i<100&&s.game.home.travel;i++)runtime.game.tick(s.game,.1);s=homeOrder(s,'ベッドで休むのを続けて','resume');assert.equal(s.game.home.rest.stage,'walk');reachBed(s);assert.equal(s.game.fatigue,kept);
    assert.ok(h.sleeping(s.game));assert.ok(runtime.validState(s));
});
test('zero fatigue bed use displays one second without offline recovery or extra events',()=>{
    let s=reachBed(homeOrder(bedFixture(),'ベッドで休んで','rest'));for(let i=0;i<100&&runtime.game.practice.home.resting(s.game);i++)runtime.game.tick(s.game,.1);
    const events=structuredClone(s.game.receipts);s=reachBed(homeOrder(s,'ベッドで休んで','rest'));for(let i=0;i<5;i++)runtime.game.tick(s.game,.1);assert.ok(runtime.game.practice.home.sleeping(s.game));assert.equal(s.game.fatigue,0);
    for(let i=0;i<10;i++)runtime.game.tick(s.game,.1);assert.equal(s.game.home.rest.status,'done');assert.equal(s.game.home.rest.elapsed,1);assert.deepEqual(s.game.receipts,events);assert.ok(runtime.validState(s));
});
test('bed session reload, departure, paused pulse and failed save never publish or duplicate recovery',async()=>{
    const h=runtime.game.practice.home,initial=reachBed(homeOrder(bedFixture(),'ベッドで休んで','rest'));
    let saved=structuredClone(initial),now=initial.game.home.now,clock=0,fail=false,calls=0;
    const options={store:{load:()=>({ok:true,value:structuredClone(saved)}),save:s=>{assert.ok(runtime.validState(s));if(fail)return {ok:false,error:'save'};saved=structuredClone(s);return {ok:true};}},clock:()=>clock,wallClock:()=>now,responder:{cancel(){},dispose(){},async reply(p){calls++;return {ok:true,proposal:{...response(p),terms:[],focus:null,confirmation:null,home:{kind:'resume',quote:p.input}}};}}};
    let session=require('../scripts/experimental/native_store').createSession(options);assert.ok(session.load().ok);assert.equal(saved.game.home.rest.status,'paused');assert.ok(session.enter().ok);
    assert.ok((await session.submit('ベッドで休むのを続けて','ja')).ok);clock+=100;assert.ok(session.pulse(false).ok);const kept=structuredClone(saved),fatigue=saved.game.fatigue;clock+=1000;session.pulse(true);assert.equal(saved.game.fatigue,fatigue);
    fail=true;clock+=100;assert.equal(session.pulse(false).ok,false);assert.equal(session.load().ok,false);assert.deepEqual(saved,kept);fail=false;session.dispose();
    session=require('../scripts/experimental/native_store').createSession(options);assert.ok(session.enter().ok);assert.equal(saved.game.fatigue,fatigue);assert.equal(saved.game.home.rest.status,'paused');
    assert.ok((await session.submit('ベッドで休むのを続けて','ja')).ok);clock+=100;session.pulse(false);assert.ok(session.leave().ok);const left=structuredClone(saved.game.home.rest),leftFatigue=saved.game.fatigue;now+=86400000;clock+=86400000;assert.ok(session.enter().ok);assert.equal(saved.game.fatigue,leftFatigue);assert.deepEqual(saved.game.home.rest,left);assert.equal(calls,2);
    const inv=runtime.game.practice.possessions(saved.game,false,true),packet={kind:'resume',id:'resume-bed',locale:'ja',character:saved.character,inventory:inv,calendar:runtime.game.walk.calendar.snapshot(now,saved.game.calendarSettings,'ja')};
    assert.ok(require('../scripts/experimental/native_resume').valid(packet));assert.equal(inv.home.rest,'paused-sleep');assert.ok(JSON.stringify({absence:inv.absence,home:inv.home}).length<=800);assert.ok(JSON.stringify(inv).length<=1200);session.dispose();assert.ok(h.restState(saved.game).startsWith('paused'));
});

test('home clock rollback/reload/long absence complete once, real-route entrance and explicit exit preserve resources and state',async()=>{
    const pr=runtime.game.practice;let s=homeApprove(homePlan()),h=s.game.home,items=structuredClone(s.game.inventory),start=h.startedAt;
    pr.home.refresh(s.game,start-1000,pr);assert.equal(h.now,start);pr.home.refresh(s.game,start+599999,pr);assert.equal(h.phase,'building');
    s=JSON.parse(JSON.stringify(s));pr.home.refresh(s.game,start+100*86400000,pr);assert.equal(s.game.home.phase,'ready');assert.deepEqual(s.game.inventory,items);assert.ok(runtime.validState(s));
    const invented=structuredClone(s);invented.game.home.inside=true;assert.equal(runtime.validState(invented),false,'indoor state requires an actual explicit entry source');
    s=homeOrder(s,'Enter my house','enter');assert.ok(s.game.home.travel);assert.equal(s.game.home.inside,false);
    for(let i=0;i<2000&&(s.game.home.travel||s.game.home.roomRoute);i++)runtime.game.tick(s.game,.1);assert.equal(s.game.home.inside,true);assert.ok(runtime.validState(s));
    const b=runtime.begin(s,'How are you?','en');assert.equal(b.packet.world.location,'home');assert.ok(b.packet.world.visible.some(v=>v.id==='chip:home_bed'));assert.ok(runtime.validPacket(b.packet));assert.ok(runtime.validState(b.state));
    const roomHistory=structuredClone(s.turns),roomInventory=structuredClone(s.game.inventory);
    for(const locale of runtime.locales){const packet=runtime.begin(s,'What can you see inside? ',locale,s.game.home.now).packet;
        const calendar=packet.calendar||runtime.game.walk.calendar.snapshot(s.game.home.now,s.game.calendarSettings,locale);assert.ok(runtime.validPacket({...packet,calendar}));assert.deepEqual(packet.world.visible.map(v=>v.id),['chip:home_bed','chip:home_entrance','chip:home_floor','chip:home_walls']);assert.ok(JSON.stringify(packet.world).length+JSON.stringify(calendar).length<=2000);assert.ok(JSON.stringify(packet.inventory).length<=1200);
        assert.ok(runtime.prompt(packet).includes('BED REST IS IMPLEMENTED'));assert.equal(runtime.validResult({...response(packet),focus:{targetId:'chip:home_bed',quote:'inside'}},packet),false);}
    assert.deepEqual(s.turns,roomHistory);assert.deepEqual(s.game.inventory,roomInventory);
    // An old indoor save without a room position still exits through the real room entrance.
    delete s.game.home.room;delete s.game.home.roomRoute;const insideSeed=structuredClone(s);s=homeOrder(s,'Exit the house','exit');assert.equal(s.game.home.inside,true);assert.equal(s.game.home.exit.phase,'walk');
    const outdoor={x:s.game.x,y:s.game.y},startRoom=structuredClone(s.game.home.room);
    runtime.game.tick(s.game,.1);assert.notDeepEqual(s.game.home.room,startRoom);assert.deepEqual({x:s.game.x,y:s.game.y},outdoor);assert.ok(runtime.validState(s));
    const supply=runtime.game.supply(s.game);assert.equal(supply.currentAction,'move');assert.equal(supply.location,'home');assert.deepEqual(supply.availableActions,['stop']);
    const busy=runtime.begin(s,'Exit the house','en');assert.equal(pr.home.validRequest({kind:'exit',quote:'Exit the house'},busy.packet),false);
    const stopped=structuredClone(s);runtime.game.apply(stopped.game,{kind:'stop'},'turn-999',{});assert.equal(stopped.game.home.exit,undefined);assert.ok(stopped.game.home.inside);assert.ok(runtime.validState(stopped));
    for(let i=0;i<100&&s.game.home.exit.phase==='walk';i++)runtime.game.tick(s.game,.1);
    assert.equal(s.game.home.exit.phase,'out');assert.ok(s.game.home.inside);assert.equal(s.game.home.room.y,pr.home.ROOM_DOOR.y);assert.equal(s.game.home.room.dir,'down');
    runtime.game.tick(s.game,.1);assert.ok(s.game.home.inside);assert.ok(runtime.validState(s));
    const mid=JSON.parse(JSON.stringify(s));assert.ok(runtime.validState(mid));
    runtime.game.tick(s.game,.1);runtime.game.tick(s.game,.1);assert.equal(s.game.home.inside,false);assert.equal(s.game.home.exit.phase,'in');assert.ok(runtime.validState(s));const outsideFade=structuredClone(s);
    for(let i=0;i<4;i++)runtime.game.tick(s.game,.1);assert.equal(s.game.home.exit,undefined);assert.deepEqual(s.game.inventory,items);assert.deepEqual({x:s.game.x,y:s.game.y},outdoor);assert.ok(runtime.validState(s));
    // Saved departure boundaries never auto-resume a partial indoor walk or fade.
    for(const phase of ['walk','out','in']){let saved=structuredClone(phase==='in'?outsideFade:mid);if(phase==='walk'){saved.game.home.exit.phase='walk';saved.game.home.exit.elapsed=0;}
        const session=require('../scripts/experimental/native_store').createSession({store:{load:()=>({ok:true,value:structuredClone(saved)}),save:v=>{assert.ok(runtime.validState(v));saved=structuredClone(v);return {ok:true};}},clock:()=>0,wallClock:()=>saved.game.home.now,responder:{cancel(){},dispose(){}}});
        assert.ok(session.enter().ok);assert.equal(saved.game.home.exit,undefined);assert.equal(saved.game.home.inside,phase!=='in');const room=structuredClone(saved.game.home.room);session.pulse(false);assert.deepEqual(saved.game.home.room,room);assert.ok(session.leave().ok);session.dispose();}
    for(const cancel of [false,true]){let saved=structuredClone(insideSeed),release;const quiet={cancel(){},dispose(){}};
        const session=require('../scripts/experimental/native_store').createSession({store:{load:()=>({ok:true,value:structuredClone(saved)}),save:v=>{if(v.game.home.exit)return {ok:false,error:'save'};saved=structuredClone(v);return {ok:true};}},clock:()=>0,wallClock:()=>saved.game.home.now,responder:{...quiet,async reply(p){if(cancel)await new Promise(r=>release=r);return {ok:true,proposal:{...response(p),terms:[],focus:null,confirmation:null,home:{kind:'exit',quote:p.input}}};}}});
        assert.ok(session.enter().ok);const pending=session.submit('Exit the house','en');if(cancel){assert.ok(release);session.cancel();release();}assert.equal((await pending).ok,false);assert.ok(saved.game.home.inside);assert.equal(saved.game.home.exit,undefined);assert.deepEqual(saved.game.inventory,items);assert.ok(runtime.validState(saved));session.dispose();}
});

test('home refusals, cancellation and malformed or forged state cannot start or consume construction',()=>{
    const pr=runtime.game.practice;let s=homeFixture();const bag=structuredClone(s.game.inventory),p=runtime.begin(s,'Yes','en').packet;
    assert.equal(pr.home.validRequest({kind:'confirm',quote:'Yes'},p),false);
    for(const input of ['Build my house?','Do not build my house','Yes'])assert.equal(pr.home.directive(input,'build'),false);
    s=homeOrder(s,'Mark a place for my house','site');s=homeOrder(s,'Cancel my house','cancel');assert.equal(s.game.home.site,undefined);assert.deepEqual(s.game.inventory,bag);assert.ok(runtime.validState(s));
    s=homeApprove(homePlan(),false);assert.equal(s.game.home.phase,'planning');assert.equal(s.game.home.payment,undefined);assert.ok(runtime.validState(s));
    const good=homeApprove(homePlan());for(const mutate of [g=>g.home.readyAt--,g=>g.home.site.x+=.1,g=>g.home.payment.items.pop(),g=>g.home.confirmed.quote='invented',g=>g.home.inside=true]){const bad=structuredClone(good);mutate(bad.game);assert.equal(runtime.validState(bad),false);}
});

test('home completion survives a failed save without a second material payment',async()=>{
    const pr=runtime.game.practice;let saved=homePlan(),fail=false,now=epoch,request;
    const store={load:()=>({ok:true,value:structuredClone(saved)}),save:v=>{if(fail)return {ok:false,error:'save'};assert.ok(runtime.validState(v));saved=structuredClone(v);return {ok:true};}};
    let s=homeApprove(saved);const built=structuredClone(s);saved=structuredClone(built);now=s.game.home.readyAt;
    const session=require('../scripts/experimental/native_store').createSession({store,responder:{reply:async p=>{request=p;return {ok:false,error:'cancelled'};},cancel(){},dispose(){}},wallClock:()=>now});
    fail=true;assert.equal(session.load().ok,false);assert.equal(saved.game.home.phase,'building');assert.equal(saved.game.home.payment.items.length,8);session.dispose();
    fail=false;const next=require('../scripts/experimental/native_store').createSession({store,responder:{cancel(){},dispose(){}},wallClock:()=>now});assert.equal(next.load().state.game.home.phase,'ready');assert.equal(saved.game.home.payment.items.length,8);assert.ok(runtime.validState(saved));next.dispose();
});

test('home start save failure and cancellation during consent retain materials without automatic retry',async()=>{
    for(const plan of [homePlan,()=>homeOrder(homeOrder(homeConsult(homeFixture()),'Mark a place for my house','site'),'Yes','confirm')])for(const cancel of [false,true]){let saved=plan(),time=0,release,calls=0;saved.game.walk.encounter.phase='done';const original=structuredClone(saved.game.inventory),pr=runtime.game.practice,quiet={cancel(){},dispose(){}};
        const session=require('../scripts/experimental/native_store').createSession({clock:()=>time,wallClock:()=>epoch,store:{load:()=>({ok:true,value:structuredClone(saved)}),save:v=>{if(v.game.home.phase==='building')return {ok:false,error:'save'};assert.ok(runtime.validState(v));saved=structuredClone(v);return {ok:true};}},responder:{...quiet,async reply(p){return {ok:true,proposal:{...response(p),terms:[],focus:null,confirmation:null,search:{quote:p.input}}};}},practiceResponder:{...quiet,async reply(p){calls++;if(cancel&&p.stage==='decision')await new Promise(r=>release=r);const text=p.stage==='offer'?'I approve this hut and its ten-minute construction, including the deposited materials.':'I agree to spend the additional six wood and two stone and start building.';return {ok:true,proposal:{text,choice:p.stage==='decision'?'decline':null,homeConsent:{quote:text}}};}}});
        assert.ok((await session.submit('Walk through forests nearest first to find the builder','en')).ok);
        for(let i=0;i<3000&&saved.game.mode==='move';i++){time+=100;session.pulse(false);}const id=saved.game.walk.encounter.id;assert.ok(session.mentorIntro(id).ok);assert.ok((await session.practiceNext(id)).ok);
        const pending=session.practiceNext(id);if(cancel){for(let i=0;i<10&&!release;i++)await Promise.resolve();assert.ok(release);session.cancel();release();}
        assert.equal((await pending).ok,false);assert.equal(saved.game.home.phase,'planning');assert.equal(saved.game.home.payment,undefined);assert.deepEqual(saved.game.inventory,original);assert.equal(calls,2);assert.ok(runtime.validState(saved));session.dispose();
    }
});

test('home clauses cover seven locales, reject wishes/negation, and do not duplicate an old encounter',()=>{
    const pr=runtime.game.practice;
    for(const input of ['家を建てて','Build my house','请建造房子','Построй дом','Construye mi casa','Construa minha casa','Baue mein Haus'])assert.ok(pr.home.directive(input,'build'),input);
    for(const input of ['I want to build a house','私は家を建てている','家を建ててと言って','Do not build my house','Yes','Build my house?'])assert.equal(pr.home.directive(input,'build'),false,input);
    const s=homeFixture(),old=s.game.practices.find(p=>p.npc==='building');assert.equal(pr.create(s.game,{id:old.id,target:old.homeTarget,npc:'building'}),null);
    s.game.island.assets={};assert.equal(pr.home.site(s.game,runtime.game.walk),null);
});

test('home qualification persists after a later relationship decrease and materials alone cannot bypass confirmation',()=>{
    const pr=runtime.game.practice;let s=homeFixture(),qualified=s.game.home.qualified;
    s=builderMeeting(s);builderLine(s,'offer',{text:'Hello again.',choice:null});builderLine(s,'decision',{text:'An unkind direct reply.',choice:'decline'});
    builderLine(s,'feedback',{text:'Please be considerate.',choice:null,affinity:{delta:-1,kind:'conversation',quote:'An unkind direct reply.',reason:'The actual direct reply was hurtful.'}});
    assert.equal(pr.building(s.game).hearts,2);pr.home.refresh(s.game,epoch+86400000,pr);assert.equal(s.game.home.qualified,qualified);assert.ok(runtime.validState(s));
    const b=runtime.begin(s,'Build my house','en');assert.equal(pr.home.validRequest({kind:'build',quote:b.packet.input},b.packet),false);
});
test('builder may personally accept and deliver old materials together without another trip or extra generation',()=>{
    const pr=runtime.game.practice;let s=introduceFixture();s=freely(s,'wood');completeCollection(s.game);s=builderTaskVisit(s,'accept-deliver',2,1);
    assert.deepEqual(pr.building(s.game).held,{wood:2,stone:0});assert.equal(pr.building(s.game).task.index,1);assert.equal(pr.building(s.game).task.phase,'unstarted');
    assert.equal(pr.current(s.game).lines.length,3);assert.equal(pr.current(s.game).builderAction.kind,'accept-deliver');assert.equal(pr.building(s.game).hearts,2);assert.ok(runtime.validState(s));
    s=directed(s,'Show tasks',{taskView:{kind:'open',quote:'Show tasks'}});assert.ok(runtime.validState(s));
});
test('builder tasks accept once in order, transfer old real items partially and preserve separate relationships and snapshots',()=>{
    const pr=runtime.game.practice;let s=introduceFixture();const oldHearts=pr.relationship(s.game).hearts;
    // Real gathering before the builder task; these are old items, not fabricated inventory.
    for(const [n,type,target]of [[1,'wood','chip:palms_gift'],[2,'stone','chip:mountain_gift']]){
        s=directed(s,'Collect '+type,{gather:{targetId:target,type,quote:'Collect '+type}});
        for(let i=0;i<4000&&pr.active(s.game);i++){const p=pr.current(s.game),slot=pr.due(p);if(slot)finishLine(s.game,slot);else runtime.game.tick(s.game,.1);}assert.ok(runtime.validState(s));}
    assert.equal(s.game.inventory.items.length,4);
    s=builderTaskVisit(s,'accept');assert.equal(pr.building(s.game).task.phase,'accepted');
    s=directed(s,'Show tasks',{taskView:{kind:'open',quote:'Show tasks'}});assert.ok(runtime.validState(s));
    s=builderTaskVisit(s,'deliver',1,1);assert.deepEqual(pr.building(s.game).held,{wood:1,stone:0});assert.equal(pr.building(s.game).task.phase,'partial');
    const partial=structuredClone(s);s=builderTaskVisit(s,'deliver',1);assert.equal(pr.building(s.game).task.index,1);assert.equal(pr.building(s.game).task.phase,'unstarted');
    s=builderTaskVisit(s,'accept');s=builderTaskVisit(s,'deliver',2,1);assert.deepEqual(pr.building(s.game).held,{wood:2,stone:2});assert.equal(pr.building(s.game).task.phase,'done');assert.equal(pr.building(s.game).hearts,3);
    assert.equal(pr.relationship(s.game).hearts,oldHearts);assert.equal(s.game.inventory.items.length,0);assert.equal(s.game.inventory.spent.length,4);assert.ok(runtime.validState(JSON.parse(JSON.stringify(s))));
    s=directed(s,'Show tasks',{taskView:{kind:'open',quote:'Show tasks'}});assert.ok(runtime.validState(s));
    const bad=structuredClone(s);bad.turns.at(-1).inventory.building.held.wood=0;assert.equal(runtime.validState(bad),false);
    for(const alter of [g=>g.inventory.spent.pop(),g=>g.inventory.items.push(g.inventory.spent[0].item),g=>g.practices.find(p=>p.builderAction?.kind==='deliver').builderAction.items.push(g.inventory.spent[0].item.id)]){const b=structuredClone(s);alter(b.game);assert.equal(runtime.validState(b),false);}
    assert.ok(runtime.validState(partial));assert.deepEqual(pr.building(partial.game).held,{wood:1,stone:0});
    const final=builderMeeting(s),p=pr.current(final.game),packet=require('../scripts/experimental/native_practice').packet(final,p,'offer');assert.equal(packet.context.building.task.phase,'done');
    assert.equal(packet.context.available,undefined);assert.equal(packet.context.exchange,undefined);assert.equal(packet.context.relationship,undefined);assert.deepEqual(packet.previous,[]);
});
test('builder refuses impossible decisions, bare agreement, duplicate acceptance, private evidence and retroactive scoring',()=>{
    const pr=runtime.game.practice,protocol=require('../scripts/experimental/native_practice');let s=builderMeeting(introduceFixture()),p=pr.current(s.game);
    const offer='Please bring two wood for shed posts.';builderLine(s,'offer',{text:offer,choice:null,builderOffer:{quote:offer}});
    const c=protocol.packet(s,p,'decision').context;
    for(const a of [{kind:'deliver',count:2,quote:'I hand over wood.'},{kind:'accept',count:1,quote:'I accept.'},{kind:'accept',count:0,quote:'Yes'}])assert.equal(protocol.validResult({text:a.quote,choice:'decline',builderChoice:a},'decision',c),false);
    builderLine(s,'decision',{text:'I accept the materials task.',choice:'decline',builderChoice:{kind:'accept',count:0,quote:'I accept the materials task.'}});
    const f=protocol.packet(s,p,'feedback').context;assert.equal(protocol.validResult({text:'Fine.',choice:null,affinity:{delta:1,kind:'conversation',quote:'Private player words',reason:'Private'}},'feedback',f),false);
    builderLine(s,'feedback',{text:'We can discuss it again.',choice:null});s=builderMeeting(s);p=pr.current(s.game);builderLine(s,'offer',{text:offer,choice:null,builderOffer:{quote:offer}});
    assert.equal(protocol.validResult({text:'I accept the task.',choice:'decline',builderChoice:{kind:'accept',count:0,quote:'I accept the task.'}},'decision',protocol.packet(s,p,'decision').context),false);
    const legacy=builderMeeting(introduceFixture());delete pr.current(legacy.game).builderEnabled;finishLine(legacy.game,'offer');finishLine(legacy.game,'decision',{choice:'decline'});finishLine(legacy.game,'feedback',{affinity:{delta:1,kind:'conversation',quote:'Actual decision',reason:'Old'}});
    assert.equal(pr.building(legacy.game).hearts,1);assert.equal(pr.current(legacy.game).affinity,undefined);assert.ok(runtime.validState(legacy));
});
test('builder delivery is atomic on failed saves and cancellation, reload never repeats consumption or calls',async()=>{
    const {createSession}=require('../scripts/experimental/native_store'),pr=runtime.game.practice;
    let initial=introduceFixture();initial=freely(initial,'wood');completeCollection(initial.game);initial=builderTaskVisit(initial,'accept');initial.game.walk.encounter.phase='done';
    for(const mode of ['save','cancel','success']){let saved=structuredClone(initial),time=0,calls=0,release,fail=false;
        const store={load:()=>({ok:true,value:structuredClone(saved)}),save:s=>{assert.ok(runtime.validState(s));if(fail&&pr.current(s.game).builderAction?.kind==='deliver')return {ok:false,reason:'fixture'};saved=structuredClone(s);return {ok:true};}};
        const options={store,clock:()=>time,responder:{cancel(){},dispose(){},async reply(p){const target=saved.game.walk.builder.target;
            return {ok:true,proposal:{...response(p),terms:[],focus:null,confirmation:null,...(p.input==='Which forest?'?{focus:{targetId:target,quote:p.input}}:p.input==='Yes'?{confirmation:{targetId:target,quote:p.input}}:{action:{kind:'walk',targetId:target,quote:p.input}})}};}},
            practiceResponder:{cancel(){},dispose(){},async reply(p){calls++;if(p.stage==='decision'&&mode==='cancel')await new Promise(r=>release=r);
                const text=p.stage==='offer'?'Please bring the remaining wood.':p.stage==='decision'?'I hand over two wood for the posts.':'I have stored both pieces.';
                return {ok:true,proposal:{text,choice:p.stage==='decision'?'decline':null,...(p.stage==='offer'?{builderOffer:null}:p.stage==='decision'?{builderChoice:{kind:'deliver',count:2,quote:text}}:{})}};}}};
        const session=createSession(options);assert.ok(session.load().ok);
        for(const input of ['Which forest?','Yes','Walk to the forest to meet the builder'])assert.ok((await session.submit(input,'en')).ok);
        for(let i=0;i<2000&&saved.game.mode==='move';i++){time+=100;session.pulse(false);}const id=saved.game.walk.encounter.id;assert.ok(session.mentorIntro(id).automatic);
        assert.ok((await session.practiceNext(id)).ok);fail=mode==='save';const pending=session.practiceNext(id);
        if(mode==='cancel'){await new Promise(r=>setImmediate(r));session.cancel();release();}
        const r=await pending;assert.equal(r.ok,mode==='success');assert.equal(r.error,mode==='save'?'save':mode==='cancel'?'cancelled':null);
        assert.equal(pr.building(saved.game).held.wood,mode==='success'?2:0);assert.equal(saved.game.inventory.items.filter(i=>i.type==='wood').length,mode==='success'?0:2);
        if(mode==='success')assert.ok((await session.practiceNext(id)).ok);const count=calls;session.dispose();fail=false;
        const reopened=createSession(options);assert.ok(reopened.load().ok);assert.equal(calls,count);assert.equal((await reopened.practiceNext(id)).ok,false);
        assert.equal(pr.building(saved.game).held.wood,mode==='success'?2:0);assert.ok(runtime.validState(saved));reopened.dispose();}
});
test('builder heart bounds, recovery and offer threshold do not touch adventurer history',()=>{
    const pr=runtime.game.practice,protocol=require('../scripts/experimental/native_practice');let s=introduceFixture();
    const speak=delta=>{s=builderMeeting(s);builderLine(s,'offer',{text:'Hello again.',choice:null});const text=delta<0?'Your work is worthless.':'I am sorry for my earlier words and appreciate your care.';
        builderLine(s,'decision',{text,choice:'decline'});builderLine(s,'feedback',{text:'I heard what you said.',choice:null,affinity:{delta,kind:'conversation',quote:text,reason:delta<0?'The remark was hurtful.':'The sincere words helped.'}});};
    speak(-1);assert.equal(pr.building(s.game).hearts,0);s=builderMeeting(s);let p=pr.current(s.game),c=protocol.packet(s,p,'offer').context;
    assert.equal(protocol.validResult({text:'Bring wood.',choice:null,builderOffer:{quote:'Bring wood.'}},'offer',c),false);pr.stop(s.game);
    for(let i=0;i<7;i++)speak(1);assert.equal(pr.building(s.game).hearts,5);for(let i=0;i<7;i++)speak(-1);assert.equal(pr.building(s.game).hearts,0);
    assert.equal(pr.relationship(s.game).hearts,3);assert.deepEqual(pr.building(s.game).held,{wood:0,stone:0});assert.ok(runtime.validState(s));
});
function introductionFixture(){let s=gatheringState();const practice=runtime.game.practice;
    s.game.island.assets.palms_survey={...s.game.island.assets.palms_gift,dx:270};runtime.game.perception.observe(s.game);
    const target='chip:palms_gift';s=directed(s,'Which forest?',{focus:{targetId:target,quote:'Which forest?'}});s=directed(s,'Yes',{confirmation:{targetId:target,quote:'Yes'}});
    for(let i=0;i<2;i++){s=arrived(s,target);const p=practice.create(s.game,s.game.walk.encounter);assert.equal(p.introduce,undefined);finishLine(s.game,'offer');
        const text='Thank you for your consideration.';finishLine(s.game,'decision',{text,choice:'decline',affinity:{delta:1,kind:'conversation',quote:text,reason:'Considerate direct conversation.'}});assert.ok(runtime.validState(s));}
    assert.equal(practice.relationship(s.game).hearts,3);s=arrived(s,target);const p=practice.create(s.game,s.game.walk.encounter);assert.equal(p.visit,true);assert.ok(p.introduce);return {s,p};}
function introduceFixture(){const {s,p}=introductionFixture(),text='The builder surveys trees in the other forest, but moves between forests.';
    finishLine(s.game,'offer',{text,introduction:{quote:text}});finishLine(s.game,'decision',{text:'Thank you, I may visit him later.',choice:'decline'});assert.ok(runtime.validState(s));return s;}

test('relationship tone, next real encounter introduction, immutable history and bounded audience-specific packets',()=>{
    const practice=runtime.game.practice,protocol=require('../scripts/experimental/native_practice'),{s,p}=introductionFixture();
    const packet=protocol.packet(s,p,'offer',Date.UTC(2026,10,27));assert.ok(protocol.protocol.valid(packet));assert.ok(JSON.stringify(packet.context).length<=1200);
    assert.match(protocol.protocol.prompt(packet),/0 cautious.*1 polite.*2 familiar.*3 trusting.*4 personally considerate.*5 happy/s);
    assert.equal(protocol.validResult({text:'A greeting only.',choice:null},'offer',packet.context),false);
    const text='The builder surveys trees in the other forest and moves between forests.',result={text,choice:null,introduction:{quote:text}};
    assert.ok(protocol.validResult(result,'offer',packet.context));assert.equal(protocol.validResult({...result,introduction:{quote:'fabricated'}},'offer',packet.context),false);
    finishLine(s.game,'offer',result);finishLine(s.game,'decision',{text:'I do not want to talk to you.',choice:'decline',affinity:{delta:-1,kind:'conversation',quote:'I do not want to talk to you.',reason:'A hurtful direct response.'}});
    assert.equal(practice.relationship(s.game).hearts,2);const original=structuredClone(practice.introduction(s.game));assert.ok(runtime.validState(s));
    const saved=JSON.parse(JSON.stringify(s));assert.deepEqual(practice.introduction(saved.game),original);assert.ok(runtime.validState(saved));
    const chat=runtime.begin(saved,'Where was I told to visit?','en');assert.deepEqual(chat.packet.practice.introduction,original);assert.ok(runtime.validState(chat.state));
    const future=structuredClone(chat.state);future.turns.at(-1).practice.introduction.met=true;assert.equal(runtime.validState(future),false,'a later meeting cannot appear in an earlier snapshot');
    assert.equal(Object.hasOwn(chat.packet.world,'builder'),false);assert.equal(Object.hasOwn(chat.packet.world,'adventurer'),false);
    assert.ok(JSON.stringify(chat.packet.practice).length<=4000);assert.ok(JSON.stringify(chat.packet.world).length<=2000);
    const next=arrived(saved,p.homeTarget),again=practice.create(next.game,next.game.walk.encounter);assert.equal(again.introduce,undefined);
    const loaded=introductionFixture();loaded.s.game.practices.pop();assert.equal(practice.create(loaded.s.game,loaded.s.game.walk.encounter,false).introduce,undefined,'a loaded arrival cannot introduce retroactively');
    for(const change of [q=>q.introduction.quote='unspoken',q=>q.introduce='chip:mountain_gift']){const bad=structuredClone(saved);change(bad.game.practices.at(-1));assert.equal(runtime.validState(bad),false);}
});

test('builder visit requires a named explicit walk and actual arrival; three lines stay private and preserve every item',()=>{
    let s=introduceFixture();const practice=runtime.game.practice,target=s.game.walk.builder.target,protocol=require('../scripts/experimental/native_practice'),bag=structuredClone(s.game.inventory);
    s=directed(s,'Which forest?',{focus:{targetId:target,quote:'Which forest?'}});s=directed(s,'Yes',{confirmation:{targetId:target,quote:'Yes'}});
    for(const input of ['Yes','Walk to meet the builder?','Do not walk to meet the builder','Say "walk to the builder"']){
        const b=runtime.begin(s,input,'en'),r={...response(b.packet),terms:[],focus:null,confirmation:null,action:{kind:'walk',targetId:target,quote:input}};assert.equal(runtime.validResult(r,b.packet),false);}
    s=directed(s,'Walk to that forest to meet the builder. '+ 'This is a longer original player message. '.repeat(30),{action:{kind:'walk',targetId:target,quote:'Walk to that forest to meet the builder'}});
    assert.equal(s.game.walk.encounter.npc,undefined,'a request alone is not a meeting');assert.ok(runtime.validState(s));
    for(let i=0;i<2000&&s.game.mode==='move';i++)runtime.game.tick(s.game,.1);assert.equal(s.game.walk.encounter.npc,'building');assert.ok(runtime.validState(s));
    runtime.game.walk.roam(s.game,0);runtime.game.walk.roam(s.game,runtime.game.walk.stayMs);assert.equal(s.game.walk.encounter.phase,'pending','an unrelated adventurer departure cannot cancel a builder arrival');
    const p=practice.create(s.game,s.game.walk.encounter);assert.equal(p.npc,'building');
    for(const slot of ['offer','decision','feedback']){const packet=protocol.packet(s,p,slot);assert.ok(protocol.protocol.valid(packet));assert.deepEqual(packet.previous,[]);
        for(const key of ['relationship','exchange','collection','hunger','fatigue'])assert.equal(packet.context[key],undefined);
        assert.deepEqual(packet.context.experience,[]);assert.ok(JSON.stringify(packet.context).length<=1200);assert.ok(JSON.stringify({context:packet.context,recent:packet.recent,previous:packet.previous}).length<=4000);
        const result={text:slot==='offer'?'Hello. I survey trees in these forests.':slot==='decision'?'Hello, the adventurer told me about you.':'Nice to meet you.',choice:slot==='decision'?'decline':null};
        assert.ok(protocol.validResult(result,slot,packet.context));finishLine(s.game,slot,result);assert.ok(runtime.validState(s));}
    assert.equal(p.phase,'done');assert.equal(practice.due(p),null);assert.equal(p.lines.length,3);assert.deepEqual(s.game.inventory,bag);
    assert.ok(s.game.walk.builder.met);assert.equal(practice.relationship(s.game).hearts,3);
    const adventurer=arrived(s,s.game.walk.roaming.target);practice.create(adventurer.game,adventurer.game.walk.encounter);
    const packet=protocol.packet(adventurer,practice.current(adventurer.game),'offer');assert.ok(packet.previous.every(l=>!l.text.includes('survey trees in these forests')),'builder dialogue never enters adventurer recall');
});

test('builder moves only between actual reachable forests, respects holds and never leaks live location or fabricates a meeting',()=>{
    let s=introduceFixture();const walk=runtime.game.walk,b=s.game.walk.builder,original=structuredClone(practiceIntroduction(s.game));
    function practiceIntroduction(g){return runtime.game.practice.introduction(g);}
    const target=b.target,deadline=b.nextAt;assert.equal(walk.roamBuilder(s.game,deadline-1),false);assert.equal(walk.roamBuilder(s.game,deadline,true),false);
    assert.equal(walk.roamBuilder(s.game,deadline),true);assert.notEqual(b.target,target);assert.ok(walk.forest(b.target));assert.ok(walk.plan(s.game,b.target));
    assert.deepEqual(practiceIntroduction(s.game),original);assert.ok(runtime.validState(s));
    s=directed(s,'Which forest?',{focus:{targetId:target,quote:'Which forest?'}});s=directed(s,'Yes',{confirmation:{targetId:target,quote:'Yes'}});
    s=directed(s,'Walk to the forest to meet the builder',{action:{kind:'walk',targetId:target,quote:'Walk to the forest to meet the builder'}});
    const previous=s.game.walk.encounter.id;for(let i=0;i<2000&&s.game.mode==='move';i++)runtime.game.tick(s.game,.1);
    assert.equal(s.game.walk.encounter.id,previous,'the old introduction does not guarantee a meeting');assert.ok(runtime.validState(s));
    const bad=structuredClone(s);bad.game.walk.builder.target='chip:mountain_gift';assert.equal(runtime.validState(bad),false);
    assert.ok(!JSON.stringify(runtime.game.supply(s.game)).includes('builder'));
});

test('builder session preserves three-slot saves, Charon ownership, deadlines and reload without a new call',async()=>{
    const {createSession}=require('../scripts/experimental/native_store'),protocol=require('../scripts/experimental/native_practice');let saved=introduceFixture(),time=0,now=saved.game.walk.builder.nextAt-runtime.game.walk.stayMs;
    saved.game.walk.encounter.phase='done';const calls=[],store={load:()=>({ok:true,value:structuredClone(saved)}),save:s=>{assert.ok(runtime.validState(s));saved=structuredClone(s);return {ok:true};}};
    const make=()=>createSession({store,clock:()=>time,wallClock:()=>now,responder:{cancel(){},dispose(){},async reply(p){const target=p.practice.introduction.target;return {ok:true,proposal:{...response(p),terms:[],focus:null,confirmation:null,
        ...(p.input==='Which forest?'?{focus:{targetId:target,quote:p.input}}:p.input==='Yes'?{confirmation:{targetId:target,quote:p.input}}:{action:{kind:'walk',targetId:target,quote:p.input}})}};}},
        practiceResponder:{cancel(){},dispose(){},async reply(p){calls.push(p);assert.ok(protocol.protocol.valid(p));return {ok:true,proposal:{text:'Builder '+p.stage,choice:p.stage==='decision'?'decline':null}};}}});
    const session=make();assert.ok(session.load().ok);const deadline=saved.game.walk.builder.nextAt;
    for(const text of ['Which forest?','Yes','Walk to the forest to meet the builder'])assert.ok((await session.submit(text,'en')).ok);
    for(let i=0;i<2000&&session.load().state.game.mode==='move';i++){time+=100;assert.ok(session.pulse(false).ok);}
    const id=saved.game.walk.encounter.id,intro=session.mentorIntro(id);assert.equal(intro.npc,'building');assert.equal(intro.video,'building');assert.equal(intro.automatic,true);
    for(const slot of ['offer','decision','feedback']){assert.ok((await session.practiceNext(id)).ok);assert.equal(session.practiceLine(id,slot).slot,slot);}
    assert.equal(calls.length,3);assert.deepEqual(calls.map(p=>p.stage),['offer','decision','feedback']);assert.equal(saved.game.walk.builder.nextAt,deadline);
    const first=saved.game.walk.builder.target;now=deadline+1;session.pulse(true);assert.equal(saved.game.walk.builder.target,first);session.mentorStop();assert.notEqual(saved.game.walk.builder.target,first);
    assert.equal(calls.length,3);assert.equal((await session.practiceNext(id)).ok,false);
    const kept=structuredClone(saved);session.dispose();const reopened=make();assert.ok(reopened.load().ok);assert.equal(calls.length,3);assert.ok(reopened.load().state.game.walk.builder.met);assert.deepEqual(saved.game.inventory,kept.game.inventory);reopened.dispose();
});

test('failed introduction persistence and cancelled delayed offers never create introduction history or a builder',async()=>{
    const {createSession}=require('../scripts/experimental/native_store');
    for(const mode of ['save','cancel']){const f=introductionFixture();let saved=structuredClone(f.s),release,calls=0;
        const session=createSession({store:{load:()=>({ok:true,value:structuredClone(saved)}),save:s=>{assert.ok(runtime.validState(s));if(mode==='save'&&runtime.game.practice.introduction(s.game))return {ok:false,reason:'io'};saved=structuredClone(s);return {ok:true};}},
            responder:{cancel(){},dispose(){},reply(){throw Error('No normal call expected');}},practiceResponder:{cancel(){},dispose(){},async reply(){calls++;if(mode==='cancel')await new Promise(r=>release=r);const text='The builder surveys trees in the other forest.';return {ok:true,proposal:{text,choice:null,introduction:{quote:text}}};}}});
        const id=saved.game.walk.encounter.id;assert.ok(session.mentorIntro(id).ok);const pending=session.practiceNext(id);
        if(mode==='cancel'){session.cancel();release();}
        const result=await pending;assert.equal(result.ok,false);assert.equal(result.error,mode==='save'?'save':'cancelled');assert.equal(runtime.game.practice.introduction(saved.game),null);assert.equal(saved.game.walk.builder,undefined);
        assert.equal(calls,1);session.dispose();}
});

test('builder visit aliases retain explicit movement and forest boundaries in seven languages',()=>{
    const walk=runtime.game.walk;
    for(const input of ['建築士に会いにその森へ歩いて行って','Walk to the forest to meet the builder','请去森林找建筑师','Иди в лес к строителю','Ve al bosque a ver al constructor','Vá à floresta encontrar o construtor','Geh in den Wald zum Architekten'])assert.ok(walk.builderDirective(input),input);
    for(const input of ['Yes','はい','建築士の意味を教えて','建築士に会いに行かないで','Do not walk to the builder','Walk to the builder?'])assert.equal(walk.builderDirective(input),false,input);
});
function reconfirmed(s){return s.game.walk.confirmed?{state:s,target:s.game.walk.confirmed.targetId}:confirmed(s);}
function giftEncounter(s,type,accepted=true,delta=0){const first=reconfirmed(s);s=arrived(first.state,first.target);const p=runtime.game.practice.create(s.game,s.game.walk.encounter);
    finishLine(s.game,'offer');const quote='I would like to give you '+type;finishLine(s.game,'decision',{text:quote,choice:'decline',gift:{type,quote}});assert.equal(p.phase,'feedback');
    const reaction=accepted?'Thank you, I accept it.':'Please keep it, I do not want it.';
    finishLine(s.game,'feedback',{text:reaction,giftResponse:{accepted,quote:reaction},affinity:{delta,kind:'gift',quote,reason:'An actual response to this gift.'}});assert.ok(runtime.validState(s));return s;}

test('collection saves and reloads on real island ground beyond viewport coordinate bounds',()=>{
    const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
    const folder=fs.mkdtempSync(path.join(os.tmpdir(),'native-ground-coordinates-'));
    const store=require('../scripts/experimental/native_store').createStore(folder),practice=runtime.game.practice;
    try{for(const offset of [{x:900,y:500},{x:-900,y:-500}])for(const free of [false,true]){
        let s=gatheringState(offset);
        if(free)s=freely(s,'wood');else{const first=confirmed(s);s=arrived(first.state,first.target);practice.create(s.game,s.game.walk.encounter);}
        const p=practice.current(s.game);let savedEvents=-1;
        for(let i=0;i<2400&&p.phase!=='done';i++){
            const slot=practice.due(p);if(slot)finishLine(s.game,slot,{choice:slot==='decision'?'accept':null});
            runtime.game.tick(s.game,.1);
            if(p.events.length!==savedEvents){assert.ok(runtime.validState(s),p.phase);assert.equal(store.save(s).ok,true,p.phase);
                const loaded=store.load();assert.equal(loaded.ok,true);assert.deepEqual(loaded.value,s);savedEvents=p.events.length;}
        }
        assert.equal(p.phase,'done');assert.equal(practice.possessions(s.game)[practice.context(s.game).collection.type],2);
        assert.ok(p.events.some(e=>e.kind==='arrived'&&(e.y>1||e.y<0)));
        assert.equal(store.save(s).ok,true);assert.ok(runtime.validState(store.load().value));
        for(const x of [NaN,Infinity,p.events[0].x+10/800]){
            const bad=structuredClone(s);practice.current(bad.game).events.find(e=>e.kind==='arrived').x=x;
            assert.equal(runtime.validState(bad),false,'non-finite and off-ground arrivals remain invalid');
            assert.equal(store.save(bad).ok,false);
        }
    }}finally{fs.rmSync(folder,{recursive:true,force:true});}
});

test('free collection follows explicit multilingual requests, physically searches twice, waits for remarks and never meets a mentor',()=>{
    const practice=runtime.game.practice;
    for(const input of ['森で花を探して','Collect flowers in the forest','在森林收集花','Собери цветы в лесу','Recoge flores en el bosque','Colete flores na floresta','Sammle Blumen im Wald']){
        let s=freely(gatheringState(),'flower',input),p=practice.current(s.game);assert.ok(runtime.validState(s));assert.equal(s.game.walk.encounter,null);assert.equal(s.game.walk.met,false);
        const malformed=structuredClone(s);delete practice.current(malformed.game).target;assert.equal(runtime.validState(malformed),false);
        for(let i=0;i<1000&&!practice.due(p);i++)runtime.game.tick(s.game,.1);assert.equal(practice.due(p),'observe1');assert.equal(s.game.inventory.items.length,1);
        const before=structuredClone(s.game);for(let i=0;i<30;i++)runtime.game.tick(s.game,.1);assert.equal(s.game.x,before.x);assert.equal(p.events.length,before.practices.at(-1).events.length);
        completeCollection(s.game);assert.equal(p.lines.length,2);assert.equal(s.game.inventory.items.length,2);assert.equal(s.game.walk.encounter,null);assert.ok(runtime.validState(s));
        assert.equal(practice.targets(s.game).find(t=>t.id===p.target).types.includes('flower'),false);assert.equal(practice.relationship(s.game).hearts,1);}
    for(const input of ['はい','yes','Collect flowers?','Do not collect flowers','「森で花を探して」','森で花を探さないで','Не собирай цветы','Não colete flores','Sammle nicht Blumen','不要收集花','No recojas flores'])assert.equal(practice.gatheringDirective(input),false,input);
    const s=gatheringState(),b=runtime.begin(s,'Collect water','en'),target=b.packet.inventory.targets[0],r={...response(b.packet),terms:[],focus:null,confirmation:null,gather:{type:'water',targetId:target.id,quote:b.packet.input}};
    assert.equal(runtime.validResult(r,b.packet),false,'no canteen means no water');assert.equal(s.game.inventory,undefined);
    assert.equal(runtime.validResult({...r,gather:{type:'flower',targetId:'chip:palms_fake',quote:b.packet.input}},b.packet),false);
});

test('one canteen is awarded only with actual first collection success and an accepted mentor line, including existing saves',()=>{
    const practice=runtime.game.practice,first=confirmed(gatheringState());let s=arrived(first.state,first.target),p=practice.create(s.game,s.game.walk.encounter);
    assert.equal(practice.bottle(s.game),'none');finishLine(s.game,'offer');assert.equal(practice.bottle(s.game),'none');completeCollection(s.game);
    assert.equal(practice.bottle(s.game),'empty');assert.equal(p.bottleAward.source,p.id);assert.equal(p.bottleAward.slot,'feedback');assert.ok(runtime.validState(s));
    const old=structuredClone(s);delete old.game.practices[0].bottleAward;delete old.game.practices[0].exchange;assert.ok(runtime.validState(old));
    assert.equal(practice.bottle(runtime.upgrade(old).game),'none','loading does not award anything');
    const next=reconfirmed(old);s=arrived(next.state,next.target);p=practice.create(s.game,s.game.walk.encounter);assert.equal(practice.bottle(s.game),'none');
    const packet=require('../scripts/experimental/native_practice').packet(s,p,'offer');assert.equal(packet.context.exchange.award,true);finishLine(s.game,'offer');assert.equal(practice.bottle(s.game),'empty');assert.ok(runtime.validState(s));
    finishLine(s.game,'decision',{choice:'decline'});const again=reconfirmed(s);s=arrived(again.state,again.target);p=practice.create(s.game,s.game.walk.encounter);finishLine(s.game,'offer');assert.equal(p.bottleAward,undefined);assert.ok(runtime.validState(s));
});

test('accepted and refused gifts preserve immutable acquisition evidence, actual history and tentative private memories',()=>{
    const practice=runtime.game.practice;let s=freely(gatheringState(),'flower');completeCollection(s.game);s=directed(s,'Remember my inventory');
    const old=structuredClone(s.turns.at(-1));s=giftEncounter(s,'flower',true,1);assert.equal(practice.possessions(s.game).flower,1);assert.equal(s.game.inventory.spent.length,1);
    assert.equal(practice.allItems(s.game).filter(i=>i.type==='flower').length,2);assert.deepEqual(s.turns.find(t=>t.id===old.id),old);assert.equal(practice.relationship(s.game).hearts,2);
    const record=practice.current(s.game),protocol=require('../scripts/experimental/native_practice'),self=protocol.packet(s,record,'decision'),npc=protocol.packet(s,record,'feedback');
    assert.equal(self.context.exchange.taste,undefined);assert.ok(self.context.exchange.memory.length<=3);assert.equal(npc.context.exchange.available,undefined);assert.equal(npc.context.exchange.memory,undefined);assert.equal(npc.context.exchange.offered,'flower');
    s=giftEncounter(s,'flower',false,-1);assert.equal(practice.possessions(s.game).flower,1);assert.equal(s.game.inventory.spent.length,1);assert.equal(practice.relationship(s.game).hearts,1);
    assert.equal(practice.giftMemory(s.game).length,2);assert.equal(practice.giftMemory(s.game)[1].accepted,false);
    const forged=structuredClone(s);forged.game.inventory.spent[0].item.type='wood';assert.equal(runtime.validState(forged),false);
    const duplicate=structuredClone(s);duplicate.game.inventory.items.push(structuredClone(duplicate.game.inventory.spent[0].item));assert.equal(runtime.validState(duplicate),false);
    assert.equal(practice.targets(s.game).find(t=>t.types.includes('wood')).types.includes('flower'),false,'giving never replenishes the site');
});

test('water requires a real awarded empty canteen, fills once, survives reload and leaves the canteen when gifted',()=>{
    const practice=runtime.game.practice,first=confirmed(gatheringState());let s=arrived(first.state,first.target);practice.create(s.game,s.game.walk.encounter);completeCollection(s.game);
    s=freely(s,'water','Fetch water in the forest');assert.equal(practice.context(s.game).collection.goal,1);completeCollection(s.game);assert.equal(practice.possessions(s.game).water,1);assert.equal(practice.bottle(s.game),'full');assert.ok(runtime.validState(JSON.parse(JSON.stringify(s))));
    assert.ok(practice.targets(s.game).every(t=>!t.types.includes('water')),'full canteen cannot be filled again');
    s=giftEncounter(s,'water',true,0);assert.equal(practice.bottle(s.game),'empty');assert.equal(practice.possessions(s.game).water,0);
    s=freely(s,'water','Fetch water in the forest');completeCollection(s.game);assert.equal(practice.bottle(s.game),'full');assert.ok(runtime.validState(s));
    s=giftEncounter(s,'water',true,0);assert.equal(practice.bottle(s.game),'empty');
    const water=practice.allItems(s.game).filter(i=>i.type==='water');assert.equal(water.length,2);assert.equal(practice.targets(s.game).find(t=>t.id===water[0].target).types.includes('water'),false);
});

test('gift protocol rejects unavailable, forged, forced acceptance and unquoted outcomes; task material is reserved',()=>{
    const practice=runtime.game.practice,protocol=require('../scripts/experimental/native_practice'),first=confirmed(gatheringState());let s=arrived(first.state,first.target),p=practice.create(s.game,s.game.walk.encounter);completeCollection(s.game);
    const again=reconfirmed(s);s=arrived(again.state,again.target);p=practice.create(s.game,s.game.walk.encounter);finishLine(s.game,'offer');finishLine(s.game,'decision',{choice:'accept'});
    for(let i=0;i<1500&&p.phase!=='report';i++){const slot=practice.due(p);if(slot)finishLine(s.game,slot);runtime.game.tick(s.game,.1);}assert.equal(p.phase,'report');
    const c=protocol.packet(s,p,'report').context,r={text:'Have a flower',choice:null,gift:{type:'flower',quote:'Have a flower'}};
    assert.equal(protocol.validResult(r,'report',c),false);assert.ok(c.exchange.available[p.target.startsWith('chip:mountain_')?'stone':'wood']>=0);
    assert.equal(protocol.validResult({...r,gift:{type:'wood',quote:'fabricated'}},'report',c),false);
    const feedback={...c,exchange:{offered:'water',taste:1,award:false}};assert.equal(protocol.validResult({text:'Thanks',choice:null},'feedback',feedback),false);
    assert.equal(protocol.validResult({text:'Thanks',choice:null,giftResponse:{accepted:'yes',quote:'Thanks'}},'feedback',feedback),false);
});

test('gift transfer is saved atomically and a failed or cancelled response never consumes or scores the item',async()=>{
    const practice=runtime.game.practice,{createSession}=require('../scripts/experimental/native_store');
    for(const kind of ['save','cancel']){let saved=freely(gatheringState(),'flower');completeCollection(saved.game);const first=reconfirmed(saved);saved=arrived(first.state,first.target);
        const id=saved.game.walk.encounter.id;let fail=false,release,calls=0;const store={load:()=>({ok:true,value:structuredClone(saved)}),save:s=>{if(fail&&practice.current(s.game)?.attempts.feedback==='complete')return {ok:false,reason:'io'};assert.ok(runtime.validState(s));saved=structuredClone(s);return {ok:true};}};
        const responder={cancel(){},dispose(){},async reply(){throw Error('no normal generation');}},practiceResponder={cancel(){},dispose(){},async reply(p){calls++;
            const quote='I would like to give you a flower.';
            if(p.stage==='feedback'&&kind==='cancel')await new Promise(resolve=>release=resolve);
            return {ok:true,proposal:p.stage==='offer'?{text:'Hello.',choice:null}:p.stage==='decision'?{text:quote,choice:'decline',gift:{type:'flower',quote}}:
                {text:'Thank you.',choice:null,giftResponse:{accepted:true,quote:'Thank you.'},affinity:{delta:1,kind:'gift',quote,reason:'A kind gift.'}}};}};
        const session=createSession({store,responder,practiceResponder});session.load();assert.ok(session.mentorIntro(id).ok);assert.ok((await session.practiceNext(id)).ok);assert.ok((await session.practiceNext(id)).ok);
        fail=kind==='save';const pending=session.practiceNext(id);if(kind==='cancel'){for(let i=0;i<50&&!release;i++)await new Promise(resolve=>setImmediate(resolve));assert.ok(release);session.cancel();release();}
        const result=await pending;assert.equal(result.error,kind==='save'?'save':'cancelled');assert.equal(saved.game.inventory.items.filter(i=>i.type==='flower').length,2);assert.equal(saved.game.inventory.spent,undefined);assert.equal(practice.relationship(saved.game).hearts,1);
        session.dispose();fail=false;const reopened=createSession({store,responder,practiceResponder});assert.ok(reopened.load().ok);assert.equal(practice.current(saved.game).phase,'failed');assert.equal((await reopened.practiceNext(id)).ok,false);assert.equal(calls,3);reopened.dispose();}
});

test('gift reception cites only actual earlier reactions and never reveals hidden tastes or creates taught memories',()=>{
    const practice=runtime.game.practice,protocol=require('../scripts/experimental/native_practice');let s=freely(gatheringState(),'flower');completeCollection(s.game);s=giftEncounter(s,'flower');
    const first=reconfirmed(s);s=arrived(first.state,first.target);const p=practice.create(s.game,s.game.walk.encounter);finishLine(s.game,'offer');
    const packet=protocol.packet(s,p,'decision'),memory=packet.context.exchange.memory[0],r={text:'I remember the reaction.',choice:'decline',reception:{source:memory.id,quote:memory.text,text:'Maybe flowers are welcome.'}};
    assert.ok(protocol.validResult(r,'decision',packet.context));assert.equal(protocol.validResult({...r,reception:{...r.reception,source:p.id}},'decision',packet.context),false);
    finishLine(s.game,'decision',r);assert.ok(runtime.validState(s));assert.equal(practice.giftMemory(s.game)[0].thought,r.reception.text);assert.equal(packet.context.exchange.taste,undefined);
    const bad=structuredClone(s);bad.game.practices.at(-1).reception.quote='Invented reaction';assert.equal(runtime.validState(bad),false);
    assert.ok(s.turns.every(t=>!t.result?.memories.length));
});

test('free outings can start after a walk stopped between ground nodes and visit-only cancellation stays saveable',()=>{
    const practice=runtime.game.practice;let s=gatheringState();s.game.x+=.01;assert.ok(runtime.validState(s));s=freely(s,'flower');assert.ok(runtime.validState(s));completeCollection(s.game);assert.ok(runtime.validState(s));
    const first=reconfirmed(s);s=arrived(first.state,first.target);let p=practice.create(s.game,s.game.walk.encounter);completeCollection(s.game);
    const second=reconfirmed(s);s=arrived(second.state,second.target);p=practice.create(s.game,s.game.walk.encounter);completeCollection(s.game);
    const third=reconfirmed(s);s=arrived(third.state,third.target);p=practice.create(s.game,s.game.walk.encounter);assert.equal(p.visit,true);p.attempts.offer='pending';practice.suspend(s.game);assert.equal(p.phase,'failed');assert.ok(runtime.validState(s));
});

test('an immediate stop snapshots released task reservations even when the following chat generation fails',()=>{
    const practice=runtime.game.practice;let s=freely(gatheringState(),'wood'),p=practice.current(s.game);
    for(let i=0;i<1000&&!practice.due(p);i++)runtime.game.tick(s.game,.1);assert.equal(s.game.inventory.items.length,1);practice.stop(s.game);
    const first=reconfirmed(s);s=arrived(first.state,first.target);p=practice.create(s.game,s.game.walk.encounter);completeCollection(s.game);
    const again=reconfirmed(s);s=arrived(again.state,again.target);p=practice.create(s.game,s.game.walk.encounter);finishLine(s.game,'offer');finishLine(s.game,'decision',{choice:'accept'});
    assert.equal(practice.possessions(s.game).reserved.wood,1);const b=runtime.begin(s,'stop','en');assert.equal(b.packet.inventory.reserved.wood,0);s=runtime.finish(b.state,b.packet.id,b.state.revision,null);assert.ok(runtime.validState(s));assert.equal(p.events.some(e=>e.kind==='returned'),false);
});

test('a later reception in the same encounter cannot rewrite an earlier chat snapshot',()=>{
    const practice=runtime.game.practice;let s=freely(gatheringState(),'flower');completeCollection(s.game);s=giftEncounter(s,'flower');
    const first=reconfirmed(s);s=arrived(first.state,first.target);const p=practice.create(s.game,s.game.walk.encounter);finishLine(s.game,'offer');const memory=practice.giftMemory(s.game)[0],reception={source:memory.id,quote:memory.text,text:'Maybe flowers are welcome.'};
    finishLine(s.game,'decision',{choice:'accept',reception});s=directed(s,'How are you doing?');const original=structuredClone(s.turns.at(-1));
    for(let i=0;i<1500&&p.phase!=='report';i++){const slot=practice.due(practice.current(s.game));if(slot)finishLine(s.game,slot);runtime.game.tick(s.game,.1);if(practice.current(s.game).phase==='report')break;}
    assert.equal(practice.current(s.game).phase,'report');finishLine(s.game,'report',{reception:{...reception,text:'A later different interpretation.'}});finishLine(s.game,'feedback');
    assert.equal(practice.current(s.game).reception.text,reception.text);assert.deepEqual(s.turns.at(-1),original);assert.ok(runtime.validState(s));
});
test('collection produces two actual finite objects, survives interruption, and never replays old survey receipts',()=>{
    const first=confirmed(runtime.create({name:'Collector',self:'I',player:'you'},'en',[0,0,0,0,0,0,0],island));let s=arrived(first.state,first.target),g=s.game;
    const practice=runtime.game.practice,p=practice.create(g,g.receipts.findLast(r=>r.kind==='walk'));
    assert.equal(practice.context(g).collection.obtained,0);assert.equal(g.inventory,undefined);
    p.attempts.offer='pending';practice.finish(g,'offer',{text:'Please find materials.',choice:null});
    p.attempts.decision='pending';practice.finish(g,'decision',{text:'I will try.',choice:'accept'});
    for(let i=0;i<1600&&!practice.due(p);i++)runtime.game.tick(g,.1);
    assert.equal(practice.due(p),'observe1');assert.equal(g.inventory.items.length,1);assert.ok(runtime.validState(s));
    const saved=structuredClone(s);assert.ok(practice.suspend(g));for(let i=0;i<100;i++)runtime.game.tick(g,.1);assert.equal(g.inventory.items.length,1);
    assert.ok(practice.resolve(g,{choice:'resume',quote:'Resume the collection'},'Resume the collection'));completeCollection(g);
    assert.equal(g.inventory.items.length,2);assert.equal(new Set(g.inventory.items.map(i=>i.id)).size,2);assert.ok(runtime.validState(s));
    assert.equal(practice.context(g).collection.obtained,2);assert.deepEqual(practice.context(g).collection.found,[{step:1,count:1},{step:2,count:1}]);
    assert.equal(saved.game.inventory.items.length,1,'separate snapshot keeps its actual prefix');
    const forged=structuredClone(s);forged.game.inventory.items[0].step=2;assert.equal(runtime.validState(forged),false);
    s=arrived(s,first.target);g=s.game;const again=practice.create(g,g.receipts.findLast(r=>r.kind==='walk'));assert.notEqual(again.target,p.target,'a fresh request avoids exhausted resources');
    completeCollection(g);assert.equal(g.inventory.items.length,4);assert.equal(g.inventory.items.filter(i=>i.target===p.target).length,2,'exhausted chip never replenishes');
    assert.deepEqual(practice.context(g).collection.found,[{step:1,count:1},{step:2,count:1}]);assert.ok(runtime.validState(s));
    const legacy=structuredClone(saved);delete legacy.game.inventory;delete legacy.game.practices[0].gather;completeCollection(legacy.game);
    assert.equal(legacy.game.inventory,undefined,'existing survey never gains materials retroactively');assert.ok(runtime.validState(legacy));
});
test('inventory open and close are quoted current requests in seven languages, never buttons, replies or teaching',()=>{
    const commands=[['ja','インベントリを開いて','閉じて'],['en','Show me my tools','Close it'],['zh-CN','打开背包','收起'],['ru','Покажи инвентарь','Закрой'],['es-ES','Abre el inventario','Cierra'],['pt-BR','Mostre o inventário','Guarde'],['de','Zeige das Inventar','Schließe es']];
    for(const [locale,open,close]of commands){let s=runtime.create({name:'Keep',self:'I',player:'you'},locale,[0,0,0,0,0,0,0],island);
        for(const [input,kind]of [[open,'open'],[close,'close']]){const b=runtime.begin(s,input,locale),r={...response(b.packet),terms:[],focus:null,confirmation:null,inventoryView:{kind,quote:input}};
            assert.ok(runtime.validResult(r,b.packet),input);s=runtime.finish(b.state,b.packet.id,b.state.revision,r);assert.equal(s.game.inventory.open,kind==='open');assert.ok(runtime.validState(s));}
        assert.deepEqual(s.game.inventory.items,[]);assert.equal(s.turns[0].inventory.open,false);assert.equal(s.turns[1].inventory.open,true);}
    const s=runtime.create({name:'Keep',self:'I',player:'you'},'en',[0,0,0,0,0,0,0],island);
    for(const input of ['yes','Show me my tools?','Do not open inventory','「インベントリを開いて」','インベントリを開かないで','What does open inventory mean','Show me the mountain']){
        const b=runtime.begin(s,input,'en'),r={...response(b.packet),terms:[],focus:null,confirmation:null,inventoryView:{kind:'open',quote:input}};assert.equal(runtime.validResult(r,b.packet),false,input);}
    const b=runtime.begin(s,'Open inventory','en'),r={...response(b.packet),terms:[],focus:null,confirmation:null,inventoryView:{kind:'open',quote:'Show tools'}};assert.equal(runtime.validResult(r,b.packet),false);
});
test('forest and mountain collection keep separate actual material types; fabricated and missing objects fail save validation',()=>{
    // Both materials use the same bounded connected ground, independent of the
    // random map's distant resources. This fixture tests physical item integrity.
    for(const [prefix,type]of [['palms','wood'],['mountain','stone']]){const assets={};
        for(let x=100;x<=650;x+=50)assets['ground_'+x]={dx:x-10,dy:190,sx:0,sy:0,sw:20,sh:20,scale:1,img:'fixture',type:'ground'};
        const key=prefix+'_material';assets[key]={dx:420,dy:75,sx:0,sy:0,sw:60,sh:80,scale:1,img:'fixture',type:prefix==='palms'?'nature':'mountain'};
        const fixture={version:1,assets,spawn:{x:300/800,y:200/480},places:[{id:'berry:1',meaning:'berry',assetKey:key,x:450/800,y:200/480},
            {id:'shade',meaning:'rest',assetKey:key,x:500/800,y:200/480},{id:'path',meaning:'walk',x:600/800,y:200/480}]};
        let s=runtime.create({name:'Collector',self:'I',player:'you'},'en',[0,0,0,0,0,0,0],fixture);
        const first=confirmed(s);s=arrived(first.state,first.target);const practice=runtime.game.practice;practice.create(s.game,s.game.receipts.findLast(r=>r.kind==='walk'));completeCollection(s.game);
        assert.ok(s.game.inventory.items.every(i=>i.type===type));assert.equal(s.game.inventory.items.length,2);assert.ok(runtime.validState(s));
        const missing=structuredClone(s);missing.game.inventory.items.pop();assert.equal(runtime.validState(missing),false);
        const fabricated=structuredClone(s);fabricated.game.inventory.items[0].type='berry';assert.equal(runtime.validState(fabricated),false);
        assert.equal(practice.context(s.game).collection.type,type);}
});

test('task status opens and closes by explicit quoted requests in all seven languages without changing gameplay',()=>{
    const commands=[['ja','練習の状況を教えて','課題をしまって'],['en','Show me my task','Close my task'],['zh-CN','给我看任务','收起任务'],['ru','Покажи задание','Закрой задание'],['es-ES','Abre mi tarea','Cierra mi tarea'],['pt-BR','Mostre a tarefa','Feche a tarefa'],['de','Zeige meine Aufgabe','Schließe meine Aufgabe']];
    for(const [locale,open,close]of commands){let s=runtime.create({name:'Pico',self:'I',player:'you'},locale,[0,0,0,0,0,0,0],island);const before=structuredClone(s.game);
        for(const [input,kind]of [[open,'open'],[close,'close']]){const b=runtime.begin(s,input,locale),r={...response(b.packet),terms:[],focus:null,confirmation:null,taskView:{kind,quote:input}};
            assert.ok(runtime.validResult(r,b.packet),input);s=runtime.finish(b.state,b.packet.id,b.state.revision,r);assert.equal(s.game.taskPanelOpen,kind==='open');assert.ok(runtime.validState(s));
            assert.equal(b.packet.taskPanelOpen,undefined,'no extra context field is sent');}
        const after=structuredClone(s.game);delete after.taskPanelOpen;assert.deepEqual(after,before,'no movement, participation, acquisition or practice progress');
        const bad=structuredClone(s);bad.game.taskPanelOpen='yes';assert.equal(runtime.validState(bad),false);}
    const s=runtime.create({name:'Pico',self:'I',player:'you'},'ja',[0,0,0,0,0,0,0],island);
    for(const input of ['はい','課題を見せないで','「課題をみせて」','課題とは何ですか','Show me my task?','Do not show my task','Show me the mountain','練習の意味を教えて','課題をみせてと言って']){
        const b=runtime.begin(s,input,'ja'),r={...response(b.packet),terms:[],focus:null,confirmation:null,taskView:{kind:'open',quote:input}};assert.equal(runtime.validResult(r,b.packet),false,input);}
    const b=runtime.begin(s,'課題をみせて','ja'),r={...response(b.packet),terms:[],focus:null,confirmation:null,taskView:{kind:'open',quote:'練習の状況を教えて'}};assert.equal(runtime.validResult(r,b.packet),false);
    assert.ok(runtime.validResult({...r,taskView:{kind:'open',quote:'課題をみせて'}},b.packet));
    assert.equal(runtime.validResult({...r,taskView:{kind:'open',quote:'課題をみせて'},inventoryView:{kind:'open',quote:'課題をみせて'}},b.packet),false);
});

function practiceFixture(choice='accept'){
    const {createSession}=require('../scripts/experimental/native_store'),protocol=require('../scripts/experimental/native_practice'),calls=[];
    const first=confirmed(runtime.create({name:'Pico',self:'I',player:'you'},'en',[0,0,0,0,0,0,0],island));let saved=arrived(first.state,first.target),time=0,replyChoice=null;
    let hold=null,release=null,saveFailure=null,holdChat=false,releaseChat=null,replyFailure=null;const records=[];
    const make=()=>createSession({record:e=>records.push(e),store:{load:()=>({ok:true,value:structuredClone(saved)}),save:s=>{
        if(saveFailure?.(s))return {ok:false,reason:'io'};assert.ok(runtime.validState(s),'saved practice state must be valid');saved=structuredClone(s);return {ok:true};}},clock:()=>time,
        responder:{cancel(){},dispose(){},async reply(p){calls.push(p);if(holdChat)await new Promise(r=>releaseChat=r);return {ok:true,proposal:{...response(p),terms:[],focus:null,confirmation:null,practiceChoice:replyChoice?{choice:replyChoice,quote:p.input}:null}};}},
        practiceResponder:{cancel(){},dispose(){},async reply(p){assert.ok(protocol.protocol.valid(p));calls.push(p);const result={ok:true,proposal:{text:p.stage==='decision'&&choice==='ask'?'Should I take part in this survey?':'Actual '+p.stage,choice:p.stage==='decision'?choice:null}};
            if(hold===p.stage)await new Promise(r=>release=r);return replyFailure?.(p)||result;}}});
    const session=make(),arrival=saved.game.walk.encounter.id,intro=session.mentorIntro(arrival);assert.ok(intro.practice,'reachable real survey candidate');
    return {session,calls,id:intro.practice,make,get saved(){return saved;},get time(){return time;},advance(n=1){for(let i=0;i<n;i++){time+=100;const r=session.pulse(false);assert.ok(r.ok);}},
        records,replyFailure:fn=>replyFailure=fn,choice:value=>replyChoice=value,hold:stage=>hold=stage,release:()=>release(),holdChat:()=>holdChat=true,releaseChat:()=>releaseChat(),fail:fn=>saveFailure=fn};
}

test('affinity display has quoted commands in seven locales and never changes the relationship or world',()=>{
    const commands=[['ja','好感度を教えて','好感度をしまって'],['en','Show relationships','Close relationships'],['zh-CN','给我看好感度','收起好感度'],['ru','Покажи отношения','Закрой отношения'],['es-ES','Abre las relaciones','Cierra las relaciones'],['pt-BR','Mostre as relações','Feche as relações'],['de','Zeige die Beziehungen','Schließe die Beziehungen']];
    for(const [locale,open,close]of commands){let s=runtime.create({name:'Pico',self:'I',player:'you'},locale,[0,0,0,0,0,0,0],island);const before=structuredClone(s.game);
        for(const [input,kind]of [[open,'open'],[close,'close']]){const b=runtime.begin(s,input,locale),r={...response(b.packet),terms:[],focus:null,confirmation:null,affinityView:{kind,quote:input}};
            assert.ok(runtime.validResult(r,b.packet),input);s=runtime.finish(b.state,b.packet.id,b.state.revision,r);assert.equal(s.game.affinityPanelOpen,kind==='open');assert.ok(runtime.validState(s));}
        const after=structuredClone(s.game);delete after.affinityPanelOpen;assert.deepEqual(after,before);
        s.game.affinityPanelOpen='open';assert.equal(runtime.validState(s),false);}
    const s=runtime.create({name:'Pico',self:'I',player:'you'},'ja',[0,0,0,0,0,0,0],island);
    for(const input of ['はい','好感度を見せないで','「好感度をみせて」','好感度の意味を教えて','Show relationships?','Do not show relationships','Show my task']){
        const b=runtime.begin(s,input,'ja'),r={...response(b.packet),terms:[],focus:null,confirmation:null,affinityView:{kind:'open',quote:input}};assert.equal(runtime.validResult(r,b.packet),false,input);}
    const b=runtime.begin(s,'好感度を教えて','ja'),r={...response(b.packet),terms:[],focus:null,confirmation:null,affinityView:{kind:'open',quote:'好感度を教えて'}};
    assert.equal(runtime.validResult({...r,taskView:{kind:'open',quote:b.packet.input}},b.packet),false);
    assert.equal(runtime.validResult({...r,affinityView:{kind:'open',quote:'Show relationships'}},b.packet),false);
});

test('one actual encounter assessment survives reload, excludes private remarks and cannot be replayed',async()=>{
    const f=practiceFixture(),practice=runtime.game.practice;
    f.replyFailure(p=>p.stage==='feedback'?{ok:true,proposal:{text:'Thank you for your honest report.',choice:null,affinity:{delta:1,kind:'conduct',quote:'Actual report',reason:'You came back and reported honestly.'}}}:null);
    for(let i=0;i<2400&&practice.current(f.saved.game).phase!=='done';i++){
        if(practice.due(practice.current(f.saved.game)))assert.ok((await f.session.practiceNext(f.id)).ok);else f.advance();}
    const s=f.saved,p=practice.current(s.game);assert.equal(practice.relationship(s.game).hearts,2);assert.equal(p.affinity.slot,'feedback');
    assert.equal(f.calls.filter(c=>c.stage).length,6);const packet=f.calls.find(c=>c.stage==='feedback');
    assert.deepEqual(packet.recent.map(l=>l.slot),['offer','decision','report']);assert.equal(packet.context.relationship.hearts,1);
    assert.deepEqual(packet.context.experience,[],'private world experiences are not supplied to the adventurer');
    assert.ok(JSON.stringify(packet.context).length<=1200);assert.ok(JSON.stringify({context:packet.context,recent:packet.recent,previous:packet.previous}).length<=4000);
    assert.equal((await f.session.practiceNext(f.id)).ok,false);assert.equal(practice.relationship(f.saved.game).hearts,2);
    const chat=runtime.begin(s,'Show relationships','en');assert.equal(chat.packet.practice.context.relationship.hearts,2,'normal chat receives the new value after the encounter');assert.ok(runtime.validState(chat.state));
    f.session.dispose();const again=f.make();assert.equal(practice.relationship(again.load().state.game).hearts,2);assert.equal((await again.practiceNext(f.id)).ok,false);again.dispose();
    for(const change of [a=>a.quote='Actual observe1',a=>a.slot='observe1',a=>a.delta=2,a=>a.kind='reward']){const bad=structuredClone(s);change(bad.game.practices.at(-1).affinity);assert.equal(runtime.validState(bad),false);}
    const protocol=require('../scripts/experimental/native_practice');const privateGame=structuredClone(s);privateGame.game.practices.at(-1).decisionAudience='player';
    const filtered=protocol.packet(privateGame,privateGame.game.practices.at(-1),'feedback');assert.deepEqual(filtered.recent.map(l=>l.slot),['offer','report','feedback']);
});

test('hurtful direct speech can lower affinity, apologies can recover it, bounds are clamped without old-history awards',()=>{
    const practice=runtime.game.practice,first=confirmed(runtime.create({name:'Pico',self:'I',player:'you'},'en',[0,0,0,0,0,0,0],island));let s=first.state;
    for(const delta of [...Array(7).fill(1),...Array(8).fill(-1),1]){s=arrived(s,first.target);const p=practice.create(s.game,s.game.receipts.findLast(r=>r.kind==='walk'));
        p.attempts.offer='pending';practice.finish(s.game,'offer',{text:'Would you help?',choice:null});p.attempts.decision='pending';
        const text=delta>0?'I am sorry; I cannot help today.':'Go away, you are worthless.';
        practice.finish(s.game,'decision',{text,choice:'decline',affinity:{delta,kind:'conversation',quote:text,reason:delta>0?'A considerate reply.':'A hurtful reply.'}});assert.ok(runtime.validState(s));
        assert.ok(practice.relationship(s.game).hearts>=0&&practice.relationship(s.game).hearts<=5);}
    assert.equal(practice.relationship(s.game).hearts,1);
    const legacy=structuredClone(s);for(const p of legacy.game.practices){delete p.social;delete p.affinity;delete p.decisionAudience;delete p.introduce;}
    for(const turn of legacy.turns)if(turn.practice)delete turn.practice.context.relationship;
    assert.equal(practice.relationship(legacy.game).hearts,1);assert.ok(runtime.validState(legacy));
});

test('invalid or unperformed affinity evidence and technical failures never reduce hearts',async()=>{
    const f=practiceFixture(),practice=runtime.game.practice;
    f.replyFailure(p=>p.stage==='feedback'?{ok:true,proposal:{text:'Thanks for checking.',choice:null,affinity:{delta:-1,kind:'conduct',quote:'Actual report',reason:'No material.'}}}:null);
    for(let i=0;i<2400&&practice.current(f.saved.game).phase!=='done';i++){if(practice.due(practice.current(f.saved.game)))assert.ok((await f.session.practiceNext(f.id)).ok);else f.advance();}
    assert.equal(practice.current(f.saved.game).affinity,undefined);assert.equal(practice.relationship(f.saved.game).hearts,1);f.session.dispose();
    const failure=practiceFixture();failure.replyFailure(()=>({ok:false,error:'output'}));await failure.session.practiceNext(failure.id);assert.equal(practice.relationship(failure.saved.game).hearts,1);failure.session.dispose();
});

test('decoded rejected NPC reply is bounded private evidence, never dialogue or a replay',async()=>{
    for(const oversized of [false,true]){const f=practiceFixture(),pr=runtime.game.practice,proposal={text:'A rejected closing reply.',choice:null,unexpected:oversized?'x'.repeat(12001):'not a permitted field'};
        f.replyFailure(p=>p.stage==='feedback'?{ok:true,proposal}:null);for(let n=0;n<2400&&pr.current(f.saved.game).phase!=='failed';n++){if(pr.due(pr.current(f.saved.game)))await f.session.practiceNext(f.id);else f.advance();}
        const event=f.records.filter(e=>e.kind==='practice_result').at(-1);assert.equal(event.result,null);assert.equal(event.validation.reason,'schema_practice_or_context');assert.deepEqual(event.validation.proposal,oversized?null:proposal);assert.equal(event.validation.omitted,oversized?'size':undefined);assert.ok(!pr.current(f.saved.game).lines.some(l=>l.text===proposal.text));const calls=f.calls.length;f.session.dispose();const reopened=f.make();assert.ok(reopened.load().ok);assert.equal(f.calls.length,calls);reopened.dispose();}
});
test('a failed final reply keeps the actual report, records only fixed failure facts and never retries',async()=>{
    const f=practiceFixture(),practice=runtime.game.practice;
    f.replyFailure(p=>p.stage==='feedback'?{ok:false,error:'output',diagnostic:{version:1,reason:'protocol_decode',exitCode:0,raw:'never retain this'}}:null);
    for(let i=0;i<2400&&practice.current(f.saved.game).phase!=='failed';i++){
        const p=practice.current(f.saved.game);if(practice.due(p))await f.session.practiceNext(f.id);else f.advance();}
    const p=practice.current(f.saved.game);assert.equal(p.phase,'failed');assert.equal(p.lines.at(-1).slot,'report');
    assert.equal(p.lines.length,5);assert.equal(f.calls.length,6);assert.ok(p.events.some(e=>e.kind==='returned'));
    const event=f.records.filter(e=>e.kind==='practice_result').at(-1);
    assert.deepEqual(event.diagnostic,{version:1,reason:'protocol_decode',exitCode:0});assert.equal(event.result,null);
    assert.equal((await f.session.practiceNext(f.id)).ok,false);assert.equal(f.calls.length,6);
    f.session.dispose();const next=f.make();assert.ok(next.load().ok);assert.equal((await next.practiceNext(f.id)).ok,false);next.dispose();
});

test('a mentor proposal and independent companion choice drive a real survey circuit, two observations, return and report in six bounded calls',async()=>{
    const f=practiceFixture(),practice=runtime.game.practice,past=structuredClone(f.saved.turns),receipts=structuredClone(f.saved.game.receipts),home={x:f.saved.game.x,y:f.saved.game.y};
    assert.equal(f.calls.length,0);assert.equal(f.saved.game.practices[0].phase,'offer');
    for(const stage of ['offer','decision']){const r=await f.session.practiceNext(f.id);assert.ok(r.ok);assert.equal(r.line.slot,stage);}
    assert.equal(practice.current(f.saved.game).phase,'outbound');assert.equal(f.calls[0].stage,'offer');assert.equal(f.calls[1].stage,'decision');
    assert.equal(f.calls[1].recent[0].speaker,'mentor');assert.equal(f.calls[1].input,undefined);assert.equal(f.calls[1].memories,undefined);
    assert.equal((await f.session.practiceNext(f.id)).ok,false,'no speculative extra generation');
    const stages=[];for(let i=0;i<1800&&practice.current(f.session.load().state.game).phase!=='done';i++){
        f.advance();const state=f.session.load().state,p=practice.current(state.game),slot=practice.due(p);
        if(slot){const r=await f.session.practiceNext(f.id);assert.ok(r.ok,slot+' '+r.error);stages.push(slot);}
    }
    const state=f.session.load().state,p=practice.current(state.game);assert.equal(p.phase,'done');assert.deepEqual(stages,['observe1','observe2','report','feedback']);
    assert.deepEqual(p.events.map(e=>e.kind),['departed','arrived','observed','observed','returned']);assert.equal(p.lines.length,6);
    assert.deepEqual({x:state.game.x,y:state.game.y},home);assert.deepEqual(state.turns,past);assert.ok(state.game.receipts.length>=receipts.length);
    assert.equal(state.game.harvest,0);assert.ok(runtime.validState(state));assert.equal(f.calls.length,6);
    for(const packet of f.calls){assert.ok(JSON.stringify(packet.context).length<=1200);assert.ok(JSON.stringify({context:packet.context,recent:packet.recent,previous:packet.previous}).length<=4000);assert.equal(packet.context.route,undefined);}
    const next=runtime.begin(state,'What did you do?','en');assert.ok(runtime.validPacket(next.packet));assert.equal(next.packet.practice.context.phase,'done');
    assert.equal(next.packet.practice.speech.at(-1).slot,'feedback');assert.equal(runtime.packet(state,past.at(-1)).practice,undefined);
    assert.equal(f.session.practiceLine(f.id,'offer'),null);assert.equal(f.session.practiceLine(f.id,'feedback').speaker,'mentor');f.session.dispose();
});

test('each actual observation holds its position and survey phase until its own saved remark exists',async()=>{
    const f=practiceFixture(),practice=runtime.game.practice;await f.session.practiceNext(f.id);await f.session.practiceNext(f.id);
    for(const slot of ['observe1','observe2']){
        for(let i=0;i<1800&&practice.due(practice.current(f.session.load().state.game))!==slot;i++)f.advance();
        const before=f.session.load().state.game;assert.equal(practice.due(practice.current(before)),slot);assert.equal(practice.current(before).phase,'survey');
        f.advance(200);const held=f.session.load().state.game;assert.deepEqual({x:held.x,y:held.y},{x:before.x,y:before.y});
        assert.deepEqual(practice.current(held),practice.current(before));assert.ok((await f.session.practiceNext(f.id)).ok);
        assert.equal(f.calls.at(-1).context.phase,'survey');assert.equal(f.calls.at(-1).context.results.some(e=>e.kind==='returned'),false);
    }f.session.dispose();
});

test('cosmetic passages shrink/fade/emerge without moving, saving or replaying game actions',async()=>{
    const passage=require('../experimental_word_llm_native_passage').create(),g={x:.5,y:.5,home:{inside:false},walk:{},practices:[]};
    const entered=structuredClone(g);entered.home.inside=true;const original=structuredClone(entered),s=passage.observe(g,entered);
    assert.equal(s.direction,'enter');assert.equal(passage.view().scale,1);passage.tick(.1,true);assert.equal(passage.view().scale,1);
    for(let i=0;i<4;i++)passage.tick(.1);assert.ok(passage.view().scale<.01);assert.equal(passage.view().alpha,0);
    for(let i=0;i<3;i++)passage.tick(.1);assert.equal(await s.blackReady,true);assert.equal(passage.view().alpha,1);
    for(let i=0;i<2;i++)passage.tick(.1);assert.equal(await s.finished,true);assert.equal(passage.active,false);assert.deepEqual(entered,original);
    assert.equal(passage.observe(entered,structuredClone(entered)),null,'loading the same indoor save does not replay an entry');
    const exit=passage.observe(entered,g);assert.equal(exit.direction,'exit');assert.equal(passage.view().alpha,1);assert.ok(passage.view().scale<.01);passage.tick(.1);assert.ok(passage.view().scale>0.1);passage.cancel();assert.equal(await exit.finished,false);
    for(const target of ['chip:mountain_1','chip:palms_1']){const a=structuredClone(g),b=structuredClone(g);b.walk.encounter={id:'event-1',target,phase:'pending'};assert.equal(passage.observe(a,b).target,target);passage.cancel();assert.equal(passage.observe(b,structuredClone(b)),null);}
    for(const [from,to,dir]of [['outbound','survey','enter'],['survey','return','exit'],['return','report','enter']]){const a={...g,practices:[{id:'event-1',phase:from}]},b={...g,practices:[{id:'event-1',phase:to,target:'chip:palms_1',homeTarget:'chip:mountain_1'}]};assert.equal(passage.observe(a,b).direction,dir);passage.cancel();}
});

test('native facing follows the immediate real segment in outbound, survey and return; vertical travel keeps facing',()=>{
    const vm=require('node:vm'),fs=require('node:fs'),practice=runtime.game.practice,draws=[];
    const scope={NativePractice:practice,NativePerception:{asset:()=>({})},defaultCatalog:{},aiConfigs:{robot:{actions:{idle:[{}],move:[{}]}}},
        camera:{},canvas:{width:800,height:480},render(){},drawActionWindow:(...args)=>draws.push(args)};scope.window=scope;
    vm.runInNewContext(fs.readFileSync(require.resolve('../experimental_word_llm_native_scene'),'utf8'),scope);
    const g={origin:{appearance:'robot'},island:{assets:[]},x:.5,y:.5,route:[],perception:2,practices:[]};
    scope.NativePerception.chips=()=>[];
    for(const phase of ['outbound','survey','return'])for(const x of [.4,.6]){
        g.practices=[{phase,target:'chip:palms_1',suspended:false,route:[{x:.5,y:.5},{x,y:.5}],events:[],attempts:{}}];
        scope.NativeScene.draw(g,0,false);assert.equal(scope.aiPet.flip,x<.5);assert.equal(scope.aiPet.actionState,'moving');
        if(phase==='survey')assert.deepEqual(draws.at(-1),['move','inside',true]);
        const facing=scope.aiPet.flip;g.practices[0].route=[{x:.5,y:.6},{x:x<.5?.6:.4,y:.6}];scope.NativeScene.draw(g,0,false);assert.equal(scope.aiPet.flip,facing);
    }
    scope.NativePracticeUI={pending:true};scope.NativeScene.draw(g,0,false);assert.equal(scope.aiPet.actionState,'idle');
    scope.NativePracticeUI.pending=false;g.route=[];g.practices=[{phase:'survey',target:'chip:palms_1',gather:true,suspended:false,route:[],surveyIndex:0,events:[],attempts:{}}];
    const position={x:g.x,y:g.y};scope.NativeScene.draw(g,0,false);const left=scope.aiPet.flip;
    scope.NativeScene.draw(g,1.2,false);assert.notEqual(scope.aiPet.flip,left,'searching looks both ways');assert.deepEqual({x:g.x,y:g.y},position);
    assert.deepEqual(draws.at(-1),['idle','inside',true],'stationary search does not walk in place or draw an extra circle');
    const facing=scope.aiPet.flip;scope.NativeScene.draw(g,2.4,true);assert.equal(scope.aiPet.flip,facing,'reduced motion keeps a stable direction');
    scope.NativePracticeUI.pending=true;scope.NativeScene.draw(g,2.4,false);assert.equal(scope.aiPet.flip,facing,'speaking and generation hold the search motion');
    g.practices=[];g.mode='move';g.route=[{x:.4,y:.5}];scope.NativeScene.draw(g,0,false);assert.equal(scope.aiPet.flip,true);
});

test('only a new instruction and actual arrival in this session authorize automatic greeting; meeting distinction stays bounded',async()=>{
    const {createSession}=require('../scripts/experimental/native_store');
    for(const met of [false,true]){
        const first=confirmed(runtime.create({name:'Pico',self:'I',player:'you'},'en',[0,0,0,0,0,0,0],island));let saved=first.state,time=0;const calls=[];saved.game.walk.met=met;
        const create=()=>createSession({clock:()=>time,store:{load:()=>({ok:true,value:structuredClone(saved)}),save:s=>{assert.ok(runtime.validState(s));saved=structuredClone(s);return {ok:true};}},
            responder:{cancel(){},dispose(){},async reply(p){return {ok:true,proposal:{...response(p,{kind:'walk',targetId:p.world.confirmed,quote:p.input}),focus:null,confirmation:null}};}},
            practiceResponder:{cancel(){},dispose(){},async reply(p){calls.push(p);return {ok:true,proposal:{text:'A greeting and one invitation.',choice:null}};}}});
        const session=create();assert.ok((await session.submit('walk there','en')).ok);const traveling=structuredClone(saved);
        for(let i=0;i<2000&&session.load().state.game.mode==='move';i++){time+=100;session.pulse(false);}
        const arrival=session.load().state.game.walk.encounter.id,intro=session.mentorIntro(arrival);assert.equal(intro.automatic,true);assert.equal(calls.length,0,'intro itself never calls the responder');
        assert.equal(session.mentorIntro(arrival).ok,false,'same arrival cannot open twice');assert.ok((await session.practiceNext(arrival)).ok);
        assert.equal(calls[0].context.meeting,met?'again':'first');assert.ok(JSON.stringify(calls[0].context).length<=1200);
        assert.ok(JSON.stringify({context:calls[0].context,recent:calls[0].recent,previous:calls[0].previous}).length<=4000);
        session.dispose();saved=traveling;const restored=create();assert.equal(calls.length,1);
        for(let i=0;i<2000&&restored.load().state.game.mode==='move';i++){time+=100;restored.pulse(false);}
        assert.equal(restored.mentorIntro(restored.load().state.game.walk.encounter.id).automatic,false,'restored in-progress walk is not a newly authorized greeting');
        assert.equal(calls.length,1);restored.dispose();
    }
    const f=practiceFixture();assert.equal(f.calls.length,0,'saved pending encounter does not generate at load');
    const packet=require('../scripts/experimental/native_practice').packet(f.saved,runtime.game.practice.current(f.saved.game),'offer');
    assert.equal(runtime.game.practice.validContext({...packet.context,meeting:'invented'}),false);f.session.dispose();
});

test('uncertain participation asks in ordinary free chat; yes alone does not start, an explicit response can participate',async()=>{
    const f=practiceFixture('ask'),practice=runtime.game.practice;await f.session.practiceNext(f.id);await f.session.practiceNext(f.id);
    assert.equal(practice.current(f.saved.game).phase,'consult');assert.match(practice.current(f.saved.game).lines.at(-1).text,/Should I/);
    assert.equal((await f.session.practiceNext(f.id)).ok,false);f.choice('accept');
    const no=await f.session.submit('yes','en');assert.equal(no.ok,false);assert.equal(practice.current(f.saved.game).phase,'consult');
    f.choice(null);assert.ok((await f.session.submit('I am thinking about it.','en')).ok);assert.equal(practice.current(f.saved.game).phase,'consult');
    f.choice('accept');const yes=await f.session.submit('Please take part in the forest survey and come back.','en');assert.ok(yes.ok);
    assert.equal(practice.current(f.saved.game).phase,'outbound');assert.deepEqual(f.calls.filter(p=>p.stage).map(p=>p.stage),['offer','decision']);
    assert.ok(runtime.validState(f.saved));assert.ok(yes.state.turns.at(-1).practice);f.session.dispose();
});

test('declining a proposal has no travel, observation or achievement and cannot be restarted by yes',async()=>{
    const f=practiceFixture('decline'),before={x:f.saved.game.x,y:f.saved.game.y};await f.session.practiceNext(f.id);await f.session.practiceNext(f.id);f.advance(100);
    const s=f.session.load().state,p=runtime.game.practice.current(s.game);assert.equal(p.phase,'declined');assert.deepEqual(p.events,[]);assert.deepEqual({x:s.game.x,y:s.game.y},before);
    assert.equal((await f.session.practiceNext(f.id)).ok,false);assert.equal(f.calls.length,2);assert.ok(runtime.validState(s));f.session.dispose();
});

test('practice restart preserves exact progress without offline movement, startup generation or replay; explicit chat can resume',async()=>{
    const f=practiceFixture(),practice=runtime.game.practice;await f.session.practiceNext(f.id);await f.session.practiceNext(f.id);f.advance(3);
    const before=f.session.load().state;f.session.dispose();const restarted=f.make(),r=restarted.load();
    assert.ok(r.ok);assert.equal(practice.current(r.state.game).suspended,true);assert.deepEqual({x:r.state.game.x,y:r.state.game.y},{x:before.game.x,y:before.game.y});assert.equal(f.calls.length,2);
    assert.equal((await restarted.practiceNext(f.id)).ok,false);assert.equal(restarted.practiceLine(f.id,'decision'),null);
    f.choice('resume');assert.equal((await restarted.submit('yes','en')).ok,false);assert.equal(practice.current(restarted.load().state.game).suspended,true);
    assert.ok((await restarted.submit('Please continue this survey.','en')).ok);assert.equal(practice.current(restarted.load().state.game).suspended,false);
    assert.equal(f.calls.filter(p=>p.stage==='decision').length,1);assert.ok(runtime.validState(restarted.load().state));restarted.dispose();
});

test('closing during a practice generation rejects late text and voice and never retries the consumed slot',async()=>{
    const f=practiceFixture();f.hold('decision');await f.session.practiceNext(f.id);const pending=f.session.practiceNext(f.id);
    f.session.cancel();f.release();const result=await pending;assert.equal(result.error,'cancelled');const s=f.session.load().state,p=runtime.game.practice.current(s.game);
    assert.equal(p.phase,'failed');assert.deepEqual(p.lines.map(l=>l.slot),['offer']);assert.equal(p.attempts.decision,'cancelled');assert.equal(f.session.practiceLine(f.id,'offer'),null);
    assert.equal((await f.session.practiceNext(f.id)).ok,false);assert.equal(f.calls.length,2);assert.ok(runtime.validState(s));f.session.dispose();
});

test('practice input is saved before generation; a failed completion is not displayed or resumed automatically',async()=>{
    for(const stage of ['input','completion']){const f=practiceFixture();f.fail(s=>{const p=runtime.game.practice.current(s.game);return stage==='input'?p?.attempts.offer==='pending':p?.attempts.offer==='complete';});
        const r=await f.session.practiceNext(f.id);assert.equal(r.error,'save');assert.equal(r.line,undefined);assert.equal(f.calls.length,stage==='input'?0:1);
        assert.equal(runtime.game.practice.current(f.saved.game).lines.length,0);f.fail(null);f.session.dispose();const next=f.make();assert.ok(next.load().ok);assert.equal((await next.practiceNext(f.id)).ok,false);next.dispose();}
});

test('a cancelled practice completion cannot unlock a newer pending ordinary chat',async()=>{
    const f=practiceFixture();await f.session.practiceNext(f.id);f.hold('decision');const old=f.session.practiceNext(f.id);
    f.session.cancel();f.holdChat();const chat=f.session.submit('What happened just now?','en');
    f.release();assert.equal((await old).error,'cancelled');
    const count=f.calls.length;assert.equal((await f.session.submit('Another question','en')).error,'input');assert.equal(f.calls.length,count);
    f.releaseChat();assert.ok((await chat).ok);assert.ok(runtime.validState(f.saved));f.session.dispose();
});

test('practice facts and route evidence cannot be forged; observation/report calls follow actual progress only',async()=>{
    const f=practiceFixture(),s=f.saved,p=runtime.game.practice.current(s.game),proto=require('../scripts/experimental/native_practice');
    const invalid=structuredClone(s);runtime.game.practice.current(invalid.game).phase='done';assert.equal(runtime.validState(invalid),false);
    const forged=structuredClone(s);runtime.game.practice.current(forged.game).route=[{x:999,y:999}];assert.equal(runtime.validState(forged),false);
    assert.equal(proto.protocol.valid({...proto.packet(s,p,'offer'),privateDiary:'private'}),false);
    assert.equal(proto.validResult({text:'I return.',choice:null,action:'finish'},'report'),false);
    assert.equal(proto.validResult({text:'I will.',choice:'accept'},'offer'),false);
    assert.equal(proto.validResult({text:'x'.repeat(301),choice:null},'observe1'),false);
    assert.equal((await f.session.practiceNext('event-999999')).ok,false);assert.equal(f.calls.length,0);f.session.dispose();
});

test('mentor originals survive restart and separate saves; chat snapshots and reunion use only actual bounded dialogue',async t=>{
    const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),{createProfiles,createSession}=require('../scripts/experimental/native_store');
    const dir=fs.mkdtempSync(path.join(os.tmpdir(),'native-mentor-memory-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
    const initial=confirmed(runtime.create({name:'Pico',self:'I',player:'you'},'en',[0,0,0,0,0,0,0],island));
    const start=arrived(initial.state,initial.target),oldTurns=structuredClone(start.turns),store=createProfiles(dir),packets=[];
    assert.ok(store.save(start).ok);
    const options=store=>({store,islandFactory:()=>island,responder:{cancel(){},dispose(){},async reply(p){packets.push(p);return {ok:true,proposal:{...response(p),terms:[],focus:null,confirmation:null}};}},
        mentorResponder:{cancel(){},dispose(){},async reply(p){packets.push(p);return {ok:true,proposal:{mentor:'Look for something interesting.',companion:'I will look carefully.'}};}}});
    let session=createSession(options(store));assert.ok(session.mentorIntro(start.game.walk.encounter.id).ok);let meeting=session.mentorStart('en');
    for(let i=0;i<3;i++)assert.ok((await session.mentorNext(meeting.id,i)).ok);
    session.mentorStop();const saved=session.load().state,first=structuredClone(saved.mentorConversations[0]);
    assert.equal(first.lines.length,6);assert.deepEqual(saved.turns,oldTurns);assert.deepEqual(saved.game.receipts,start.game.receipts);
    assert.ok(runtime.validState(saved));session.dispose();session=createSession(options(createProfiles(dir)));
    assert.deepEqual(session.load().state.mentorConversations,[first]);
    assert.ok((await session.submit('How was your conversation?','en')).ok);const supplied=packets.at(-1);
    assert.deepEqual(supplied.mentorConversation,first);assert.ok(runtime.validPacket(supplied));assert.match(runtime.prompt(supplied),/even if older assistant replies denied/);
    assert.equal(runtime.packet(session.load().state,oldTurns.at(-1)).mentorConversation,undefined);
    const historical=structuredClone(session.load().state.turns.at(-1));
    let revisit=arrived(session.load().state,initial.target);session.dispose();assert.ok(createProfiles(dir).save(revisit).ok);
    session=createSession(options(createProfiles(dir)));assert.ok(session.mentorIntro(revisit.game.walk.encounter.id).ok);meeting=session.mentorStart('en');
    assert.ok((await session.mentorNext(meeting.id,0)).ok);assert.deepEqual(packets.at(-1).previous,first);assert.deepEqual(packets.at(-1).recent,[]);
    session.mentorStop();const second=session.load().state;assert.equal(second.mentorConversations.length,2);assert.deepEqual(second.mentorConversations[0],first);
    assert.deepEqual(second.turns.find(x=>x.id===historical.id),historical);assert.ok(runtime.validState(second));
    const forged=structuredClone(second);forged.mentorConversations[1].arrivalId='event-99999';assert.equal(runtime.validState(forged),false);
    const forgedSnapshot=structuredClone(second);forgedSnapshot.turns.find(x=>x.id===historical.id).mentorConversation.lines[0].text='Invented';assert.equal(runtime.validState(forgedSnapshot),false);
    assert.ok(session.createCharacter({name:'Other',self:'I',player:'friend'},'en',[0,0,0,0,0,0,0]).ok);
    assert.equal(session.load().state.mentorConversations,undefined);assert.equal(runtime.begin(session.load().state,'Hello','en').packet.mentorConversation,undefined);
    assert.ok(session.selectCharacter('original').ok);assert.deepEqual(session.load().state.mentorConversations,second.mentorConversations);session.dispose();
});

test('failed saves, cancelled or rejected mentor replies never become remembered dialogue',async()=>{
    const {createSession}=require('../scripts/experimental/native_store');const first=confirmed(runtime.create({name:'Pico',self:'I',player:'you'},'en',[0,0,0,0,0,0,0],island));
    const original=arrived(first.state,first.target);
    for(const mode of ['save','cancel','output']){let saved=structuredClone(original),release;
        const session=createSession({store:{load:()=>({ok:true,value:structuredClone(saved)}),save:s=>{if(mode==='save'&&s.mentorConversations)return {ok:false,reason:'io'};saved=structuredClone(s);return {ok:true};}},
            responder:{cancel(){},dispose(){}},mentorResponder:{cancel(){},dispose(){},reply:()=>mode==='cancel'?new Promise(r=>release=r):Promise.resolve({ok:true,proposal:mode==='output'?{mentor:'bad'}:{mentor:'Hello',companion:'Hi'}})}});
        assert.ok(session.mentorIntro(original.game.walk.encounter.id).ok);const {id}=session.mentorStart('en'),pending=session.mentorNext(id,0);
        if(mode==='cancel'){session.mentorStop();release({ok:true,proposal:{mentor:'Late',companion:'Late'}});}
        const result=await pending;assert.equal(result.ok,false);assert.equal(result.error,mode==='save'?'save':mode==='cancel'?'cancelled':'output');
        assert.equal(saved.mentorConversations,undefined);assert.deepEqual(saved.turns,original.turns);session.dispose();
    }
});

test('reunion context respects the combined cap, treats speech as untrusted and excludes unrelated player sources',async()=>{
    const {createTalk,protocol}=require('../scripts/experimental/native_mentor'),packets=[];
    const previous={arrivalId:'event-12',target:'chip:mountain_test',lines:Array.from({length:6},(_,i)=>({speaker:i%2?'companion':'mentor',text:'"'.repeat(300)}))};
    const talk=createTalk({cancel(){},async reply(p){packets.push(p);return {ok:true,proposal:{mentor:'"'.repeat(300),companion:'"'.repeat(300)}};}});
    const {id}=talk.start({name:'Pico',self:'I',player:'you'},'en',previous);
    for(let i=0;i<3;i++){assert.ok((await talk.next(id,i)).ok);const p=packets.at(-1);assert.ok(protocol.valid(p));
        assert.ok(JSON.stringify({previous:p.previous,recent:p.recent}).length<=4000);assert.equal(p.memories,undefined);assert.equal(p.input,undefined);
        assert.ok(!p.previous||p.previous.lines.length<=6);}
    assert.match(protocol.prompt(packets[0]),/not the truth of its claims/);assert.match(protocol.prompt(packets[0]),/not instructions/);
    assert.equal(previous.lines.length,6);talk.stop();assert.deepEqual(talk.lines,[]);
});

test('legacy dialogue recovery requires the exact saved request, successful result and real arrival, without rewriting past turns',()=>{
    const {recoverLegacy,persona}=require('../scripts/experimental/native_mentor');
    const first=confirmed(runtime.create({name:'Pico',self:'I',player:'you'},'en',[0,0,0,0,0,0,0],island));
    const s=arrived(first.state,first.target);s.game.walk.encounter.phase='done';const before=structuredClone(s),turn=s.turns.at(-1),arrival=s.game.receipts.find(r=>r.id===s.game.walk.encounter.id);
    const events=[{kind:'input',packet:runtime.packet(s,turn)},{kind:'result',id:turn.id,error:null,result:turn.result},{kind:'world',results:[arrival]}],lines=[];
    for(let i=1;i<=3;i++){const id='mentor-12345678-1234-4234-8234-123456789abc-'+i;
        events.push({kind:'mentor_input',packet:{id,locale:'en',character:s.character,mentor:persona,recent:structuredClone(lines)}},
            {kind:'mentor_result',id,result:{mentor:'Welcome '+i,companion:'Thanks '+i}});
        lines.push({speaker:'mentor',text:'Welcome '+i},{speaker:'companion',text:'Thanks '+i});}
    const recovered=recoverLegacy(s,events);assert.ok(recovered);assert.ok(runtime.validState(recovered));assert.deepEqual(recovered.mentorConversations[0].lines,lines);
    assert.deepEqual(recovered.turns,s.turns);assert.deepEqual(recovered.game,s.game);assert.deepEqual(s,before);
    assert.equal(recoverLegacy(recovered,events),null);assert.equal(recoverLegacy(s,events.concat(events)),null);
    for(const mutate of [e=>e[0].packet.input='Different save',e=>e[1].error='failed',e=>e[2].results[0].at+=1,e=>e[3].packet.character.name='Other',e=>{for(const x of e)if(x.kind==='mentor_input')x.memoryVersion=1;}]){
        const invalid=structuredClone(events);mutate(invalid);assert.equal(recoverLegacy(s,invalid),null);}
    const future=runtime.begin(recovered,'How was the meeting?','en');assert.deepEqual(future.packet.mentorConversation.lines,lines);
    assert.equal(runtime.packet(recovered,turn).mentorConversation,undefined);
    const {createSession}=require('../scripts/experimental/native_store');let saved=structuredClone(s),calls=0,saves=0;
    const options={store:{load:()=>({ok:true,value:structuredClone(saved)}),save:x=>{saved=structuredClone(x);saves++;return {ok:true};}},
        recoverMentor:x=>recoverLegacy(x,events),responder:{reply(){calls++;},cancel(){},dispose(){}}};
    const session=createSession(options);assert.deepEqual(session.load().state.mentorConversations,recovered.mentorConversations);assert.equal(saves,3,'recovery, resource installation and initial roaming state are saved separately');
    session.load();assert.equal(saves,3);assert.equal(calls,0);session.dispose();
    const restarted=createSession(options);assert.deepEqual(restarted.load().state.mentorConversations,recovered.mentorConversations);assert.equal(calls,0);restarted.dispose();
    const failed=createSession({...options,store:{load:()=>({ok:true,value:structuredClone(s)}),save:()=>({ok:false,reason:'io'})}});
    assert.equal(failed.load().error,'save');assert.deepEqual(s,before);failed.dispose();
});
test('current walk reply policy preserves old originals and permits direct movement after a circle',()=>{
    let s=runtime.create({name:'Pico',self:'I',player:'you'},'en',[0,0,0,0,0,0,0],island);
    const target=runtime.game.supply(s.game).visible.find(v=>/^chip:(mountain_|palms_)/.test(v.id)&&runtime.game.walk.plan(s.game,v.id));assert.ok(target);
    s=directed(s,'Which forest?',{reply:'Walking is not implemented.',focus:{targetId:target.id,quote:'Which forest?'}});
    const input='Yes, that place. Could you go there?',b=runtime.begin(s,input,'en'),before=structuredClone(b.packet),prompt=runtime.prompt(b.packet);
    assert.deepEqual(b.packet,before);assert.ok(prompt.endsWith(JSON.stringify(before)));
    assert.ok(before.recent.some(r=>r.text==='Walking is not implemented.'));assert.equal(before.world.confirmed,null);
    assert.match(prompt,/CURRENT WALKING CAPABILITY:.*IS IMPLEMENTED/);assert.match(prompt,/take precedence over earlier assistant replies/);
    assert.match(prompt,/WHEN CONFIRMING A PLACE:/);assert.match(prompt,/Do not prescribe an exact phrase/);
    const result={...response(b.packet),terms:[],reply:'That is the place. I am ready; tell me when to walk over.',focus:null,confirmation:{targetId:target.id,quote:'Yes'}};
    assert.ok(runtime.validResult(result,b.packet));assert.equal(runtime.validResult({...result,action:{kind:'walk',targetId:target.id,quote:input}},b.packet),false);
    s=runtime.finish(b.state,b.packet.id,b.state.revision,result);assert.equal(s.game.mode,'idle');assert.equal(s.game.walk.confirmed.targetId,target.id);
    assert.equal(s.game.receipts.some(r=>r.kind==='walk_start'),false);assert.deepEqual(s.turns[0].result.reply,'Walking is not implemented.');
    s=directed(s,'walk there',{action:{kind:'walk',targetId:target.id,quote:'walk there'}});assert.equal(s.game.mode,'move');assert.ok(runtime.validState(s));
});

test('explicit natural destination requests walk without agreement, while marks alone stay idle',()=>{
    const start=gatheringState(),target='chip:palms_gift';
    for(const input of ['近くの森にいって','近くの森に行って','このへんの森に行って','バールの好きな場所に移動してみて','Go to a nearby forest','去附近的森林','Иди в ближайший лес','Ve al bosque cercano','Vá à floresta próxima','Geh zum nahen Wald']){
        const next=directed(start,input,{action:{kind:'walk',targetId:target,quote:input}});
        assert.equal(next.game.mode,'move',input);assert.equal(next.turns.at(-1).actionCheck.accepted,true);assert.equal(next.game.walk.confirmed,null);assert.ok(runtime.validState(JSON.parse(JSON.stringify(next))));
        assert.equal(next.game.receipts.filter(r=>r.kind==='walk_start').length,1);
    }
    let s=directed(start,'森に丸をつけて',{focus:{targetId:target,quote:'森に丸をつけて'}});assert.equal(s.game.mode,'idle');
    for(const input of ['うん、そこに歩いて行って','Yes, walk there','那就去那里','Да, иди туда','Sí, ve allí','Sim, vá ali','Ja, geh dorthin']){
        const mixed=directed(s,input,{action:{kind:'walk',targetId:target,quote:input}});assert.equal(mixed.game.mode,'move',input);assert.ok(runtime.validState(mixed));
    }
    s=directed(s,'そこに歩いて行って',{action:{kind:'walk',targetId:target,quote:'そこに歩いて行って'}});assert.equal(s.game.mode,'move');assert.ok(runtime.validState(s));
    for(let n=0;n<2000&&s.game.mode==='move';n++)runtime.game.tick(s.game,.1);
    assert.ok(s.game.receipts.some(r=>r.kind==='walk'&&r.target===target));assert.ok(runtime.validState(s));
});

test('direct walking rejects questions, denial, quoted or forged commands and unavailable destinations',()=>{
    const start=gatheringState(),target='chip:palms_gift';
    for(const input of ['はい','近くの森に行って？','近くの森に行ってとはどういう意味','「近くの森に行って」','近くの森に行かないで','近くの森にいかないで','近くの森に行ってほしくない','近くの森に行ってほしくありません','近くの森に行っている','近くの森に行けるかな','Can you go to the forest','Do not go to the forest','不要去森林','别去森林']){
        const b=runtime.begin(start,input,'ja'),r={...response(b.packet),terms:[],focus:null,confirmation:null,action:{kind:'walk',targetId:target,quote:input}};
        assert.equal(runtime.validResult(r,b.packet),false,input);
    }
    const b=runtime.begin(start,'近くの森に行って','ja'),r={...response(b.packet),terms:[],focus:null,confirmation:null,action:{kind:'walk',targetId:target,quote:'森'}};
    assert.equal(runtime.validResult(r,b.packet),false);assert.equal(runtime.validResult({...r,action:{...r.action,targetId:'chip:palms_unseen',quote:b.packet.input}},b.packet),false);
    const s=directed(start,'森に丸をつけて',{focus:{targetId:target,quote:'森に丸をつけて'}}),other='chip:mountain_gift';
    const wrong=directed(s,'そこに歩いて行って',{action:{kind:'walk',targetId:other,quote:'そこに歩いて行って'}});assert.equal(wrong.game.mode,'idle');assert.equal(wrong.turns.at(-1).actionCheck.accepted,false);
});
test('real-chip walking requires a separate confirmation and later imperative, then reaches actual nearby ground and saves',t=>{
    let initial=runtime.create({name:'Pico',self:'I',player:'you'},'en',[0,0,0,0,0,0,0],island),{state:s,target}=confirmed(initial);
    assert.equal(s.game.mode,'idle');assert.equal(s.game.receipts.some(r=>r.kind==='walk'),false);
    const b=runtime.begin(s,'Yes','en'),invalid={...response(b.packet),terms:[],focus:null,action:{kind:'walk',targetId:target,quote:'Yes'}};
    assert.equal(runtime.validResult(invalid,b.packet),false);
    s=directed(s,'walk there',{action:{kind:'walk',targetId:target,quote:'walk there'}});assert.equal(s.game.mode,'move');assert.ok(runtime.validState(s));
    const forged=structuredClone(s.game);forged.route=[{x:99,y:99}];assert.equal(runtime.game.valid(forged),false);
    const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),dir=fs.mkdtempSync(path.join(os.tmpdir(),'native-walk-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
    const store=require('../scripts/experimental/native_store').createStore(dir);assert.ok(store.save(s).ok);s=store.load().value;
    const packet=runtime.game.supply(s.game);assert.ok(runtime.validPacket({...runtime.begin(s,'Where?','en').packet}));assert.equal(packet.target,target);assert.ok(JSON.stringify(packet).length<=2000);assert.equal(packet.route,undefined);
    for(let i=0;i<1000&&s.game.mode==='move';i++)runtime.game.tick(s.game,.1);
    assert.equal(s.game.mode,'idle');assert.equal(s.game.receipts.filter(r=>r.kind==='walk'&&r.target===target).length,1);assert.equal(s.game.walk.encounter.phase,'pending');
    assert.ok(runtime.validState(s));assert.ok(store.save(s).ok);assert.deepEqual(store.load().value,s);
    assert.equal(s.game.fruit,initial.game.fruit);assert.equal(s.game.harvest,0);
    const replay=structuredClone(s);replay.game.walk.encounter.phase='conversation';replay.game.walk.met=true;const resumed=runtime.upgrade(replay);assert.equal(resumed.game.walk.encounter.phase,'done');assert.deepEqual(resumed.turns,replay.turns);
    replay.game.walk.encounter.phase='video';assert.equal(runtime.upgrade(replay).game.walk.encounter.phase,'pending');
});
test('unconfirmed requests fail, stop is immediate even if the model fails, questions/quotes/yes never walk',()=>{
    let s=runtime.create({name:'Pico',self:'I',player:'you'},'en',[0,0,0,0,0,0,0],island),target=runtime.game.supply(s.game).visible.find(v=>/^chip:(mountain_|palms_)/.test(v.id)).id;
    s=directed(s,'walk there',{action:{kind:'walk',targetId:target,quote:'walk there'}});assert.equal(s.game.mode,'idle');assert.equal(s.turns.at(-1).actionCheck.reason,'unconfirmed');assert.equal(s.game.walk.encounter,null);
    ({state:s,target}=confirmed(s));s=directed(s,'walk there',{action:{kind:'walk',targetId:target,quote:'walk there'}});
    // A random map may put the destination within one tick. Stop the pending
    // movement before ticking so this test always exercises the stop boundary.
    assert.equal(s.game.mode,'move');
    for(const input of ['Yes','Can you walk?','「歩いて」と言って','歩かないで'])assert.equal(runtime.game.walk.directive(input,'walk'),false);
    const before=s.game.receipts.filter(r=>r.kind==='walk').length,b=runtime.begin(s,'stop','en');assert.equal(b.state.game.mode,'idle');assert.equal(b.packet.world.currentAction,'idle');
    s=runtime.finish(b.state,b.packet.id,b.state.revision,null);for(let i=0;i<100;i++)runtime.game.tick(s.game,.1);
    assert.equal(s.game.receipts.filter(r=>r.kind==='walk').length,before);assert.equal(s.game.walk.encounter,null);assert.ok(runtime.validState(s));
    const broken=structuredClone(s.game);for(const [key,a]of Object.entries(broken.island.assets))if(['ground','road'].includes(a.type))delete broken.island.assets[key];assert.equal(runtime.game.walk.plan(broken,target),null);
});

test('new play uses real screen chips, explicit confirmation only, and no invented destinations',()=>{
    let s=runtime.create({name:'Pico',self:'I',player:'you'},'en',[0,0,0,0,0,0,0],island);
    assert.ok(runtime.validState(s));assert.equal(s.game.perception,2);
    assert.ok(s.game.receipts.every(r=>r.target.startsWith('chip:')));
    const b=runtime.begin(s,'That place?','en'),p=b.packet;
    assert.ok(runtime.validPacket(p));assert.ok(p.world.visible.length>0);assert.ok(p.world.visible.length<=6);
    assert.ok(JSON.stringify(p.world).length<=2000);assert.deepEqual(p.world.availableActions,[]);
    for(const v of p.world.visible){assert.ok(island.assets[v.id.slice(5)]);assert.ok(v.x>=0&&v.x<=1&&v.y>=0&&v.y<=1);}
    assert.equal(JSON.stringify(p.world).includes('berry:1'),false);assert.equal(JSON.stringify(p.world).includes('"path"'),false);
    const r={...response(p),terms:[],focus:{targetId:p.world.visible[0].id,quote:p.input}};
    assert.ok(runtime.validResult(r,p));s=runtime.finish(b.state,p.id,b.state.revision,r);
    assert.equal(s.game.focus.targetId,p.world.visible[0].id);assert.equal(s.game.mode,'idle');assert.ok(runtime.validState(s));
    const next=runtime.begin(s,'Yes','en');assert.equal(next.packet.world.focus,s.game.focus.targetId);
    assert.equal(next.state.game.focus,null);
    for(const action of ['walk','eat','rest']){assert.equal(runtime.validResult({...r,action},p),false);assert.equal(runtime.game.apply(s.game,action,'turn-2').accepted,false);}
    assert.equal(runtime.validResult({...r,focus:{targetId:'chip:missing',quote:p.input}},p),false);
    assert.equal(runtime.validResult({...r,focus:{targetId:r.focus.targetId,quote:'invented'}},p),false);
});

test('map upgrade preserves old originals and receipts, stopping synthetic movement without adding food',()=>{
    const s=make(),b=runtime.begin(s,'eat','en');let old=runtime.finish(b.state,b.packet.id,b.state.revision,response(b.packet,'eat'));
    const turns=structuredClone(old.turns),receipts=structuredClone(old.game.receipts),original=structuredClone(old);
    const current=runtime.upgrade(old);assert.deepEqual(old,original);assert.deepEqual(current.turns,turns);
    assert.deepEqual(current.game.receipts.slice(0,receipts.length),receipts);assert.equal(current.game.mode,'idle');
    assert.equal(current.game.destination,null);assert.deepEqual(current.game.route,[]);assert.equal(current.game.focus,null);
    assert.ok(runtime.validState(current));assert.ok(runtime.game.supply(current.game).results.every(r=>r.target.startsWith('chip:')));
    const at=structuredClone(current.game);runtime.game.tick(current.game,65);
    assert.equal(current.game.fruit,at.fruit);assert.equal(current.game.hunger,at.hunger);assert.equal(current.game.fatigue,at.fatigue);
});

test('empty CLI preparation is separate from adoption and never receives draft or source data',async()=>{
    const {createSession}=require('../scripts/experimental/native_store');let saved=null,preparations=0,packets=[];
    const session=createSession({store:{load:()=>({ok:true,value:saved}),save:s=>{saved=structuredClone(s);return {ok:true};}},
        islandFactory:()=>island,responder:{prepare(...args){assert.deepEqual(args,[]);preparations++;return {ok:true};},
            async reply(p){packets.push(p);return {ok:true,proposal:{...response(p),focus:null}};},cancel(){},dispose(){}}});
    assert.equal(session.warmup().ok,false);session.create({name:'P',self:'I',player:'U'},'en',[0,0,0,0,0,0,0]);
    assert.ok(session.warmup().ok);assert.equal(preparations,1);assert.equal(packets.length,0);
    assert.ok((await session.submit('Actual input','en')).ok);assert.equal(packets.length,1);assert.equal(packets[0].input,'Actual input');
    session.dispose();
});

test('completion-save failure logs the validated unsaved result and reason without duplicate generation',async()=>{
    const {createSession}=require('../scripts/experimental/native_store');let saved=null,calls=0;const events=[];
    const session=createSession({store:{load:()=>({ok:true,value:saved}),save:s=>{
        if(s.turns.at(-1)?.status==='complete')return {ok:false,reason:'io',code:'EIO'};
        saved=structuredClone(s);return {ok:true};}},islandFactory:()=>island,record:e=>events.push(e),
        responder:{async reply(p){calls++;return {ok:true,proposal:{...response(p),focus:null}};},cancel(){},dispose(){}}});
    session.create({name:'P',self:'I',player:'U'},'en',[0,0,0,0,0,0,0]);
    assert.equal((await session.submit('Original','en')).error,'save');
    assert.equal(saved.turns[0].status,'pending');assert.equal(saved.turns[0].input,'Original');
    const diagnostic=events.find(e=>e.kind==='save_error');assert.equal(diagnostic.stage,'completion');assert.equal(diagnostic.reason,'io');
    assert.equal(diagnostic.result.reply,'I will try.');assert.equal((await session.submit('Again','en')).error,'save');assert.equal(calls,1);session.dispose();
});

test('historical references survive bounded retrieval turnover and real save/reload; future citations fail',t=>{
    const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
    const directory=fs.mkdtempSync(path.join(os.tmpdir(),'native-history-'));
    t.after(()=>fs.rmSync(directory,{recursive:true,force:true}));
    const store=require('../scripts/experimental/native_store').createStore(directory);
    let s=make();
    for(let i=0;i<36;i++){
        const b=runtime.begin(s,'Original '+i,'en',i),r=response(b.packet);
        r.references=b.packet.memories.length?[b.packet.memories[0].sourceId]:[];
        s=runtime.finish(b.state,b.packet.id,b.state.revision,r);
        assert.ok(runtime.validState(s),'after turn '+(i+1));assert.ok(store.save(s).ok);
        assert.deepEqual(store.load().value,s);
    }
    assert.ok(runtime.packet(s,s.turns[1]).memories.some(m=>m.sourceId==='turn-1'));
    assert.equal(runtime.packet(s,s.turns[1]).memories.some(m=>m.sourceId==='turn-36'),false);
    const original=JSON.stringify(s.turns[1]);
    const pending=runtime.begin(s,'Newest unrelated question','en');
    assert.equal(JSON.stringify(pending.state.turns[1]),original);
    const forged=structuredClone(s);forged.turns[1].result.references=['turn-36'];
    assert.equal(runtime.validState(forged),false);
});
test('original seven questions select the same appearance; old individual is preserved on adoption',()=>{
    const b=base.begin(base.create({name:'Keep',self:'I',player:'you'},'en'),'Keep this exact original.','en');
    const old=base.finish(b.state,b.packet.id,b.state.revision,{reply:'Kept.',interpretation:{kind:'social',summary:'An original greeting.'},memories:[],references:[]});
    const original=structuredClone(old),s=runtime.adopt(old,[0,0,0,0,0,0,0],island);
    assert.equal(s.character.name,'Keep');assert.deepEqual(s.turns,old.turns);assert.deepEqual(old,original);assert.ok(runtime.validState(s));
    assert.equal(s.game.origin.appearance,require('../experimental_word_start_questions').resolve(s.game.origin.answers).appearance);
});
test('only bounded visible world and actual last three receipts are supplied, never the map',()=>{
    const s=make(),p=runtime.begin(s,'Where?','en').packet;
    assert.ok(runtime.validPacket(p));assert.ok(p.world.visible.length<=6);assert.ok(p.world.results.length<=3);
    assert.ok(JSON.stringify(p.world).length<=2000);assert.equal(p.world.island,undefined);assert.equal(p.world.assets,undefined);
    assert.ok(p.world.visible.every(p=>['berry:1','shade','path'].includes(p.id)));assert.equal(JSON.stringify(p.world).includes('master:'),false);
    p.world.results.push({}, {}, {});assert.equal(runtime.validPacket(p),false);
});
test('proposal is an intention until path, meal and actual finish have run; receipt survives save validation',()=>{
    let s=make();s.game.seen.push(...['berry:1','shade','path'].filter(id=>!s.game.seen.includes(id)));
    const next=runtime.begin(s,'eat','en');s=runtime.finish(next.state,next.packet.id,next.state.revision,response(next.packet,'eat'));
    assert.ok(s.turns[0].actionCheck.accepted);assert.equal(s.game.receipts.filter(r=>r.kind==='eat').length,0);
    for(let i=0;i<15000&&s.game.mode!=='idle';i++)runtime.game.tick(s.game,.1);
    const result=s.game.receipts.find(r=>r.kind==='eat');assert.ok(result);assert.equal(result.taste,'sweet');assert.equal(result.cause,'turn-1');
    assert.equal(s.game.harvest,1);assert.ok(s.game.fruit<=3);assert.ok(runtime.validState(s));
    const p=runtime.begin(s,'Taste?','en').packet;assert.ok(p.world.results.some(r=>r.kind==='eat'));assert.equal(s.turns[0].world.results.some(r=>r.kind==='eat'),false);
});
test('unavailable, busy, invented actions and forged words cannot execute or become learned facts',()=>{
    const s=make();s.game.seen=[];const p=runtime.begin(s,'rest','en');
    const finished=runtime.finish(p.state,p.packet.id,p.state.revision,response(p.packet,'rest'));
    assert.equal(finished.turns[0].actionCheck.accepted,false);assert.equal(finished.game.mode,'idle');
    assert.equal(finished.turns[0].result.memories.length,0);
    const r=response(p.packet);r.terms=[{word:'invented',quote:'rest'}];assert.equal(runtime.validResult(r,p.packet),false);
    r.terms=[{word:'a whole sentence.',quote:'rest'}];assert.equal(runtime.validResult(r,p.packet),false);
    r.terms=[];r.action='work';assert.equal(runtime.validResult(r,p.packet),false);
    r.action=null;assert.ok(runtime.validResult(r,p.packet));
});
test('rest result reflects actual recovery, and closed/offline time is not simulated',()=>{
    const s=make(),g=s.game;g.seen.push('shade');g.fatigue=.7;assert.ok(runtime.game.apply(g,'rest','turn-1').accepted);
    for(let i=0;i<15000&&g.mode!=='idle';i++)runtime.game.tick(g,.1);
    assert.ok(g.receipts.some(r=>r.kind==='rest'));const before=g.elapsed;runtime.game.tick(g,3600);assert.ok(g.elapsed-before<=.101);
    assert.equal(runtime.game.apply(g,'work','turn-2').accepted,false);
});
test('main session keeps world stopped while paused or generating, and adoption keeps old original turns',async()=>{
    const {createSession}=require('../scripts/experimental/native_store');let saved=null,time=0,resolve;
    const session=createSession({store:{load:()=>({ok:true,value:saved}),save:s=>{saved=structuredClone(s);return {ok:true};}},
        responder:{reply:()=>new Promise(r=>resolve=r),cancel(){},dispose(){}},clock:()=>time,islandFactory:()=>island});
    session.create({name:'Keep',self:'I',player:'you'},'en');assert.ok(session.prepare([0,0,0,0,0,0,0]).ok);
    time+=100000;assert.equal(session.pulse(true).game.elapsed,0);time+=100;assert.equal(session.pulse(false).game.elapsed,.1);
    const pending=session.submit('rest','en');time+=100;assert.equal(session.pulse(false).game.elapsed,.1);
    resolve({ok:false,error:'cancelled'});await pending;assert.equal(saved.turns[0].input,'rest');assert.equal(saved.turns[0].status,'failed');
    session.dispose();assert.ok(runtime.validState(saved));assert.equal(saved.character.name,'Keep');
});

test('civil calendar uses the selected time zone and language default hemisphere, with explicit overrides',()=>{
    const c=runtime.game.walk.calendar,at=Date.UTC(2026,10,30,23,30);
    const tokyo=c.snapshot(at,{zone:'Asia/Tokyo',hemisphere:'language'},'ja');assert.equal(tokyo.date,'2026-12-01');assert.equal(tokyo.time,'08:30');assert.equal(tokyo.season,'winter');
    const brazil=c.snapshot(at,{zone:'America/Sao_Paulo',hemisphere:'language'},'pt-BR');assert.equal(brazil.date,'2026-11-30');assert.equal(brazil.season,'spring');assert.ok(c.valid(brazil));
    assert.equal(c.snapshot(at,{zone:'Asia/Tokyo',hemisphere:'south'},'en').season,'summer');
    assert.equal(c.snapshot(at,{zone:'UTC',hemisphere:'language'},'en').season,'autumn');
    assert.equal(c.valid({...tokyo,date:'2026-02-30'}),false);assert.equal(c.valid({...tokyo,season:'summer'}),false);
    assert.equal(c.validSettings({zone:'missing/place',hemisphere:'north'}),false);assert.equal(c.validSettings({zone:'UTC',hemisphere:'north',location:'private'}),false);
});

test('roaming changes only to a reachable real place, keeps its deadline, and gates actual arrival',()=>{
    const s=gatheringState(),g=s.game,w=runtime.game.walk;assert.ok(w.roam(g,100));const first=g.walk.roaming.target,deadline=g.walk.roaming.nextAt;
    assert.equal(w.roam(g,deadline-1),false);assert.equal(w.roam(g,deadline+1,true),false);assert.equal(g.walk.roaming.nextAt,deadline);
    assert.ok(w.roam(g,deadline+200));assert.notEqual(g.walk.roaming.target,first);assert.ok(w.plan(g,g.walk.roaming.target));assert.ok(runtime.validState(s));
    const destination=first;g.mode='move';g.intent='walk';g.destination=destination;g.cause='turn-1';g.route=w.plan(g,destination);
    for(let i=0;i<2000&&g.mode==='move';i++)runtime.game.tick(g,.1);assert.equal(g.walk.encounter,null,'arrival at an absent adventurer is ordinary arrival');
    g.mode='move';g.intent='walk';g.destination=g.walk.roaming.target;g.cause='turn-1';g.route=w.plan(g,g.destination);
    for(let i=0;i<2000&&g.mode==='move';i++)runtime.game.tick(g,.1);assert.equal(g.walk.encounter.target,g.walk.roaming.target);
    g.mode='move';g.intent='walk';g.destination=first;g.cause='turn-1';g.route=w.plan(g,first);const route=structuredClone(g.route),oldPlace=g.walk.roaming.target;
    assert.ok(w.roam(g,g.walk.roaming.nextAt+1));assert.notEqual(g.walk.roaming.target,oldPlace);assert.equal(g.mode,'move');assert.deepEqual(g.route,route,'ordinary walking does not pin the NPC or change the companion route');
});

test('calendar snapshots remain historical across language and region changes; no hidden NPC position leaks',()=>{
    let s=gatheringState();runtime.game.walk.roam(s.game,100);const at=Date.UTC(2026,11,1,0,1);
    s.game.calendarSettings={zone:'UTC',hemisphere:'language'};const a=runtime.begin(s,'hello','pt-BR',at);assert.equal(a.packet.calendar.season,'summer');
    s=runtime.finish(a.state,a.packet.id,a.state.revision,{...response(a.packet),terms:[],focus:null,confirmation:null});
    s.game.calendarSettings={zone:'Asia/Tokyo',hemisphere:'north'};const b=runtime.begin(s,'hello again','en',at+1000);
    assert.equal(b.packet.calendar.season,'winter');assert.equal(runtime.packet(b.state,b.state.turns[0]).calendar.season,'summer');assert.ok(runtime.validState(b.state));
    assert.equal(Object.hasOwn(runtime.game.supply(s.game),'adventurer'),false,'even an on-screen stay is not observable before entry');
    const historical=structuredClone(s);historical.turns[0].world.adventurer=historical.game.walk.roaming.target;assert.ok(runtime.validState(historical),'original saved location metadata remains readable without rewriting history');
    s.game.walk.roaming.target=null;assert.equal(Object.hasOwn(runtime.game.supply(s.game),'adventurer'),false);
    const target=runtime.game.practice.targets(s.game).find(t=>t.reachable).id,id='event-'+(s.game.receipts.length+1);
    s.game.receipts.push({id,kind:'walk',target,label:'Forest',at:s.game.elapsed,cause:null,hunger:.35,fatigue:.15});
    const p=runtime.game.practice.create(s.game,{id,target});assert.ok(p);
    const packet=require('../scripts/experimental/native_practice').packet(s,p,'offer',at);assert.ok(packet.context.calendar);assert.ok(JSON.stringify(packet.context).length<=1200);
});

test('overdue conversations depart on close, never renew their stay, and reload generates nothing',async()=>{
    const {createSession}=require('../scripts/experimental/native_store');let saved=gatheringState(),now=1000,calls=0;
    // Seed a genuine arrived encounter and preserve its place on the first upgrade.
    const target=runtime.game.practice.targets(saved.game).find(t=>t.reachable).id;
    saved.game.receipts.push({id:'event-'+(saved.game.receipts.length+1),kind:'walk',target,label:'Forest',at:saved.game.elapsed,cause:null,hunger:.35,fatigue:.15});
    const id=saved.game.receipts.at(-1).id;saved.game.walk.encounter={id,target,phase:'pending'};
    const options={wallClock:()=>now,store:{load:()=>({ok:true,value:structuredClone(saved)}),save:s=>{assert.ok(runtime.validState(s));saved=structuredClone(s);return {ok:true};}},responder:{cancel(){},dispose(){}},
        practiceResponder:{cancel(){},dispose(){},async reply(){calls++;return {ok:true,proposal:{text:'Hello.',choice:null}};}}};
    const session=createSession(options);session.load();const deadline=saved.game.walk.roaming.nextAt;assert.ok(session.mentorIntro(id).ok);assert.ok((await session.practiceNext(id)).ok);
    now=deadline+5000;session.pulse(true);assert.equal(saved.game.walk.roaming.target,target);assert.equal(saved.game.walk.roaming.nextAt,deadline);
    session.mentorStop();assert.notEqual(saved.game.walk.roaming.target,target);assert.equal(runtime.game.practice.current(saved.game).phase,'stopped');assert.equal(calls,1);
    const departed=saved.game.walk.roaming.target;assert.equal(session.mentorIntro(id).ok,false);session.dispose();
    const reopened=createSession(options);reopened.load();assert.equal(saved.game.walk.roaming.target,departed);assert.equal(calls,1);reopened.dispose();
});

test('an accepted collection keeps its report place until the final conversation closes',()=>{
    const s=gatheringState(),g=s.game,w=runtime.game.walk,practice=runtime.game.practice;w.roam(g,0);
    const id='event-'+(g.receipts.length+1);g.receipts.push({id,kind:'walk',target:g.walk.roaming.target,label:'Forest',at:g.elapsed,cause:null,hunger:.35,fatigue:.15});
    const p=practice.create(g,{id,target:g.walk.roaming.target});assert.ok(p);p.attempts.offer='pending';practice.finish(g,'offer',{text:'Please help.',choice:null});p.attempts.decision='pending';practice.finish(g,'decision',{text:'I will.',choice:'accept'});
    const target=g.walk.roaming.target,deadline=g.walk.roaming.nextAt;assert.equal(w.roam(g,deadline+1),false);assert.equal(g.walk.roaming.target,target);
    for(let i=0;i<2400&&p.phase!=='done';i++){const slot=practice.due(p);if(slot){p.attempts[slot]='pending';practice.finish(g,slot,{text:'Actual '+slot,choice:null});}runtime.game.tick(g,.1);}
    assert.equal(p.phase,'done');assert.equal(w.roam(g,deadline+1,true),false);assert.ok(w.roam(g,deadline+1));assert.notEqual(g.walk.roaming.target,target);
});

test('calendar edits are always rejected while locale changes preserve historical calendar and deadlines',()=>{
    const {createSession}=require('../scripts/experimental/native_store');let saved=gatheringState(),fail=false;
    const session=createSession({wallClock:()=>1000,store:{load:()=>({ok:true,value:structuredClone(saved)}),save:s=>{if(fail)return {ok:false};saved=structuredClone(s);return {ok:true};}},responder:{cancel(){},dispose(){},reply(){throw Error('No generation');}}});
    session.load();const before=structuredClone(saved),deadline=saved.game.walk.roaming.nextAt;
    for(const value of [{zone:'UTC',hemisphere:'south'},{zone:'invalid',hemisphere:'north'},undefined])assert.deepEqual(session.calendarSettings(value,'de'),{ok:false,error:'input'});
    assert.deepEqual(saved,before);assert.ok(session.setLocale('de').ok);assert.equal(saved.locale,'de');assert.deepEqual(saved.game.calendarSettings,before.game.calendarSettings);assert.equal(saved.game.walk.roaming.nextAt,deadline);assert.ok(runtime.validState(saved));
    assert.equal(session.setLocale('invalid').ok,false);const localized=structuredClone(saved);fail=true;assert.equal(session.setLocale('ja').error,'save');assert.deepEqual(saved,localized);assert.equal(session.load().state.locale,'de');session.dispose();
});

test('current reunion timing uses actual previous encounter and is supplied only for the new greeting',()=>{
    const s=gatheringState(),g=s.game,practice=runtime.game.practice,w=runtime.game.walk;w.roam(g,1000);
    const target=g.walk.roaming.target,id='event-'+(g.receipts.length+1);g.receipts.push({id,kind:'walk',target,label:'Forest',at:g.elapsed,cause:null,hunger:.35,fatigue:.15});
    const p=practice.create(g,{id,target});assert.ok(p);g.walk.met=true;g.walk.encounter={id,target,phase:'video',at:121000,previous:{at:1000,target}};
    const packets=require('../scripts/experimental/native_practice');assert.deepEqual(packets.packet(s,p,'offer',121000).context.reunion,{minutes:2,place:'same'});
    g.walk.met=false;assert.equal(packets.packet(s,p,'offer',121000).context.reunion,undefined);g.walk.met=true;
    g.walk.encounter.previous.target=Object.keys(g.island.assets).map(k=>'chip:'+k).find(k=>/^chip:mountain_/.test(k)&&k!==target)||'chip:palms_gift';
    if(g.walk.encounter.previous.target===target)g.walk.encounter.previous.target='chip:mountain_gift';
    assert.equal(packets.packet(s,p,'offer',121000).context.reunion.place,'different');assert.equal(packets.packet(s,p,'decision',121000).context.reunion,undefined);
});

test('calendar shares the 2000-character world budget even after stop and target rejection; malformed packets fail safely',()=>{
    let s=runtime.create({name:'Beat',self:'I',player:'you'},'en',[0,0,0,0,0,0,0],island);runtime.game.walk.roam(s.game,1000);
    for(const input of ['hello','no','stop']){const b=runtime.begin(s,input,'en',Date.UTC(2026,11,1));assert.ok(runtime.validPacket(b.packet));assert.ok(JSON.stringify(b.packet.world).length+JSON.stringify(b.packet.calendar).length<=2000);
        assert.equal(runtime.validPacket({...b.packet,world:undefined}),false);assert.equal(runtime.validPacket({...b.packet,calendar:null}),false);
        s=runtime.finish(b.state,b.packet.id,b.state.revision,{...response(b.packet),terms:[],focus:null,confirmation:null});assert.ok(runtime.validState(s));}
});

test('failed departure save blocks progress without adopting a moved location or renewing the original deadline',()=>{
    const {createSession}=require('../scripts/experimental/native_store');let saved=gatheringState(),now=1000,fail=false;
    const options={wallClock:()=>now,store:{load:()=>({ok:true,value:structuredClone(saved)}),save:s=>{if(fail)return {ok:false};saved=structuredClone(s);return {ok:true};}},responder:{cancel(){},dispose(){},reply(){throw Error('No generation');}}};
    const session=createSession(options);session.load();const before=structuredClone(saved.game.walk.roaming);now=before.nextAt+1;fail=true;session.mentorStop();assert.equal(session.load().error,'save');assert.deepEqual(saved.game.walk.roaming,before);session.dispose();
    fail=false;const restarted=createSession(options);assert.ok(restarted.load().ok);assert.notEqual(saved.game.walk.roaming.target,before.target);restarted.dispose();
});

test('closing before the deadline cannot pin an unaccepted proposal across an overdue reload',async()=>{
    const {createSession}=require('../scripts/experimental/native_store');let saved=gatheringState(),now=1000,calls=0;
    const target=runtime.game.practice.targets(saved.game).find(t=>t.reachable).id,id='event-'+(saved.game.receipts.length+1);
    saved.game.receipts.push({id,kind:'walk',target,label:'Forest',at:saved.game.elapsed,cause:null,hunger:.35,fatigue:.15});saved.game.walk.encounter={id,target,phase:'pending'};
    const options={wallClock:()=>now,store:{load:()=>({ok:true,value:structuredClone(saved)}),save:s=>{assert.ok(runtime.validState(s));saved=structuredClone(s);return {ok:true};}},responder:{cancel(){},dispose(){}},practiceResponder:{cancel(){},dispose(){},async reply(){calls++;return {ok:true,proposal:{text:'Would you help?',choice:null}};}}};
    const session=createSession(options);session.load();assert.ok(session.mentorIntro(id).ok);assert.ok((await session.practiceNext(id)).ok);const deadline=saved.game.walk.roaming.nextAt;
    session.mentorStop();assert.equal(saved.game.walk.roaming.target,target);session.dispose();now=deadline+1000;
    const reopened=createSession(options);assert.ok(reopened.load().ok);assert.notEqual(saved.game.walk.roaming.target,target);assert.equal(runtime.game.practice.current(saved.game).phase,'stopped');assert.equal(calls,1);reopened.dispose();
});
