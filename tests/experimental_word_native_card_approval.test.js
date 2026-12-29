'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {createSession}=require('../scripts/experimental/native_card_approval'),{createStore}=require('../scripts/experimental/native_store');
const core=require('../experimental_word_llm_native_runtime'),casino=core.game.casino;
function fixtures(){const file=path.resolve(__dirname,'experimental_word_llm_native_sealed.test.js'),req=require('node:module').createRequire(file),mod={exports:{}};
    new Function('require','module','__dirname',fs.readFileSync(file,'utf8')+'\nmodule.exports={authoredState,visitorState,rivalDesign,intent};')(id=>id==='node:test'?{test(){}}:req(id),mod,__dirname);return mod.exports;}
function temp(t){const d=fs.mkdtempSync(path.join(os.tmpdir(),'card-approval-'));t.after(()=>fs.rmSync(d,{recursive:true,force:true}));return d;}
const expected=s=>{const m=s.game.casino.sealed?.at(-1);return {match:m?.id||0,revision:m?.log.length||0,turn:s.turns.length};};
const commands={ja:['カードを作って','デッキを組んで'],en:['Create cards','Build a deck'],'zh-CN':['创建卡牌','组建牌组'],ru:['Создай карты','Собери колоду'],'es-ES':['Crea cartas','Construye un mazo'],'pt-BR':['Crie cartas','Monte um baralho'],de:['Erzeuge Karten','Stelle ein Deck zusammen']};
test('ordinary card creation and deck building wait for fee and separate save approval across all people and seven locales',async t=>{
    const f=fixtures();
    for(const person of ['dealer','adventurer','building'])for(const locale of Object.keys(commands)){
        const state=person==='dealer'?f.authoredState():f.visitorState(person);state.locale=locale;const directory=temp(t),store=createStore(directory);assert.ok(store.save(state).ok);let calls=0;
        const responder={cancel(){},dispose(){},async reply(p){calls++;const v=casino.unpackSupply(p.casino)||p.casino,kind=p.input===commands[locale][1]?'deck':'cards';
            return {ok:true,proposal:{reply:'A candidate.',interpretation:{kind:'request',summary:'A card request.'},memories:[],references:[],terms:[],action:null,focus:null,confirmation:null,casino:{kind,quote:p.input,...(kind==='cards'?{cards:[['card-'+v.nextCard,v.album[0][0],'Independent new card','0','[unit]攻撃力1300／防御力1100。']]}:{ids:Array(20).fill(v.cards.at(-1)[0])})}}};}};
        const options={store,responder,clock:()=>0,wallClock:()=>state.game.casino.now+10};let session=createSession(options);assert.ok(session.enter().ok);const words=require('../locales/'+locale+'.json');
        const submit=input=>session.submit(input,locale,expected(session.load().state));
        for(const [index,input]of commands[locale].entries()){
            const before=JSON.stringify(session.load().state.game.casino.commands),count=calls;
            const fee=await submit(input);assert.equal(fee.cardReview?.phase,'fee',JSON.stringify(fee));assert.equal(calls,count);
            const candidate=await submit(words['talk.yes']);assert.equal(candidate.cardReview?.phase,'candidate',JSON.stringify({person,locale,error:candidate.error,reason:candidate.reason,executionReason:candidate.executionReason}));assert.equal(calls,count+1);assert.equal(JSON.stringify(session.load().state.game.casino.commands),before);
            await submit(words['talk.yes']);assert.equal(calls,count+1);assert.equal(JSON.stringify(session.load().state.game.casino.commands),before);
            if(index===0){session.cancel();await new Promise(r=>setImmediate(r));session.dispose();session=createSession(options);session.enter();assert.equal(session.load().cardReview?.phase,'candidate');}
            const approved=await submit(words['talk.command.save']);assert.ok(approved.ok,JSON.stringify(approved));assert.equal(approved.cardReview,null);assert.equal(calls,count+1);assert.notEqual(JSON.stringify(session.load().state.game.casino.commands),before);
            await submit(words['talk.command.save']);session.leave();session.enter();await submit(words['talk.yes']);assert.equal(calls,count+1);
        }
        session.dispose();
    }
});
test('all person starts save the reviewed design first and require a separate explicit match start without a second generation',async t=>{
    const f=fixtures();for(const person of ['dealer','adventurer','building']){
        const state=person==='dealer'?f.authoredState():f.visitorState(person),store=createStore(temp(t));assert.ok(store.save(state).ok);let calls=0;
        const session=createSession({store,clock:()=>0,wallClock:()=>state.game.casino.now+10,responder:{cancel(){},dispose(){},async reply(p){calls++;return f.intent({kind:'start',...(p.table.design?{design:f.rivalDesign(person)}:{})});}}});
        session.enter();const words=require('../locales/en.json'),submit=input=>session.submit(input,'en',expected(session.load().state)),input='Start a card match with '+words[casino.PEOPLE[person].name];
        assert.equal((await submit(input)).cardReview?.phase,'fee');assert.equal(calls,0);
        assert.equal((await submit(words['talk.yes'])).cardReview?.phase,'candidate');assert.equal(calls,1);assert.equal(session.load().state.game.casino.sealed?.length||0,0);
        assert.equal((await submit(words['talk.command.save'])).cardReview?.phase,'saved');assert.equal(session.load().state.game.casino.sealed?.length||0,0);
        await submit(words['talk.yes']);assert.equal(calls,1);assert.equal(session.load().state.game.casino.sealed?.length||0,0);
        const started=await submit(words['cardApproval.startCommand']);assert.ok(started.ok,JSON.stringify(started));assert.equal(session.load().state.game.casino.sealed.length,1);assert.equal(calls,1);session.dispose();
    }
});

