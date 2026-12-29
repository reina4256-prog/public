'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const sealed=require('../experimental_word_llm_native_sealed'),core=require('../experimental_word_llm_native_runtime');
const {createSession,createStore}=require('../scripts/experimental/native_store');
const chat=require('../scripts/experimental/native_sealed_chat');
const authored=sealed.authored;
const companion=require('../scripts/experimental/native_sealed_companion');
const presentation=require('../scripts/experimental/native_sealed_presentation');
const reference=require('../experimental_word_llm_native_reference');
test('reference books preserve every original definition, rule and ordered slot without rival secrets',()=>{
    for(const person of Object.keys(core.game.casino.PEOPLE)){
        const s=connectionPending(person),before=JSON.stringify(s),groups=reference.books(s.game),own=groups.find(g=>g.id==='match-1');
        assert.deepEqual(own.cards,s.game.casino.sealed[0].source.cards);assert.deepEqual(own.deck,s.game.casino.sealed[0].source.deck);assert.equal(own.finished,false);const done=structuredClone(s.game);done.casino.sealed[0].b.result='c';assert.equal(reference.books(done)[0].finished,true);
        assert.equal(reference.chunks(own.text,17).join(''),own.text);assert.equal(reference.chunks('😀a'.repeat(100),17).join(''),'😀a'.repeat(100));
        assert.ok(!JSON.stringify(groups).includes('"rival"'));assert.ok(!JSON.stringify(groups).includes('"order"'));
        assert.equal(reference.counts(own).reduce((n,row)=>n+row.count,0),own.deck.length);
        const duplicate=copy(own);duplicate.cards[1][2]=duplicate.cards[0][2];const rows=reference.counts(duplicate),row=rows.find(r=>r.name===duplicate.cards[0][2]);assert.equal(row.definitions.length,2);assert.notDeepEqual(row.definitions[0].card,row.definitions[1].card);
        assert.equal(JSON.stringify(s),before);
    }
});
test('context help respects actual presence, readiness, active choices and original state for every person',()=>{
    for(const person of Object.keys(core.game.casino.PEOPLE)){
        const state=connectionState(person),g=state.game;if(g.walk.encounter)g.walk.encounter.phase='done';const before=JSON.stringify(g);
        const room=reference.help(g,{resultPending:false});assert.equal(room.place,'カジノ');assert.equal(room.waiting,false);
        const starts=room.rows.filter(r=>r.example==='{{0}}さんと新しく対戦をはじめて');assert.ok(starts.some(r=>r.person===core.game.casino.PEOPLE[person].name));
        assert.deepEqual(starts.map(r=>r.person).sort(),['dealer',...core.game.casino.visitors(g)].filter(id=>authored.readiness(g.casino,id)?.ready).map(id=>core.game.casino.PEOPLE[id].name).sort());
        const pending=connectionPending(person).game;assert.equal(reference.help(pending).waiting,true);assert.equal(reference.help(pending).rows.filter(r=>r.person).length,0);assert.equal(reference.occupied(pending),true);
        const absent=copy(g);absent.casino.inside=false;assert.ok(!reference.help(absent).rows.some(r=>r.example==='{{0}}さんと新しく対戦をはじめて'));
        const unsupported=copy(g);unsupported.casino.commands.find(e=>e.request.kind==='rules').request.text='unknown';assert.ok(!reference.help(unsupported).rows.some(r=>r.example==='{{0}}さんと新しく対戦をはじめて'));
        assert.equal(JSON.stringify(g),before);
    }
});
test('read commands use seven localized aliases and cannot consume creation, quoted, negative or mixed requests',()=>{
    for(const locale of core.locales){const catalog=require('../locales/'+locale+'.json'),t=s=>catalog[s]||s;for(const [text,kind]of [['今あなたに頼める指示を教えて','help'],['今のルールを見せて','rules'],['デッキを見せて','deck'],['カード一覧を見せて','cards']])assert.equal(reference.intent(t(text),t),kind,locale);for(const [text,kind]of [['デッキを組んで','deck'],['新しいルールを作って','rules'],['思い出からカードを作って','cards'],['カジノを出て','exit']])assert.equal(core.game.casino.directive(t(text),kind),true,locale+':'+text);}
    for(const locale of core.locales){const t=s=>require('../locales/'+locale+'.json')[s]||s;for(const s of ['木材を集めて','石を集めて','花を集めて','水をくんで'])assert.ok(core.game.practice.gatheringDirective(t(s)),locale+':'+s);for(const [s,k]of [['家を出て','exit'],['家に入って','enter']])assert.ok(core.game.practice.home.directive(t(s),k),locale+':'+s);}
    assert.equal(reference.intent('今のルールを表示して'),'rules');assert.equal(reference.intent('自分のデッキを確認したい'),'deck');
    for(const text of ['新しいルールを作って','ルールを見せないで','「デッキを見せて」と言って','デッキを見せて、それから対戦して'])assert.equal(reference.intent(text),null);
});
test('idle offer needs ninety uninterrupted eligible seconds and never repeats within a policy lifetime',()=>{
    const p=reference.idlePolicy();for(let i=0;i<89;i++)assert.equal(p.tick(1,true),false);p.tick(1,false);for(let i=0;i<89;i++)assert.equal(p.tick(1,true),false);p.touch();for(let i=0;i<89;i++)assert.equal(p.tick(1,true),false);assert.equal(p.tick(1,true),true);for(let i=0;i<200;i++)assert.equal(p.tick(1,true),false);p.touch();assert.equal(p.tick(10000,true),false);
});
test('reference input diagnostic keeps original locale/text without save, model, turn or memory changes',()=>{
    const state=connectionState(),events=[];let writes=0,models=0;const s=createSession({store:{load:()=>({ok:true,value:structuredClone(state)}),save:()=>{writes++;return {ok:true};}},record:e=>events.push(e),responder:{cancel(){},dispose(){},async reply(){models++;throw Error('No model');}}});
    const before=JSON.stringify(s.load().state),initialWrites=writes;
    for(const locale of core.locales){const text=require('../locales/'+locale+'.json')['デッキを見せて']+'!';assert.equal(s.referenceView({text,locale,view:'deck'}).ok,true);assert.equal(events.at(-1).text,text);assert.equal(events.at(-1).locale,locale);assert.equal(events.at(-1).reader,'local-ui');assert.equal(events.at(-1).model,false);assert.equal(events.at(-1).kind,'reference_input');}
    assert.equal(s.referenceView({text:'x',locale:'ja',view:'start'}).ok,false);assert.equal(s.referenceView({text:'x',locale:'ja',view:'cards',secret:'no'}).ok,false);assert.equal(writes,initialWrites);assert.equal(models,0);assert.equal(JSON.stringify(s.load().state),before);s.dispose();
});
const stage=(m,from=0,locale='ja')=>presentation.build(m,from,{turnId:'test-turn',locale,character:{name:'Companion'},opponentName:core.game.casino.PEOPLE[m.source?.rival?.person||'dealer'].name});

// Original 143..150 source spelling and all twenty original slots (synthetic art).
function connectionSource(){const rows=[['風船の偵察兵','★1',1000,1200,'flip-draw'],['森の守り手','★1',800,1600,'weaken'],['空駆ける使者','★1',1300,700,'direct'],['気球の重装兵','★2',1800,1500,'burst400'],['静寂の番人','★2',1200,2200,'turn-def'],['蒼穹の覇者','★4',2800,2000,'boost500'],['突風の罠','罠',0,0,'gale'],['反撃の罠','罠',0,0,'revenge']];
    const cards=rows.map(([name,cost,atk,def,e],i)=>['card-'+(143+i),'memory-'+(i%3+1),name,cost,(i<6?'[unit] '+cost+' 攻'+atk+'/守'+def+'。'+(i>=3?'リリース合計'+cost+'以上で召喚。':''):'[support] ')+authored.CONNECT_TEXT[e]]);
    return {through:3,rule:['turn-721',authored.RULES+authored.STAR_RULE],cards,art:[1,2,3].map(i=>['memory-'+i,'balloon']),deck:[143,143,143,144,144,144,145,145,145,146,146,146,147,147,148,148,149,149,150,150].map(i=>'card-'+i)};
}
function connectionMatch(person='dealer'){return authored.create(1,n=>n-1,{...connectionSource(),rival:{person,...starDesign(person),plan:{seed:1,revision:1,basis:[],cursor:null}}});}
function graveEffectMatch(person='dealer'){
    const design=starDesign(person),contract=authored.designContract(person,true);
    for(const effect of ['flip-heal','entry-draw','death-damage','barrier','pit']){
        const trap=['barrier','pit'].includes(effect),id='r'+(design.cards.length+1);
        design.cards.push([id,contract.species[0],effect,trap?'0':'★1',(trap?'[support]':'[unit]攻撃力1000／防御力1000。')+contract.effects[effect]]);
    }
    design.ids=Array.from({length:20},(_,i)=>design.cards[i%design.cards.length][0]);
    return authored.create(1,n=>n-1,{...connectionSource(),rival:{person,...design,plan:{seed:1,revision:1,basis:[],cursor:null}}});
}

test('every public opponent effect resolves through the actual UI translator in seven locales, including Japanese source labels',()=>{
    const vm=require('node:vm'),labels=fs.readFileSync(path.resolve(__dirname,'../experimental_word_llm_native_sealed_labels.js'),'utf8'),ui=fs.readFileSync(path.resolve(__dirname,'../experimental_word_llm_native_sealed_ui.js'),'utf8');
    for(const person of ['dealer','adventurer','building']){
        const m=graveEffectMatch(person);assert.ok(sealed.valid(m));const before=JSON.stringify(m);
        const effects=new Set([...Object.keys(authored.designContract(person,true).effects),...sealed.create(1,n=>n-1).cards.n.map(d=>d[7]),...m.cards.n.map(d=>d[7])]);
        for(const locale of core.locales){
            const catalog=require('../locales/'+locale+'.json'),context={window:{GameI18n:{language:locale,translate:s=>catalog[s]||s},GAME_I18N_CATALOGS:locale==='ja'?{}:{[locale]:catalog}}};
            vm.runInNewContext(labels,context);vm.runInNewContext(ui,context);
            for(const effect of effects){const key='sealed.effect.'+effect,text=context.window.NativeSealedUI.text(key);assert.ok(catalog[key],person+':'+locale+':'+key);assert.equal(text,catalog[key]);assert.ok(!text.includes('sealed.effect.'));if(locale==='ja')assert.match(text,/[ぁ-んァ-ヶ一-龠]/u);}
        }
        assert.equal(JSON.stringify(m),before);
    }
});
function connectionState(person='dealer'){let s=starState(person);const file=path.resolve(__dirname,'experimental_word_llm_native_game.test.js'),req=require('node:module').createRequire(file),mod={exports:{}};new Function('require','module',fs.readFileSync(file,'utf8')+'\nmodule.exports={casinoOrder};')(n=>n==='node:test'?{test(){}}:req(n),mod);
    const memory=s.game.casino.album[0].id,cards=connectionSource().cards.map((d,i)=>['card-'+(i+7),memory,...d.slice(2)]);
    s=mod.exports.casinoOrder(s,'Create cards','cards',{cards});s=mod.exports.casinoOrder(s,'Build a deck','deck',{ids:connectionSource().deck.map(id=>'card-'+(Number(id.slice(5))-136))});assert.ok(core.validState(s));return s;
}
function connectionPending(person='dealer'){const state=connectionState(person),prep=authored.readiness(state.game.casino,person);let m=authored.create(1,n=>n-1,authored.designedSource(prep,starDesign(person)));
    for(const a of [{kind:'summon',id:'c3',mode:'a',release:[]},{kind:'end'},{kind:'summon',id:'n0',mode:'a',release:[]},{kind:'attack',id:'n0',target:'c3'}])m=sealed.apply(m,a);
    assert.equal(m.b.wait.mode,'weaken');state.game.casino.sealed=[m];assert.ok(core.validState(state));return state;
}
// Deliberately isolated board fixtures for individual transition contracts.
// Full initial-to-final replay and real temp-disk restart are tested separately.
function connectionBoard(c=[],n=[],ct=[],nt=[]){const m=connectionMatch();m.b.turn=3;m.b.side='c';m.b.wait=null;for(const [s,fields,traps]of [['c',c,ct],['n',n,nt]]){const p=m.b[s];p.a=[];p.g=[];p.f=fields.map(([id,mode='a'])=>[id,mode,0,0,0,0,0]);p.t=traps.map(id=>[id,1]);p.d=m.order[s].map(i=>s+i).filter(id=>!fields.some(f=>f[0]===id)&&!traps.includes(id));}return m;}

test('connection keeps original eight definitions and all slots, all independent people, public projection and every action restart',()=>{
    const source=connectionSource(),snapshot=JSON.stringify(source);
    for(const person of Object.keys(core.game.casino.PEOPLE)){let m=connectionMatch(person);assert.ok(sealed.valid(m));assert.deepEqual(m.source.cards,source.cards);assert.deepEqual(m.source.deck,source.deck);assert.equal(m.cards.c.length,8);assert.equal(m.source.rival.person,person);assert.equal(m.decks.n.length,20);
        let steps=0;while(!m.b.result&&steps++<500){const moves=sealed.legal(m),a=sealed.actor(m)==='n'?sealed.ai(m):companion.decide(sealed.view(m,'c'),moves,sealed.trapDecision);assert.ok(a);m=sealed.apply(m,a,sealed.needsCoin(m,a)?0:null);assert.ok(sealed.valid(m),person+' '+steps);m=JSON.parse(JSON.stringify(m));assert.deepEqual(sealed.at(m,m.log.length).b,m.b);const p=chat.packet({id:'turn-999',input:'continue',locale:'en',character:{name:'C'}},m);assert.ok(chat.validPacket(p));assert.ok(!JSON.stringify(p).includes('"order"'));}assert.ok(m.b.result,person);}
    assert.equal(JSON.stringify(source),snapshot);
});

test('connection flip draw, empty deck loss, direct bonus, gale keeps target hidden',()=>{
    let m=connectionBoard([['c0','h']],[['n0']]);m=sealed.apply(m,{kind:'mode',id:'c0',mode:'a'});assert.equal(m.b.c.a.length,1);assert.equal(m.b.wait,null);
    m=connectionBoard([['c0','h']],[['n0']]);m.b.c.d=[];m=sealed.apply(m,{kind:'mode',id:'c0',mode:'a'});assert.equal(m.b.result,'n');
    m=connectionBoard([['c6']],[]);m=sealed.apply(m,{kind:'attack',id:'c6',target:'n'});assert.equal(m.b.n.h,6400);
    m=connectionBoard([['c3','h']],[['n0']],['c16']);m.b.side='n';m=sealed.apply(m,{kind:'attack',id:'n0',target:'c3'});assert.equal(m.b.wait.ids[0],'c16');m=sealed.apply(m,{kind:'choose',id:'c16',use:true});assert.equal(m.b.c.f[0][1],'h');assert.equal(m.b.n.f[0][1],'d');assert.equal(m.b.n.f[0][4],3);assert.equal(m.b.c.h,8000);
});

test('connection compulsory stance selection resumes declared battle, and boost keeps own attack',()=>{
    for(const locale of core.locales){const catalog=require('../locales/'+locale+'.json');assert.ok(catalog['sealed.event.stance']);assert.ok(catalog['sealed.say.stance']);}
    let m=connectionBoard([['c12','h']],[['n0']]);m.b.side='n';m=sealed.apply(m,{kind:'attack',id:'n0',target:'c12'});assert.equal(sealed.actor(m),'c');assert.equal(m.b.wait.mode,'turn-def');assert.throws(()=>sealed.apply(m,{kind:'select',id:'c12',ids:[]}));m=sealed.apply(m,{kind:'select',id:'c12',ids:['n0']});assert.equal(m.b.n.f[0][1],'d');assert.equal(m.b.n.h,7000);assert.equal(m.b.wait,null);
    m=connectionBoard([['c14'],['c6']],[['n0']]);m=sealed.apply(m,{kind:'ability',id:'c14'});assert.equal(m.b.wait.mode,'boost500');m=sealed.apply(m,{kind:'select',id:'c14',ids:['c6']});assert.equal(m.b.c.f.find(f=>f[0]==='c6')[6],500);assert.ok(sealed.legal(m).some(a=>a.kind==='attack'&&a.id==='c14'));assert.ok(!sealed.legal(m).some(a=>a.kind==='ability'&&a.id==='c14'));m=sealed.apply(m,{kind:'end'});assert.equal(m.b.c.f.find(f=>f[0]==='c6')[6],0);
});

test('connection weakening has exact next-enemy-turn expiry, stacks, and destruction resumes into revenge choices',()=>{
    let m=connectionBoard([['c3']],[['n0'],['n3']],['c18','c19']);m.b.side='n';m=sealed.apply(m,{kind:'attack',id:'n0',target:'c3'});assert.equal(m.b.wait.mode,'weaken');assert.equal(sealed.actor(m),'c');m=sealed.apply(m,{kind:'select',id:'c3',ids:['n0']});assert.equal(m.b.wait.kind,'trap');assert.equal(sealed.actor(m),'c');assert.equal(m.b.wait.action.revenge,'c');assert.deepEqual(sealed.view(m,'c').debuffs,[['n0',5]]);assert.equal(sealed.view(m,'c').n.field.find(f=>f.id==='n0').bonus,-500);
    const all=m.b.wait.ids.slice();assert.equal(all.length,2);const declined=sealed.apply(m,{kind:'pass',ids:all});assert.equal(declined.b.wait,null);assert.equal(declined.b.c.t.length,2);
    m=sealed.apply(m,{kind:'choose',id:all[1],use:true});assert.equal(m.b.c.t.length,1);assert.equal(m.b.wait.mode,'revenge');assert.ok(m.b.wait.ids.every(id=>id.startsWith('c')));m=sealed.apply(m,{kind:'select',id:all[1],ids:['n3']});assert.equal(m.b.wait,null);assert.ok(m.b.n.g.includes('n3'));
    m=sealed.apply(m,{kind:'end'});assert.ok(m.b.x.d);m=sealed.apply(m,{kind:'end'});assert.ok(m.b.x.d);m=sealed.apply(m,{kind:'end'});assert.equal(m.b.x.d,undefined);
});

