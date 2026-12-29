'use strict';
const path=require('node:path');
const {createHash}=require('node:crypto');
const {createCurrentProfiles}=require('../../scripts/experimental/native_store');
const {createSession}=require('../../scripts/experimental/native_card_approval');
const {createClient}=require('../../scripts/experimental/native_shared_client');
const {createVoice}=require('../../scripts/experimental/native_voice');
const {createOperations}=require('./operations');
const {projectState}=require('./projection');
const questions=require('../../experimental_word_start_questions');
const core=require('../../experimental_word_llm_native_runtime');
function createRuntime({directory,catalog,key,responderFactory,peerFactory,voiceKey='',voiceFactory=createVoice,sessionOptions={}}){
    const store=createCurrentProfiles(directory),receipts=createOperations(path.join(directory,'browser-operations.bin'),key);let shared,voice,setupSpecies=null,page=null;
    const world=()=>createHash('sha256').update(store.file).digest('hex');
    const responder=protocol=>responderFactory(protocol,()=>store.file);
    const session=createSession({...sessionOptions,store,responder:responder(require('../../scripts/experimental/native_sealed_chat').protocol(core.protocol)),
        mentorResponder:responder(require('../../scripts/experimental/native_mentor').protocol),practiceResponder:responder(require('../../scripts/experimental/native_practice').protocol),resumeResponder:responder(require('../../scripts/experimental/native_resume').protocol),
        handCapacity:true,speechStyle:species=>voice?.speechStyle(species)||'',sealedDecider:{reply:p=>shared.decide(p),cancel:()=>shared?.cancelDecision(),explain:r=>shared.explain(r)}});
    voice=voiceFactory({directory,session,key:()=>voiceKey});
    shared=createClient({getState:()=>session.load().state,getFile:()=>store.file,catalog,responder:responder(require('../../scripts/experimental/native_shared_cards').protocol),style:s=>voice.speechStyle(s),peerFactory,adoptRule:r=>session.adoptSharedRule(r)});
    session.sharedLine=id=>shared.line(id);session.sharedPlaybackLine=(id,index)=>shared.playbackLine(id,index);
    const cancel=()=>{session.cancel();voice.cancel();shared.cancelDecision();};
    function attach(value){if(!/^[a-f0-9-]{36}$/.test(value))throw Error('input');if(page!==value){cancel();page=value;setupSpecies=null;}return {ok:true};}
    // Restoring the browser page never buys an additional greeting. Existing
    // saved absence facts and pending reviews remain available in the state.
    const methods={load:()=>session.load(),enter:()=>session.enter(),leave:()=>session.leave(),resumeReport:()=>session.load(),characters:()=>session.characters(),
        async create(...a){if(!(await catalog.restore()).ok)return {ok:false,error:'account'};const r=session.create(...a);if(r.ok)setupSpecies=null;return r;},
        async createCharacter(...a){if(!(await catalog.restore()).ok)return {ok:false,error:'account'};const r=session.createCharacter(...a);if(r.ok)setupSpecies=null;return r;},
        prepare:a=>session.prepare(a),selectCharacter:id=>{setupSpecies=null;return session.selectCharacter(id);},warmup:()=>({ok:true}),pulse:v=>session.pulse(v),setLocale:l=>session.setLocale(l),
        voiceSetup(a){setupSpecies=null;if(a===null)return {ok:true};if(!questions.validAnswers(a))return {ok:false,error:'input'};setupSpecies=questions.resolve(a).appearance;return {ok:true};},
        submit:(...a)=>session.submit(...a),referenceView:r=>session.referenceView(r),
        sharedCards(op,arg){
            // Do not expose legacy arbitrary external URL/capability transports
            // as a server-side URL fetch facility. Normal catalog/peer works.
            if(!['talk','view','catalog-rules','catalog-lobbies','world-rules','publish-rule','adopt-rule','lobby-create','lobby-join','lobby-status','lobby-ready','lobby-start','lobby-connect','lobby-close','control','generate','candidate','approve-candidate','discard-candidate','preview','status','next','ack','pause','resume','peer-reconnect','peer-status','presentation','allowance','leave'].includes(op))return {ok:false,error:'input'};
            return shared.invoke(op,arg);
        },cancel:()=>{cancel();return {ok:true};},mentorStart:l=>session.mentorStart(l),mentorIntro:id=>session.mentorIntro(id),mentorNext:(...a)=>session.mentorNext(...a),practiceNext:id=>session.practiceNext(id),storageRotate:id=>session.storageRotate(id),sealedAction:r=>session.sealedAction(r),sealedNext:r=>session.sealedNext(r),
        mentorStop:()=>{session.mentorStop();voice.cancel();return {ok:true};},voiceLoad:()=>voice.load(),
        voiceSave(v){if(!setupSpecies)return {ok:false,error:'input'};const p=voice.load();if(!p.ok)return p;
            if([...new Set([...Object.keys(p.value.voices),...Object.keys(v?.voices||{})])].some(id=>id!==setupSpecies&&p.value.voices[id]!==v?.voices?.[id]))return {ok:false,error:'input'};return voice.saveSelection(v);},
        voiceGenerate:r=>['preview','design','replicate'].includes(r?.kind)&&(!setupSpecies||r.kind!=='preview'&&r.species!==setupSpecies)?{ok:false,error:'input'}:voice.generateSelection(r),
        voiceCancel:()=>{voice.cancel();return {ok:true};}
    };
    const free=new Set(['load','characters','warmup','pulse','voiceLoad','referenceView','cancel','mentorStop','voiceCancel']);
    const readShared=new Set(['view','catalog-rules','catalog-lobbies','world-rules','candidate','preview','status','lobby-status','peer-status','presentation','pause','leave']);
    async function invoke(id,method,args,clientPage){
        if(clientPage!==page||!page)return {ok:false,error:'stale'};
        if(!Object.hasOwn(methods,method))return {ok:false,error:'input'};
        const execute=async()=>{
            const r=await methods[method](...args);if(!r||typeof r!=='object')return {ok:true};
            const result=structuredClone(r);if(result.audio)result.audio=Array.from(result.audio);
            // Avoid copying whole world saves into every HTTP receipt. Replays
            // only return a world if its exact recorded revision is still current.
            if(result.state)result.state={browserRevision:result.state.revision,browserWorld:world()};return result;
        };
        let result;
        if(free.has(method)||method==='sharedCards'&&readShared.has(args[0]))result=await execute();
        else{
            // Account-wide IDs also cover creation and selection of new worlds.
            session.load();
            result=await receipts.invoke(id,method,args,execute);
        }
        if(page!==clientPage)return {ok:false,error:'stale'};
        if(result.state&&Object.hasOwn(result.state,'browserRevision')){
            const current=session.load();if(!current.ok||world()!==result.state.browserWorld||current.state?.revision!==result.state.browserRevision)return {ok:false,error:'stale'};result.state=projectState(current.state);
        }
        return result;
    }
    return {invoke:(...args)=>responderFactory.withReceipt?responderFactory.withReceipt(()=>invoke(...args)):invoke(...args),attach,disconnect(){cancel();},dispose(){cancel();shared.dispose();session.dispose();voice.dispose();}};
}
module.exports={createRuntime};
