'use strict';
const fs = require('node:fs'), path = require('node:path');
const base = require('../../experimental_word_llm_native');
const core = require('../../experimental_word_llm_native_runtime');
const sealed = require('../../experimental_word_llm_native_sealed');
const sealedChat = require('./native_sealed_chat');
const sealedPresentation = require('./native_sealed_presentation');
const MAX_BYTES = 16*1024*1024;
const CURRENT_SAVE_GENERATION='native-storage-v1';
function rejectedResult(result,packet){
    if(!result.ok)return null;
    try{const text=JSON.stringify(result.proposal);if(typeof text!=='string')return {reason:'schema',proposal:null};
        return {reason:packet?.stage?'schema_practice_or_context':core.resultFailure(result.proposal,packet),proposal:text.length<=12000?JSON.parse(text):null,
            ...(text.length>12000?{omitted:'size'}:{})};
    }catch(_){return {reason:'schema',proposal:null};}
}
function rejectedSealed(result,cancelled){
    if(!result.ok)return null;
    try{const text=JSON.stringify(result.proposal);return {reason:cancelled?'cancelled':'sealed_intent_or_legality',proposal:typeof text==='string'&&text.length<=12000?JSON.parse(text):null,...(text?.length>12000?{omitted:'size'}:{})};}
    catch(_){return {reason:'sealed_intent_or_legality',proposal:null};}
}
// The player retired all pre-storage saves. Production can only enumerate this
// new generation. Voice preferences and original playtest evidence stay outside.
function createCurrentProfiles(directory){return createProfiles(path.join(directory,CURRENT_SAVE_GENERATION));}
function createStore(directory) {
    fs.mkdirSync(directory,{recursive:true});
    const file=path.join(directory,'native-memory.json'), backup=file+'.backup', temp=file+'.tmp';
    let blocked=false;
    const validator=core.createValidator();
    function load() {
        validator.clear();
        try {
            if (!fs.existsSync(file)) {
                if (fs.existsSync(backup)) throw Error('missing');
                return {ok:true,value:null};
            }
            if (fs.statSync(file).size > MAX_BYTES) throw Error('size');
            const value=JSON.parse(fs.readFileSync(file,'utf8'));
            if (!validator.validState(value)) throw Error('invalid');
            return {ok:true,value};
        } catch (error) { validator.clear();blocked=true; return {ok:false,error:'save',reason:error instanceof SyntaxError?'invalid':['invalid','size','missing'].includes(error.message)?error.message:'io',code:error.code||null}; }
    }
    function save(value) {
        if (blocked) return {ok:false,error:'save',reason:'blocked'};
        let validating=true;
        try {
            if(!validator.validState(value))return {ok:false,error:'save',reason:'invalid'};
            const data=JSON.stringify(value);
            if (Buffer.byteLength(data) > MAX_BYTES) throw Error('size');
            validating=false;
            const fd=fs.openSync(temp,'w');
            try { fs.writeFileSync(fd,data,'utf8'); fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
            if (fs.existsSync(file)) fs.copyFileSync(file,backup);
            fs.renameSync(temp,file);
            return {ok:true};
        } catch (error) { validator.clear();return {ok:false,error:'save',reason:error.message==='size'?'size':validating?'invalid':'io',code:error.code||null}; }
    }
    return {load,save,file};
}
function createProfiles(directory){
    const root=path.join(directory,'native-characters'),pointer=path.join(directory,'native-active-character.json');
    const validId=id=>id==='original'||typeof id==='string'&&id.length===36&&/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(id);
    const at=id=>createStore(id==='original'?directory:path.join(root,id));
    let selected='original',store=null,blocked=false;
    try{const hasPointer=fs.existsSync(pointer);if(hasPointer){if(fs.statSync(pointer).size>256)throw Error('pointer');const p=JSON.parse(fs.readFileSync(pointer,'utf8'));
        if(!p||Object.keys(p).sort().join(',')!=='id,version'||p.version!==1||!validId(p.id))throw Error('pointer');selected=p.id;}
        store=at(selected);if(hasPointer&&!fs.existsSync(store.file))throw Error('missing');
    }catch(_){blocked=true;}
    const fail=()=>({ok:false,error:'save',reason:'profiles'});
    function activate(id){fs.writeFileSync(pointer+'.tmp',JSON.stringify({version:1,id}),{encoding:'utf8',flush:true});fs.renameSync(pointer+'.tmp',pointer);}
    function list(){try{if(blocked)return fail();const ids=[];
        if(fs.existsSync(at('original').file)||fs.existsSync(at('original').file+'.backup'))ids.push('original');
        if(fs.existsSync(root))for(const entry of fs.readdirSync(root,{withFileTypes:true}).sort((a,b)=>a.name.localeCompare(b.name)))if(entry.isDirectory()&&entry.name!=='original'&&validId(entry.name)&&fs.existsSync(at(entry.name).file))ids.push(entry.name);
        const characters=[];for(const id of ids){const r=at(id).load();if(!r.ok||!r.value)return fail();characters.push({id,name:r.value.character.name});}
        return {ok:true,selected,characters};
    }catch(_){return fail();}}
    function select(id){try{if(blocked||!validId(id))return fail();const target=at(id);if(!fs.existsSync(target.file))return fail();const r=target.load();if(!r.ok||!r.value)return fail();activate(id);selected=id;store=target;return r;}catch(_){return fail();}}
    function create(value){try{if(blocked||!core.validState(value)||!list().ok)return fail();const id=require('node:crypto').randomUUID(),target=at(id),r=target.save(value);if(!r.ok)return r;
        // Keep the previous character intact. If pointer persistence fails the new save remains recoverable in the list.
        activate(id);selected=id;store=target;return {ok:true};
    }catch(_){return fail();}}
    return {load:()=>blocked?fail():store.load(),save:value=>blocked?fail():store.save(value),list,select,create,get file(){return store?.file;}};
}
function createSession({store,responder,mentorResponder=null,practiceResponder=null,resumeResponder=null,recoverMentor=null,speechStyle=()=>'',handCapacity=false,record=()=>{},clock=()=>performance.now(),wallClock=()=>Date.now(),islandFactory=()=>require('./native_island').createIsland(),sealedDecider=null,reviewCard=null}) {
    const stylePacket=p=>{const style=speechStyle(state?.game?.origin.appearance);return typeof style==='string'&&style.trim()&&style.length<=300?{...p,speechStyle:style}:p;};
    const styled=r=>r?{reply:p=>r.reply(stylePacket(p)),prepare:()=>r.prepare?.()||{ok:true},cancel:()=>r.cancel?.(),dispose:()=>r.dispose?.()}:null;
    responder=styled(responder);mentorResponder=styled(mentorResponder);practiceResponder=styled(practiceResponder);resumeResponder=styled(resumeResponder);
    const talk=require('./native_mentor').createTalk(mentorResponder,(kind,data)=>log(kind,data),()=>state?.game?.walk?.roaming?core.game.walk.calendar.snapshot(wallClock(),state.game.calendarSettings,state.locale):null);
    const practice=core.game.practice,practiceProtocol=require('./native_practice');
    let practiceArmed=false,practicePending=false,practiceTicket=0;
    let introOwner=null,freshArrival=null,freshWalkCause=null;
    let state=null,loaded=false,blocked=false,busy=false,sealedPlayback=null,sealedWatch=null;
    let lastClock=clock(),lastSave=lastClock;
    const absence=core.game.practice.absence;
    let mainActive=false,resumeTicket=0,resumeReady=null,resumeAudio=null;
    const copy=()=>state ? structuredClone(state) : null;
    const log=(kind,data)=>{ try { record({kind,at:Date.now(),...data}); } catch (_) { /* Save remains the primary evidence. */ } };
    const persist=(value,stage,id=null,result=null)=>{if(value?.game&&(handCapacity||value.game.storage)){const s=practice.storage;if(!value.game.storage){const plan=s.migrationPlan(value.game);if(!plan.ok||Object.values(plan.storage.locations).some(l=>l.where!=='hand'))return {ok:false,error:'save',reason:'capacity'};value.game.storage=plan.storage;}s.sync(value.game);}const saved=store.save(value);if(!saved.ok)log('save_error',{id,stage,reason:saved.reason||'unknown',code:saved.code||null,result});return saved;};
    function syncRoaming(){if(!state?.game||blocked)return;const next=copy(),now=wallClock(),p=practice.current(next.game);let changed=false;
        if(!busy&&core.game.walk.arrivals(next.game,now))changed=true;
        if(practice.furniture.refresh(next.game,now))changed=true;
        if(!next.game.home&&practice.home.eligible(next.game,practice)||next.game.home?.phase==='building'&&now>=next.game.home.readyAt){practice.home.refresh(next.game,now,practice);changed=true;}
        const indoor=!!p?.indoor&&practice.active(next.game);
        if(!busy&&!indoor&&next.game.walk?.roaming&&now>=next.game.walk.roaming.nextAt&&p&&!p.free&&!p.remote&&p.npc!=='building'&&['offer','decision','consult'].includes(p.phase)&&p.choice!=='accept'){practice.stop(next.game);changed=true;}
        if(core.game.walk.roam(next.game,now,busy||indoor&&p.indoor.contact==='adventurer'))changed=true;
        if(!busy&&!indoor&&p?.npc==='building'&&now>=next.game.walk.builder.nextAt&&practice.active(next.game)){practice.stop(next.game);if(next.game.walk.encounter?.npc==='building')next.game.walk.encounter.phase='done';changed=true;}
        if(core.game.walk.roamBuilder(next.game,now,busy||indoor&&p.indoor.contact==='building'||next.game.walk?.encounter?.npc==='building'&&['video','conversation'].includes(next.game.walk.encounter.phase)))changed=true;
        if(changed){next.revision++;if(persist(next,'roaming').ok)state=next;else blocked=true;}}
    // Historical calendar values remain readable; game operations cannot edit them.
    function calendarSettings(){return {ok:false,error:'input'};}
    function setLocale(locale){load();if(blocked||busy||!state?.game||!core.locales.includes(locale))return {ok:false,error:blocked?'save':'input'};
        if(state.locale===locale)return {ok:true,state:copy()};const next=copy();next.locale=locale;next.revision++;if(!persist(next,'locale').ok)return {ok:false,error:'save'};state=next;return {ok:true,state:copy()};}
    function load() {
        if (!loaded) {
            const result=store.load();loaded=true;blocked=!result.ok;state=result.value || null;
            if (state?.turns.at(-1)?.status === 'pending') {
                state=core.finish(state,state.turns.at(-1).id,state.revision,null);
                if (!persist(state,'resume').ok) blocked=true;
            }
            if(state&&!blocked){const upgraded=core.upgrade(state);if(upgraded!==state){if(persist(upgraded,'map-upgrade').ok)state=upgraded;else blocked=true;}}
            if(state&&!blocked&&core.game.walk.searchActive(state.game)){const next=copy();core.game.walk.searchStop(next.game,'load');next.revision++;if(persist(next,'search-load').ok)state=next;else blocked=true;}
            if(state&&!blocked&&(practice.home.resting(state.game)||state.game?.home?.roomRoute)){const next=copy();practice.home.stop(next.game);next.revision++;if(persist(next,'bed-load').ok)state=next;else blocked=true;}
            if(state&&!blocked&&(state.game?.casino?.travel&&!state.game.casino.travel.paused||core.game.casino.pending(state.game)||core.game.casino.roomMoving(state.game))){const next=copy();core.game.casino.pause(next.game);next.revision++;if(persist(next,'casino-load').ok)state=next;else blocked=true;}
            if(state&&!blocked&&state.game?.storage?.motion){const next=copy();delete next.game.storage.motion;delete next.game.storage.open;next.revision++;if(persist(next,'furniture-load').ok)state=next;else blocked=true;}
            if(state&&!blocked&&practice.active(state.game)){const next=copy();if(practice.suspend(next.game)){next.revision++;if(persist(next,'practice-resume').ok)state=next;else blocked=true;}}
            if(state&&!blocked&&recoverMentor&&!state.mentorConversations?.length){const recovered=recoverMentor(copy());
                if(recovered&&core.validState(recovered)){if(persist(recovered,'mentor-recovery').ok)state=recovered;else blocked=true;}}
            if(state?.game&&!blocked&&!state.game.absence){const next=copy();absence.install(next.game,wallClock());if(persist(next,'absence-install').ok)state=next;else blocked=true;}
            syncRoaming();
        }
        return blocked ? {ok:false,error:'save'} : {ok:true,state:copy()};
    }
    function leave(){load();resumeTicket++;sealedDecider?.cancel?.();resumeReady=null;resumeAudio=null;resumeResponder?.cancel();if(blocked)return {ok:false,error:'save'};
        if(!state?.game||!mainActive)return {ok:true};const next=copy();practice.home.stop(next.game);core.game.casino.pause(next.game);absence.depart(next.game,wallClock());next.game.absence.lastCalendar=core.game.walk.calendar.snapshot(next.game.absence.now,next.game.calendarSettings,next.locale);
        if(!persist(next,'leave-main').ok)return {ok:false,error:'save'};state=next;mainActive=false;return {ok:true};}
    function enter(){load();if(blocked||busy||!state?.game)return {ok:false,error:blocked?'save':'input'};
        if(mainActive)return {ok:true,state:copy()};const next=copy(),now=wallClock();practice.home.stop(next.game);practice.home.refresh(next.game,now,practice);absence.install(next.game,now);
        const a=next.game.absence,j=absence.current(next.game);
        // A crash has no known exit time. Use only the last successfully saved activity checkpoint.
        if(a.left===null&&a.lastActivity!==null&&j?.status==='reserved'){j.status='working';j.cursor=a.lastActivity;}
        const previousCalendar=a.lastCalendar;const report=absence.resume(next.game,now);if(report&&previousCalendar)report.calendar=previousCalendar;
        a.lastCalendar=core.game.walk.calendar.snapshot(now,next.game.calendarSettings,next.locale);next.revision++;
        if(!persist(next,'resume-settlement').ok)return {ok:false,error:'save'};
        state=next;mainActive=true;resumeReady=report?.id||null;lastClock=lastSave=clock();return {ok:true,state:copy()};}
    async function resumeReport(){if(!mainActive||!resumeReady||!resumeResponder||blocked||busy)return {ok:true,state:copy()};
        const id=resumeReady;resumeReady=null;const ticket=++resumeTicket,owner=state.game.absence.report;let result;
        try{const inventory=practice.possessions(state.game,false,true);
            const packet={kind:'resume',id,locale:state.locale,character:structuredClone(state.character),inventory,calendar:core.game.walk.calendar.snapshot(wallClock(),state.game.calendarSettings,state.locale)};
            if(!require('./native_resume').valid(packet))throw Error('budget');log('resume_input',{packet});result=await resumeResponder.reply(packet);
        }catch(_){result={ok:false,error:'failed'};}
        if(ticket!==resumeTicket||!mainActive||state.game.absence.report?.id!==owner.id)return {ok:false,error:'cancelled',state:copy()};
        const next=copy(),r=next.game.absence.report,ok=result.ok&&require('./native_resume').result(result.proposal);r.status=ok?'complete':'failed';r.text=ok?result.proposal.text:null;
        if(!persist(next,'resume-utterance').ok){blocked=true;return {ok:false,error:'save',state:copy()};}state=next;resumeAudio=ok?id:null;log('resume_result',{id,error:ok?null:result.error||'output',text:r.text});return {ok:true,state:copy(),resume:ok?id:null};}
    function resumeLine(id){const r=state?.game?.absence?.report;if(!mainActive||blocked||resumeAudio!==id||r?.id!==id||r.status!=='complete'||r.audioAttempted)return null;
        const next=copy();next.game.absence.report.audioAttempted=true;if(!persist(next,'resume-voice-attempt').ok)return null;state=next;return {text:r.text,locale:state.locale};}
    function create(character,locale,answers) {
        load();
        if (blocked || state || busy) return {ok:false,error:'input'};
        try {
            const value=answers?core.create(character,locale,answers,islandFactory()):base.create(character,locale);
            if (!persist(value,'create').ok) return {ok:false,error:'save'};
            state=value;if(state.game){absence.install(state.game,wallClock());mainActive=true;}syncRoaming();return blocked?{ok:false,error:'save'}:{ok:true,state:copy()};
        } catch (_) { return {ok:false,error:'input'}; }
    }
    function prepare(answers){
        load();if(blocked||!state||state.game||busy)return {ok:false,error:'input'};
        try{const value=core.adopt(state,answers,islandFactory());if(!persist(value,'adopt').ok)return {ok:false,error:'save'};
            state=value;absence.install(state.game,wallClock());mainActive=true;syncRoaming();lastClock=clock();return blocked?{ok:false,error:'save'}:{ok:true,state:copy()};}catch(_){return {ok:false,error:'input'};}
    }
    function characters(){load();return blocked?{ok:false,error:'save'}:store.list?.()||{ok:true,characters:[]};}
    function selectCharacter(id){
        load();if(blocked||busy||!store.select)return {ok:false,error:'input'};
        if(!leave().ok)return {ok:false,error:'save'};
        if(state){practice.suspend(state.game);core.game.walk.searchStop(state.game,'switch');if(!persist(state,'character-switch').ok)return {ok:false,error:'save'};}practiceArmed=false;
        responder.cancel();const result=store.select(id);if(!result.ok)return result;
        state=null;loaded=false;freshArrival=freshWalkCause=null;lastClock=lastSave=clock();return load();
    }
    function createCharacter(character,locale,answers){
        load();if(blocked||busy||!state||!store.create)return {ok:false,error:'input'};
        if(!leave().ok)return {ok:false,error:'save'};
        try{const value=core.create(character,locale,answers,islandFactory());if(handCapacity)value.game.storage=practice.storage.migrationPlan(value.game).storage;
            practice.suspend(state.game);core.game.walk.searchStop(state.game,'switch');if(!persist(state,'character-switch').ok)return {ok:false,error:'save'};practiceArmed=false;
            responder.cancel();const result=store.create(value);if(!result.ok)return result;
            state=value;absence.install(state.game,wallClock());mainActive=true;syncRoaming();freshArrival=freshWalkCause=null;lastClock=lastSave=clock();return blocked?{ok:false,error:'save'}:{ok:true,state:copy()};
        }catch(_){return {ok:false,error:'input'};}
    }
    function pulse(paused=true){
        const now=clock(),seconds=Math.min(.1,Math.max(0,(now-lastClock)/1000));lastClock=now;
        if(blocked)return {ok:false,error:'save'};
        if(!loaded||!state?.game)return {ok:true};
        if(!busy&&paused===false)syncRoaming();if(blocked)return {ok:false,error:'save'};
        if(!busy&&paused===false){
            // Physical movement/recovery and casino completion are published
            // only together with their successful atomic save, even at dt zero.
            const casinoAt=wallClock(),c=state.game.casino,casinoReady=!!c?.build&&casinoAt>=c.build.readyAt&&!c.album.some(m=>m.kind==='construction'&&m.source===c.build.source);
            const bedFrame=practice.home.resting(state.game)||!!state.game.home?.roomRoute||core.game.casino.roomMoving(state.game)||practice.furniture.busy(state.game)||!!state.game.casino?.travel&&!state.game.casino.travel.paused||casinoReady,previous=bedFrame?state:null;if(bedFrame)state=copy();
            core.game.casino.refresh(state.game,casinoAt,state.character.name);
            practice.home.refresh(state.game,wallClock(),practice);
            if(!state.game.absence)absence.install(state.game,wallClock());
            if(mainActive){absence.advance(state.game,wallClock());state.game.absence.lastActivity=Math.max(state.game.absence.lastActivity||0,state.game.absence.now);state.game.absence.lastCalendar=core.game.walk.calendar.snapshot(state.game.absence.now,state.game.calendarSettings,state.locale);}
            const homeStage=JSON.stringify([state.game.home?.phase,state.game.home?.inside,!!state.game.home?.travel,state.game.home?.exit?.phase]);
            const before=state.game.receipts.length,p=practice.current(state.game),stage=p&&p.phase+'|'+p.events?.length;core.game.tick(state.game,seconds);
            const current=practice.current(state.game),changed=current&&current.phase+'|'+current.events?.length!==stage;
            if(casinoReady||bedFrame&&seconds>0||state.game.receipts.length!==before||changed||homeStage!==JSON.stringify([state.game.home?.phase,state.game.home?.inside,!!state.game.home?.travel,state.game.home?.exit?.phase])||now-lastSave>10000){
                if(!persist(state,'world').ok){if(bedFrame)state=previous;blocked=true;return {ok:false,error:'save'};}lastSave=now;
                if(state.game.receipts.length!==before)log('world',{results:state.game.receipts.slice(before)});
            }
            const arrival=state.game.walk?.encounter;
            if(arrival?.phase==='pending'&&state.game.receipts.slice(before).some(r=>r.kind==='walk'&&r.id===arrival.id&&r.cause===freshWalkCause)){freshArrival=arrival.id;freshWalkCause=null;}
        }
        const {island,...dynamic}=state.game;return {ok:true,game:structuredClone(dynamic)};
    }
    function failureLine(error,reason,locale){const catalog=require('../../locales/'+(core.locales.includes(locale)?locale:'ja')+'.json'),key=error==='output'&&reason==='unsupported-card'?'unsupported':['save','login','quota','cancelled','output'].includes(error)?error:'failed';
        const profile=locale==='ja'&&/関西|kansai/iu.test(speechStyle(state?.game?.origin.appearance))?'ck':'c';
        return {source:'host-fallback',speaker:state?.character?.name||'',text:catalog['native.cardFailure.'+profile].replace('{{0}}',catalog['native.cardFailure.'+key])};}
    async function submit(input,locale,expectation){const result=await submitInternal(input,locale,expectation),casino=core.game.casino;
        const relevant=!!expectation||['cards','deck','rival','start'].some(kind=>casino.directive(input,kind));
        if(!result.ok&&relevant&&state?.game?.casino)result.explanation=failureLine(result.error,result.executionReason,locale);
        return result;
    }
    async function submitInternal(input,locale,expectation) {
        const started=performance.now();
        if(practicePending){practiceCancel();introOwner=null;busy=false;}
        load();if (blocked || !state || busy) return {ok:false,error:blocked?'save':'input'};
        if((expectation||state.game?.casino?.sealed?.at(-1)&&!state.game.casino.sealed.at(-1).b.result)&&sealedChat.routes(state.game,input,core.game.casino))return submitSealed(input,locale,expectation);
        resumeTicket++;resumeReady=null;resumeAudio=null;resumeResponder?.cancel();
        if(state.game?.absence&&mainActive){absence.advance(state.game,wallClock());state.game.absence.lastActivity=state.game.absence.now;}
        let next;
        syncRoaming();if(blocked)return {ok:false,error:'save'};
        try { next=core.begin(state,input,locale,wallClock()); } catch (_) { return {ok:false,error:'input'}; }
        if (!persist(next.state,'input',next.packet.id).ok) return {ok:false,error:'save'};
        state=next.state;busy=true;log('input',{packet:stylePacket(next.packet),revision:state.revision});
        try {
            const result=await responder.reply(next.packet);
            const receivedMs=performance.now()-started;
            let accepted=result.ok && core.validResult(result.proposal,next.packet),declined=false;
            if(accepted&&reviewCard&&['cards','deck','rival','start'].includes(result.proposal.casino?.kind)){
                declined=!await reviewCard({packet:next.packet,proposal:result.proposal,kind:'ordinary'});accepted=!declined;
            }
            const updated=core.finish(state,next.packet.id,next.state.revision,accepted?result.proposal:null);
            if (!persist(updated,'completion',next.packet.id,accepted?result.proposal:null).ok) { blocked=true;return {ok:false,error:'save',state:copy()}; }
            state=updated;
            if(accepted&&state.game?.receipts.some(r=>r.kind==='walk_start'&&r.cause===next.packet.id))freshWalkCause=next.packet.id;
            if(accepted&&result.proposal.practiceChoice&&practice.active(state.game)&&!practice.current(state.game).suspended)practiceArmed=true;
            if(accepted&&result.proposal.gather&&practice.current(state.game)?.id==='gather-'+next.packet.id&&practice.active(state.game)&&!practice.current(state.game).suspended)practiceArmed=true;
            if(accepted&&result.proposal.compass?.kind==='call'&&practice.current(state.game)?.id==='compass-'+next.packet.id)practiceArmed=true;
            if(accepted&&result.proposal.casino?.kind==='talk'&&practice.current(state.game)?.id==='indoor-'+next.packet.id)practiceArmed=true;
            const error=accepted?null:declined?'cancelled':(result.ok?'output':result.error || 'failed');
            log('result',{id:next.packet.id,error,result:accepted?result.proposal:null,supplied:next.packet.memories.map(m=>m.sourceId),
                ...(!accepted?{diagnostic:require('./gemini_reply').safeDiagnostic(result.diagnostic),validation:rejectedResult(result,next.packet)}:{}),
                timing:{helper:result.timing||null,receivedMs,totalMs:performance.now()-started}});
            let executionReason=null;if(!accepted&&result.ok)try{executionReason=core.game.casino.executionCheck(core.game.casino.decodeRequest(result.proposal?.casino),next.packet.casino)?.reason;}catch(_){}
            return {ok:!!accepted,error,...(!accepted&&result.ok?{reason:core.resultFailure(result.proposal,next.packet),executionReason}:{}),state:copy()};
        } catch (_) {
            const updated=core.finish(state,next.packet.id,next.state.revision,null);
            if (persist(updated,'failure',next.packet.id).ok) state=updated;else blocked=true;
            log('result',{id:next.packet.id,error:'failed',result:null});
            return {ok:false,error:blocked?'save':'failed',state:copy()};
        } finally { busy=false;lastClock=clock(); }
    }
    function warmup(){if(!loaded)load();if(blocked||busy||!state?.game)return {ok:false};return responder.prepare?.()||{ok:true};}
    function mentorIntro(id){load();const e=state?.game?.walk?.encounter;
        const npc=e?.npc==='building',roaming=npc?state?.game?.walk?.builder:state?.game?.walk?.roaming;
        if(blocked||busy||!e||e.id!==id||e.phase!=='pending'||state.game.mode!=='idle'||core.game.walk.travelling(state.game,e.npc||'adventurer')||roaming&&roaming.target!==e.target)return {ok:false,error:'input'};
        const next=copy();next.game.walk.encounter.phase='video';
        if(roaming&&e.at===undefined){const at=wallClock(),r=npc?next.game.walk.builder:next.game.walk.roaming;next.game.walk.encounter.at=at;next.game.walk.encounter.previous=structuredClone(r.lastMeeting);r.lastMeeting={at,target:e.target};}
        const origin=next.game.receipts.find(r=>r.id===id)?.cause,source=next.turns.find(t=>t.id===origin);
        const purpose=source&&next.game.storage?core.game.walk.visitPurpose(source.input):null;
        const p=practiceResponder?(practice.current(next.game)?.id===id?practice.current(next.game):practice.create(next.game,e,freshArrival===id,purpose)):null;
        if(npc&&!p)return {ok:false,error:'input'};
        if(!persist(next,'encounter-intro').ok){blocked=true;return {ok:false,error:'save'};}
        const automatic=!!p&&freshArrival===id&&!p.suspended&&!p.attempts.offer;freshArrival=null;
        state=next;introOwner=id;busy=true;responder.cancel();return {ok:true,met:npc?state.game.walk.builder.met:state.game.walk.met,automatic,video:npc?'building':e.target.startsWith('chip:mountain_')?'mountain':'forest',...(npc?{npc:'building'}:{}),...(p?{practice:p.id,game:structuredClone(state.game)}:{})};}
    function mentorStart(locale){load();if(blocked||!introOwner||talk.active||state?.game?.walk?.encounter?.id!==introOwner)return {ok:false,error:'input'};
        const r=talk.start(state.character,locale===undefined?state.locale:locale,core.latestConversation(state));if(!r.ok)return r;
        const next=copy();next.game.walk.met=true;next.game.walk.encounter.phase='conversation';if(!persist(next,'encounter-conversation').ok){talk.stop();blocked=true;return {ok:false,error:'save'};}state=next;return r;}
    function mentorStop(){if(introOwner&&practice.current(state?.game)?.id===introOwner)practiceCancel();if(talk.active||introOwner){talk.stop();introOwner=null;busy=false;lastClock=clock();
        if(state?.game?.walk?.encounter){const next=copy();next.game.walk.encounter.phase='done';if(persist(next,'encounter-close').ok)state=next;else blocked=true;}}
        syncRoaming();}
    async function mentorNext(id,round){if(blocked||!talk.active)return {ok:false,error:blocked?'save':'input'};
        const arrival=state.game.walk.encounter,owner=introOwner,r=await talk.next(id,round);
        if(r.ok){
            if(!owner||owner!==introOwner||state.game.walk.encounter?.id!==arrival.id)return {ok:false,error:'cancelled'};
            try{const next=core.rememberConversation(state,arrival,talk.lines);
                if(!persist(next,'mentor-dialogue',id).ok)throw Error('save');state=next;
            }catch(_){blocked=true;mentorStop();return {ok:false,error:'save'};}
        }
        if(!talk.active)mentorStop();return r;}
    function practiceCancel(){practiceTicket++;practiceArmed=false;freshArrival=freshWalkCause=null;practiceResponder?.cancel();if(practicePending)busy=false;
        if(state&&!blocked){const next=copy(),searchStopped=core.game.walk.searchStop(next.game,'cancelled'),receiving=core.game.casino.pending(next.game);if(practice.suspend(next.game)||searchStopped||receiving){core.game.casino.pause(next.game);next.revision++;if(persist(next,'practice-pause').ok)state=next;else blocked=true;}}}
    async function practiceNext(id){load();const p=practice.current(state?.game);
        if(blocked||!practiceResponder||practicePending||!p||p.id!==id||(!practiceArmed&&!(introOwner===id&&p.phase==='offer'&&!p.attempts.offer)))return {ok:false,error:blocked?'save':'input'};
        if(introOwner===id&&p.phase==='offer')p.suspended=false;
        const stage=practice.due(p);if(!stage)return {ok:false,error:'input'};
        const ticket=practiceTicket;practicePending=true;practiceArmed=true;busy=true;
        try{const request=practiceProtocol.packet(state,p,stage,wallClock()),next=copy();practice.current(next.game).attempts[stage]='pending';if(!p.free&&!p.remote&&!p.indoor&&p.npc!=='building')next.game.walk.met=true;if(!p.remote&&!p.indoor&&['offer','decision'].includes(stage)&&next.game.walk.encounter)next.game.walk.encounter.phase='conversation';next.revision++;
            if(!persist(next,'practice-input',request.id).ok){blocked=true;return {ok:false,error:'save'};}state=next;log('practice_input',{packet:request});
            const result=await practiceResponder.reply(request);if(ticket!==practiceTicket)return {ok:false,error:'cancelled'};
            const accepted=result.ok&&practiceProtocol.validResult(result.proposal,stage,request.context),updated=copy();
            if(accepted)practice.finish(updated.game,stage,result.proposal,wallClock());else{practice.current(updated.game).attempts[stage]='failed';practice.stop(updated.game,true);}
            core.game.casino.fulfill(updated.game,updated.character.name);
            if(stage==='decision'&&p.npc!=='building'&&practice.current(updated.game).phase!=='feedback'||stage==='feedback'&&practice.current(updated.game).phase!=='receive'||!accepted){if(!p.free&&!p.indoor&&updated.game.walk.encounter)updated.game.walk.encounter.phase='done';introOwner=null;}
            updated.revision++;if(!persist(updated,'practice-completion',request.id).ok){blocked=true;practiceArmed=false;return {ok:false,error:'save'};}state=updated;
            log('practice_result',{id:request.id,error:accepted?null:result.error||'output',result:accepted?result.proposal:null,
                ...(!accepted?{diagnostic:require('./gemini_reply').safeDiagnostic(result.diagnostic),validation:rejectedResult(result,request)}:{})});
            return {ok:!!accepted,error:accepted?null:result.error||'output',id,line:accepted?structuredClone(practice.current(state.game).lines.at(-1)):null,game:structuredClone(state.game)};
        }catch(_){if(ticket===practiceTicket&&!blocked){const next=copy();practice.stop(next.game,true);next.revision++;if(persist(next,'practice-failure').ok)state=next;else blocked=true;introOwner=null;}
            return {ok:false,error:blocked?'save':'failed'};
        }finally{practicePending=false;if(ticket===practiceTicket)busy=!!introOwner;lastClock=clock();}}
    function practiceLine(id,slot){const p=practice.current(state?.game),line=p?.lines.at(-1);return practiceArmed&&!p.suspended&&p.id===id&&line?.slot===slot?{...line,locale:state.locale}:null;}
    function storageRotate(id){load();if(blocked||busy||practicePending||typeof id!=='string'||!state?.game?.storage||state.game.storage.locations[id]?.where!=='hand')return {ok:false,error:'input'};
        const next=copy();if(!practice.storage.rotate(next.game,id))return {ok:false,error:'input'};next.revision++;const saved=persist(next,'hand-rotate');if(!saved.ok)return saved;state=next;return {ok:true,state:copy()};}
    async function submitSealed(input,locale,expected){
        const c=state.game.casino,m=c.sealed?.at(-1),legacy=core.game.casino.library(c).match;
        if(!mainActive||!c.build||c.now<c.build.readyAt||state.game.mode!=='idle'||practice.active(state.game)||legacy&&!legacy.finished
            ||!expected||Object.keys(expected).sort().join(',')!=='match,revision,turn'||expected.match!==(m?.id||0)||expected.revision!==(m?.log.length||0)||expected.turn!==state.turns.length)return {ok:false,error:'input'};
        const person=core.game.casino.challenged(input);
        if((!m||m.b.result)&&(!person||person!=='dealer'&&!core.game.casino.visitors(state.game).includes(person)))return {ok:false,error:'input'};
        let next,p;const preparation=!m||m.b.result?sealed.authored.readiness(c,person):null;
        try{next=core.begin(state,input,locale,wallClock());p=sealedChat.packet(next.packet,m,preparation);
            if(Buffer.byteLength(JSON.stringify(next.state))+6200+(preparation?.ready?Buffer.byteLength(JSON.stringify(preparation.source)):0)+(preparation?.design?18000:0)>MAX_BYTES)return {ok:false,error:'save',reason:'size'};
        }catch(_){return {ok:false,error:'input'};}
        resumeTicket++;resumeReady=null;resumeAudio=null;resumeResponder?.cancel();
        if(!persist(next.state,'input',p.id).ok)return {ok:false,error:'save'};
        state=next.state;busy=true;const ticket=resumeTicket;log('input',{packet:stylePacket(p),revision:state.revision});
        try{
            const result=await responder.reply(p);let accepted=ticket===resumeTicket&&result.ok&&sealedChat.proposal(result.proposal,m,preparation);
            if(accepted&&reviewCard&&result.proposal.action?.kind==='start')accepted=await reviewCard({packet:p,proposal:result.proposal,kind:'sealed',preparation})&&ticket===resumeTicket;
            const r=accepted?result.proposal:null;
            const ordinary=r?{reply:r.reply,interpretation:{kind:r.action?'request':'question',summary:r.summary},memories:[],references:[],terms:[],action:null,focus:null,confirmation:null}:null;
            const updated=core.finish(state,p.id,state.revision,ordinary);let presentation=null;
            if(r?.action&&r.action.kind!=='watch'){const match=sealedChat.advance(m,r.action,require('node:crypto').randomInt,preparation),list=updated.game.casino.sealed||(updated.game.casino.sealed=[]);
                if(r.action.kind==='start')list.push(match);else {list[list.length-1]=match;presentation=sealedPresentation.build(match,m.log.length,{turnId:p.id,locale,character:state.character,style:speechStyle(state.game.origin.appearance),opponentName:require('../../locales/'+locale+'.json')[core.game.casino.PEOPLE[match.source?.rival?.person||'dealer'].name]});}
                if(!core.game.casino.approachTable(updated.game,match.source?.rival?.person||'dealer'))throw Error('indoor_path');}
            if(!persist(updated,'sealed-completion',p.id).ok){blocked=true;return {ok:false,error:'save',sealed:true};}
            state=updated;sealedPlayback=presentation?{ticket,plan:presentation}:null;sealedWatch=r?.action&&(r.action.kind==='watch'||r.action.autoplay===true)?{ticket,match:state.game.casino.sealed.at(-1).id,token:require('node:crypto').randomUUID()}:null;const error=accepted?null:ticket!==resumeTicket?'cancelled':result.ok?'output':result.error||'failed';
            log('result',{id:p.id,error,result:ordinary,sealedAction:r?.action||null,supplied:[],...(!accepted?{diagnostic:require('./gemini_reply').safeDiagnostic(result.diagnostic),validation:rejectedSealed(result,ticket!==resumeTicket)}:{})});
            return {ok:!!accepted,error,state:copy(),sealed:true,presentation:presentation?structuredClone(presentation):null,autoplay:sealedWatch?.token||null};
        }catch(_){
            const updated=core.finish(state,p.id,state.revision,null);
            if(persist(updated,'sealed-failure',p.id).ok)state=updated;else blocked=true;
            log('result',{id:p.id,error:blocked?'save':'failed',result:null});
            return {ok:false,error:blocked?'save':'failed',state:copy(),sealed:true};
        }finally{busy=false;lastClock=clock();}
    }
    function hasSealedPresentation(turnId){const plan=sealedPlayback?.plan,last=state?.turns.at(-1),match=state?.game?.casino?.sealed?.at(-1);return !!plan&&!blocked&&!busy&&sealedPlayback.ticket===resumeTicket&&last?.id===turnId&&last.status==='complete'&&state.game.casino.inside&&plan.turnId===turnId&&plan.locale===state.locale&&match?.id===plan.match&&match.log.length===plan.to;}
    function sealedLine(turnId,index,revision){if(!hasSealedPresentation(turnId)||!Number.isSafeInteger(index)||index<0)return null;const plan=sealedPlayback.plan,line=plan.frames[index]?.speech;if(!line||sealedPlayback.watch&&revision===undefined||revision!==undefined&&revision!==plan.to)return null;const person=state.game.casino.sealed.at(-1).source?.rival?.person||'dealer';return {text:line.text,locale:plan.locale,revision:plan.to,side:line.side,subject:line.side==='n'?core.game.casino.PEOPLE[person].subject:state.game.origin.appearance};}
    // Delegation is session-only. Saved progress never auto-resumes on reopen.
    async function sealedNext(request){const result=await sealedNextInternal(request);if(!result.ok&&state?.game?.casino&&!result.explanation)result.explanation=failureLine(result.error,null,state.locale);return result;}
    async function sealedNextInternal(request){load();const m=state?.game?.casino?.sealed?.at(-1),c=state?.game?.casino,w=sealedWatch;
        if(blocked||busy||practicePending||!mainActive||!c?.inside||state.game.mode!=='idle'||practice.active(state.game)||!w||w.ticket!==resumeTicket||!m||m.b.result||w.match!==m.id
            ||!request||Object.keys(request).sort().join(',')!=='match,revision,token,turn'||request.token!==w.token||request.match!==m.id||request.revision!==m.log.length||request.turn!==state.turns.length)return {ok:false,error:blocked?'save':'input'};
        busy=true;
        try{const next=copy();if(Buffer.byteLength(JSON.stringify(next))+6200>MAX_BYTES){sealedWatch=null;return {ok:false,error:'save',reason:'size'};}
            let move;if(sealed.actor(m)==='n')move=sealed.ai(m);else if(m.version===1)move=require('./native_sealed_companion').decide(sealed.view(m,'c'),sealed.legal(m),sealed.trapDecision);else{
                if(!sealedDecider?.reply){sealedWatch=null;return {ok:false,error:'failed'};}
                const ticket=resumeTicket,revision=state.revision,profile={identity:structuredClone(state.character),appearance:state.game.origin.appearance,persona:JSON.stringify(state.game.origin.settings||{}),speechStyle:speechStyle(state.game.origin.appearance),strategy:m.strategy||'Use the saved rules and only your visible information.'};
                const packet=require('./native_shared_cards').modelPacket({id:'world-'+m.id,revision:m.log.length,rule:{rule:[m.source.rule[0],m.rules]},profiles:{c:profile},match:m},'c',state.locale);
                const r=await sealedDecider.reply(packet);if(ticket!==resumeTicket||state.revision!==revision||!mainActive){sealedWatch=null;return {ok:false,error:'cancelled'};}
                if(!r.ok){sealedWatch=null;return {ok:false,error:r.error||'failed',explanation:r.explanation};}move=r.proposal?.action;
            }
            const legal=move&&(move.kind==='select'||m.version===4&&move.kind==='summon'?sealed.authored.accepts(m,move):sealed.legal(m).some(a=>JSON.stringify(a)===JSON.stringify(move)));
            if(!legal){sealedWatch=null;return {ok:false,error:'output',explanation:sealedDecider?.explain?.('generation')};}
            const match=sealed.apply(m,move,sealed.needsCoin(m,move)?require('node:crypto').randomInt(2):null),turnId=state.turns.at(-1).id,locale=state.locale;
            const plan=sealedPresentation.build(match,m.log.length,{turnId,locale,character:state.character,style:speechStyle(state.game.origin.appearance),opponentName:require('../../locales/'+locale+'.json')[core.game.casino.PEOPLE[match.source?.rival?.person||'dealer'].name]});
            next.game.casino.sealed[next.game.casino.sealed.length-1]=match;next.revision++;
            if(!persist(next,'sealed-watch-step',turnId).ok){blocked=true;sealedWatch=null;return {ok:false,error:'save'};}
            state=next;sealedPlayback={ticket:resumeTicket,plan,watch:true};if(match.b.result)sealedWatch=null;
            return {ok:true,state:copy(),sealed:true,presentation:structuredClone(plan),autoplay:sealedWatch?.token||null};
        }catch(e){sealedWatch=null;const reason=e.message==='packet-limit'?'packet-limit':'input';return {ok:false,error:reason,explanation:reason==='packet-limit'?sealedDecider?.explain?.(reason):undefined};}finally{busy=false;lastClock=clock();}
    }
    function sealedAction(request){const result=sealedActionInternal(request);if(!result.ok&&state?.game?.casino)result.explanation=failureLine(result.error,null,state.locale);return result;}
    function sealedActionInternal(request){load();const c=state?.game?.casino,last=c?.sealed?.at(-1);
        if(blocked||busy||practicePending||!mainActive||!c?.inside||!c.build||c.now<c.build.readyAt||state.game.mode!=='idle'||practice.active(state.game)||core.game.casino.library(c).match&&!core.game.casino.library(c).match.finished)return {ok:false,error:blocked?'save':'input'};
        if(!request||Object.keys(request).sort().join(',')!=='action,match,revision'||request.match!==(last?.id||0)||request.revision!==(last?.log.length||0))return {ok:false,error:'input'};
        try{const a=request.action,next=copy(),list=next.game.casino.sealed||(next.game.casino.sealed=[]),randomInt=require('node:crypto').randomInt,preparation=a?.kind==='start'?sealed.authored.readiness(c):null;
            // Reserve the existing complete-board budget and room for a receipt
            // before drawing entropy. No truncated definitions or partial writes.
            if(Buffer.byteLength(JSON.stringify(next))+6200+(preparation?.ready?Buffer.byteLength(JSON.stringify(preparation.source)):0)>MAX_BYTES)return {ok:false,error:'save',reason:'size'};
            if(a?.kind==='start'&&Object.keys(a).length===1){if(last&&!last.b.result||!preparation?.ready||preparation.design)return {ok:false,error:'input'};list.push(sealed.authored.create((last?.id||0)+1,randomInt,preparation.source));}
            else {if(!last||last.b.result)return {ok:false,error:'input'};const actor=sealed.actor(last);
                const move=a?.kind==='ai'&&Object.keys(a).length===1?sealed.ai(last):a;
                if(move?.kind!=='stop'&&(actor==='n'&&a?.kind!=='ai'||actor==='c'&&a?.kind==='ai'||!(last.version===4&&move?.kind==='summon'?sealed.authored.accepts(last,move):sealed.legal(last).some(v=>JSON.stringify(v)===JSON.stringify(move)))))return {ok:false,error:'input'};
                const coin=sealed.needsCoin(last,move)?randomInt(2):null;list[list.length-1]=sealed.apply(last,move,coin);}
            next.revision++;if(!persist(next,'sealed-action').ok){blocked=true;return {ok:false,error:'save'};}state=next;return {ok:true,state:copy()};
        }catch(_){return {ok:false,error:'input'};}}
    // UI reading is not a generated turn, but its original input is still
    // private playtest evidence. Never promote this diagnostic into memory.
    function referenceView(r){if(!state?.game||!r||Object.keys(r).sort().join(',')!=='locale,text,view'||!core.locales.includes(r.locale)||typeof r.text!=='string'||!r.text.trim()||r.text.length>4000||!['help','rules','deck','cards','close','diary','stars','decline'].includes(r.view))return {ok:false,error:'input'};
        log('reference_input',{text:r.text,locale:r.locale,view:r.view,reader:'local-ui',stage:'request',model:false});return {ok:true};}
    function adoptSharedRule(rule){
        load();if(blocked||busy||practicePending||!state?.game?.casino?.inside||require('../../experimental_word_llm_native_reference').occupied(state.game))return {ok:false,error:blocked?'save':'busy'};
        try{require('./native_shared_cards').readRule(rule);const c=require('../../locales/'+state.locale+'.json'),input=c['shared.adoptRequest'],b=core.begin(state,input,state.locale,wallClock());
            const result={reply:c['shared.adopted'],interpretation:{kind:'request',summary:input},memories:[],references:[],terms:[],action:null,focus:null,confirmation:null,casino:{kind:'rules',quote:input,text:rule.rule[1]}};
            if(!core.validResult(result,b.packet))return {ok:false,error:'input'};
            const next=core.finish(b.state,b.packet.id,b.state.revision,result);if(!persist(next,'shared-rule-adopt',b.packet.id).ok)return {ok:false,error:'save'};
            state=next;log('reference_input',{text:input,view:'rules',locale:state.locale,reader:'shared-rule-adopt',model:false});return {ok:true,state:copy(),turn:b.packet.id};
        }catch(_){return {ok:false,error:'input'};}
    }
    return {adoptSharedRule,referenceView,sealedNext,sealedAction,sealedLine,hasSealedPresentation,load,create,prepare,characters,selectCharacter,createCharacter,calendarSettings,setLocale,warmup,pulse,submit,enter,leave,resumeReport,resumeLine,mentorIntro,mentorStart,mentorNext,mentorStop,mentorLine:talk.line,practiceNext,practiceLine,storageRotate,cancel:()=>{resumeTicket++;sealedDecider?.cancel?.();sealedWatch=null;sealedPlayback=null;resumeReady=null;resumeAudio=null;resumeResponder?.cancel();practiceCancel();mentorStop();responder.cancel();},dispose:()=>{
        leave();resumeResponder?.dispose();
        practiceCancel();practiceResponder?.dispose();
        mentorStop();
        talk.dispose();
        if(loaded&&state&&!blocked&&!busy&&!persist(state,'close').ok)blocked=true;
        responder.dispose();
    }};
}
module.exports={createStore,createProfiles,createCurrentProfiles,CURRENT_SAVE_GENERATION,createSession,MAX_BYTES};