test('connection battle burst follows destruction effects, release triggers neither, original costs never guessed',()=>{
    let m=connectionBoard([['c9']],[['n0']]);m=sealed.apply(m,{kind:'attack',id:'c9',target:'n0'});assert.equal(m.b.n.h,7000);assert.ok(m.b.n.g.includes('n0'));
    const source=connectionSource(),before=JSON.stringify(source);assert.ok(authored.checkCards(source.rule[1],source.cards,source.art).ready);
    const wrong=copy(source.cards);wrong[3][3]='★3';assert.deepEqual(authored.checkCards(source.rule[1],wrong,source.art).ids,['card-146']);wrong[3][3]='★2';wrong[3][4]+='さらに1枚引く。';assert.equal(authored.checkCards(source.rule[1],wrong,source.art).ready,false);assert.equal(JSON.stringify(source),before);
    m=connectionBoard([['c3','h'],['c0','h']],[]);m.b.c.a=['c9'];m=sealed.apply(m,{kind:'summon',id:'c9',mode:'a',release:['c3','c0']});assert.equal(m.b.wait,null);assert.equal(m.b.c.a.length,0);assert.equal(m.b.c.g.length,2);assert.equal(m.b.n.h,8000);
});

test('connection live creation/deck contract rejects unsupported proposal before save without rejecting historical data',()=>{
    for(const person of Object.keys(core.game.casino.PEOPLE)){const s=connectionState(person),p=authored.readiness(s.game.casino,person);assert.ok(p.ready,JSON.stringify(p));assert.ok(authored.designedSource(p,starDesign(person)));assert.ok(core.validState(s));}
    const s=starState(),p=core.begin(s,'Create cards','en',Date.now()).packet,memory=p.casino.album[0][0],request={kind:'cards',quote:'Create cards',cards:[['card-'+p.casino.nextCard,memory,'Proposal','★1','[unit]攻撃力1000／防御力1000。Unsupported extra turn.']]};assert.equal(core.game.casino.validRequest(request,p.casino,p.input),true);assert.equal(core.game.casino.executionCheck(request,p.casino).ready,false);assert.match(core.prompt(p),/HOST EXECUTION CONTRACT OVERRIDE/);assert.match(core.prompt(p),/★1/);
});

test('connection creation prompt leaves ongoing historical referee turns and ordinary conversation unchanged',()=>{
    const p=core.begin(starState(),'Create cards','en',Date.now()).packet,c=core.game.casino;
    assert.match(c.executionPrompt(p.casino,p.input),/HOST EXECUTION CONTRACT OVERRIDE/);
    assert.equal(c.executionPrompt({...p.casino,active:true},p.input),'');assert.equal(c.executionPrompt(p.casino,'Continue the old match'),'');assert.equal(c.executionPrompt(p.casino,'Hello'),'');
    assert.ok(!core.prompt({...p,casino:{...p.casino,active:true}}).includes('HOST EXECUTION CONTRACT OVERRIDE'));
});

test('connection model failures show safe seven-language character text, never rejected output or extra calls',async()=>{
    for(const locale of core.locales)for(const error of ['output','login','quota','failed']){const initial=starState();let calls=0;const session=createSession({store:{load:()=>({ok:true,value:copy(initial)}),save:()=>({ok:true})},speechStyle:()=> '関西弁',responder:{cancel(){},dispose(){},async reply(){calls++;return error==='output'?{ok:true,proposal:{reply:'SECRET REJECTED TEXT'}}:{ok:false,error};}}});session.enter();const r=await session.submit('Create cards',locale);assert.equal(r.ok,false);assert.equal(calls,1);assert.equal(r.explanation.source,'host-fallback');assert.ok(r.explanation.text.length>20);assert.ok(!JSON.stringify(r.explanation).includes('SECRET'));assert.equal(r.state.game.casino.commands.length,initial.game.casino.commands.length);assert.equal(r.state.turns.at(-1).result,null);session.dispose();}
});

test('connection actual disk restart preserves target wait and debuff expiry, fails atomically and never regenerates',async()=>{
    for(const person of Object.keys(core.game.casino.PEOPLE)){const initial=connectionPending(person),dir=fs.mkdtempSync(path.join(os.tmpdir(),'connection-target-')),disk=createStore(dir);assert.ok(disk.save(initial).ok);let fail=false,calls=0;
        const options={store:{load:()=>disk.load(),save:s=>fail?{ok:false,error:'save'}:disk.save(s)},responder:{cancel(){},dispose(){},async reply(){calls++;return intent({kind:'select',id:'c3',ids:['n0']});}}};
        let session=createSession(options);session.enter();const result=await session.submit('n0を選んで','ja',expected(session.load().state));assert.ok(result.ok);assert.deepEqual(result.state.game.casino.sealed[0].b.x.d,[['n0',4]]);const weak=result.presentation.frames.find(f=>f.kind==='boost'&&f.amount<0);assert.equal(weak.speech.side,'c');assert.match(weak.speech.text,/500下げる/);assert.match(weak.speech.text,/4/);assert.ok(core.validState(result.state));session.dispose();
        session=createSession(options);session.enter();assert.deepEqual(session.load().state.game.casino.sealed[0].b,result.state.game.casino.sealed[0].b);assert.equal(calls,1);assert.ok(fs.existsSync(disk.file+'.backup'));
        const before=fs.readFileSync(disk.file);fail=true;const denied=await session.submit('Create cards','ja',expected(session.load().state));assert.equal(denied.error,'save');assert.match(denied.explanation.text,/保存/);assert.deepEqual(fs.readFileSync(disk.file),before);assert.equal(calls,1);session.dispose();
    }
});

test('connection independent predesign uses the same full contract and weakening stacks to zero across targets and saves',()=>{
    const src=connectionSource(),v={rule:src.rule[0],rules:src.rule[1],cards:src.cards,deck:src.deck,album:[]};
    const untagged=copy(v);for(const d of untagged.cards)d[4]=d[4].replace(/^\[unit\] /u,'');assert.equal(core.game.casino.executionCheck({kind:'deck',ids:untagged.deck},untagged).ready,true);
    for(const person of Object.keys(core.game.casino.PEOPLE)){const design=starDesign(person);assert.equal(core.game.casino.executionCheck({kind:'rival',opponent:person,...design},v).ready,true);design.cards[0][4]+='Unimplemented.';assert.equal(core.game.casino.executionCheck({kind:'rival',opponent:person,...design},v).ready,false);}
    let m=connectionBoard([['c3'],['c4'],['c5']],[['n0'],['n2'],['n3']]);m.b.side='n';
    for(const [attacker,target]of [['n0','c3'],['n2','c4'],['n3','c5']]){m=sealed.apply(m,{kind:'attack',id:attacker,target});assert.equal(m.b.wait.mode,'weaken');m=JSON.parse(JSON.stringify(m));m=sealed.apply(m,{kind:'select',id:target,ids:['n0']});}
    assert.equal(m.b.x.d.length,3);assert.equal(sealed.view(m,'n').n.field.find(f=>f.id==='n0').bonus,-1500);m=sealed.apply(m,{kind:'end'});m=sealed.apply(m,{kind:'end'});const hp=m.b.c.h;m=sealed.apply(m,{kind:'attack',id:'n0',target:'c'});assert.equal(m.b.c.h,hp);m=sealed.apply(m,{kind:'end'});assert.equal(m.b.x.d,undefined);
});

test('connection simultaneous destruction waits before burst, stops on lethal, and a failed attack trap consumes the battle trap allowance',()=>{
    let m=connectionBoard([['c9'],['c6']],[['n0'],['n1']],['c18']);const d=sealed.definition(m,'n0');d[5]=1800;d[7]='weaken';m.b.n.h=400;m=sealed.apply(m,{kind:'attack',id:'c9',target:'n0'});assert.equal(m.b.wait.mode,'weaken');assert.equal(sealed.actor(m),'n');assert.ok(m.b.c.g.includes('c9')&&m.b.n.g.includes('n0'));assert.equal(m.b.n.h,400);m=sealed.apply(m,{kind:'select',id:'n0',ids:['c6']});assert.equal(m.b.result,'c');assert.equal(m.b.wait,null);assert.equal(m.b.c.t.length,1);
    const src=connectionSource();src.rule[1]=authored.RULES;src.cards=src.cards.map(d=>[...d.slice(0,3),'0',d[4].replace(/★[1-6] /u,'').replace(/リリース合計★[2-6]以上で召喚。/u,'')]);m=authored.create(1,n=>n-1,src);
    const nid=e=>'n'+m.decks.n.findIndex(id=>m.cards.n.find(d=>d[0]===id)[7]===e),trap=nid('mirror'),defender=nid('dragon');assert.ok(!trap.includes('-')&&!defender.includes('-'));m.b=connectionBoard([['c6']],[],['c18']).b;m.b.n.f=[[defender,'a',0,0,0,0,0]];m.b.n.t=[[trap,1]];
    m=sealed.apply(m,{kind:'attack',id:'c6',target:defender});assert.equal(m.b.wait.kind,'trap');m=sealed.apply(m,{kind:'choose',id:trap,use:true},0);assert.ok(m.b.c.g.includes('c6'));assert.equal(m.b.wait,null);assert.equal(m.b.c.t.length,1);
});

test('connection battle-trigger damage retains an effect victory reason through a full legal saved replay',()=>{
    const src={through:1,rule:['turn-1',authored.RULES+authored.STAR_RULE],cards:[['card-1','memory-1','Burst','★1','[unit]攻撃力1600／防御力1000。'+authored.CONNECT_TEXT.burst400]],deck:Array(20).fill('card-1'),art:[['memory-1','balloon']],rival:{person:'dealer',...starDesign(),plan:{seed:1,revision:1,basis:[],cursor:null}}};src.rival.ids=Array(15).fill('r1').concat('r2','r3','r4','r5','r6');let m=authored.create(1,n=>n-1,src);m=sealed.apply(m,{kind:'summon',id:'c0',mode:'a',release:[]});m=sealed.apply(m,{kind:'end'});
    for(let i=0;i<10;i++){const id=m.b.n.a.find(id=>sealed.definition(m,id)[0]==='r1');assert.ok(id);m=sealed.apply(m,{kind:'summon',id,mode:'a',release:[]});m=sealed.apply(m,{kind:'end'});m=sealed.apply(m,{kind:'attack',id:'c0',target:id});assert.ok(sealed.valid(m));if(!m.b.result)m=sealed.apply(m,{kind:'end'});}
    assert.equal(m.b.result,'c');assert.equal(m.b.n.h,0);assert.equal(sealed.outcome(m).reason,'effect');assert.deepEqual(sealed.at(JSON.parse(JSON.stringify(m)),m.log.length).b,m.b);
});

test('connection both owners countertraps retain global set order, private decisions and one activation per battle on saved JSON replay',()=>{
    const rival=starDesign();rival.cards[0][4]=rival.cards[0][4].replace('攻撃力1200','攻撃力1000');rival.cards[4][4]='[support]'+authored.CONNECT_TEXT.revenge;rival.ids=['r1','r1','r5','r5','r2','r5',...Array(3).fill(['r1','r2','r3','r4']).flat(),'r6','r5'];
    const src={through:1,rule:['turn-1',authored.RULES+authored.STAR_RULE],cards:[['card-1','memory-1','Unit','★1','[unit]攻撃力1000／防御力1000。'],['card-2','memory-1','Counter','0','[support]'+authored.CONNECT_TEXT.revenge]],deck:[1,1,2,2,1,2,...Array(14).fill(1)].map(i=>'card-'+i),art:[['memory-1','balloon']],rival:{person:'dealer',...rival,plan:{seed:1,revision:1,basis:[],cursor:null}}};let m=authored.create(1,n=>n-1,src);
    for(const a of [{kind:'summon',id:'c0',mode:'a',release:[]},{kind:'set',id:'c2'},{kind:'end'},{kind:'summon',id:'n0',mode:'a',release:[]},{kind:'set',id:'n2'},{kind:'end'},{kind:'summon',id:'c1',mode:'a',release:[]},{kind:'set',id:'c3'},{kind:'end'},{kind:'summon',id:'n1',mode:'a',release:[]},{kind:'set',id:'n3'},{kind:'end'},{kind:'attack',id:'c0',target:'n0'}]){m=sealed.apply(m,a);assert.ok(sealed.valid(m));}
    assert.deepEqual(sealed.view(m,'c').wait.choices,['c2']);assert.ok(!sealed.legal(m).some(a=>a.id==='c3'));assert.equal(sealed.view(m,'n').wait.candidate,null);m=sealed.apply(m,{kind:'choose',id:'c2',use:false});m=JSON.parse(JSON.stringify(m));assert.ok(sealed.valid(m));assert.equal(sealed.actor(m),'n');assert.deepEqual(sealed.view(m,'n').wait.choices,['n2']);m=sealed.apply(m,{kind:'choose',id:'n2',use:true});m=sealed.apply(m,{kind:'select',id:'n2',ids:['c1']});assert.ok(sealed.valid(m));assert.equal(m.b.wait,null);assert.deepEqual(m.b.c.t.map(t=>t[0]),['c2','c3']);assert.deepEqual(m.b.n.t.map(t=>t[0]),['n3']);assert.deepEqual(sealed.at(m,m.log.length).b,m.b);
});

function starState(person='dealer'){
    const file=path.resolve(__dirname,'experimental_word_llm_native_game.test.js'),req=require('node:module').createRequire(file),mod={exports:{}};
    new Function('require','module',fs.readFileSync(file,'utf8')+'\nmodule.exports={casinoOrder};')(name=>name==='node:test'?{test(){}}:req(name),mod);
    let s=inside();if(s.game.walk.encounter)s.game.walk.encounter.phase='done';if(person!=='dealer'){const resident=person==='building'?s.game.walk.builder:s.game.walk.roaming;resident.target=core.game.casino.ID;resident.nextAt=Date.now()+1800000;}
    const order=mod.exports.casinoOrder,ja=require('../locales/ja.json'),memory=s.game.casino.album[0].id;
    s=order(s,'Create rules','rules',{text:authored.RULES+authored.STAR_RULE});
    const cards=[['Guard',500,2200,'★1','authoredFlip'],['Scout',1200,1000,'★1','authoredEntry'],['Burst',1500,1500,'★1','authoredDeath'],['Boss',2400,1800,'★3',null],['Crown',3300,2500,'★6',null],['Pit',0,0,'0','authoredPit']].map(([name,atk,def,cost,key],i)=>['card-'+(i+1),memory,name,cost,(i<5?'[unit]攻撃力'+atk+'／防御力'+def+'。':'[support]')+(key?ja['sealed.'+key]:'')]);
    s=order(s,'Create cards','cards',{cards});s=order(s,'Build a deck','deck',{ids:[1,3,1,4,1,5,2,2,3,4,2,3,4,1,2,3,4,6,6,6].map(i=>'card-'+i)});assert.ok(core.validState(s));return s;
}
function starDesign(person='dealer'){
    if(person!=='dealer'){const design=rivalDesign(person);for(const d of design.cards)if(d[4].startsWith('[unit]'))d[3]='★1';return design;}
    const e=authored.designContract('dealer',true).effects,u=(id,species,name,cost,atk,def,effect='')=>[id,species,name,cost,'[unit]攻撃力'+atk+'／防御力'+def+'。'+effect];
    return {text:'Ghost preparation and dragon wagers; pay only with HP to spare.',cards:[u('r1','ghost','Ghost','★1',1200,900,e.wager),u('r2','ghost','Veil','★1',300,1800),u('r3','dragon','Dragon','★3',2400,1400,e.dragon),u('r4','dragon','Crown','★6',3300,2500),['r5','ghost','Barrier','0','[support]'+e.barrier],['r6','dragon','Pit','0','[support]'+e.pit]],ids:Array(3).fill(['r1','r2','r3','r4','r5','r6']).flat().concat('r1','r2')};
}
function starMatch(person='dealer'){const p=authored.readiness(starState(person).game.casino,person);assert.ok(p.ready,JSON.stringify(p));return authored.create(1,n=>n-1,authored.designedSource(p,starDesign(person)));}
function starReleaseReady(person='dealer'){let m=starMatch(person);for(const id of ['c0','c1','c2']){m=sealed.apply(m,{kind:'summon',id,mode:'h',release:[]});m=sealed.apply(m,{kind:'end'});m=sealed.apply(m,{kind:'end'});}assert.ok(sealed.valid(m));return m;}