test('corrupt approvals fail closed repeatedly, failed generation never retries on a repeated yes, and stopping retains a known candidate',async t=>{
    const f=fixtures(),state=f.authoredState(),directory=temp(t),store=createStore(directory);assert.ok(store.save(state).ok);let calls=0;
    const options={store,clock:()=>0,wallClock:()=>state.game.casino.now+10,responder:{cancel(){},dispose(){},async reply(){calls++;return {ok:false,error:'connection'};}}};
    let session=createSession(options);session.enter();const words=require('../locales/en.json');let submit=input=>session.submit(input,'en',expected(session.load().state));
    assert.equal((await submit('Create cards')).cardReview.phase,'fee');assert.equal(calls,0);
    assert.equal((await submit(words['talk.cancel'])).cardReview,null);assert.equal(calls,0);
    await submit('Create cards');const failed=await submit(words['talk.yes']);assert.equal(failed.ok,false);assert.equal(calls,1);
    assert.equal((await submit(words['talk.yes'])).cardReview.phase,'generating');assert.equal(calls,1);session.dispose();
    session=createSession(options);assert.equal(session.load().cardReview.phase,'generating');assert.equal(calls,1);session.dispose();
    fs.writeFileSync(path.join(directory,'native-card-approval-v1.json'),'broken');session=createSession(options);
    assert.equal(session.load().error,'save');assert.equal(session.load().error,'save');assert.equal((await session.resumeReport()).error,'save');assert.equal(calls,1);session.dispose();
});

test('a world save failure retains the reviewed candidate across restart and adoption never calls the generator again',async t=>{
    const f=fixtures(),state=f.authoredState(),directory=temp(t),store=createStore(directory),save=store.save;assert.ok(store.save(state).ok);let calls=0,fail=false;
    store.save=value=>fail?{ok:false,error:'save'}:save(value);
    const options={store,clock:()=>0,wallClock:()=>state.game.casino.now+10,responder:{cancel(){},dispose(){},async reply(p){calls++;const v=casino.unpackSupply(p.casino)||p.casino;return {ok:true,proposal:{reply:'Candidate',interpretation:{kind:'request',summary:'Cards'},memories:[],references:[],terms:[],action:null,focus:null,confirmation:null,casino:{kind:'cards',quote:p.input,cards:[['card-'+v.nextCard,v.album[0][0],'Kept candidate','0','[unit]攻撃力1300／防御力1100。']]}}};}}};
    let session=createSession(options);session.enter();const words=require('../locales/en.json');let submit=input=>session.submit(input,'en',expected(session.load().state));
    await submit('Create cards');assert.equal((await submit(words['talk.yes'])).cardReview.phase,'candidate');assert.equal(calls,1);
    fail=true;assert.equal((await submit(words['talk.command.save'])).error,'save');session.dispose();fail=false;session=createSession(options);session.enter();
    assert.equal(session.load().cardReview.phase,'candidate');const adopted=await submit(words['talk.command.save']);assert.ok(adopted.ok,JSON.stringify(adopted));assert.equal(calls,1);assert.ok(JSON.stringify(adopted.state.game.casino.commands).includes('Kept candidate'));session.dispose();
});
