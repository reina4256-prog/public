'use strict';
// Shared by the ordinary PC and browser sessions, independent of character.
// Candidates are private world sidecars, never public profiles or room saves.
const path=require('node:path'),{createHash}=require('node:crypto');
const core=require('../../experimental_word_llm_native_runtime'),casino=core.game.casino;
const {createStore}=require('./native_shared_store');
const copy=v=>structuredClone(v),hash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
function createSession(options){
    let disk=null,receiptDisk=null,lastReceipt=null,file=null,entry=null,hold=null,running=null,signal=null,replay=null,staging=false;
    const original=options.responder;let lastPacket=null;
    const responder={reply:p=>{
        if(replay)return Promise.resolve({ok:true,proposal:copy(replay)});
        lastPacket=p;
        // Retain the exact approved context for explicit GET-only recovery.
        if(original.supportsRecovery&&entry?.phase==='generating')try{save({...entry,packet:copy(p)});}catch(_){return Promise.resolve({ok:false,error:'save'});}
        return original.reply(p);
    },prepare:()=>original.prepare?.()||{ok:true},cancel:()=>original.cancel?.(),dispose:()=>original.dispose?.()};
    const session=require('./native_store').createSession({...options,responder,reviewCard:review});
    function select(){const target=path.join(path.dirname(options.store.file),'native-card-approval-v1.json');if(file!==target){const nextDisk=createStore(target,v=>v===null||v.version===1&&['fee','generating','candidate','saved','adopting'].includes(v.phase)&&typeof v.input==='string'&&typeof v.context==='string'&&typeof v.locale==='string');const r=nextDisk.load();if(!r.ok)throw Error('save');
        const nextReceipt=createStore(path.join(path.dirname(target),'native-card-approval-receipt-v1.json'),v=>v?.version===1&&Number.isSafeInteger(v.turn)&&Number.isSafeInteger(v.revision));const prior=nextReceipt.load();if(!prior.ok)throw Error('save');file=target;disk=nextDisk;entry=r.value;receiptDisk=nextReceipt;lastReceipt=prior.value;}return entry;}
    function save(value){if(!disk.save(value).ok)throw Error('save');entry=value;}
    function remember(s){const value={version:1,turn:s.turns.length,revision:s.revision};if(!receiptDisk.save(value).ok)throw Error('save');lastReceipt=value;}
    function context(s){const c=s.game?.casino,m=c?.sealed?.at(-1);return hash([file,s.character,s.game?.origin,c?.inside,c?.album,c?.commands,m?.id,m?.log,m?.b?.result,casino.visitors(s.game)]);}
    const catalog=s=>require('../../locales/'+s.locale+'.json');
    const t=(s,key,...args)=>(catalog(s)[key]||key).replace(/\{\{(\d+)\}\}/g,(_,i)=>String(args[Number(i)]??''));
    function facts(s,text,summary=text){const style=options.speechStyle?.(s.game?.origin.appearance)||'',key='talk.voice.'+(s.locale==='ja'&&/関西|kansai/i.test(style)?'ck':'c');return {source:'host-fallback',speaker:s.character.name,text:t(s,key,text,s.character.player),summary:t(s,key,summary,s.character.player)};}
    function is(s,input,key,ja){const value=String(input).normalize('NFKC').trim().toLocaleLowerCase();return value===t(s,key).normalize('NFKC').toLocaleLowerCase()||s.locale==='ja'&&ja?.test(value);}
    function startCandidate(v){return v?.kind==='sealed'||v?.proposal?.casino?.kind==='start';}
    function fullReview(s){if(!entry||!['candidate','saved','adopting'].includes(entry.phase))return '';
        const p=entry.proposal,packet=entry.packet,request=p.casino,rows=[];
        const rule=packet.table?.rules||packet.casino?.rules||'';rows.push(t(s,'対戦ルール'),Array.isArray(rule)?rule[1]:typeof rule==='string'?rule:'');
        let supplied;try{supplied=casino.unpackSupply(packet.casino)||packet.casino;}catch(_){supplied=packet.casino;}
        const ownCards=request?.kind==='cards'?request.cards:supplied?.cards||entry.preparation?.source?.cards||[];
        const ownDeck=request?.kind==='deck'?request.ids:supplied?.deck||entry.preparation?.source?.deck||[];
        const append=(name,cards,deck,strategy='')=>{rows.push(name);for(const d of cards||[])rows.push(`${d[2]} · ${d[3]} · ${d[4]}`);if(deck?.length){rows.push(t(s,'shared.slotCount',deck.length));rows.push(deck.map((id,i)=>`${i+1}. ${cards.find(d=>d[0]===id)?.[2]||id}`).join('\n'));}if(strategy)rows.push(strategy);};
        append(s.character.name,ownCards,ownDeck);
        const design=p.action?.design||request?.design,rival=entry.preparation?.source?.rival;
        if(design)append(t(s,casino.PEOPLE[entry.preparation?.design?.person||request?.opponent||'dealer']?.name||casino.PEOPLE.dealer.name),design.cards,design.ids,design.text);
        else if(rival)append(t(s,casino.PEOPLE[rival.person]?.name||casino.PEOPLE.dealer.name),rival.cards,rival.deck,rival.strategy);
        return rows.filter(Boolean).join('\n');
    }
    function response(s,notice=null){let phase=entry?.phase||null,key=phase==='fee'?'cardApproval.fee':phase==='generating'?'cardApproval.uncertain':phase==='saved'?'cardApproval.savedStart':'cardApproval.review';
        const summary=notice||t(s,key),text=[summary,fullReview(s),phase==='candidate'?t(s,'cardApproval.saveHelp',t(s,'talk.command.save')):phase==='saved'?t(s,'cardApproval.startHelp'):''].filter(Boolean).join('\n');
        return {ok:true,state:s,cardGate:true,cardReview:{phase,summary},explanation:facts(s,text,summary)};
    }
    async function review(value){
        if(replay)return true;
        const state=session.load().state;entry={version:1,phase:'candidate',input:entry.input,locale:entry.locale,feeContext:entry.context,context:context(state),...copy(value)};
        let persisted=true;try{save(entry);original.ack?.(entry.packet);}catch(_){persisted=false;}
        const decision=new Promise(resolve=>{hold=resolve;});signal?.(response(state,persisted?null:t(state,'cardApproval.unsaved')));signal=null;return decision;
    }
    function release(accept){const resolve=hold;hold=null;resolve?.(accept);}
    function loaded(){const r=session.load();if(!r.ok||!r.state?.game)return r;try{select();if(entry)return {...r,...response(r.state)};return {...r,cardReview:null};}catch(_){return {ok:false,error:'save',state:r.state};}}
    async function submit(input,locale,expectation){
        let state=session.load().state;if(!state?.game)return session.submit(input,locale,expectation);
        try{select();}catch(_){return {ok:false,error:'save',state};}
        const note=()=>{try{options.record?.({kind:'reference_input',text:input,locale,view:'cards',reader:'card-approval',stage:'request',model:false});}catch(_){}};
        const yes=is(state,input,'talk.yes',/^(?:はい|うん|確認した)$/),approve=is(state,input,'talk.command.save',/^(?:この内容|候補).*(?:保存を承認|保存して)$/),start=is(state,input,'cardApproval.startCommand',/^(?:この内容で対戦開始を承認する)$/),cancel=is(state,input,'talk.cancel',/^(?:取り消し|やめる|キャンセル)$/);
        if(entry){
            note();
            if(cancel){release(false);session.cancel();if(running)await running;try{remember(session.load().state);save(null);}catch(_){return response(session.load().state,t(state,'shared.reason.save'));}return {...response(session.load().state,t(state,'talk.cancelled')),cardReview:null};}
            if(entry.phase==='fee'){
                if(!yes)return response(state);
                if(entry.context!==context(state)){save(null);return {...response(state,t(state,'talk.changed')),cardReview:null};}
                if(Buffer.byteLength(JSON.stringify(state))+128*1024>require('./native_store').MAX_BYTES)return response(state,t(state,'shared.reason.capacity'));
                entry={...entry,phase:'generating',reservation:' '.repeat(128*1024)};save(entry);staging=true;
                const offered=new Promise(resolve=>{signal=resolve;});
                running=session.submit(entry.input,entry.locale,expectation);
                const completed=running.then(result=>{if(!hold){signal=null;try{if(entry?.phase==='generating'&&result.ok){remember(result.state||state);save(null);}}catch(_){};}return result;});
                const result=await Promise.race([offered,completed]);staging=false;return result;
            }
            if(entry.phase==='generating'||staging){
                if(!staging&&yes&&entry.packet&&original.recover){
                    if(entry.context!==context(state))return response(state,t(state,'talk.changed'));
                    const result=await original.recover(entry.packet);if(!result.ok)return response(state);
                    const sealed=entry.packet.kind==='sealed-intent';
                    const preparation=sealed?require('../../experimental_word_llm_native_sealed').authored.readiness(state.game.casino,casino.challenged(entry.input)):null;
                    const valid=sealed?require('./native_sealed_chat').proposal(result.proposal,state.game.casino.sealed?.at(-1),preparation):core.validResult(result.proposal,entry.packet);
                    if(!valid)return response(state);
                    try{save({...entry,phase:'candidate',proposal:copy(result.proposal),kind:sealed?'sealed':'ordinary',...(sealed?{preparation}:{}),reservation:undefined});original.ack?.(entry.packet);}catch(_){return response(state,t(state,'shared.reason.save'));}
                }
                return response(state);
            }
            if(approve&&startCandidate(entry)&&entry.phase==='candidate'){try{save({...entry,phase:'saved'});}catch(_){return response(state,t(state,'shared.reason.save'));}return response(state);}
            if((approve&&!startCandidate(entry))||(start&&entry.phase==='saved')||entry.phase==='adopting'&&(approve||start)){
                const prior=entry;
                const already=entry.adoptTurn&&state.turns.find(turn=>turn.id===entry.adoptTurn&&turn.status==='complete'&&turn.input===entry.input&&(entry.kind==='ordinary'?hash(turn.result)===hash(entry.proposal):turn.result?.reply===entry.proposal.reply&&turn.result?.interpretation?.summary===entry.proposal.summary));
                if(already){try{remember(state);save(null);}catch(_){return response(state,t(state,'cardApproval.receiptFailed'));}return {...response(state,t(state,'shared.candidateSaved')),cardReview:null};}
                if(entry.context!==context(state)){return response(state,t(state,'talk.changed'));}
                const current=state.turns.at(-1),sameHold=!!hold;
                try{save({...entry,phase:'adopting',adoptTurn:sameHold?current.id:'turn-'+(state.turns.length+1)});}catch(_){return response(state,t(state,'shared.reason.save'));}
                let result;
                if(sameHold){release(true);result=await running;}
                else{if(running)await running;state=session.load().state;replay=prior.proposal;try{const m=state.game.casino?.sealed?.at(-1);result=await session.submit(prior.input,prior.locale,{match:m?.id||0,revision:m?.log.length||0,turn:state.turns.length});}finally{replay=null;}}
                if(result.ok){try{remember(result.state);save(null);}catch(_){return {...response(result.state,t(state,'cardApproval.receiptFailed')),ok:false,error:'save'};}return {...result,cardReview:null};}
                entry={...prior,phase:startCandidate(prior)?'saved':'candidate'};try{save(entry);}catch(_){}return {...result,cardReview:{phase:entry.phase,summary:t(state,'cardApproval.review')},explanation:facts(state,t(state,'shared.reason.save')+'\n'+fullReview(state),t(state,'shared.reason.save'))};
            }
            return response(state);
        }
        // Background world saves or leaving/re-entering are not a new request.
        // A repeated approval answer cannot become paid ordinary conversation.
        if(approve||start||yes&&lastReceipt?.turn===state.turns.length)return {...response(state,t(state,'talk.help')),cardReview:null};
        if(running&&session.load().state?.turns.at(-1)?.status==='pending')return {ok:false,error:'busy',state};
        const c=state.game.casino,m=c?.sealed?.at(-1),legacy=c&&casino.library(c).match;
        if(c?.inside&&(!m||m.b.result)&&(!legacy||legacy.finished)&&['cards','deck','rival','start'].some(kind=>casino.directive(input,kind))){
            note();
            try{save({version:1,phase:'fee',input,locale,context:context(state)});}catch(_){return {ok:false,error:'save',state};}return response(state);
        }
        const result=await session.submit(input,locale,expectation);if(result.ok&&lastPacket)original.ack?.(lastPacket);return result;
    }
    return {...session,load:loaded,submit,sealedAction:request=>request?.action?.kind==='start'?{ok:false,error:'input'}:session.sealedAction(request),warmup:()=>{try{select();return entry?{ok:true}:session.warmup();}catch(_){return {ok:false,error:'save'};}},resumeReport:()=>{const r=loaded();return !r.ok||r.cardReview?Promise.resolve(r):session.resumeReport();},
        cancel(){release(false);session.cancel();},dispose(){release(false);session.dispose();},get cardApprovalPending(){select();return !!entry;}};
}
module.exports={createSession};