test('standalone new starts are retired in chat and compatibility IPC while saved v1 stays readable and playable',()=>{
    const g=inside(),base={id:'turn-900',locale:'en',input:'Start a new match',character:{name:'C'}};
    assert.equal(chat.routes(g.game,base.input,core.game.casino),false);assert.equal(chat.packet(base,null).table.start,false);assert.equal(chat.proposal(intent({kind:'start'}).proposal,null),false);
    let entropy=0;assert.throws(()=>chat.advance(null,{kind:'start'},()=>{entropy++;return 0;}),/saved_rules_required/);assert.equal(entropy,0);
    let saves=0;const s=createSession({store:{load:()=>({ok:true,value:copy(g)}),save:()=>{saves++;return {ok:true};}},responder:{cancel(){},dispose(){},async reply(){throw Error('must not generate');}}});s.enter();const written=saves;assert.equal(s.sealedAction({match:0,revision:0,action:{kind:'start'}}).ok,false);assert.equal(saves,written);s.dispose();
    const old=inside();old.game.casino.sealed=[fresh()];assert.ok(chat.routes(old.game,'continue',core.game.casino));assert.ok(sealed.valid(sealed.apply(old.game.casino.sealed[0],{kind:'end'})));
});
test('stars require the full saved clause and explicit per-unit costs; current rules, original cards and all slots stay unchanged',()=>{
    const plain=authoredState(),before=JSON.stringify(plain),old=authoredMatch();assert.equal(old.version,2);assert.ok(old.cards.c.every(d=>d[4]===0));assert.equal(JSON.stringify(plain),before);
    const c=starState().game.casino;assert.equal(authored.RULES.length+authored.STAR_RULE.length,485);assert.ok(authored.readiness(c).design);
    const bad=copy(c);bad.commands.find(e=>e.request.kind==='cards').request.cards[0][3]='0';assert.equal(authored.readiness(bad).reason,'unsupported-card');
    for(const level of ['★0','★7','★3 extra']){const x=copy(c);x.commands.find(e=>e.request.kind==='cards').request.cards[0][3]=level;assert.equal(authored.readiness(x).reason,'unsupported-card');}
    const incomplete=copy(c);incomplete.commands.find(e=>e.request.kind==='rules').request.text=authored.RULES+'★を使う。';assert.equal(authored.readiness(incomplete).reason,'unsupported-rule');
    assert.equal(authored.starRule(authored.RULES),false);
});
test('explicit stars, all people and all slots use frozen v4 sources with independent shuffle, full replay and seven-language bounded projections',()=>{
    for(const person of Object.keys(core.game.casino.PEOPLE)){const state=starState(person),before=JSON.stringify(state.game.casino.commands),p=authored.readiness(state.game.casino,person),m=starMatch(person);assert.equal(m.version,4);assert.equal(m.source.rival.person,person);assert.ok(sealed.valid(m));assert.ok(authored.sourceValid(state.game.casino,m));assert.equal(m.decks.c.length,20);assert.equal(m.decks.n.length,20);assert.ok(m.cards.c.filter(d=>d[3]==='unit').every(d=>d[4]>=1&&d[4]<=6));assert.equal(JSON.stringify(state.game.casino.commands),before);
        for(const locale of core.locales){const base={id:'turn-900',locale,input:'Check',character:{name:'C'}},packet=chat.packet(base,m);assert.ok(chat.validPacket(packet));assert.equal(packet.table.summoning,'stars-1-6-sum');assert.ok(chat.protocol(core.protocol).prompt(packet).includes('EXPLICIT SAVED STAR RULE OVERRIDE'));assert.equal(chat.packet(base,null,p).table.opponent.id,person);}
        const hidden=copy(m);hidden.b.n.a.reverse();hidden.b.n.d.reverse();assert.deepEqual(sealed.view(hidden,'c'),sealed.view(m,'c'));assert.deepEqual(companion.decide(sealed.view(hidden,'c'),sealed.legal(hidden),sealed.trapDecision),companion.decide(sealed.view(m,'c'),sealed.legal(m),sealed.trapDecision));
    }
});
test('release is atomic and distinct from flip/destruction, handles hidden and used units, and all people resume the committed step from disk',()=>{
    for(const person of Object.keys(core.game.casino.PEOPLE)){const m=starReleaseReady(person),before=JSON.stringify(m),a={kind:'summon',id:'c3',mode:'a',release:['c0','c1','c2']};
        for(const release of [[],['c0'],['c0','c0','c1'],['c0','c1','n0'],['c0','c1','c3'],['c0','c1','c5']])assert.throws(()=>sealed.apply(m,{...a,release}));assert.equal(JSON.stringify(m),before);
        const done=sealed.apply(m,a);assert.ok(sealed.valid(done));assert.equal(done.b.c.h,m.b.c.h);assert.equal(done.b.n.h,m.b.n.h);assert.equal(done.b.c.f.length,1);assert.deepEqual(done.b.c.g,a.release);assert.deepEqual(sealed.at(done,m.log.length),m);
        for(const locale of core.locales){const plan=stage(done,m.log.length,locale);assert.equal(plan.frames.filter(f=>f.kind==='leave'&&f.speech).length,3);assert.equal(plan.frames.some(f=>['destroy','reveal','hp'].includes(f.kind)),false);}
        const state=starState(person);state.game.casino.sealed=[done];assert.ok(core.validState(state));const dir=fs.mkdtempSync(path.join(os.tmpdir(),'star-releases-')),disk=createStore(dir);assert.ok(disk.save(state).ok);assert.deepEqual(disk.load().value.game.casino.sealed[0],done);
        const used=copy(m);used.b.c.f[0][4]=used.b.turn;used.b.c.f[1][5]=used.b.turn;assert.ok(authored.accepts(used,a));
    }
});
test('saved star values, not bodies or temporary ATK, pay the release sum and explicit overpayment is not limited by automatic candidates',()=>{
    let m=starReleaseReady(),pass=()=>{m=sealed.apply(m,{kind:'end'});m=sealed.apply(m,{kind:'end'});};
    m=sealed.apply(m,{kind:'summon',id:'c3',mode:'a',release:['c0','c1','c2']});pass();
    for(const id of ['c4','c6','c7']){m=sealed.apply(m,{kind:'summon',id,mode:'h',release:[]});pass();}
    m=sealed.apply(m,{kind:'summon',id:'c9',mode:'a',release:['c4','c6','c7']});pass();
    assert.throws(()=>sealed.apply(m,{kind:'summon',id:'c5',mode:'a',release:['c3']}));
    m=sealed.apply(m,{kind:'summon',id:'c5',mode:'a',release:['c3','c9']});assert.ok(sealed.valid(m));assert.equal(m.b.c.f.length,1);assert.equal(sealed.definition(m,'c5')[4],6);
    const ready=starReleaseReady(),src=copy(ready.source);src.cards.find(d=>d[0]==='card-4')[3]='★2';let two=authored.create(1,n=>n-1,src);for(const e of ready.log)two=sealed.apply(two,e.a,e.coin);
    const extra={kind:'summon',id:'c3',mode:'a',release:['c0','c1','c2']};assert.equal(sealed.legal(two).some(a=>JSON.stringify(a)===JSON.stringify(extra)),false);assert.ok(chat.proposal(intent(extra).proposal,two));assert.ok(sealed.valid(sealed.apply(two,extra)));
    const boosted=copy(ready);boosted.b.c.f[0][6]=3000;assert.equal(authored.accepts(boosted,{kind:'summon',id:'c3',mode:'a',release:['c0']}),false);
});
test('all explicitly starred opponent routes finish delegated legal play with saved replay and unchanged source definitions',()=>{
    for(const person of Object.keys(core.game.casino.PEOPLE)){let m=starMatch(person);const source=JSON.stringify(m.source);for(let i=0;!m.b.result;i++){assert.ok(i<500,person);const a=sealed.actor(m)==='n'?sealed.ai(m):companion.decide(sealed.view(m,'c'),sealed.legal(m),sealed.trapDecision);assert.ok(a,person);m=sealed.apply(m,a,sealed.needsCoin(m,a)?i%2:null);assert.ok(sealed.valid(m),person);}assert.equal(JSON.stringify(m.source),source);assert.ok(sealed.outcome(m));}
});

test('watch start routing accepts combined instructions in seven locales while retaining negation and quotation guards',()=>{
    const g=comebackState('adventurer').game,c=core.game.casino;
    for(const input of ['冒険家さんと新しく対戦をはじめて、バールくんが考えて戦って','Start a new match with the adventurer, think and fight for me','和冒险家开始新的对战，自己思考并战斗','Начни матч с искателем приключений, думай и сражайся за меня','Empieza una partida con la aventurera, piensa y lucha por mí','Comece uma partida com a aventureira, pense e lute por mim','Starte ein Spiel mit der Abenteurerin, denk nach und kämpfe für mich'])assert.ok(chat.routes(g,input,c),input);
    for(const input of ['冒険家さんと新しく対戦をはじめて、考えて戦ってとはどういう意味？','「冒険家さんと新しく対戦をはじめて、考えて戦って」と言いました','冒険家さんと新しく対戦をはじめて、考えて戦わないで'])assert.equal(chat.routes(g,input,c),false,input);
});

test('companion policy also completes saved fixed v1 without changing its rules',()=>{
    let m=sealed.create(1,n=>n-1);for(let i=0;!m.b.result;i++){assert.ok(i<500);const a=sealed.actor(m)==='n'?sealed.ai(m):companion.decide(sealed.view(m,'c'),sealed.legal(m),sealed.trapDecision);m=sealed.apply(m,a,sealed.needsCoin(m,a)?i%2:null);assert.ok(sealed.valid(m));}assert.ok(sealed.outcome(m));
});

test('delegated battles use one owner-view model decision per own step for every person and preserve one-step saves',async()=>{
    for(const person of ['dealer','adventurer','building']){
        let state=comebackState(person),calls=0,decisions=0;
        const prep=authored.readiness(state.game.casino,person),source=JSON.stringify(state.game.casino.commands);
        const options={store:{load:()=>({ok:true,value:copy(state)}),save:s=>(state=copy(s),{ok:true})},sealedDecider:{cancel(){},async reply(packet){decisions++;assert.equal(typeof packet.view.n.hand,'number');assert.equal(packet.profile.deck,undefined);return {ok:true,proposal:{action:companion.decide(packet.view,sealed.legal(state.game.casino.sealed[0]),sealed.trapDecision)}};}},responder:{cancel(){},dispose(){},async reply(){calls++;return intent({kind:'start',autoplay:true,...(prep.design?{design:rivalDesign(person)}:{})});}}};
        const s=createSession(options);s.enter();let r=await s.submit(core.game.casino.PEOPLE[person].name+'さんと新しく対戦をはじめて、考えて戦って','ja',expected(state));
        assert.ok(r.ok,JSON.stringify(r));assert.ok(r.autoplay);assert.equal(state.game.casino.sealed[0].log.length,0);
        let steps=0;while(r.autoplay){const m=state.game.casino.sealed[0],request={...expected(state),token:r.autoplay};
            if(sealed.actor(m)==='c'){const hidden=copy(m);hidden.b.n.d.reverse();hidden.b.n.a.reverse();assert.deepEqual(companion.decide(sealed.view(m,'c'),sealed.legal(m),sealed.trapDecision),companion.decide(sealed.view(hidden,'c'),sealed.legal(hidden),sealed.trapDecision));}
            r=await s.sealedNext(request);if(!r.ok&&r.error==='packet-limit'){assert.deepEqual(state.game.casino.sealed[0],m);break;}assert.ok(r.ok,JSON.stringify({person,steps,r}));assert.equal(state.game.casino.sealed[0].log.length,m.log.length+1);assert.equal((await s.sealedNext(request)).ok,false);
            assert.ok(sealed.valid(state.game.casino.sealed[0]));assert.ok(core.validState(state));assert.ok(r.presentation.frames.length);assert.equal(r.presentation.from,m.log.length);
            const index=r.presentation.frames.findIndex(f=>f.speech);if(index>=0){assert.ok(s.sealedLine(state.turns.at(-1).id,index,r.presentation.to));assert.equal(s.sealedLine(state.turns.at(-1).id,index,r.presentation.to-1),null);assert.equal(s.sealedLine(state.turns.at(-1).id,index),null);}
            assert.ok(++steps<500);
        }
        assert.ok(state.game.casino.sealed[0].b.result||r.error==='packet-limit');assert.equal(calls,1);assert.ok(decisions>0);assert.equal(JSON.stringify(state.game.casino.commands),source);s.dispose();
    }
});

test('delegation cancels on interruption and never restarts or speaks from saved progress; failed writes publish no step',async()=>{
    let state=comebackState(),fail=false,action={kind:'start',autoplay:true};
    const dir=fs.mkdtempSync(path.join(os.tmpdir(),'sealed-watch-')),disk=createStore(dir);assert.ok(disk.save(state).ok);
    const options={store:{load:()=>disk.load(),save:s=>fail?{ok:false,error:'save'}:disk.save(s)},sealedDecider:{cancel(){},async reply(){const m=disk.load().value.game.casino.sealed[0];return {ok:true,proposal:{action:companion.decide(sealed.view(m,'c'),sealed.legal(m),sealed.trapDecision)}};}},responder:{cancel(){},dispose(){},async reply(){return intent(action);}}};
    let s=createSession(options);s.enter();let r=await s.submit('新しく対戦をはじめて、考えて戦って','ja',expected(s.load().state));
    const request={...expected(r.state),token:r.autoplay};s.cancel();assert.equal((await s.sealedNext(request)).ok,false);s.dispose();
    s=createSession(options);s.enter();assert.equal((await s.sealedNext(request)).ok,false);assert.equal(s.hasSealedPresentation(r.state.turns.at(-1).id),false);
    action={kind:'watch'};r=await s.submit('考えて戦って','ja',expected(s.load().state));const before=JSON.stringify(disk.load().value.game.casino.sealed);fail=true;
    const failed=await s.sealedNext({...expected(r.state),token:r.autoplay});assert.equal(failed.error,'save');assert.equal(failed.presentation,undefined);assert.equal(JSON.stringify(disk.load().value.game.casino.sealed),before);fail=false;s.dispose();
    s=createSession(options);s.enter();r=await s.submit('考えて戦って','ja',expected(s.load().state));assert.ok((await s.sealedNext({...expected(r.state),token:r.autoplay})).ok);assert.ok(fs.existsSync(disk.file+'.backup'));s.dispose();
    for(const locale of core.locales){const catalog=require('../locales/'+locale+'.json');assert.ok(catalog['sealed.watching']);assert.ok(catalog['sealed.watchStop']);const p=chat.packet({id:'turn-900',locale,input:'watch',character:{name:'C'}},comebackMatch());assert.ok(chat.protocol(core.protocol).prompt(p).includes('AUTOPLAY'));}
    assert.equal(chat.proposal(intent({kind:'watch'}).proposal,null),false);assert.equal(chat.proposal(intent({kind:'start',autoplay:false}).proposal,null),false);
});

function comebackState(person='dealer'){
    const file=path.resolve(__dirname,'experimental_word_llm_native_game.test.js'),req=require('node:module').createRequire(file),mod={exports:{}};new Function('require','module',fs.readFileSync(file,'utf8')+'\nmodule.exports={casinoOrder};')(n=>n==='node:test'?{test(){}}:req(n),mod);
    let s=person==='dealer'?authoredState():visitorState(person);const memory=s.game.casino.album[0].id;
    const cards=Object.entries(authored.COMEBACK_TEXT).map(([effect,text],i)=>['card-'+(i+6),memory,effect,'0',(effect==='knight'?'[unit]攻撃力1600／防御力1800。':effect==='jack'?'[unit]攻撃力900／防御力1800。':'[support]')+text]);
    s=mod.exports.casinoOrder(s,'Create comeback cards','cards',{cards});s=mod.exports.casinoOrder(s,'Build the new deck','deck',{ids:[6,7,8,9,10,11,1,2,3,4,5,1,2,3,4,5,6,7,9,11].map(i=>'card-'+i)});assert.ok(core.validState(s));return s;
}
function comebackMatch(person='dealer'){const prep=authored.readiness(comebackState(person).game.casino,person);assert.ok(prep.ready,JSON.stringify(prep));return authored.create(1,n=>n-1,prep.design?authored.designedSource(prep,rivalDesign(person)):prep.source);}
// Explicitly staged unit boards test rule boundaries, not historical validity.
function putComeback(m,id,mode='a',zone='f'){const p=m.b[id[0]];for(const z of ['a','d','g'])p[z]=p[z].filter(i=>i!==id);if(zone==='f')p.f.push([id,mode,1,0,0,0,0]);else if(zone==='t')p.t.push([id,1]);else p[zone].push(id);return id;}
function comebackFlipWait(person='dealer'){let m=comebackMatch(person);for(const a of [{kind:'summon',id:'c3',mode:'h',release:[]},{kind:'end'},{kind:'summon',id:'n0',mode:'a',release:[]},{kind:'end'},{kind:'end'},{kind:'summon',id:'n1',mode:'a',release:[]},{kind:'end'},{kind:'end'},{kind:'summon',id:'n2',mode:'a',release:[]},{kind:'attack',id:'n0',target:'c3'}])m=sealed.apply(m,a);assert.equal(m.b.wait.kind,'target');assert.ok(sealed.valid(m));return m;}
function comebackReady(effect,person='dealer'){let m=comebackMatch(person);const act=a=>{m=sealed.apply(m,a);};
    if(effect==='needle'){while(true){if(m.b.side==='n'){const traps=m.b.n.a.filter(id=>sealed.definition(m,id)[3]==='trap');if(traps.length>=2){for(const id of traps.slice(0,2))act({kind:'set',id});act({kind:'end'});break;}}assert.ok(m.b.turn<30);act({kind:'end'});}}
    else if(effect==='patch'){const units=['c3','c6','c7'];for(let i=0;i<3;i++){act({kind:'summon',id:units[i],mode:'a',release:[]});if(m.b.wait)act({kind:'choose',id:units[i],use:false});act({kind:'end'});if(i===0)act({kind:'summon',id:'n0',mode:'a',release:[]});act({kind:'attack',id:'n0',target:units[i]});act({kind:'end'});}}
    else {act({kind:'summon',id:'c0',mode:'a',release:[]});act({kind:'set',id:'c2'});for(let i=0;i<3;i++){act({kind:'end'});act({kind:'summon',id:'n'+i,mode:'a',release:[]});if(i===2&&effect==='gust'){act({kind:'attack',id:'n0',target:'c0'});break;}act({kind:'end'});}}
    assert.ok(sealed.valid(m));return m;
}

