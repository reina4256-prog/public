'use strict';
const path=require('node:path'),{randomUUID}=require('node:crypto');
const cards=require('./native_shared_cards'),engine=require('../../experimental_word_llm_native_sealed').authored;
const {createStore}=require('./native_shared_store');
const copy=x=>structuredClone(x);
function valid(s){try{return s.version===1&&(!s.rule||!!cards.readRule(s.rule))&&(!s.profile||!!cards.validateProfile(s.profile,s.rule))&&(!s.npc||!!cards.validateProfile(s.npc,s.rule))&&(!s.local||cards.validRoom(s.local))&&Number.isSafeInteger(s.allowance)&&s.allowance>=1&&s.allowance<=1000&&Number.isSafeInteger(s.calls)&&s.calls>=0&&s.calls<=s.allowance&&typeof s.pending==='boolean'&&(!s.remote||typeof s.remote.origin==='string'&&typeof s.remote.id==='string'&&typeof s.remote.token==='string');}catch(_){return false;}}
function endpoint(value){const u=new URL(value);if(u.username||u.password||u.search||u.hash||u.pathname!=='/'||u.protocol!=='https:'&&!(u.protocol==='http:'&&['127.0.0.1','[::1]'].includes(u.hostname)))throw Error('endpoint');return u.origin;}
function createClient({getState,getFile,responder,style=()=>'',fetcher=fetch,peerFactory=null,copyText=null}){
    let active=null,disk=null,current=null,busy=false,previewTicket=null,line=null,playback=null;
    let peer=null,peerDirectory=null;
    function peers(){const directory=path.join(path.dirname(getFile()),'native-shared-peer-v1');if(peerDirectory!==directory){peer?.close();if(!peerFactory)throw Error('connection');peer=peerFactory({directory});peerDirectory=directory;}return peer;}
    function load(){const file=path.join(path.dirname(getFile()),'native-shared-cards-v1.json');if(active!==file){active=file;current=null;disk=createStore(file,valid);const r=disk.load();if(!r.ok)throw Error('save');current=r.value||{version:1,rule:null,profile:null,npc:null,local:null,remote:null,calls:0,allowance:100,pending:false,archives:[]};previewTicket=null;
        if(current.pending){const n=copy(current);n.pending=false;if(n.local)n.local=cards.pause(n.local,'recovered');save(n);}}
        if(!current)throw Error('save');return current;}
    function save(next){if(!disk.save(next).ok)throw Error('save');current=next;}
    function state(){const s=getState();if(!s?.game?.casino?.inside)throw Error('absent');if(s.turns?.at(-1)?.status==='pending'||require('../../experimental_word_llm_native_reference').occupied(s.game))throw Error('busy');return s;}
    function speak(reason){const s=getState(),locale=s?.locale||'ja',c=require('../../locales/'+locale+'.json'),key='shared.reason.'+reason,body=c[key]||c['shared.reason.input'];
        const wrap=c['native.cardFailure.'+(/関西|kansai/iu.test(style(s?.game?.origin.appearance))&&locale==='ja'?'ck':'c')];
        line={id:randomUUID(),text:wrap.replace('{{0}}',body),speaker:s?.character.name||'',subject:s?.game?.origin.appearance,locale,source:'host-fallback'};return copy(line);}
    const safeRemote=r=>{const {token,invite,...summary}=r;return summary;};
    function archiveRemote(result){const n=copy(load());n.archives.push({connection:copy(n.remote),result:copy(result)});n.remote=null;save(n);}
    const roomResult=r=>({ok:true,room:r,...(r.status==='paused'&&['generation','quota','limit','capacity','packet-limit'].includes(r.reason)?{line:speak(r.reason)}:{})});
    function view(){const s=load(),g=state().game,c=require('../../experimental_word_llm_native_casino');return {rule:copy(s.rule),profile:copy(s.profile),npc:copy(s.npc),calls:s.calls,allowance:s.allowance,local:s.local?summary(s.local):null,connected:!!s.remote,line:copy(line),people:['dealer',...c.visitors(g)].map(id=>({id,name:require('../../locales/'+getState().locale+'.json')[c.PEOPLE[id].name]||c.PEOPLE[id].name}))};}
    function summary(room){return {id:room.id,rule:copy(room.rule),side:'c',revision:room.revision,status:room.status,reason:room.reason,used:room.used,limit:room.limit,acknowledged:room.ack.c,view:room.match?cards.observation(room,'c'):null,records:copy(room.receipts),opponent:room.profiles.n?{identity:copy(room.profiles.n.identity),appearance:room.profiles.n.appearance}:null};}
    async function request(origin,route,body,token){if(origin.startsWith('peer:')){const op=route.split('/').at(-1);return {ok:true,...await peers().request(op,body,token)};}const r=await fetcher(endpoint(origin)+route,{method:'POST',headers:{'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})},body:JSON.stringify(body),redirect:'error',signal:AbortSignal.timeout(15000)});
        const raw=await r.text();if(raw.length>cards.MAX_BYTES)throw Error('capacity');const out=JSON.parse(raw);if(!r.ok||out.ok!==true)throw Error(['save','limit','stale','generation','quota'].includes(out.error)?out.error:'connection');return out;}
    async function remote(op,body={}){const r=load().remote;if(!r)throw Error('connection');return request(r.origin,'/rooms/'+r.id+'/'+op,body,r.token);}
    async function call(packet){const s=load();if(s.calls>=s.allowance)throw Error('limit');if(Buffer.byteLength(JSON.stringify(s))+128*1024>cards.MAX_BYTES)throw Error('capacity');const n=copy(s);n.calls++;n.pending=true;save(n);
        let result;try{result=await responder.reply(packet);}catch(_){result={ok:false,error:'generation'};}
        // A different selected character can never receive this response.
        if(path.join(path.dirname(getFile()),'native-shared-cards-v1.json')!==active)throw Error('stale');
        const end=copy(current);end.pending=false;save(end);return !result.ok&&['failed','timeout','output'].includes(result.error)?{...result,error:'generation'}:result;}
    async function build(person=null){const s=state(),rule=load().rule;if(!rule)throw Error('rules-required');
        const packet=cards.deckPacket(s,rule,{person,style:style(s.game.origin.appearance)}),r=await call(packet);
        if(!r.ok)throw Error(r.error||'generation');const p=r.proposal;
        if(!p||Object.keys(p).sort().join(',')!=='ids,strategy'||!Array.isArray(p.ids)||!p.ids.length)throw Error('deck-required');
        const profile=cards.preview(s,rule,p.ids,{person,style:person?'':style(s.game.origin.appearance),strategy:person?packet.strategy:p.strategy});
        const n=copy(load());if(person)n.npc=profile;else n.profile=profile;save(n);previewTicket={id:randomUUID(),revision:s.revision,profile:copy(profile),person};return {preview:copy(profile),approval:previewTicket.id};
    }
    function approved(id){const s=state();if(!previewTicket||id!==previewTicket.id||previewTicket.person||s.revision!==previewTicket.revision)throw Error('stale');return copy(previewTicket.profile);}
    async function invoke(op,arg={}){
        if(busy&&['pause','leave'].includes(op)){
            responder.cancel();try{if(current?.remote)return roomResult(safeRemote(await remote(op)));
                if(current?.local){const n=copy(current);n.local=cards.pause(n.local,op==='pause'?'stopped':'offline');save(n);return roomResult(summary(n.local));}return {ok:true};
            }catch(_){return {ok:false,error:'save',line:speak('save')};}
        }
        if(busy)return {ok:false,error:'busy',line:speak('busy')};busy=true;
        try{load();state();if(!arg||typeof arg!=='object'||JSON.stringify(arg).length>128*1024)throw Error('input');
            if(op==='view')return {ok:true,...view()};
            if(current.remote?.waitingResult&&['peer-create','peer-receive','peer-join','local','create','join','import'].includes(op))throw Error('receipt-wait');
            if(op==='peer-copy'){if(!current.remote?.origin.startsWith('peer:')||!copyText)throw Error('connection');copyText(peers().code());return {ok:true};}
            if(op==='peer-reconnect'){if(!current.remote?.origin.startsWith('peer:'))throw Error('connection');await peers().reconnect();return {ok:true};}
            if(op==='peer-status'){if(!current.remote?.origin.startsWith('peer:')||peers().error)throw Error('connection');return {ok:true,connected:peers().connected===true};}
            if(op==='peer-receive'){if(current.remote||current.local&&!current.local.match?.b.result)throw Error('busy');const received=await peers().connect(arg.code),n=copy(current);n.rule=cards.readRule(received.rule);n.profile=null;n.npc=null;save(n);previewTicket=null;return {ok:true,...view(),peerInvitation:true};}
            if(op==='peer-create'){if(current.remote||current.local&&!current.local.match?.b.result)throw Error('busy');const profile=approved(arg.approval),result=await peers().create({rule:current.rule,profile,limit:current.allowance}),n=copy(current);n.remote={origin:'peer:'+result.code,id:result.id,token:result.token};save(n);previewTicket=null;return {ok:true,room:safeRemote(result),code:result.code};}
            if(op==='peer-join'){if(current.remote||current.local&&!current.local.match?.b.result)throw Error('busy');const profile=approved(arg.approval),result=await peers().request('join',{profile}),n=copy(current);n.remote={origin:'peer:'+peers().code(),id:result.id,token:result.token};save(n);previewTicket=null;return {ok:true,room:safeRemote(result)};}
            if(op==='export')return {ok:true,transfer:cards.rulePacket(state())};
            if(op==='import'){if(current.local&&!current.local.match?.b.result||current.remote)throw Error('busy');const rule=cards.readRule(arg.rule),n=copy(current);n.rule=rule;n.profile=null;n.npc=null;save(n);previewTicket=null;return {ok:true,...view()};}
            if(op==='build')return {ok:true,...await build(arg.person||null),...view()};
            if(op==='preview'){if(!current.profile)throw Error('deck-required');previewTicket={id:randomUUID(),revision:state().revision,profile:copy(current.profile),person:null};return {ok:true,preview:copy(current.profile),approval:previewTicket.id};}
            if(op==='allowance'){
                if(!Number.isSafeInteger(arg.limit)||arg.limit<current.calls||arg.limit<1||arg.limit>1000)throw Error('input');
                const n=copy(current);n.allowance=arg.limit;
                if(n.local){if(n.local.status!=='paused'||n.local.pending||arg.limit<n.local.used)throw Error('busy');n.local.limit=arg.limit;}
                if(n.remote)await remote('allowance',{limit:arg.limit,revision:arg.revision});save(n);return {ok:true,...view()};
            }
            if(op==='local'){if(current.remote||current.local&&!current.local.match?.b.result)throw Error('busy');const p=approved(arg.approval);if(!current.npc)throw Error('cards-required');
                // Revalidate this person's real eligibility immediately before start.
                const pool=cards.ownPool(state(),current.npc.deck.person);cards.checkPool(current.rule,pool,current.npc.deck.deck);
                const n=copy(current);n.local=cards.join(cards.createRoom(current.rule,p,{limit:current.allowance}),current.npc);save(n);previewTicket=null;return {ok:true,...view()};}
            if(op==='create'){if(current.local&&!current.local.match?.b.result||current.remote)throw Error('busy');const profile=approved(arg.approval),origin=endpoint(arg.origin);
                const result=await request(origin,'/rooms',{rule:current.rule,profile,limit:current.allowance}),n=copy(current);n.remote={origin,id:result.id,token:result.token};save(n);previewTicket=null;
                return {ok:true,room:safeRemote(result),invitation:{contract:cards.CONTRACT,origin,id:result.id,invite:result.invite,rule:copy(current.rule)}};}
            if(op==='join'){if(current.local&&!current.local.match?.b.result||current.remote)throw Error('busy');const profile=approved(arg.approval),i=arg.invitation;
                if(!i||i.contract!==cards.CONTRACT||JSON.stringify(cards.readRule(i.rule))!==JSON.stringify(current.rule)||!/[a-f0-9-]{36}/.test(i.id))throw Error('incompatible');
                const origin=endpoint(i.origin),result=await request(origin,'/rooms/'+i.id+'/join',{invite:i.invite,profile}),n=copy(current);n.remote={origin,id:result.id,token:result.token};save(n);previewTicket=null;return {ok:true,room:safeRemote(result)};}
            if(op==='status'){const r=current.remote?safeRemote(await remote('status')):summary(current.local);if(current.remote?.origin.startsWith('peer:')&&r.status==='result'&&r.allResultsSeen===true)archiveRemote(r);return roomResult(r);}
            if(op==='presentation'){
                const locale=state().locale;let plan;
                if(current.remote)plan=(await remote('presentation',{revision:arg.revision,locale})).plan;
                else{const room=current.local,last=room.receipts.at(-1);if(!last||room.revision!==arg.revision)throw Error('stale');plan=require('./native_sealed_presentation').build(room.match,last.from,{turnId:room.id+':'+room.revision,locale,character:room.profiles.c.identity,opponentName:room.profiles.n.identity.name,sharedProfiles:room.profiles});}
                playback={plan,owner:active};return {ok:true,plan};
            }
            if(op==='resume'||op==='pause'){
                if(current.remote)return {ok:true,room:safeRemote(await remote(op,{revision:arg.revision}))};
                const n=copy(current);n.local=op==='resume'?cards.resume(n.local):cards.pause(n.local,'stopped');save(n);return {ok:true,room:summary(n.local)};}
            if(op==='leave'){if(current.remote){await remote('leave');return {ok:true};}if(current.local){const n=copy(current);n.local=cards.pause(n.local,'offline');save(n);}return {ok:true};}
            if(op==='ack'){if(current.remote){const r=safeRemote(await remote('ack',arg));if(arg.result&&r.status==='result'){if(current.remote.origin.startsWith('peer:')&&r.allResultsSeen!==true){const n=copy(current);n.remote.waitingResult=true;save(n);}else archiveRemote(r);}return {ok:true,room:r};}
                const n=copy(current);if(!Number.isSafeInteger(arg.sequence)||arg.sequence<n.local.ack.c||arg.sequence>n.local.receipts.length)throw Error('input');n.local.ack.c=arg.sequence;if(arg.result&&n.local.status==='result')n.local.resultSeen.c=true;const result=summary(n.local);if(arg.result&&n.local.status==='result'){n.archives.push({local:n.local});n.local=null;}save(n);return {ok:true,room:result};}
            if(op==='next'){
                if(current.remote){const r=await remote('claim',{revision:arg.revision,locale:state().locale});if(!r.ticket)return {ok:true,room:safeRemote(r)};
                    let result;try{result=await call(r.packet);}catch(error){result={ok:false,error:error.message};}
                    return roomResult(safeRemote(await remote('complete',{ticket:r.ticket,result:result.ok?{ok:true,proposal:result.proposal}:{ok:false,error:result.error}})));}
                const room=current.local;if(!room||room.status!=='active'||room.revision!==arg.revision||room.ack.c<room.receipts.length)throw Error('stale');
                let x;try{x=cards.reserve(room,engine.actor(room.match),'c',state().locale);}catch(error){if(!['packet-limit','limit'].includes(error.message))throw error;const n=copy(current);n.local=cards.pause(n.local,error.message);save(n);return roomResult(summary(n.local));}const n=copy(current);n.local=x.room;save(n);
                let r;try{r=await call(x.packet);}catch(error){r={ok:false,error:error.message};}
                const end=copy(current);if(!end.local.pending||JSON.stringify(end.local.pending)!==JSON.stringify(x.ticket))return roomResult(summary(end.local));try{end.local=cards.finish(end.local,x.ticket,r);}catch(_){end.local=cards.pause(end.local,'generation');}save(end);return roomResult(summary(end.local));
            }
            throw Error('input');
        }catch(error){const reason=['cards-required','deck-required','unsupported-card','unsupported-rule','incompatible','rules-required','absent','packet-limit','capacity','save','quota','limit','stale','busy','connection','endpoint','generation','receipt-wait'].includes(error.message)?error.message:'input';return {ok:false,error:reason,line:speak(reason),...(Array.isArray(error.ids)?{details:{cards:copy(error.ids)}}:{})};}
        finally{busy=false;}
    }
    return {invoke,line:id=>line?.id===id?copy(line):null,playbackLine(id,index){if(playback?.owner!==active||id!==playback.plan.turnId)return null;const f=playback.plan.frames[index];if(!f?.speech)return null;
        const room=current.local,subject=room?(f.speech.side==='c'?getState().game.origin.appearance:require('../../experimental_word_llm_native_casino').PEOPLE[room.profiles.n.deck.person]?.subject):f.speech.side===(playback.plan.initial.c&&Array.isArray(playback.plan.initial.c.hand)?'c':'n')?getState().game.origin.appearance:null;
        return subject?{text:f.speech.text,subject,locale:playback.plan.locale}:null;},dispose(){responder.cancel();peer?.close();},get busy(){return busy;}};
}
module.exports={createClient,endpoint};