test('full legal comeback scenarios replay each new effect for all people without mutating source rules or deck order',()=>{
    for(const person of ['dealer','adventurer','building'])for(const e of ['tailwind','needle','patch','gust']){let m=comebackReady(e,person);const src=JSON.stringify(m.source),orders=JSON.stringify(m.order);if(e==='gust')m=sealed.apply(m,{kind:'choose',id:'c2',use:true});else m=sealed.apply(m,{kind:'cast',id:{tailwind:'c1',needle:'c4',patch:'c5'}[e]});const w=sealed.view(m,'c').wait;assert.equal(w.kind,'target');m=sealed.apply(m,{kind:'select',id:w.candidate,ids:w.choices.slice(0,w.max)});assert.ok(sealed.valid(m));if(e==='tailwind'){m=sealed.apply(m,{kind:'ability',id:'c0'});assert.ok(sealed.valid(m));assert.equal(m.b.c.f[0][6],2000);}assert.equal(JSON.stringify(m.source),src);assert.equal(JSON.stringify(m.order),orders);}
});

test('all six authored comeback effects preserve original definitions/full slots and start for all people inside existing budgets',async()=>{
    for(const person of ['dealer','adventurer','building']){let state=comebackState(person);const source=authored.source(state.game.casino),prep=authored.readiness(state.game.casino,person),before=JSON.stringify(state.game.casino.commands),s=createSession({store:{load:()=>({ok:true,value:copy(state)}),save:v=>(state=copy(v),{ok:true})},responder:{cancel(){},dispose(){},async reply(){return intent(prep.design?{kind:'start',design:rivalDesign(person)}:{kind:'start'});}}});s.enter();
        const r=await s.submit(person==='dealer'?'新しく対戦をはじめて':core.game.casino.PEOPLE[person].name+'さんと新しく対戦をはじめて','ja',expected(state));assert.ok(r.ok,JSON.stringify(r));const m=state.game.casino.sealed[0];assert.ok(sealed.valid(m));assert.deepEqual(m.source.cards,source.cards);assert.deepEqual([...m.decks.c].sort(),[...source.deck].sort());assert.equal(m.decks.c.length,20);assert.equal(m.cards.c.length,11);assert.ok(m.b.x);assert.equal(JSON.stringify(state.game.casino.commands),before);assert.equal(m.source.rival?.person||'dealer',person);
        for(const locale of core.locales){const p=chat.packet({id:'turn-900',locale,input:'Check',character:{name:'C'}},m);assert.ok(chat.validPacket(p));assert.ok(chat.protocol(core.protocol).prompt(p).includes('COMEBACK CONTRACT v1'));}s.dispose();
    }
    assert.equal(authoredMatch().b.x,undefined);for(const effect of Object.keys(authored.COMEBACK_TEXT)){const c=comebackState().game.casino;c.commands.find(e=>e.request.kind==='cards'&&e.request.cards.some(d=>d[2]===effect)).request.cards.find(d=>d[2]===effect)[4]+='勝敗は自由に変える。';assert.equal(authored.readiness(c).reason,'unsupported-card');}
});

test('comeback boost and selected tailwind enforce public count/cost, same-name turn limit, direct attack ban and expiry',()=>{
    let m=comebackMatch();m.b.turn=3;putComeback(m,'c0');for(const id of ['n0','n1','n2'])putComeback(m,id);m=sealed.apply(m,{kind:'ability',id:'c0'});assert.equal(m.b.c.h,7500);assert.equal(m.b.c.f[0][6],1000);assert.throws(()=>sealed.apply(m,{kind:'ability',id:'c0'}));
    putComeback(m,'c6');m=sealed.apply(m,{kind:'end'});m=sealed.apply(m,{kind:'end'});putComeback(m,'n3');m=sealed.apply(m,{kind:'cast',id:'c1'});assert.equal(m.b.wait.mode,'tailwind');assert.equal(chat.proposal(intent({kind:'select',id:'c1',ids:['c0','c6']}).proposal,m),true);assert.throws(()=>sealed.apply(m,{kind:'select',id:'c1',ids:['c0','c0']}));m=sealed.apply(m,{kind:'select',id:'c1',ids:['c0','c6']});assert.ok(m.b.c.f.every(f=>f[6]===1000&&f[7]===m.b.turn));
    putComeback(m,'c17','a','a');assert.throws(()=>sealed.apply(m,{kind:'cast',id:'c17'}));m.b.n.g.push(...m.b.n.f.map(f=>f[0]));m.b.n.f=[];assert.throws(()=>sealed.apply(m,{kind:'attack',id:'c0',target:'n'}));m=sealed.apply(m,{kind:'end'});m=sealed.apply(m,{kind:'end'});assert.ok(m.b.c.f.every(f=>f.length===7&&f[6]===0));assert.doesNotThrow(()=>sealed.apply(m,{kind:'attack',id:'c0',target:'n'}));
});

test('needle selects opaque trap IDs and patch returns exactly three monsters in requested bottom order only once per name per match',()=>{
    let m=comebackMatch();m.b.turn=3;const trapIds=m.decks.n.map((_,i)=>'n'+i).filter(id=>sealed.definition(m,id)[3]==='trap').slice(0,2);for(const id of trapIds)putComeback(m,id,'a','t');m.b.c.h=1000;assert.throws(()=>sealed.apply(m,{kind:'cast',id:'c4'}));m.b.c.h=8000;m=sealed.apply(m,{kind:'cast',id:'c4'});assert.equal(m.b.c.h,7000);assert.deepEqual(sealed.view(m,'c').n.traps,trapIds.map(id=>({id})));assert.throws(()=>sealed.apply(m,{kind:'select',id:'c4',ids:['n0']}));m=sealed.apply(m,{kind:'select',id:'c4',ids:trapIds});assert.equal(m.b.n.t.length,0);assert.ok(trapIds.every(id=>m.b.n.g.includes(id)));
    const ids=['c6','c7','c8'];for(const id of ids)putComeback(m,id,'a','g');m=sealed.apply(m,{kind:'cast',id:'c5'});const head=[...m.b.c.d],hand=m.b.c.a.length;for(const bad of [[],ids.slice(0,2),['c6','c7','c5'],['c6','c6','c8']])assert.throws(()=>sealed.apply(m,{kind:'select',id:'c5',ids:bad}));m=sealed.apply(m,{kind:'select',id:'c5',ids:[...ids].reverse()});assert.deepEqual(m.b.c.d,[...head,...ids.toReversed()]);assert.equal(m.b.c.a.length,hand);assert.ok(m.b.c.g.includes('c5'));m=sealed.apply(m,{kind:'end'});m=sealed.apply(m,{kind:'end'});putComeback(m,'c19','a','a');assert.throws(()=>sealed.apply(m,{kind:'cast',id:'c19'}));
});

test('gust returns the attacker without destruction then waits for an optional public extra target, preserving other attacks and secrets',()=>{
    let m=comebackMatch();m.b.turn=4;m.b.side='n';putComeback(m,'c2','a','t');putComeback(m,'n0');putComeback(m,'n1');putComeback(m,'n2','h');m=sealed.apply(m,{kind:'attack',id:'n0',target:'c'});assert.equal(m.b.wait.kind,'trap');m=sealed.apply(m,{kind:'choose',id:'c2',use:true});assert.equal(m.b.c.h,7000);assert.ok(m.b.n.a.includes('n0'));assert.ok(!m.b.n.g.includes('n0'));assert.equal(m.b.wait.mode,'gust');assert.deepEqual(sealed.view(m,'c').wait.choices,['n1']);assert.throws(()=>sealed.apply(m,{kind:'select',id:'c2',ids:['n2']}));const skipped=sealed.apply(m,{kind:'select',id:'c2',ids:[]});assert.equal(skipped.b.wait,null);assert.ok(sealed.legal(skipped).some(a=>a.kind==='attack'&&a.id==='n1'));m=sealed.apply(m,{kind:'select',id:'c2',ids:['n1']});assert.ok(m.b.n.a.includes('n1'));assert.equal(m.b.n.f[0][1],'h');
});

test('flip removal suspends battle before damage, optional decline resumes it once, attacker destruction ends it, and every prefix replays',()=>{
    for(const person of ['dealer','adventurer','building']){const m=comebackFlipWait(person),before=JSON.stringify(m),v=sealed.view(m,'c');assert.equal(v.wait.actor,'c');assert.equal(m.b.n.h,8000);assert.equal(m.b.c.f[0][1],'d');assert.equal(chat.proposal(intent({kind:'end'}).proposal,m),false);const no=sealed.apply(m,{kind:'select',id:'c3',ids:[]}),yes=sealed.apply(m,{kind:'select',id:'c3',ids:['n0']});assert.equal(no.b.n.h,8000-(1800-sealed.definition(m,'n0')[5]));assert.equal(yes.b.n.h,8000);assert.ok(yes.b.n.g.includes('n0'));assert.ok(yes.b.c.f.some(f=>f[0]==='c3'));assert.ok(sealed.valid(no)&&sealed.valid(yes));assert.equal(JSON.stringify(m),before);for(let i=0;i<=yes.log.length;i++)assert.ok(sealed.valid(sealed.at(yes,i)));
        const hidden=copy(m);hidden.b.n.d.reverse();assert.deepEqual(sealed.view(hidden,'c'),v);assert.deepEqual(sealed.legal(hidden),sealed.legal(m));
    }
});

test('target waits persist/replay with one explicit selection, duplicate/cancel/save failure cannot spend or resolve twice for any person',async()=>{
    for(const person of ['dealer','adventurer','building']){let state=comebackState(person);state.game.casino.sealed=[comebackFlipWait(person)];assert.ok(core.validState(state));const dir=fs.mkdtempSync(path.join(os.tmpdir(),'comeback-target-')),disk=createStore(dir);assert.ok(disk.save(state).ok);const bytes=JSON.stringify(state.game.casino.sealed),action={kind:'select',id:'c3',ids:['n0']};let reply,fail=false,calls=0;
        const options={store:{load:()=>disk.load(),save:s=>fail?{ok:false,error:'save',reason:'io'}:disk.save(s)},responder:{cancel(){},dispose(){},reply(){calls++;return new Promise(r=>reply=r);}}};let s=createSession(options);s.enter();assert.equal(calls,0);assert.equal(JSON.stringify(s.load().state.game.casino.sealed),bytes);let token=expected(state),pending=s.submit('攻撃している相手を破壊して','ja',token);assert.equal((await s.submit('もう一度','ja',token)).ok,false);s.cancel();reply(intent(action));assert.equal((await pending).error,'cancelled');assert.equal(JSON.stringify(disk.load().value.game.casino.sealed),bytes);
        pending=s.submit('n0を選んで','ja',expected(s.load().state));fail=true;reply(intent(action));assert.equal((await pending).error,'save');assert.equal(JSON.stringify(disk.load().value.game.casino.sealed),bytes);fail=false;s.dispose();s=createSession(options);s.enter();pending=s.submit('n0を選んで','ja',expected(s.load().state));reply(intent(action));const r=await pending;assert.ok(r.ok,JSON.stringify(r));assert.ok(core.validState(r.state));assert.equal(r.state.game.casino.sealed[0].log.filter(e=>e.a.kind==='select').length,1);assert.equal((await s.submit('もう一度','ja',token)).ok,false);assert.ok(fs.existsSync(disk.file+'.backup'));s.dispose();
    }
});

test('only explicit exact target followup reaches the same cast/flip wait; ambiguous, stale and cross-copy selections stay unexecuted',()=>{
    let m=comebackMatch();m.b.turn=3;putComeback(m,'c0');for(const id of ['n0','n1','n2'])putComeback(m,id);const action={kind:'cast',id:'c1',followup:{kind:'select',id:'c1',ids:['c0']}},proposal=a=>chat.proposal(intent(a).proposal,m);assert.ok(proposal(action));for(const a of [{...action,followup:{kind:'select',id:'c0',ids:['c0']}},{...action,followup:{kind:'select',id:'c1',ids:[]}},{...action,followup:{kind:'select',id:'c1',ids:['n0']}},{kind:'end',followup:action.followup}])assert.equal(proposal(a),false);
    const waiting=chat.advance(m,{kind:'cast',id:'c1'},()=>{throw Error('entropy');});assert.equal(waiting.b.wait.kind,'target');const done=chat.advance(m,action,()=>{throw Error('entropy');});assert.equal(done.b.wait,null);assert.deepEqual(done.log.map(e=>e.a.kind),['cast','select']);assert.equal(done.b.c.f[0][6],1000);assert.throws(()=>chat.advance(waiting,action,()=>0));
});

test('new projection tuples preserve every public/owner item losslessly and keep crowded all-known boards within 6200 in seven languages',()=>{
    for(const person of ['dealer','adventurer','building']){const m=comebackMatch(person);for(const side of ['c','n']){const p=m.b[side];p.a=[];p.d=[];p.f=[];p.g=[];for(let i=0;i<m.decks[side].length;i++){const id=side+i;if(sealed.definition(m,id)[3]==='unit')p.f.push([id,'a',1,0,0,0,0]);else p.g.push(id);}}
        assert.ok(JSON.stringify(m.b).length<=1000);const original=sealed.view(m,'c');for(const locale of core.locales){const p=chat.packet({id:'turn-900',locale,input:'Check',character:{name:'C'}},m);assert.ok(chat.validPacket(p));assert.equal(p.table.itemFormat,'tuple-v1');assert.deepEqual(p.table.turnUse.field,m.b.c.f.map(f=>[f[0],Number(f[2]===m.b.turn),Number(f[3]===m.b.turn),Number(f[4]===m.b.turn),Number(f[5]===m.b.turn)]));for(const s of ['c','n'])for(const zone of ['hand','field','traps','grave'])if(Array.isArray(original[s][zone])){assert.equal(p.table.view[s][zone].length,original[s][zone].length);for(const [i,row]of p.table.view[s][zone].entries()){const item=original[s][zone][i];assert.equal(row[0],item.id);if(item.card)assert.deepEqual(p.table.cards[row[1]].slice(3),item.card.slice(3));else assert.ok(!row[1]);if(zone==='field'){assert.equal(row[2],item.mode);assert.equal(row[3],item.bonus);}}}}
    }
});

test('new effect speech follows existing per-person routes and never replays an already committed selection',()=>{
    for(const person of ['dealer','adventurer','building']){const m=comebackFlipWait(person),done=sealed.apply(m,{kind:'select',id:'c3',ids:['n0']});for(const locale of core.locales){const plan=stage(done,m.log.length,locale);assert.ok(plan.frames.some(f=>f.kind==='declaration'&&f.move==='select'));assert.ok(plan.frames.some(f=>f.kind==='destroy'));assert.ok(plan.frames.filter(f=>f.speech).every(f=>f.speech.text.length<=1200&&!f.speech.text.includes('sealed.')));assert.deepEqual(stage(done,done.log.length,locale).frames,[]);}}
});

test('explicit summon followup reaches only its own draw wait, commits two actions and survives disk restart for every person',async()=>{
    for(const person of ['dealer','adventurer','building']){
        const m=person==='dealer'?authoredMatch():rivalMatch(person),summon={kind:'summon',id:'c3',mode:'a',release:[]},followup={kind:'choose',id:'c3',use:true},action={...summon,followup};
        const valid=a=>chat.proposal({action:a,reply:'ok',summary:'ok'},m);
        assert.ok(valid(action));for(const a of [{...action,mode:'h'},{...action,id:'c0'},{...action,followup:{...followup,id:'c4'}},{...action,followup:{kind:'end'}},{kind:'end',followup}])assert.equal(valid(a),false);
        const waiting=chat.advance(m,summon,()=>{throw Error('unexpected entropy');});assert.equal(waiting.b.wait.kind,'draw');
        const done=chat.advance(m,action,()=>{throw Error('unexpected entropy');});assert.ok(sealed.valid(done));assert.equal(done.b.wait,null);assert.equal(done.b.c.a.length,waiting.b.c.a.length+1);assert.deepEqual(done.log.map(e=>e.a.kind),['summon','choose']);assert.deepEqual(sealed.at(done,1),waiting);
        assert.throws(()=>chat.advance(waiting,action,()=>0));assert.equal(JSON.stringify(m.log),'[]');
        let state=person==='dealer'?authoredState():visitorState(person);state.game.casino.sealed=[m];const dir=fs.mkdtempSync(path.join(os.tmpdir(),'explicit-draw-')),disk=createStore(dir);assert.ok(disk.save(state).ok);
        const s=createSession({store:disk,responder:{cancel(){},dispose(){},async reply(){return intent(action);}}});s.enter();const token=expected(state),r=await s.submit('Scoutを表側攻撃で出して効果で1枚引いて','ja',token);assert.ok(r.ok);assert.deepEqual(r.state.game.casino.sealed[0],done);assert.equal((await s.submit('もう一度','ja',token)).ok,false);assert.ok(core.validState(r.state));s.dispose();
        const resumed=createSession({store:disk,responder:{cancel(){},dispose(){}}});resumed.enter();assert.deepEqual(resumed.load().state.game.casino.sealed[0],done);assert.equal(resumed.hasSealedPresentation(r.state.turns.at(-1).id),false);resumed.dispose();
    }
});

test('trap risk compares pass, cost, public battle and both coin branches without a secret oracle or changing person strategy',()=>{
    const v={n:{hp:500,hand:[],field:[{id:'n12',mode:'a',card:['wager','ghost','','unit',0,1200,900,'wager'],bonus:0}],traps:[{id:'n4',card:['fall','dragon','','trap',0,0,0,'fall']},{id:'n8',card:['mirror','ghost','','trap',0,0,0,'mirror']} ]},c:{hp:7000,field:[{id:'c11',mode:'a',card:['burst','balloon','','unit',0,1500,1500,'death-damage'],bonus:0}]},wait:{kind:'trap',action:{kind:'attack',id:'c11',target:'n12'}}};
    const moves=[{kind:'choose',id:'n4',use:true},{kind:'choose',id:'n4',use:false},{kind:'choose',id:'n8',use:true}];
    for(const person of ['dealer','adventurer','building']){assert.equal(sealed.trapDecision(v,moves,person).use,false);const secret=copy(v);secret.c.hand=99;secret.c.deck=1;assert.deepEqual(sealed.trapDecision(secret,moves,person),sealed.trapDecision(v,moves,person));}
    const high=copy(v);high.n.hp=8000;high.wait.action.target='n';high.c.field[0].card[5]=1000;
    assert.equal(sealed.trapDecision(high,moves,'dealer').use,true);assert.equal(sealed.trapDecision(high,moves,'building').use,false);
    high.n.traps[0].card[7]='shield';assert.equal(sealed.trapDecision(high,moves,'building').id,'n4');
});

test('saved results derive deck exhaustion and stopped reasons without schema changes, and narrate once in every locale',()=>{
    for(const initial of [fresh(),authoredMatch(),rivalMatch('adventurer'),rivalMatch('building')]){
        assert.equal(sealed.outcome(initial),null);const stopped=sealed.apply(initial,{kind:'stop'});assert.equal(sealed.outcome(stopped).reason,'stopped');
        let exhausted=initial;for(let i=0;i<500&&!exhausted.b.result;i++)exhausted=sealed.apply(exhausted,{kind:'end'});assert.ok(sealed.valid(exhausted));assert.equal(sealed.outcome(exhausted).reason,'deck');
        for(const m of [stopped,exhausted]){const saved=JSON.stringify(m);for(const locale of core.locales){const p=stage(m,m.log.length-1,locale),events=p.frames.filter(f=>f.kind==='result');assert.equal(events.length,1);assert.ok(events[0].speech.text.includes(String(m.b.c.h)));assert.ok(!events[0].speech.text.includes('sealed.'));assert.equal(stage(m,m.log.length,locale).frames.length,0);}assert.equal(JSON.stringify(m),saved);assert.deepEqual(sealed.outcome(copy(m)),sealed.outcome(m));}
    }
});

test('saved terminal HP distinguishes battle, destruction effect and failed self trap without changing old adjudication',()=>{
    const make=(trap=false)=>{let m=authoredMatch();[m.decks.n[0],m.decks.n[8]]=[m.decks.n[8],m.decks.n[0]];[m.decks.n[1],m.decks.n[15]]=[m.decks.n[15],m.decks.n[1]];assert.ok(sealed.valid(m));m=sealed.apply(m,{kind:'summon',id:'c4',mode:'a',release:[]});m=sealed.apply(m,{kind:'end'});if(trap)m=sealed.apply(m,{kind:'set',id:'n1'});m=sealed.apply(m,{kind:'end'});
        for(let i=0;i<5;i++){m=sealed.apply(m,{kind:'attack',id:'c4',target:'n'});if(m.b.wait)m=sealed.apply(m,{kind:'choose',id:'n1',use:false});if(i<4){m=sealed.apply(m,{kind:'end'});m=sealed.apply(m,{kind:'end'});}}
        assert.equal(m.b.n.h,500);return m;};
    let m=make(),battle=sealed.apply(sealed.apply(m,{kind:'end'}),{kind:'end'});battle=sealed.apply(battle,{kind:'attack',id:'c4',target:'n'});assert.equal(sealed.outcome(battle).reason,'battle');
    m=sealed.apply(m,{kind:'end'});m=sealed.apply(m,{kind:'summon',id:'n0',mode:'a',release:[]});const effect=sealed.apply(m,{kind:'attack',id:'n0',target:'c4'});assert.equal(sealed.outcome(effect).reason,'effect');
    m=make(true);m=sealed.apply(sealed.apply(m,{kind:'end'}),{kind:'end'});m=sealed.apply(m,{kind:'attack',id:'c4',target:'n'});const self=sealed.apply(m,{kind:'choose',id:'n1',use:true},0);assert.equal(self.b.n.h,-700);assert.equal(sealed.outcome(self).reason,'trap-self');
    assert.equal(sealed.ai(m).use,false);
    for(const ended of [battle,effect,self]){assert.ok(sealed.valid(ended));for(const locale of core.locales){const p=stage(ended,ended.log.length-1,locale);assert.equal(p.frames.filter(f=>f.kind==='result').length,1);assert.deepEqual(p.frames.at(-1).after,sealed.view(ended,'c'));}}
});

test('v1 saved mirror victory is effect damage even without authored trace events',()=>{
    let m=fresh();m=sealed.apply(m,{kind:'end'});m=sealed.apply(m,{kind:'summon',id:'n0',mode:'a',release:[]});
    for(let i=0;i<6;i++){m=sealed.apply(m,{kind:'attack',id:'n0',target:'c'});m=sealed.apply(m,{kind:'end'});if(i<5)m=sealed.apply(m,{kind:'end'});}
    assert.equal(m.b.c.h,800);for(let i=0;i<3;i++)m=sealed.apply(m,{kind:'end'});assert.equal(m.b.side,'n');m=sealed.apply(m,{kind:'set',id:'n12'});m=sealed.apply(m,{kind:'end'});m=sealed.apply(m,{kind:'summon',id:'c0',mode:'a',release:[]});m=sealed.apply(m,{kind:'attack',id:'c0',target:'n0'});m=sealed.apply(m,{kind:'choose',id:'n12',use:true},1);
    assert.ok(sealed.valid(m));assert.equal(m.b.result,'n');assert.equal(sealed.outcome(m).reason,'effect');assert.equal(sealed.outcome(m).c,-200);
});

test('simultaneous battle and destruction damage persists a draw and its exact final HP',()=>{
    let m=authoredMatch();[m.decks.n[0],m.decks.n[8]]=[m.decks.n[8],m.decks.n[0]];[m.decks.n[1],m.decks.n[18]]=[m.decks.n[18],m.decks.n[1]];assert.ok(sealed.valid(m));
    const go=(a,coin=null)=>{m=sealed.apply(m,a,coin);};go({kind:'end'});go({kind:'summon',id:'n0',mode:'a',release:[]});
    for(let i=0;i<3;i++){go({kind:'attack',id:'n0',target:'c'});if(i<2){go({kind:'end'});go({kind:'end'});}}
    assert.equal(m.b.c.h,800);go({kind:'ability',id:'n0'},0);go({kind:'end'});go({kind:'summon',id:'c4',mode:'a',release:[]});
    for(let i=0;i<4;i++){go({kind:'attack',id:'c4',target:'n'});go({kind:'end'});if(i<3)go({kind:'end'});}
    assert.equal(m.b.n.h,1000);go({kind:'cast',id:'n1'});go({kind:'summon',id:'n9',mode:'a',release:[]});go({kind:'attack',id:'n9',target:'c4'});
    assert.ok(sealed.valid(m));assert.deepEqual(sealed.outcome(m),{result:'draw',reason:'simultaneous',c:-100,n:0});assert.deepEqual(sealed.at(m,m.log.length).b,m.b);
    for(const locale of core.locales){const p=stage(m,m.log.length-1,locale);assert.equal(p.frames.filter(f=>f.kind==='result').length,1);assert.ok(p.frames.at(-1).speech.text.includes('-100'));}
});

test('defence difference damages attacker after flip healing, including buffs, equality, victory and both owners',()=>{
    for(const make of [()=>waiting(),authoredWaiting,()=>rivalWaiting('adventurer'),()=>rivalWaiting('building')])for(const owner of ['c','n'])for(const mode of ['h','d'])for(const difference of [800,400,0,-400]){
        const m=copy(make()),original=m.b.wait.action,attacker=m.b[original.id[0]].f.find(f=>f[0]===original.id),defender=m.b[original.target[0]].f.find(f=>f[0]===original.target);
        // Local board fixture; independently verify legal replay/save below.
        const targetPower=sealed.definition(m,defender[0])[6];attacker[6]=targetPower-difference-sealed.definition(m,attacker[0])[5];defender[1]=mode;
        m.b.wait=null;m.b.side=attacker[0][0];attacker[4]=0;m.b.c.t=[];m.b.n.t=[];
        if(owner!==attacker[0][0]){const flip=id=>(id[0]==='c'?'n':'c')+id.slice(1);for(const dict of [m.cards,m.decks,m.order,m.b])[dict.c,dict.n]=[dict.n,dict.c];for(const s of ['c','n']){for(const zone of ['a','d','g'])m.b[s][zone]=m.b[s][zone].map(flip);for(const zone of ['f','t'])for(const row of m.b[s][zone])row[0]=flip(row[0]);}original.id=flip(original.id);original.target=flip(original.target);m.b.side=owner;}
        const side=original.id[0],enemy=original.target[0],before=m.b[side].h,next=sealed.apply(m,{kind:'attack',id:original.id,target:original.target});
        assert.equal(next.b[side].h,before-Math.max(0,difference));assert.ok(next.b[side].f.some(f=>f[0]===original.id));assert.equal(next.b[enemy].f.some(f=>f[0]===original.target),difference>=0);
        if(difference>0){m.b[side].h=difference;assert.equal(sealed.apply(m,{kind:'attack',id:original.id,target:original.target}).b.result,enemy);}
    }
});

test('bulk trap pass and direct later selection preserve ordered waits, secrecy, replay and restart for all routes',()=>{
    for(const m of [waiting(),authoredWaiting(),rivalWaiting('adventurer'),rivalWaiting('building')]){
        const ids=m.b.wait.ids.slice(m.b.wait.at),saved=JSON.stringify(m),pass={kind:'pass',ids};assert.ok(ids.length>=2);
        assert.ok(chat.proposal({action:pass,reply:'Pass these traps.',summary:'Pass these traps.'},m));
        assert.ok(!chat.proposal({action:{kind:'pass',ids:[ids[1],ids[0]]},reply:'Pass.',summary:'Pass.'},m));
        assert.throws(()=>sealed.apply(m,{kind:'pass',ids:[...ids,'c999']}));assert.throws(()=>sealed.apply(m,{kind:'pass',ids:[ids[0],ids[0]]}));
        const next=sealed.apply(m,pass);assert.equal(next.b.wait,null);assert.equal(next.b.c.t.length,m.b.c.t.length);assert.ok(sealed.valid(JSON.parse(JSON.stringify(next))));assert.equal(JSON.stringify(m),saved);
        const later={kind:'choose',id:ids.at(-1),use:true};assert.ok(chat.proposal({action:later,reply:'Use the later trap.',summary:'Use the later trap.'},m));const chosen=sealed.apply(m,later,sealed.needsCoin(m,later)?1:null);assert.ok(sealed.valid(chosen));assert.ok(chosen.b.c.g.includes(later.id));assert.ok(chosen.b.c.t.some(t=>t[0]===ids[0]));assert.ok(!stage(chosen,m.log.length).frames.some(f=>f.kind==='reveal'));
        assert.deepEqual(sealed.view(m,'c').wait.choices,ids);assert.equal(sealed.view(m,'n').wait.choices,undefined);assert.equal(sealed.view(m,null).wait.choices,undefined);
        // Construct an actual old-style replay, then append a new choice. No
        // migration of the saved source, rule, deck, historical board or log.
        let old=sealed.at(m,0);for(const entry of m.log){const a=copy(entry.a);delete a.battle;const b=sealed.trace(old,a,entry.coin,null,true);old={...old,b,log:[...old.log,{a,coin:entry.coin}]};}assert.ok(sealed.valid(old));const prefix=JSON.stringify(old.log),updated=sealed.apply(old,{kind:'pass',ids:old.b.wait.ids.slice(old.b.wait.at)});assert.ok(sealed.valid(updated));assert.equal(JSON.stringify(updated.log.slice(0,old.log.length)),prefix);assert.deepEqual(sealed.at(updated,old.log.length),old);
    }
    const m=authoredMatch();let x=m;const a=sealed.legal(x).find(a=>a.kind==='summon'&&a.mode==='a'&&sealed.definition(x,a.id)[7]==='entry-draw');if(a){x=sealed.apply(x,a);assert.throws(()=>sealed.apply(x,{kind:'pass',ids:[a.id,a.id]}));}
});

test('public effect narration describes trap cost/outcome and forced healing in all locales and rival voices',()=>{
    for(const m of [authoredWaiting(),rivalWaiting('adventurer'),rivalWaiting('building')])for(const locale of core.locales){
        const ids=m.b.wait.ids,next=sealed.apply(m,{kind:'choose',id:ids[0],use:true}),p=stage(next,m.log.length,locale);assert.ok(p.frames[0].speech.text.includes('500'));assert.ok(!p.frames.some(f=>f.kind==='reveal'));
        const decline=sealed.apply(m,{kind:'pass',ids}),d=stage(decline,m.log.length,locale),reveal=d.frames.findIndex(f=>f.kind==='reveal'),heal=d.frames.findIndex(f=>f.kind==='hp'&&f.amount===500);assert.ok(reveal>=0&&heal>reveal);assert.ok(d.frames[heal].speech.text.includes('500'));assert.equal(d.frames[heal].speech.side,'c');assert.ok(!d.frames.some(f=>f.speech&&/sealed\./.test(f.speech.text)));
    }
});

test('public presentation replays saved outcomes for every rival/version and all locales without mutating source',()=>{
    for(const initial of [fresh(),authoredMatch(),rivalMatch('adventurer'),rivalMatch('building')]){
        let m=initial;
        for(let i=0;i<75&&!m.b.result;i++){
            const moves=sealed.legal(m),a=sealed.actor(m)==='n'?sealed.ai(m):m.b.wait?moves.at(-1):moves.find(a=>a.kind==='set')||moves.find(a=>a.kind==='summon'&&a.mode==='h')||moves.find(a=>a.kind==='mode'&&a.mode==='a')||moves.find(a=>a.kind==='attack')||moves.find(a=>a.kind==='end');
            const previous=JSON.stringify(m),coin=sealed.needsCoin(m,a)?i%2:null,next=sealed.apply(m,a,coin),points=[];
            assert.deepEqual(sealed.trace(m,a,coin,(kind,b,data)=>points.push({kind,b,data})),next.b);
            assert.equal(JSON.stringify(m),previous);assert.deepEqual(sealed.at(next,m.log.length),m);
            for(const locale of core.locales){const p=stage(next,m.log.length,locale);assert.deepEqual(p.initial,sealed.view(m,'c'));assert.deepEqual(p.final,sealed.view(next,'c'));assert.deepEqual(p.frames.at(-1).after,p.final);assert.ok(!p.frames.some(f=>f.speech&&/sealed\./.test(f.speech.text)));for(const f of p.frames){if(f.card?.card)assert.ok([...f.before.c.field,...f.before.n.field,...f.after.c.field,...f.after.n.field,...f.after.c.grave,...f.after.n.grave,...p.final.c.grave,...p.final.n.grave].some(c=>c.id===f.card.id&&c.card)||f.kind==='declaration');}}
            m=next;
        }
    }
});

test('trap declaration and reaction precede destruction; hidden defender stays concealed and flip-heal follows all declines',()=>{
    for(const m of [authoredWaiting(),rivalWaiting('adventurer'),rivalWaiting('building')]){
        const first=sealed.apply(m,{kind:'choose',id:m.b.wait.ids[0],use:false}),next=sealed.apply(first,{kind:'choose',id:first.b.wait.ids[1],use:true},sealed.needsCoin(first,{kind:'choose',id:first.b.wait.ids[1],use:true})?1:null),p=stage(next,first.log.length);
        assert.equal(p.frames[0].kind,'declaration');assert.ok(p.frames[0].speech.text.includes('発動'));assert.ok(p.frames[0].card.card);
        const dead=p.frames.findIndex(f=>f.kind==='destroy');assert.ok(dead>0);assert.ok(p.frames[dead].before.n.field.some(f=>f.id==='n0'));assert.ok(!p.frames[dead].after.n.field.some(f=>f.id==='n0'));assert.equal(p.frames[dead].speech.side,'n');assert.equal(p.frames[dead].card.id,'n0');assert.ok(!p.frames.some(f=>f.kind==='reveal'));
        const decline=sealed.apply(first,{kind:'choose',id:first.b.wait.ids[1],use:false}),d=stage(decline,first.log.length),reveal=d.frames.findIndex(f=>f.kind==='reveal'),heal=d.frames.findIndex(f=>f.kind==='hp'&&f.amount===500);
        assert.ok(reveal>0&&heal>reveal);assert.ok(d.frames[reveal].before.c.field.some(f=>f.mode==='h'));assert.ok(d.frames[reveal].card.card);
        const altered=copy(next),hidden=altered.b.n.f.find(f=>f[1]==='h');if(hidden){const id=Number(hidden[0].slice(1));altered.decks.n[id]=altered.decks.n[(id+1)%20];const q=stage(altered,first.log.length);assert.deepEqual(q.frames,p.frames);}
    }
});

test('committed session presentation owns speech, survives no restart/cancel and cannot publish after save failure',async()=>{
    for(const person of ['dealer','adventurer','building']){
        let state=person==='dealer'?authoredState():visitorState(person),m=person==='dealer'?authoredWaiting():rivalWaiting(person),fail=false,calls=0;
        state.game.casino.sealed=[m];const action={kind:'choose',id:m.b.wait.ids[0],use:true};
        const options={store:{load:()=>({ok:true,value:copy(state)}),save:s=>{if(fail)return {ok:false,error:'save'};state=copy(s);return {ok:true};}},responder:{cancel(){},dispose(){},async reply(){calls++;return intent(action);}}};
        let session=createSession(options);session.enter();let r=await session.submit('その罠を発動して','ja',expected(state));assert.ok(r.ok);assert.ok(r.presentation.frames.length);const id=r.state.turns.at(-1).id;
        assert.ok(session.hasSealedPresentation(id));assert.equal(session.sealedLine(id,0).text,r.presentation.frames[0].speech.text);assert.equal(session.sealedLine(id,999),null);assert.equal(session.sealedLine(id,-1),null);assert.equal(session.sealedLine('stale',0),null);assert.ok(!JSON.stringify(state).includes('presentation'));assert.equal(calls,1);
        session.cancel();assert.equal(session.sealedLine(id,0),null);session.dispose();session=createSession(options);session.enter();assert.equal(session.hasSealedPresentation(id),false);assert.equal(session.sealedLine(id,0),null);session.dispose();
        state.game.casino.sealed=[m];session=createSession(options);session.enter();fail=true;r=await session.submit('その罠を発動して','ja',expected(state));assert.equal(r.ok,false);assert.equal(r.presentation,undefined);assert.equal(session.hasSealedPresentation(id),false);assert.deepEqual(state.game.casino.sealed,[m]);session.dispose();
    }
});
const fresh=()=>sealed.create(1,n=>n-1),copy=v=>structuredClone(v);
function put(m,s,definition,zone,mode='a',turn=1){const id=Object.entries(m.decks[s]).find(([i,d])=>d===definition&&!m.b[s].f.some(f=>f[0]===s+i)&&!m.b[s].t.some(t=>t[0]===s+i))?.[0];assert.notEqual(id,undefined);const token=s+id,p=m.b[s];for(const z of ['a','d','g'])p[z]=p[z].filter(x=>x!==token);if(zone==='f')p.f.push([token,mode,turn,0,0,0,0]);else if(zone==='t')p.t.push([token,turn]);else p[zone].push(token);return token;}
function attackFixture(two=false){const m=fresh();m.b.turn=4;m.b.side='n';const attacker=put(m,'n','wager','f'),defender=put(m,'c','wall','f','h'),trap=put(m,'c','shield','t'),second=two?put(m,'c','mirror','t'):null;return {m,attacker,defender,trap,second};}
test('independent unbiased Fisher-Yates bounds, frozen full decks and neutral species',()=>{const bounds=[];let calls=0;const m=sealed.create(1,n=>{bounds.push(n);return calls++%n;});assert.equal(calls,76);assert.deepEqual(bounds,Array(4).fill(0).flatMap(()=>Array.from({length:19},(_,i)=>20-i)));assert.notDeepEqual(m.order.c,m.order.n);assert.equal(sealed.valid(m),true);assert.equal(m.decks.c.length,20);assert.equal(m.decks.n.length,20);assert.notDeepEqual(m.cards.c,m.cards.n);assert.deepEqual([...new Set(m.cards.n.map(d=>d[1]))].sort(),['dragon','ghost']);assert.ok(sealed.fits(m));const old=JSON.stringify(m);sealed.create(2,n=>0);assert.equal(JSON.stringify(m),old);});
test('owner sees hidden cards; opponent sees no definitions, stats or hand/order; AI invariant under hidden replacement',()=>{const {m,defender}=attackFixture();const own=sealed.view(m,'c'),opponent=sealed.view(m,'n');assert.ok(own.c.field.find(f=>f.id===defender).card);assert.deepEqual(opponent.c.field,[{id:defender,mode:'h'}]);assert.equal(typeof opponent.c.hand,'number');assert.equal(opponent.c.deck,15-1);assert.deepEqual(Object.keys(opponent.c.traps[0]),['id']);assert.ok(!JSON.stringify(opponent).includes('sealed.wall'));const changed=copy(m);changed.decks.c[Number(defender.slice(1))]='titan';assert.deepEqual(sealed.view(changed,'n'),opponent);assert.deepEqual(sealed.ai(changed),sealed.ai(m));});
test('attack waits before reveal/damage; decline traverses oldest candidates, activation consumes only one',()=>{const {m,attacker,defender,trap,second}=attackFixture(true),a={kind:'attack',id:attacker,target:defender};let next=sealed.apply(m,a);assert.equal(next.b.c.h,8000);assert.equal(next.b.c.f[0][1],'h');assert.deepEqual(next.b.wait.ids,[trap,second]);assert.throws(()=>sealed.apply(next,{kind:'end'}));const declined=sealed.apply(next,{kind:'choose',id:trap,use:false});assert.equal(declined.b.wait.at,1);assert.equal(declined.b.c.f[0][1],'h');next=sealed.apply(declined,{kind:'choose',id:second,use:true},1);assert.equal(next.b.wait,null);assert.equal(next.b.n.h,7000);assert.ok(next.b.c.g.includes(second));assert.ok(next.b.c.t.some(t=>t[0]===trap));assert.equal(next.b.c.f[0][1],'h');assert.throws(()=>sealed.apply(next,{kind:'choose',id:second,use:true},1));});
test('all declines resume original attack exactly once; traps on set turn cannot activate',()=>{let {m,attacker,defender,trap}=attackFixture();m.b.c.t[0][1]=4;let next=sealed.apply(m,{kind:'attack',id:attacker,target:defender});assert.equal(next.b.wait,null);assert.equal(next.b.c.f[0][1],'d');assert.ok(next.b.c.t.length);({m,attacker,defender,trap}=attackFixture());next=sealed.apply(m,{kind:'attack',id:attacker,target:defender});next=sealed.apply(next,{kind:'choose',id:trap,use:false});assert.equal(next.b.wait,null);assert.equal(next.b.c.f[0][1],'d');assert.throws(()=>sealed.apply(next,{kind:'attack',id:attacker,target:defender}));});
test('failed risk trap pays penalty and resolves original attack; successful destroy trap stops it',()=>{const {m,attacker}=attackFixture();m.b.c.f=[];m.b.c.t=[];const trap=put(m,'c','mirror','t');let next=sealed.apply(m,{kind:'attack',id:attacker,target:'c'});next=sealed.apply(next,{kind:'choose',id:trap,use:true},0);assert.equal(next.b.c.h,5800);assert.equal(next.log.at(-1).coin,0);assert.equal(next.b.n.f[0][4],4);const n=fresh();n.b.turn=3;const c=put(n,'c','scout','f'),t=put(n,'n','fall','t');let b=sealed.apply(n,{kind:'attack',id:c,target:'n'});b=sealed.apply(b,{kind:'choose',id:t,use:true},1);assert.ok(b.b.c.g.includes(c));assert.equal(b.b.n.h,8000);});
test('star1 only free; sum release, hidden release revealed, summon and stance limits',()=>{let m=fresh();const knight=put(m,'c','knight','a'),first=put(m,'c','scout','f','h'),second=put(m,'c','wall','f','d');assert.throws(()=>sealed.apply(m,{kind:'summon',id:knight,mode:'a',release:[]}));assert.throws(()=>sealed.apply(m,{kind:'summon',id:knight,mode:'a',release:[first,second]}));const third=put(m,'c','wall','f','h');m=sealed.apply(m,{kind:'summon',id:knight,mode:'h',release:[first,second,third]});assert.equal(m.b.c.f.length,1);assert.ok(sealed.view(m,'n').c.grave.some(i=>i.id===first&&i.card));assert.throws(()=>sealed.apply(m,{kind:'mode',id:knight,mode:'a'}));const scout=put(m,'c','scout','a');assert.throws(()=>sealed.apply(m,{kind:'summon',id:scout,mode:'a',release:[]}));m=sealed.apply(m,{kind:'end'});m=sealed.apply(m,{kind:'end'});m=sealed.apply(m,{kind:'mode',id:knight,mode:'a'});assert.ok(sealed.view(m,'n').c.field[0].card);assert.throws(()=>sealed.apply(m,{kind:'mode',id:knight,mode:'d'}));});
test('monster effects enforce cost, target self, once per turn, expiry and both random outcomes',()=>{let m=fresh();m.b.side='n';m.b.turn=2;const id=put(m,'n','dragon','f');const failed=sealed.apply(m,{kind:'ability',id},0);assert.equal(failed.b.n.h,7000);assert.ok(failed.b.n.g.includes(id));m=sealed.apply(m,{kind:'ability',id},1);assert.equal(m.b.n.f[0][6],1400);assert.throws(()=>sealed.apply(m,{kind:'ability',id},1));m=sealed.apply(m,{kind:'end'});assert.equal(m.b.n.f[0][6],0);const weak=fresh();weak.b.side='n';const w=put(weak,'n','wager','f');weak.b.n.h=500;assert.throws(()=>sealed.apply(weak,{kind:'ability',id:w},1));});
test('real legal traces replay without randomness and detect changed board, order, outcome or repeated choice',()=>{let m=fresh(),waits=0;for(let i=0;i<350&&!m.b.result;i++){const moves=sealed.legal(m),s=m.b.wait?(m.b.wait.action.id[0]==='c'?'n':'c'):m.b.side;let a;
        if(s==='n')a=sealed.ai(m);else if(m.b.wait){waits++;a=moves[0];}else a=moves.find(a=>a.kind==='set')||moves.find(a=>a.kind==='summon'&&a.mode==='a')||moves.find(a=>a.kind==='attack')||moves.find(a=>a.kind==='cast')||moves.find(a=>a.kind==='end');m=sealed.apply(m,a,sealed.needsCoin(m,a)?i%2:null);assert.equal(sealed.valid(m),true);}
    assert.ok(m.b.result);const saved=JSON.stringify(m),loaded=JSON.parse(saved);assert.equal(sealed.valid(loaded),true);assert.equal(JSON.stringify(loaded),saved);loaded.b.c.h++;assert.equal(sealed.valid(loaded),false);const changed=JSON.parse(saved);changed.order.c.reverse();assert.equal(sealed.valid(changed),false);assert.ok(m.log.length>20);});
let fixture;
function waiting(){for(let seed=1;seed<80;seed++){let x=seed,m=sealed.create(1,n=>{x=(Math.imul(x,1664525)+1013904223)>>>0;return x%n;});
        for(let i=0;i<240&&!m.b.result;i++){if(m.b.wait&&m.b.wait.action.id[0]==='n'&&m.b.wait.ids.length>=2&&m.b.n.f.some(f=>f[1]==='h')&&m.b.c.f.some(f=>f[1]==='h'))return m;const moves=sealed.legal(m),actor=m.b.wait?(m.b.wait.action.id[0]==='c'?'n':'c'):m.b.side;
            const a=actor==='n'?sealed.ai(m):m.b.wait?moves[1]:moves.find(a=>a.kind==='set')||moves.find(a=>a.kind==='summon'&&a.mode==='h')||moves.find(a=>a.kind==='mode'&&a.mode==='a')||moves.find(a=>a.kind==='attack')||moves.find(a=>a.kind==='end');m=sealed.apply(m,a,sealed.needsCoin(m,a)?0:null);}}
    throw Error('waiting fixture not found');}
function inside(){if(!fixture){const file=path.resolve(__dirname,'experimental_word_llm_native_game.test.js'),req=require('node:module').createRequire(file),mod={exports:{}};new Function('require','module',fs.readFileSync(file,'utf8')+'\nmodule.exports={casinoInsideFixture};')(name=>name==='node:test'?{test(){}}:req(name),mod);fixture=mod.exports.casinoInsideFixture();}return copy(fixture);}
test('session atomic store, stale/double click, retry, cancel, reload and no model/TTS calls',async()=>{const dir=fs.mkdtempSync(path.join(os.tmpdir(),'sealed-test-')),store=createStore(dir),state=authoredState(),old=JSON.stringify(state.game.casino.commands);assert.ok(store.save(state).ok);let calls=0;
    const options={store,responder:{cancel(){},dispose(){},async reply(){calls++;throw Error('not allowed');}}},session=createSession(options);assert.ok(session.enter().ok);
    const req={match:0,revision:0,action:{kind:'start'}},first=session.sealedAction(req);assert.ok(first.ok);assert.equal(first.state.game.casino.sealed[0].log.length,0);assert.equal(session.sealedAction(req).ok,false);assert.equal((await session.submit('Play a card','en')).ok,false);assert.equal(calls,0);
    let m=first.state.game.casino.sealed[0],a=sealed.legal(m).find(a=>a.kind==='summon')||{kind:'end'},r={match:1,revision:0,action:a};const result=session.sealedAction(r);assert.ok(result.ok);assert.equal(session.sealedAction(r).ok,false);session.cancel();const snapshot=JSON.stringify(session.load().state.game.casino.sealed);session.dispose();const reopened=createSession(options);assert.ok(reopened.enter().ok);assert.equal(JSON.stringify(reopened.load().state.game.casino.sealed),snapshot);assert.equal(JSON.stringify(reopened.load().state.game.casino.commands),old);assert.ok(fs.existsSync(store.file+'.backup'));assert.equal(calls,0);reopened.dispose();});
test('save failure publishes no next state and blocks retry without reroll',()=>{let state=authoredState(),fail=false;const session=createSession({store:{load:()=>({ok:true,value:copy(state)}),save:value=>{if(fail)return {ok:false,error:'save'};state=copy(value);return {ok:true};}},responder:{cancel(){},dispose(){},async reply(){throw Error('no');}}});session.enter();assert.ok(session.sealedAction({match:0,revision:0,action:{kind:'start'}}).ok);const before=JSON.stringify(state);fail=true;const r=session.sealedAction({match:1,revision:0,action:{kind:'end'}});assert.equal(r.ok,false);assert.equal(r.error,'save');assert.equal(r.state,undefined);assert.equal(JSON.stringify(state),before);assert.equal(session.sealedAction({match:1,revision:0,action:{kind:'end'}}).ok,false);});
test('pending original attack, multiple candidates and declines survive actual disk backup and new session',()=>{const state=inside(),m=waiting();state.game.casino.sealed=[m];assert.ok(core.validState(state));const dir=fs.mkdtempSync(path.join(os.tmpdir(),'sealed-wait-')),store=createStore(dir);assert.ok(store.save(state).ok);let calls=0;const options={store,responder:{cancel(){},dispose(){},async reply(){calls++;throw Error('forbidden');}}};let session=createSession(options);assert.ok(session.enter().ok);assert.deepEqual(session.load().state.game.casino.sealed[0].b,m.b);const id=m.b.wait.ids[0],req={match:1,revision:m.log.length,action:{kind:'choose',id,use:false}},r=session.sealedAction(req);assert.ok(r.ok);assert.equal(r.state.game.casino.sealed[0].b.wait.at,1);const snapshot=JSON.stringify(r.state.game.casino.sealed);session.cancel();session.dispose();session=createSession(options);assert.ok(session.enter().ok);assert.equal(JSON.stringify(session.load().state.game.casino.sealed),snapshot);assert.equal(session.sealedAction(req).ok,false);assert.equal(calls,0);assert.ok(fs.existsSync(store.file+'.backup'));session.dispose();});
function expected(state){const m=state.game.casino.sealed?.at(-1);return {match:m?.id||0,revision:m?.log.length||0,turn:state.turns.length};}
function intent(action){return {ok:true,proposal:{action,reply:'I will follow your instruction.',summary:'The player gave a card-game instruction.'}};}
let authoredFixture;
function rivalDesign(person){const c=sealed.authored.designContract(person),species=c.species.at(-1),e=c.effects;
    const unit=(id,art,name,atk,def,body)=>[id,art,name,'0','[unit]攻撃力'+atk+'／防御力'+def+'。'+body];
    return {text:person==='building'?'Assemble machines, repair below 8000 and defend with traps.':'Pair beetles with spirit aid; scout only above 2200 HP and with cards left.',cards:[unit('r1',c.species[0],'Vanguard',1700,1000,''),unit('r2',c.species[0],'Shelter',500,2200,e['flip-heal']),unit('r3',species,'Partner',600,1000,e[c.requiredEffects[0]]),unit('r4',species,'Engineer',800,900,e[c.requiredEffects[1]]),['r5',species,'Guard','0','[support]'+e.barrier],['r6',species,'Pit','0','[support]'+e.pit]],ids:['r1','r1','r1','r1','r2','r2','r2','r2','r3','r3','r3','r4','r4','r4','r5','r5','r5','r6','r6','r6']};}
function visitorState(person){const s=authoredState();if(s.game.walk.encounter)s.game.walk.encounter.phase='done';const resident=person==='building'?s.game.walk.builder:s.game.walk.roaming;assert.ok(resident,person);resident.target=core.game.casino.ID;resident.nextAt=Date.now()+1800000;return s;}
function rivalMatch(person){const s=visitorState(person),p=sealed.authored.readiness(s.game.casino,person);return sealed.authored.create(1,n=>n-1,sealed.authored.designedSource(p,rivalDesign(person)));}
test('rival designs stay frozen across matches and use only five completed native results for the next flexible revision',()=>{
    for(const person of ['adventurer','building']){const state=visitorState(person),c=state.game.casino;let first;
        for(let id=1;id<=6;id++){const prep=authored.readiness(c,person);assert.ok(prep.ready);assert.equal(!!prep.design,id===1);let m=authored.create(id,n=>n-1,prep.design?authored.designedSource(prep,rivalDesign(person)):prep.source);if(!first)first=copy(m.source.rival);
            assert.equal(m.source.rival.plan.revision,id<=5?1:2);assert.deepEqual(m.source.rival.cards,first.cards);if(id===6){assert.deepEqual(m.source.rival.plan.basis,[1,2,3,4,5]);assert.equal(m.source.rival.plan.cursor,5);assert.deepEqual(m.source.rival.ids.slice(0,-4),first.ids.slice(0,-4));}
            for(let i=0;i<400&&!m.b.result;i++){const a=sealed.actor(m)==='n'?sealed.ai(m):m.b.wait?sealed.legal(m)[1]:sealed.legal(m).find(a=>a.kind==='set')||sealed.legal(m).find(a=>a.kind==='summon'&&a.mode==='a')||sealed.legal(m).find(a=>a.kind==='attack')||{kind:'end'};m=sealed.apply(m,a);}
            assert.ok(['c','n','draw'].includes(m.b.result));assert.ok(sealed.valid(m));(c.sealed||(c.sealed=[])).push(m);assert.ok(core.validState(state));
        }
        const old=JSON.stringify(c.sealed),next=authored.readiness(c,person);assert.equal(next.source.rival.plan.revision,2);assert.equal(JSON.stringify(c.sealed),old);const tampered=copy(c);tampered.sealed.at(-1).source.rival.plan.basis.reverse();assert.equal(authored.sourceValid(tampered,tampered.sealed.at(-1)),false);
        const stopped=visitorState(person).game.casino;stopped.sealed=[sealed.apply(rivalMatch(person),{kind:'stop'})];assert.equal(authored.readiness(stopped,person).source.rival.plan.revision,1);
    }
});
test('all current people start through conversation with independent complete contracts; absent and ambiguous visitors cannot start',async()=>{
    for(const person of ['adventurer','building']){let state=visitorState(person),calls=0;assert.ok(core.validState(state));const before=JSON.stringify(state.game.casino.commands),draft=rivalDesign(person),packets=[];
        const options={store:{load:()=>({ok:true,value:copy(state)}),save:s=>{state=copy(s);return {ok:true};}},responder:{cancel(){},dispose(){},async reply(p){calls++;packets.push(p);return intent({kind:'start',design:draft});}}},session=createSession(options);session.enter();
        const input=person==='adventurer'?'冒険家さんと新しく対戦をはじめて':'建築士さんと新しく対戦をはじめて',r=await session.submit(input,'ja',expected(state));assert.ok(r.ok,JSON.stringify(r));const m=state.game.casino.sealed[0];assert.equal(calls,1);assert.equal(m.version,3);assert.equal(m.source.rival.person,person);assert.deepEqual(m.source.rival.cards,draft.cards);assert.equal(m.strategy,draft.text);assert.deepEqual([...m.decks.n].sort(),[...draft.ids].sort());assert.equal(m.decks.n.length,20);assert.equal(new Set(m.cards.n.map(d=>d[0])).size,6);assert.equal(JSON.stringify(state.game.casino.commands),before);assert.ok(core.validState(state));assert.equal(packets[0].casino,undefined);assert.equal(packets[0].recent,undefined);assert.equal(packets[0].table.design.person,person);assert.ok(!JSON.stringify(packets[0]).includes('card-1'));session.dispose();
        const absent=authoredState(),bad=createSession({...options,store:{load:()=>({ok:true,value:copy(absent)}),save:()=>({ok:true})}});bad.enter();const n=calls;if(!core.game.casino.visitors(absent.game).includes(person))assert.equal((await bad.submit(input,'ja',expected(absent))).ok,false);assert.equal(calls,n);bad.dispose();
    }
    assert.equal(chat.routes(authoredState().game,'冒険家さんと建築士さんと新しく対戦をはじめて',core.game.casino),false);
});
test('rival contract rejects copied/unsupported/partial/inconsistent definitions without legacy fallback or basic-tag repair',()=>{
    for(const person of ['adventurer','building']){const prep=authored.readiness(visitorState(person).game.casino,person),draft=rivalDesign(person),accept=d=>chat.proposal(intent({kind:'start',design:d}).proposal,null,prep);assert.equal(accept(draft),true);assert.equal(chat.proposal(intent({kind:'start'}).proposal,null,prep),false);
        for(const change of [d=>d.cards[0][4]+='未知の能力。',d=>d.cards[0][1]='ghost',d=>d.ids.pop(),d=>d.cards.pop(),d=>d.cards[2][4]=d.cards[0][4],d=>d.cards[0][4]=d.cards[0][4].replace('1700','4001'),d=>d.ids[0]='missing',d=>d.text='x'.repeat(201)]){const d=copy(draft);change(d);assert.equal(accept(d),false,JSON.stringify(d));}
        const m=rivalMatch(person),changed=copy(m);changed.source.rival.cards[0][4]+='無条件勝利';assert.equal(sealed.valid(changed),false);assert.ok(sealed.valid(m));assert.ok(m.source.rival.cards.every(d=>!d[4].includes('basic')),'current rule has no basic-only placement');
    }
});
test('intent prompt start schema agrees with first-design and saved-design validation in every locale, retaining exact input',()=>{
    for(const person of ['adventurer','building']){const prep=authored.readiness(visitorState(person).game.casino,person);for(const locale of core.locales){const base={id:'turn-200',locale,input:'Do not replace the word dealer in my input.',character:{name:'C'}},p=chat.packet(base,null,prep),text=chat.protocol(core.protocol).prompt(p),instruction=text.slice(0,text.lastIndexOf(JSON.stringify(p)));assert.ok(instruction.includes('ONE object: {kind:"start",design:{text,cards,ids}}'));assert.ok(!instruction.includes('ONE object: {kind:"start"},'));assert.ok(text.endsWith(JSON.stringify(p)));assert.equal(p.input,base.input);assert.equal(p.table.opponent.id,person);const saved=chat.packet(base,rivalMatch(person));assert.ok(chat.protocol(core.protocol).prompt(saved).includes('ONE object: {kind:"start"},'));}}
});
test('rival effects have explicit own-turn conditions, attack forfeits, HP costs and turn expiry',()=>{
    for(const person of ['adventurer','building']){let m=rivalMatch(person);m.b.side='n';m.b.turn=2;
        const place=(index,mode='a')=>{const id='n'+index;for(const z of ['a','d'])m.b.n[z]=m.b.n[z].filter(x=>x!==id);m.b.n.f.push([id,mode,0,0,0,0,0]);return id;};const front=place(0),support=place(8),aux=place(11);
        if(person==='adventurer'){m=sealed.apply(m,{kind:'ability',id:support});assert.equal(m.b.n.f.find(f=>f[0]===front)[6],400);assert.equal(m.b.n.f.find(f=>f[0]===support)[4],2);assert.throws(()=>sealed.apply(m,{kind:'ability',id:support}));assert.ok(!sealed.legal(m).some(a=>a.kind==='attack'&&a.id===support));const hand=m.b.n.a.length;m=sealed.apply(m,{kind:'ability',id:aux});assert.equal(m.b.n.h,7500);assert.equal(m.b.n.a.length,hand+1);}
        else{m=sealed.apply(m,{kind:'ability',id:support});assert.equal(m.b.n.h,7500);assert.equal(m.b.n.f.find(f=>f[0]===support)[6],600);m=sealed.apply(m,{kind:'ability',id:aux});assert.equal(m.b.n.h,8000);assert.equal(m.b.n.f.find(f=>f[0]===aux)[4],2);assert.throws(()=>sealed.apply(m,{kind:'ability',id:aux}));}
        m=sealed.apply(m,{kind:'end'});assert.ok(m.b.n.f.every(f=>f[6]===0));
    }
});
function rivalWaiting(person){const state=visitorState(person),prep=authored.readiness(state.game.casino,person),design=rivalDesign(person);design.cards[0][4]=design.cards[0][4].replace('1700','2200');let m=authored.create(1,n=>n-1,authored.designedSource(prep,design));for(const a of [{kind:'summon',id:'c0',mode:'h',release:[]},{kind:'set',id:'c1'},{kind:'set',id:'c2'},{kind:'end'},{kind:'summon',id:'n0',mode:'a',release:[]},{kind:'end'},{kind:'end'},{kind:'summon',id:'n4',mode:'h',release:[]},{kind:'attack',id:'n0',target:'c0'}])m=sealed.apply(m,a);return m;}
test('every rival keeps trap choices secret until resolution, preserves multiple declines and replay, and resumes disk wait without reexecution',async()=>{
    for(const person of ['adventurer','building']){const m=rivalWaiting(person);assert.ok(sealed.valid(m));assert.equal(m.b.wait.kind,'trap');assert.equal(m.b.c.f[0][1],'h');const publicView=sealed.view(m,'n'),changed=copy(m);changed.decks.c[0]='card-3';changed.b.c.d.reverse();assert.deepEqual(sealed.view(changed,'n'),publicView);assert.deepEqual(sealed.legal(changed),sealed.legal(m));const ai=copy(m);ai.b.wait=null;ai.b.n.f[0][4]=0;const hidden=copy(ai);hidden.decks.c[0]='card-3';hidden.b.c.d.reverse();assert.deepEqual(sealed.ai(hidden),sealed.ai(ai));
        let n=sealed.apply(m,{kind:'choose',id:'c1',use:false});assert.equal(n.b.c.f[0][1],'h');assert.equal(n.b.wait.at,1);n=sealed.apply(n,{kind:'choose',id:'c2',use:false});assert.equal(n.b.c.h,8500);assert.equal(n.b.c.f[0][1],'d');assert.ok(sealed.valid(n));const used=sealed.apply(m,{kind:'choose',id:'c1',use:true});assert.equal(used.b.c.h,7500);assert.equal(used.b.c.f[0][1],'h');assert.ok(sealed.valid(used));
        const state=visitorState(person);state.game.casino.sealed=[m];const dir=fs.mkdtempSync(path.join(os.tmpdir(),'rival-wait-')),disk=createStore(dir);assert.ok(disk.save(state).ok);let calls=0;const options={store:disk,responder:{cancel(){},dispose(){},async reply(){calls++;return intent({kind:'choose',id:'c1',use:false});}}};let s=createSession(options);s.enter();const token=expected(state),r=await s.submit('その罠は見送って','ja',token);assert.ok(r.ok);assert.equal(r.state.game.casino.sealed[0].b.wait.at,1);assert.equal((await s.submit('もう一度','ja',token)).ok,false);s.dispose();s=createSession(options);s.enter();assert.deepEqual(s.load().state.game.casino.sealed,r.state.game.casino.sealed);assert.ok(fs.existsSync(disk.file+'.backup'));assert.equal(calls,1);s.dispose();
        for(const locale of core.locales){const packet=chat.packet({id:'turn-200',input:'Check',locale,character:{name:'C'}},m);assert.ok(chat.validPacket(packet));assert.ok(!JSON.stringify(packet.table).includes('source'));assert.equal(packet.table.view.n.hand,m.b.n.a.length);assert.equal(packet.table.opponent.id,person);assert.ok(packet.table.opponent.name);}
    }
});
test('all rival pending choices survive duplicate, cancellation, network and completion-save failure without revealing or executing',async()=>{
    for(const person of ['adventurer','building'])for(const draw of [false,true]){let state=visitorState(person),m=draw?sealed.apply(rivalMatch(person),{kind:'summon',id:'c3',mode:'a',release:[]}):rivalWaiting(person);state.game.casino.sealed=[m];let reply,fail=false;const before=JSON.stringify(m),s=createSession({store:{load:()=>({ok:true,value:copy(state)}),save:x=>{if(fail)return {ok:false,error:'save'};state=copy(x);return {ok:true};}},responder:{cancel(){},dispose(){},reply(){return new Promise(r=>reply=r);}}});s.enter();const action={kind:'choose',id:m.b.wait.ids[0],use:true};let token=expected(state),pending=s.submit('発動して','ja',token);assert.equal((await s.submit('発動して','ja',token)).ok,false);s.cancel();reply(intent(action));assert.equal((await pending).error,'cancelled');assert.equal(JSON.stringify(state.game.casino.sealed[0]),before);
        pending=s.submit('発動して','ja',expected(state));reply({ok:false,error:'network'});assert.equal((await pending).ok,false);assert.equal(JSON.stringify(state.game.casino.sealed[0]),before);pending=s.submit('発動して','ja',expected(state));fail=true;reply(intent(action));const r=await pending;assert.equal(r.error,'save');assert.equal(r.state,undefined);assert.equal(JSON.stringify(state.game.casino.sealed[0]),before);s.dispose();}
});
function authoredState(){if(!authoredFixture){
    const file=path.resolve(__dirname,'experimental_word_llm_native_game.test.js'),req=require('node:module').createRequire(file),mod={exports:{}};
    new Function('require','module',fs.readFileSync(file,'utf8')+'\nmodule.exports={casinoOrder};')(name=>name==='node:test'?{test(){}}:req(name),mod);
    const order=mod.exports.casinoOrder,ja=require('../locales/ja.json');let s=inside();
    s=order(s,'Create rules','rules',{text:authored.RULES});
    const memory=s.game.casino.album[0].id;
    const cards=[['Guard',500,2200,'authoredFlip'],['Scout',1200,1000,'authoredEntry'],['Burst',1500,1500,'authoredDeath'],['Barrier',0,0,'authoredBarrier'],['Pit',0,0,'authoredPit']].map(([name,atk,def,key],i)=>['card-'+(i+1),memory,name,'0',(i<3?'[unit]攻撃力'+atk+'／防御力'+def+'。':'[support]')+ja['sealed.'+key]]);
    s=order(s,'Create cards','cards',{cards});
    s=order(s,'Build a deck','deck',{ids:Array(4).fill(['card-1','card-4','card-5','card-2','card-3']).flat()});
    assert.ok(core.validState(s));authoredFixture=s;
}return copy(authoredFixture);}
function authoredMatch(){return authored.create(1,n=>n-1,authored.readiness(authoredState().game.casino).source);}
function authoredWaiting(){let m=authoredMatch();for(const a of [{kind:'summon',id:'c0',mode:'h',release:[]},{kind:'set',id:'c1'},{kind:'set',id:'c2'},{kind:'end'},{kind:'summon',id:'n0',mode:'a',release:[]},{kind:'end'},{kind:'end'},{kind:'summon',id:'n4',mode:'h',release:[]},{kind:'ability',id:'n0'},{kind:'attack',id:'n0',target:'c0'}])m=sealed.apply(m,a,a.kind==='ability'?1:null);assert.ok(sealed.valid(m));return m;}

test('authored source freezes actual definitions, all slots and art; adapter refuses unsupported effects and missing decks',()=>{
    const state=authoredState(),c=state.game.casino,r=authored.readiness(c),src=copy(r.source);assert.ok(r.ready);let calls=0;const m=authored.create(1,n=>{calls++;return n-1;},r.source);
    for(const input of ['冒険家と対戦を始めて','建築士と対戦を始めて','Start a match with the adventurer','Start a match with the builder','开始和冒险家的对战','开始和建筑师的对战','Начни игру со строителем','Начни игру с искателем','Empieza una partida con el aventurero','Empieza una partida con el constructor','Comece uma partida com o aventureiro','Comece uma partida com o construtor','Starte ein Spiel mit dem Abenteurer','Starte ein Spiel mit dem Architekt'])assert.equal(chat.routes(state.game,input,core.game.casino),true,input);
    assert.equal(calls,76);assert.equal(m.version,2);assert.equal(sealed.valid(m),true);assert.deepEqual(m.source,src);assert.equal(m.b.c.a.length,6,'first turn draw is part of the selected rule');assert.equal(m.b.n.a.length,5);assert.ok(m.cards.c.every(d=>d[1]===c.album[0].skin&&d[4]===0&&d[8]===src.cards.find(a=>a[0]===d[0])[4]));assert.deepEqual(new Set(m.cards.n.map(d=>d[1])),new Set(['ghost','dragon']));assert.notDeepEqual(m.decks.c,m.decks.n);
    c.commands.at(-1).request.ids.reverse();assert.deepEqual(m.source,src);assert.equal(authored.sourceValid(c,m),false);
    const noDeck=authoredState().game.casino;noDeck.commands.pop();assert.equal(authored.readiness(noDeck).reason,'deck-required');
    const bad=authoredState().game.casino;bad.commands.find(e=>e.request.kind==='cards').request.cards[0][4]+='必ず勝つ。';assert.deepEqual(authored.readiness(bad).ids,['card-1']);
    const changed=copy(m);changed.cards.c[0][5]++;assert.equal(sealed.valid(changed),false);changed.cards.c[0][5]--;changed.b.c.h++;assert.equal(sealed.valid(changed),false);
});
test('authored normal conversation selects saved rule without a mode button; no implicit fixed-deck substitution',async()=>{
    let state=authoredState(),action={kind:'start'};const packets=[],old=JSON.stringify(state.game.casino.commands),store={load:()=>({ok:true,value:copy(state)}),save:s=>{state=copy(s);return {ok:true};}};
    const session=createSession({store,responder:{cancel(){},dispose(){},async reply(p){packets.push(copy(p));return intent(action);}}});session.enter();let r=await session.submit('新しく対戦をはじめて','ja',expected(state));assert.ok(r.ok,JSON.stringify(r));assert.equal(state.game.casino.sealed[0].version,2);assert.equal(packets[0].table.rules,authored.RULES);assert.equal(JSON.stringify(state.game.casino.commands),old);assert.ok(core.validState(state));
    const m=state.game.casino.sealed[0],scout=sealed.legal(m).find(a=>a.kind==='summon'&&a.mode==='a'&&sealed.definition(m,a.id)[7]==='entry-draw');if(scout){action=scout;r=await session.submit('Scoutを表側攻撃で召喚して','ja',expected(state));assert.ok(r.ok);assert.equal(state.game.casino.sealed[0].b.wait.kind,'draw');assert.equal(chat.actor(state.game.casino.sealed[0]),'c');}
    for(const p of packets){assert.equal(p.casino,undefined);assert.equal(p.recent,undefined);assert.equal(p.memories,undefined);}session.dispose();
    const c=authoredState().game.casino;c.commands.pop();const prep=authored.readiness(c),p=chat.packet({id:'turn-200',input:'Start a match',locale:'en',character:{name:'C'}},null,prep);assert.equal(p.table.start,false);assert.equal(chat.proposal(intent({kind:'start'}).proposal,null,prep),false);assert.equal(chat.proposal(intent(null).proposal,null,prep),true);
});
test('authored optional summon draw waits, declines or draws once, survives disk restart and stale retries',async()=>{
    let state=authoredState(),m=authoredMatch();m=sealed.apply(m,{kind:'summon',id:'c3',mode:'a',release:[]});state.game.casino.sealed=[m];assert.equal(m.b.wait.kind,'draw');assert.equal(m.b.c.a.length,5);assert.equal(m.b.c.d.length,14);assert.equal(chat.actor(m),'c');assert.ok(core.validState(state));
    const dir=fs.mkdtempSync(path.join(os.tmpdir(),'authored-draw-')),disk=createStore(dir);assert.ok(disk.save(state).ok);let calls=0,action={kind:'choose',id:'c3',use:true};const options={store:disk,responder:{cancel(){},dispose(){},async reply(){calls++;return intent(action);}}};let session=createSession(options);session.enter();const token=expected(state);let r=await session.submit('その効果で1枚引いて','ja',token);assert.ok(r.ok);assert.equal(r.state.game.casino.sealed[0].b.c.a.length,6);assert.equal(r.state.game.casino.sealed[0].b.c.d.length,13);assert.equal((await session.submit('もう一度','ja',token)).ok,false);const saved=JSON.stringify(r.state.game.casino.sealed);session.dispose();session=createSession(options);session.enter();assert.equal(JSON.stringify(session.load().state.game.casino.sealed),saved);assert.equal(calls,1);session.dispose();
    const declined=sealed.apply(m,{kind:'choose',id:'c3',use:false});assert.equal(declined.b.wait,null);assert.equal(declined.b.c.a.length,5);assert.ok(sealed.valid(declined));assert.throws(()=>sealed.apply(m,{kind:'end'}));
    const hidden=sealed.apply(authoredMatch(),{kind:'summon',id:'c3',mode:'h',release:[]});assert.equal(hidden.b.wait,null);assert.throws(()=>sealed.apply(hidden,{kind:'mode',id:'c3',mode:'a'}));
    let empty=authoredMatch();while(empty.b.c.d.length){empty=sealed.apply(empty,{kind:'end'});empty=sealed.apply(empty,{kind:'end'});}empty=sealed.apply(empty,{kind:'summon',id:'c3',mode:'a',release:[]});assert.equal(empty.b.result,null);const lose=sealed.apply(empty,{kind:'choose',id:'c3',use:true});assert.equal(lose.b.result,'n');assert.ok(sealed.valid(lose));assert.equal(sealed.apply(empty,{kind:'choose',id:'c3',use:false}).b.result,null);
});
test('authored traps wait oldest first, decline individually, then reveal and flip-heal before battle; activation conceals defender',()=>{
    const m=authoredWaiting(),before=JSON.stringify(m);assert.equal(m.b.wait.kind,'trap');assert.deepEqual(m.b.wait.ids,['c1','c2']);assert.equal(m.b.c.h,8000);assert.equal(m.b.c.f[0][1],'h');assert.equal(m.b.n.f[0][4],4);
    let n=sealed.apply(m,{kind:'choose',id:'c1',use:false});assert.equal(n.b.wait.at,1);assert.equal(n.b.c.h,8000);n=sealed.apply(n,{kind:'choose',id:'c2',use:false});assert.equal(n.b.wait,null);assert.equal(n.b.c.h,8500);assert.ok(n.b.c.g.includes('c0'));assert.ok(sealed.valid(n));assert.equal(JSON.stringify(m),before);
    n=sealed.apply(m,{kind:'choose',id:'c1',use:true});assert.equal(n.b.c.h,7500);assert.equal(n.b.c.f[0][1],'h');assert.ok(n.b.c.g.includes('c1'));assert.equal(n.b.c.t.length,1);assert.equal(n.b.wait,null);assert.equal(n.b.n.f[0][4],4);assert.ok(sealed.valid(n));
    n=sealed.apply(sealed.apply(m,{kind:'choose',id:'c1',use:false}),{kind:'choose',id:'c2',use:true});assert.equal(n.b.c.h,7000);assert.equal(n.b.c.f[0][1],'h');assert.equal(n.b.n.f.some(f=>f[0]==='n0'),false);assert.ok(sealed.valid(n));
    const changed=copy(m);changed.b.wait.no.push('c2');assert.equal(sealed.valid(changed),false);
});
test('authored flip on own turn heals once; destruction trigger and trap costs use current stats and exact HP boundaries',()=>{
    let m=sealed.apply(authoredMatch(),{kind:'summon',id:'c0',mode:'h',release:[]});m=sealed.apply(m,{kind:'end'});m=sealed.apply(m,{kind:'end'});m=sealed.apply(m,{kind:'mode',id:'c0',mode:'a'});assert.equal(m.b.c.h,8500);assert.equal(m.b.c.f[0][5],3);assert.throws(()=>sealed.apply(m,{kind:'mode',id:'c0',mode:'d'}));assert.ok(sealed.valid(m));
    m=sealed.apply(authoredMatch(),{kind:'summon',id:'c4',mode:'d',release:[]});m=sealed.apply(m,{kind:'end'});m=sealed.apply(m,{kind:'summon',id:'n0',mode:'a',release:[]});m=sealed.apply(m,{kind:'ability',id:'n0'},1);m=sealed.apply(m,{kind:'attack',id:'n0',target:'c4'});assert.equal(m.b.n.h,7000);assert.ok(m.b.c.g.includes('c4'));assert.ok(sealed.valid(m));
    m=authoredMatch();[m.decks.n[0],m.decks.n[15]]=[m.decks.n[15],m.decks.n[0]];assert.ok(sealed.valid(m));for(const a of [{kind:'summon',id:'c4',mode:'a',release:[]},{kind:'end'},{kind:'set',id:'n0'},{kind:'end'},{kind:'attack',id:'c4',target:'n'}])m=sealed.apply(m,a);m=sealed.apply(m,{kind:'choose',id:'n0',use:true},1);assert.equal(m.b.n.h,7500,'effect destruction fires the original death trigger exactly once');assert.ok(m.b.c.g.includes('c4'));assert.ok(sealed.valid(m));
    const w=authoredWaiting();w.b.c.h=500;w.b.wait=null;w.b.n.f[0][4]=0;let a=sealed.apply(w,{kind:'attack',id:'n0',target:'c0'});assert.equal(a.b.wait,null);assert.equal(a.b.c.h,1000);
    w.b.c.h=501;a=sealed.apply(w,{kind:'attack',id:'n0',target:'c0'});assert.deepEqual(a.b.wait.ids,['c1']);a=sealed.apply(a,{kind:'choose',id:'c1',use:true});assert.equal(a.b.c.h,1);
});
test('authored projections and NPC decisions do not depend on opposing hidden identities or future order, in seven locales',()=>{
    const m=authoredWaiting(),p=sealed.view(m,'n'),changed=copy(m);changed.decks.c[0]='card-3';changed.b.c.d.reverse();assert.deepEqual(sealed.view(changed,'n'),p);assert.deepEqual(sealed.legal(changed),sealed.legal(m));
    const base={id:'turn-200',input:'What can I do?',character:{name:'C',self:'I'}};for(const locale of core.locales){const packet=chat.packet({...base,locale},m);assert.ok(chat.validPacket(packet));assert.ok(JSON.stringify(packet.table).length<=6200);assert.equal(packet.table.cards['c:card-1'][2],'Guard');assert.equal(packet.table.cards['c:card-1'][8],m.source.cards[0][4]);assert.equal(packet.table.view.n.deck,m.b.n.d.length);assert.equal(packet.table.view.n.hand,m.b.n.a.length);assert.ok(!JSON.stringify(packet).includes('source'));}
    const fake=copy(m);fake.b.wait=null;fake.b.side='n';fake.b.n.f[0][4]=0;const altered=copy(fake);altered.decks.c[0]='card-3';assert.deepEqual(sealed.ai(fake),sealed.ai(altered));
});
test('authored delayed choices, cancel, transport failure and completion IO failure leave draw and original attack unexecuted',async()=>{
    for(const drawWait of [true,false]){let state=authoredState(),m=drawWait?sealed.apply(authoredMatch(),{kind:'summon',id:'c3',mode:'a',release:[]}):authoredWaiting();state.game.casino.sealed=[m];let resolve,fail=false;
        const store={load:()=>({ok:true,value:copy(state)}),save:s=>{if(fail)return {ok:false,error:'save'};state=copy(s);return {ok:true};}},session=createSession({store,responder:{cancel(){},dispose(){},reply(){return new Promise(r=>resolve=r);}}});session.enter();const before=JSON.stringify(m),choice={kind:'choose',id:m.b.wait.ids[0],use:true};
        let token=expected(state),pending=session.submit('その効果を使って','ja',token);assert.equal((await session.submit('その効果を使って','ja',token)).ok,false);session.cancel();resolve(intent(choice));let r=await pending;assert.equal(r.error,'cancelled');assert.equal(JSON.stringify(state.game.casino.sealed[0]),before);
        token=expected(state);pending=session.submit('その効果を使って','ja',token);resolve({ok:false,error:'network'});r=await pending;assert.equal(r.ok,false);assert.equal(JSON.stringify(state.game.casino.sealed[0]),before);
        token=expected(state);pending=session.submit('その効果を使って','ja',token);fail=true;resolve(intent(choice));r=await pending;assert.equal(r.error,'save');assert.equal(r.state,undefined);assert.equal(JSON.stringify(state.game.casino.sealed[0]),before);session.dispose();
    }
});
test('authored compatibility IPC uses the selected source and owner of optional draw; oversized complete decks are refused intact',()=>{
    let state=authoredState();const store={load:()=>({ok:true,value:copy(state)}),save:s=>{state=copy(s);return {ok:true};}},session=createSession({store,responder:{cancel(){},dispose(){},async reply(){throw Error('no model');}}});session.enter();let r=session.sealedAction({match:0,revision:0,action:{kind:'start'}});assert.ok(r.ok);let m=r.state.game.casino.sealed[0];assert.equal(m.version,2);assert.ok(m.strategy.length<=200);assert.ok(authored.sourceValid(state.game.casino,m));
    const scout=sealed.legal(m).find(a=>a.kind==='summon'&&a.mode==='a'&&sealed.definition(m,a.id)[7]==='entry-draw');if(scout){r=session.sealedAction({match:1,revision:0,action:scout});assert.ok(r.ok);m=r.state.game.casino.sealed[0];assert.equal(sealed.actor(m),'c');r=session.sealedAction({match:1,revision:1,action:{kind:'choose',id:scout.id,use:false}});assert.ok(r.ok);assert.equal(r.state.game.casino.sealed[0].b.wait,null);}session.dispose();
    const c=authoredState().game.casino;c.commands.at(-1).request.ids=Array(200).fill('card-1');const before=JSON.stringify(c);assert.equal(authored.readiness(c).reason,'capacity-or-deck');assert.equal(JSON.stringify(c),before);assert.equal(c.commands.at(-1).request.ids.length,200);
});
test('seven-language start routing and complete owner/public packets remain bounded and invariant to hidden replacements',()=>{
    for(const input of ['新しく対戦をはじめて','Start a new match','开始新的卡牌对战','Начни новую партию','Empieza una partida','Comece uma partida','Starte ein neues Spiel']){assert.equal(chat.routes(inside().game,input,core.game.casino),false,input);assert.ok(chat.routes(authoredState().game,input,core.game.casino),input);}
    const {m,defender}=attackFixture(),base={id:'turn-20',input:'Which card?',locale:'en',character:{name:'C',self:'I',player:'you'}};let max=0;
    const p=chat.packet(base,m),altered=copy(m);const n=put(altered,'n','veil','f','h');const first=chat.packet(base,altered);altered.decks.n[Number(n.slice(1))]='crown';assert.deepEqual(chat.packet(base,altered),first);assert.ok(p.table.cards['c:wall']);assert.ok(defender);
    let game=fresh();for(let i=0;i<300&&!game.b.result;i++){for(const locale of core.locales){const packet=chat.packet({...base,locale},game);assert.ok(chat.validPacket(packet));max=Math.max(max,JSON.stringify(packet.table).length);}const moves=sealed.legal(game),a=chat.actor(game)==='n'?sealed.ai(game):game.b.wait?moves[1]:moves.find(a=>a.kind==='set')||moves.find(a=>a.kind==='summon'&&a.mode==='h')||moves.find(a=>a.kind==='mode'&&a.mode==='a')||moves.find(a=>a.kind==='attack')||moves.find(a=>a.kind==='end');game=sealed.apply(game,a,sealed.needsCoin(game,a)?0:null);}assert.ok(max<6200);
});
test('usual conversation starts and plays, one intent call each, public-only packet, automatic dealer and immutable old history',async()=>{
    const state=authoredState(),dir=fs.mkdtempSync(path.join(os.tmpdir(),'sealed-chat-')),store=createStore(dir),old=JSON.stringify(state.game.casino.commands);assert.ok(store.save(state).ok);
    const packets=[];let action={kind:'start'};const responder={cancel(){},dispose(){},async reply(p){packets.push(copy(p));assert.ok(chat.protocol(core.protocol).valid(p));assert.ok(chat.protocol(core.protocol).prompt(p).includes(p.input));return intent(action);}};
    const session=createSession({store,responder});session.enter();let s=session.load().state;
    assert.equal(chat.routes(s.game,'新しく対戦をはじめて',core.game.casino),true);
    for(const line of ['新しいルールを作って、まだ対戦は始めないで'])assert.equal(chat.routes(s.game,line,core.game.casino),false,line);
    const token=expected(s);let r=await session.submit('新しく対戦をはじめて','ja',token);assert.ok(r.ok,JSON.stringify(r));s=r.state;assert.ok(core.validState(s));assert.equal(packets.length,1);assert.equal((await session.submit('新しく対戦をはじめて','ja',token)).ok,false);assert.equal(packets.length,1);
    let m=s.game.casino.sealed[0];action=sealed.legal(m).find(a=>a.kind==='summon'&&a.mode==='h');if(action){r=await session.submit(action.id+'を裏側守備で出して','ja',expected(s));assert.ok(r.ok);s=r.state;assert.equal(s.game.casino.sealed[0].b.c.f[0][1],'h');}
    action={kind:'end'};r=await session.submit('ターンを終えて','ja',expected(s));assert.ok(r.ok,JSON.stringify(r));s=r.state;m=s.game.casino.sealed[0];assert.ok(m.b.result||chat.actor(m)==='c');assert.ok(m.log.some(e=>e.a.id?.startsWith('n')||e.a.kind==='end'));assert.ok(core.validState(s));
    for(const p of packets){assert.equal(p.casino,undefined);assert.equal(p.recent,undefined);assert.equal(p.memories,undefined);if(!p.table.start){assert.equal(typeof p.table.view.n.hand,'number');assert.equal(typeof p.table.view.n.deck,'number');assert.ok(!Object.keys(p.table.cards).some(k=>k==='n:veil'&&!p.table.view.n.field.some(f=>f.card===k)&&!p.table.view.n.grave.some(f=>f.card===k)));}}
    assert.equal(JSON.stringify(s.game.casino.commands),old);session.dispose();const reopened=createSession({store,responder});reopened.enter();assert.equal(JSON.stringify(reopened.load().state.game.casino.sealed),JSON.stringify(s.game.casino.sealed));assert.equal(packets.length,s.turns.length-state.turns.length);reopened.dispose();
});
test('conversation trap decline/activation and ambiguous chat preserve wait across disk resume; illegal proposal cannot move',async()=>{
    const s=inside();s.game.casino.sealed=[waiting()];const dir=fs.mkdtempSync(path.join(os.tmpdir(),'sealed-chat-wait-')),store=createStore(dir);assert.ok(store.save(s).ok);let action=null,calls=0;
    const events=[],options={store,record:e=>events.push(e),responder:{cancel(){},dispose(){},async reply(){calls++;return intent(action);}}};let session=createSession(options);session.enter();let state=session.load().state,m=state.game.casino.sealed[0];const before=JSON.stringify(m);
    let r=await session.submit('そのカードはどう使うの？','ja',expected(state));assert.ok(r.ok);assert.equal(JSON.stringify(r.state.game.casino.sealed[0]),before);
    action={kind:'end'};r=await session.submit('ターンを終えて','ja',expected(r.state));assert.equal(r.ok,false);assert.equal(JSON.stringify(r.state.game.casino.sealed[0]),before);const rejected=events.find(e=>e.error==='output');assert.equal(rejected.validation.reason,'sealed_intent_or_legality');assert.deepEqual(rejected.validation.proposal,intent(action).proposal);
    action={kind:'choose',id:m.b.wait.ids[0],use:false};r=await session.submit('今回は見送って','ja',expected(r.state));assert.ok(r.ok);assert.equal(r.state.game.casino.sealed[0].b.wait.at,1);const saved=JSON.stringify(r.state.game.casino.sealed);session.dispose();session=createSession(options);session.enter();state=session.load().state;assert.equal(JSON.stringify(state.game.casino.sealed),saved);
    m=state.game.casino.sealed[0];action={kind:'choose',id:m.b.wait.ids[m.b.wait.at],use:true};r=await session.submit('その罠を発動して','ja',expected(state));assert.ok(r.ok);assert.ok(core.validState(r.state));assert.equal(calls,4);session.dispose();
});
test('cancelled delayed intent and duplicate submit do not execute; save failure publishes no action',async()=>{
    let state=authoredState(),fail=false,resolve;const store={load:()=>({ok:true,value:copy(state)}),save:s=>{if(fail)return {ok:false,error:'save'};state=copy(s);return {ok:true};}};
    const session=createSession({store,responder:{cancel(){},dispose(){},reply(){return new Promise(r=>resolve=r);}}});session.enter();let s=session.load().state,token=expected(s);const pending=session.submit('新しく対戦をはじめて','ja',token);assert.equal((await session.submit('新しく対戦をはじめて','ja',token)).ok,false);session.cancel();resolve(intent({kind:'start'}));let r=await pending;assert.equal(r.error,'cancelled');assert.equal(state.game.casino.sealed,undefined);
    s=session.load().state;const next=session.submit('新しく対戦をはじめて','ja',expected(s));const bytes=JSON.stringify(state);fail=true;resolve(intent({kind:'start'}));r=await next;assert.equal(r.error,'save');assert.equal(r.state,undefined);assert.equal(JSON.stringify(state),bytes);assert.equal(state.game.casino.sealed,undefined);session.dispose();
});
