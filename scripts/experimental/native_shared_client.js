'use strict';
const path=require('node:path'),{randomUUID}=require('node:crypto');
const cards=require('./native_shared_cards'),engine=require('../../experimental_word_llm_native_sealed').authored;
const {createStore}=require('./native_shared_store');
const copy=x=>structuredClone(x);
function validGenerated(d,s,status){try{return d.status===status&&typeof d.id==='string'&&Number.isSafeInteger(d.revision)&&d.provenance.kind==='shared-generated-v1'&&d.provenance.world===s.worldId&&typeof d.provenance.request==='string'&&!!cards.validateProfile(d.profile,d.rule)&&!!cards.readRule(d.rule);}catch(_){return false;}}
function valid(s){try{return s.version===1&&(!s.rule||!!cards.readRule(s.rule))&&(!s.profile||!!cards.validateProfile(s.profile,s.rule))&&(!s.npc||!!cards.validateProfile(s.npc,s.rule))&&(!s.local||cards.validRoom(s.local))&&Number.isSafeInteger(s.allowance)&&s.allowance>=1&&s.allowance<=1000&&Number.isSafeInteger(s.calls)&&s.calls>=0&&s.calls<=s.allowance&&typeof s.pending==='boolean'&&(!s.remote||typeof s.remote.origin==='string'&&typeof s.remote.id==='string'&&typeof s.remote.token==='string');}catch(_){return false;}}
function endpoint(value){const u=new URL(value);if(u.username||u.password||u.search||u.hash||u.pathname!=='/'||u.protocol!=='https:'&&!(u.protocol==='http:'&&['127.0.0.1','[::1]'].includes(u.hostname)))throw Error('endpoint');return u.origin;}
function createClient({getState,getFile,responder,style=()=>'',fetcher=fetch,peerFactory=null,peerTransport='firebase',copyText=null,catalog=null,adoptRule=null}){
    catalog=catalog||require('./native_shared_catalog').createCatalog({fetcher});
    let active=null,disk=null,current=null,busy=false,previewTicket=null,line=null,playback=null;
    let peer=null,peerDirectory=null,drafts={};
    const conversation=require('./native_shared_conversation').createConversation({invoke:(op,arg)=>invoke(op,arg),getState,getOwner:getFile,getContext:()=>{const s=load();return JSON.stringify([getState().revision,catalog.identity()?.uid,s.rule,s.lobby?.id,s.profile,s.calls,s.control,Object.keys(pendingDrafts())]);}});
    function peers(){if(current?.remote?.origin.startsWith('peer:')&&current.remote.origin.startsWith('peer:S6013530-')!==(peerTransport==='steam'))throw Error('connection');const directory=path.join(path.dirname(getFile()),peerTransport==='steam'?'native-shared-steam-v1':'native-shared-peer-v1');if(peerDirectory!==directory){peer?.close();if(!peerFactory)throw Error('connection');peer=peerFactory({directory});peerDirectory=directory;}return peer;}
    function load(){const file=path.join(path.dirname(getFile()),'native-shared-cards-v1.json');if(active!==file){active=file;current=null;drafts={};disk=createStore(file,s=>valid(s)&&Object.values(s.drafts||{}).every(d=>validGenerated(d,s,'candidate'))&&(s.generated||[]).every(d=>validGenerated(d,s,'approved')));const r=disk.load();if(!r.ok)throw Error('save');current=r.value||{version:1,rule:null,profile:null,npc:null,local:null,remote:null,calls:0,allowance:100,pending:false,archives:[]};previewTicket=null;
        if(current.pending){const n=copy(current);n.pending=false;if(n.local)n.local=cards.pause(n.local,'recovered');save(n);}}
        if(!current)throw Error('save');return current;}
    function save(next){if(active!==path.join(path.dirname(getFile()),'native-shared-cards-v1.json'))throw Error('stale');if(!disk.save(next).ok)throw Error('save');current=next;}
    function retainPreparation(n){if(n.profile||n.npc)n.preparations=[...(n.preparations||[]),{rule:copy(n.rule),profile:copy(n.profile),npc:copy(n.npc)}];}
    function pendingDrafts(){return {...(load().drafts||{}),...drafts};}
    function draftView(){return Object.values(pendingDrafts()).map(d=>copy(d));}
    function state(){const s=getState();if(!s?.game?.casino?.inside)throw Error('absent');if(s.turns?.at(-1)?.status==='pending'||require('../../experimental_word_llm_native_reference').occupied(s.game))throw Error('busy');return s;}
    function speak(reason){const s=getState(),locale=s?.locale||'ja',c=require('../../locales/'+locale+'.json'),key='shared.reason.'+reason,body=c[key]||c['shared.reason.input'];
        const wrap=c['native.cardFailure.'+(/関西|kansai/iu.test(style(s?.game?.origin.appearance))&&locale==='ja'?'ck':'c')];
        line={id:randomUUID(),text:wrap.replace('{{0}}',body),speaker:s?.character.name||'',subject:s?.game?.origin.appearance,locale,source:'host-fallback'};return copy(line);}
    const safeRemote=r=>{const {token,invite,code,...summary}=r;return summary;};
    function archiveRemote(result){const n=copy(load());n.archives.push({connection:copy(n.remote),result:copy(result),lobby:copy(n.lobby||null)});n.remote=null;n.lobby=null;n.lobbyReady=false;save(n);}
    const roomResult=r=>({ok:true,room:r,...(r.status==='paused'&&['generation','quota','limit','capacity','packet-limit'].includes(r.reason)?{line:speak(r.reason)}:{})});
    function view(){const s=load(),g=state().game,c=require('../../experimental_word_llm_native_casino');return {rule:copy(s.rule),profile:copy(s.profile),npc:copy(s.npc),calls:s.calls,allowance:s.allowance,local:s.local?summary(s.local):null,connected:!!s.remote,line:copy(line),people:['dealer',...c.visitors(g)].map(id=>({id,name:require('../../locales/'+getState().locale+'.json')[c.PEOPLE[id].name]||c.PEOPLE[id].name}))};}
    function summary(room){if(!room)throw Error('connection');return {id:room.id,rule:copy(room.rule),side:'c',decisionSide:room.match?engine.actor(room.match):null,revision:room.revision,status:room.status,reason:room.reason,used:room.used,limit:room.limit,acknowledged:room.ack.c,view:room.match?cards.observation(room,'c'):null,records:copy(room.receipts),opponent:room.profiles.n?{identity:copy(room.profiles.n.identity),appearance:room.profiles.n.appearance}:null};}
    async function request(origin,route,body,token){if(peerTransport==='steam'&&!origin.startsWith('peer:S6013530-'))throw Error('connection');if(origin.startsWith('peer:')){const op=route.split('/').at(-1);return {ok:true,...await peers().request(op,body,token)};}const r=await fetcher(endpoint(origin)+route,{method:'POST',headers:{'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})},body:JSON.stringify(body),redirect:'error',signal:AbortSignal.timeout(15000)});
        const raw=await r.text();if(raw.length>cards.MAX_BYTES)throw Error('capacity');const out=JSON.parse(raw);if(!r.ok||out.ok!==true)throw Error(['save','limit','stale','generation','quota'].includes(out.error)?out.error:'connection');return out;}
    async function remote(op,body={}){const r=load().remote;if(!r)throw Error('connection');return request(r.origin,'/rooms/'+r.id+'/'+op,body,r.token);}
    async function call(packet,{retain=false}={}){const s=load();if(s.calls>=s.allowance)throw Error('limit');if(Buffer.byteLength(JSON.stringify(s))+128*1024>cards.MAX_BYTES)throw Error('capacity');const n=copy(s);n.calls++;n.pending=true;save(n);
        let result;try{result=await responder.reply(packet);}catch(_){result={ok:false,error:'generation'};}
        // A different selected character can never receive this response.
        if(path.join(path.dirname(getFile()),'native-shared-cards-v1.json')!==active)throw Error('stale');
        const end=copy(current);end.pending=false;try{save(end);}catch(error){if(!retain)throw error;}
        return !result.ok&&['failed','timeout','output'].includes(result.error)?{...result,error:'generation'}:result;}
    async function generate(person=null){
        if(current.lobbyReady)throw Error('busy');if(current.lobby){const s=await catalog.status(current.lobby.id);if(s.ready[s.uid]?.ready)throw Error('busy');}
        if(current.remote||current.local&&!current.local.match?.b.result)throw Error('busy');
        const s=state(),rule=load().rule;if(!rule)throw Error('rules-required');
        const key=person||'companion';if(pendingDrafts()[key])throw Error('candidate-wait');
        let packet=cards.generationPacket(s,rule,{person,style:style(s.game.origin.appearance)});previewTicket=null;
        if(!current.worldId){const n=copy(current);n.worldId=randomUUID();save(n);}
        let result;
        if(responder.supportsRecovery){
            const pending=load().apiRecovery;
            if(pending){
                if(pending.person!==person||pending.revision!==s.revision||JSON.stringify(pending.rule)!==JSON.stringify(rule))throw Error('stale');
                packet=pending.packet;result=await responder.recover(packet);
            }else{
                const n=copy(current);n.apiRecovery={packet:copy(packet),person,revision:s.revision,rule:copy(rule)};save(n);
                result=await call(packet,{retain:true});
            }
        }else result=await call(packet,{retain:true});
        if(!result.ok){
            if(responder.supportsRecovery&&!result.pending){const n=copy(current);delete n.apiRecovery;save(n);}
            throw Error(result.error||'generation');
        }
        if(state().revision!==s.revision)throw Error('stale');
        const profile=cards.generatedProfile(s,rule,result.proposal,{person,style:person?'':style(s.game.origin.appearance)});
        const draft={id:randomUUID(),status:'candidate',rule:copy(rule),profile,provenance:{kind:'shared-generated-v1',world:current.worldId,character:copy(profile.identity),person,request:packet.id,revision:s.revision},revision:s.revision};
        drafts[key]=draft;const n=copy(current);n.pending=false;delete n.apiRecovery;n.drafts=pendingDrafts();save(n);responder.ack?.(packet);
        return {candidate:copy(draft),preview:copy(profile),approval:draft.id};
    }
    function approveCandidate(id){
        const s=state(),entry=Object.entries(pendingDrafts()).find(([,d])=>d.id===id);if(!entry)throw Error('stale');
        const [key,d]=entry;cards.eligible(s,d.profile.deck.person);
        if(d.revision!==s.revision||JSON.stringify(d.rule)!==JSON.stringify(current.rule))throw Error('stale');
        cards.validateProfile(d.profile,current.rule);const n=copy(current);n.pending=false;n.drafts=pendingDrafts();delete n.drafts[key];
        retainPreparation(n);n.generated=[...(n.generated||[]),{...copy(d),status:'approved'}];if(d.profile.deck.person)n.npc=copy(d.profile);else n.profile=copy(d.profile);
        save(n);delete drafts[key];previewTicket=null;return {saved:true,...view()};
    }
    async function build(person=null){const s=state(),rule=load().rule;if(!rule)throw Error('rules-required');
        const packet=cards.deckPacket(s,rule,{person,style:style(s.game.origin.appearance)}),r=await call(packet);
        if(!r.ok)throw Error(r.error||'generation');const p=r.proposal;
        if(!p||Object.keys(p).sort().join(',')!=='ids,strategy'||!Array.isArray(p.ids)||!p.ids.length)throw Error('deck-required');
        const profile=cards.preview(s,rule,p.ids,{person,style:person?'':style(s.game.origin.appearance),strategy:person?packet.strategy:p.strategy});
        const n=copy(load());if(person)n.npc=profile;else n.profile=profile;save(n);previewTicket={id:randomUUID(),revision:s.revision,profile:copy(profile),person};return {preview:copy(profile),approval:previewTicket.id};
    }
    function approved(id){const s=state();if(Object.keys(pendingDrafts()).length)throw Error('candidate-wait');if(!previewTicket||id!==previewTicket.id||previewTicket.person||s.revision!==previewTicket.revision)throw Error('stale');return copy(previewTicket.profile);}
    async function invoke(op,arg={}){
        if(op==='talk'){
            const s=getState(),c=require('../../locales/'+(s?.locale||'ja')+'.json'),input=typeof arg?.input==='string'?arg.input.trim():'';
            if([c['talk.command.stop'],c['shared.pause']].some(v=>v?.toLocaleLowerCase()===input.toLocaleLowerCase())||s?.locale==='ja'&&/^(?:停止|止めて|中断して)$/.test(input)){conversation.reset();const r=await invoke('pause');return {...r,armed:false,stopped:true,...(r.ok?{message:c['shared.pause'],speaker:s.character.name}:{})};}
            const r=await conversation.handle(arg?.input);if(!r.ok&&!r.line)r.line=speak(r.error==='busy'?'busy':'input');if(r.ok&&r.message){const s=getState(),c=require('../../locales/'+s.locale+'.json');const wrap=c['talk.voice.'+(/関西|kansai/iu.test(style(s.game.origin.appearance))&&s.locale==='ja'?'ck':'c')];r.message=wrap.replace('{{0}}',r.message).replace('{{1}}',s.character.player);r.speaker=s.character.name;}return r;
        }
        if(op==='leave')conversation.reset();
        if(busy&&['pause','leave'].includes(op)){
            responder.cancel();try{if(current?.remote)return roomResult(safeRemote(await remote(op)));
                if(current?.local){const n=copy(current);n.local=cards.pause(n.local,op==='pause'?'stopped':'offline');save(n);return roomResult(summary(n.local));}return {ok:true};
            }catch(_){return {ok:false,error:'save',line:speak('save')};}
        }
        if(busy)return {ok:false,error:'busy',line:speak('busy')};busy=true;
        try{load();state();if(!arg||typeof arg!=='object'||JSON.stringify(arg).length>128*1024)throw Error('input');
            if(op==='view')return {ok:true,...view(),peerTransport,candidates:draftView(),account:catalog.identity(),lobby:copy(current.lobby||null),control:current.control||'manual'};
            if(current.lobby&&['generate','next','resume'].includes(op))await catalog.status(current.lobby.id);
            // Account input belongs only to startup and the explicit debug window.
            if(op==='account-login'||op==='account-logout')throw Error('account');
            if(op==='catalog-rules'||op==='catalog-lobbies')return {ok:true,items:await catalog.list(op==='catalog-rules'?'rules':'lobbies')};
            if(op==='world-rules'){const c=state().game.casino;return {ok:true,items:c.commands.filter(e=>e.request.kind==='rules').map(e=>({contract:cards.CONTRACT,version:1,rule:[e.turn,e.request.text]}))};}
            if(op==='publish-rule'){const available=state().game.casino.commands.find(e=>e.turn===arg.turn&&e.request.kind==='rules');if(!available)throw Error('rules-required');
                const rule=cards.readRule({contract:cards.CONTRACT,version:1,rule:[available.turn,available.request.text]}),uid=catalog.identity()?.uid;if(!uid)throw Error('account');
                const data={uid,rule,name:state().character.name,title:arg.title,description:arg.description||''};
                require('./native_shared_catalog').publication({id:randomUUID(),author:uid,...data,created:Date.now()});
                if(current.publishRequest&&JSON.stringify(current.publishRequest.data)!==JSON.stringify(data))throw Error('stale');
                if(!current.publishRequest){const n=copy(current);n.publishRequest={id:randomUUID(),data};save(n);}
                const publication=await catalog.publish(rule,{...data,requestId:current.publishRequest.id});const n=copy(current);delete n.publishRequest;
                try{save(n);}catch(_){return {ok:false,error:'save',publication,line:speak('publication-save')};}return {ok:true,publication};}
            if(op==='adopt-rule'||op==='peer-adopt'){
                if(current.remote||current.lobby||current.local&&!current.local.match?.b.result||Object.keys(pendingDrafts()).length)throw Error('busy');
                const source=op==='peer-adopt'?copy(current.receivedSource):await catalog.getRule(arg.id);if(!source||op==='peer-adopt'&&(peerTransport!=='steam'||JSON.stringify(source.rule)!==JSON.stringify(current.rule)||JSON.stringify(arg.expected)!==JSON.stringify(source)))throw Error('stale');if(arg.expected&&JSON.stringify(source)!==JSON.stringify(arg.expected))throw Error('stale');if(!adoptRule)throw Error('input');
                if(op==='peer-adopt'&&(current.imports||[]).some(e=>e.status==='adopted'&&JSON.stringify(e.source)===JSON.stringify(source)))return {ok:true,state:copy(state()),source};
                // Save the fixed source before the ordinary-world atomic append.
                const s=state(),pending=(current.imports||[]).findLast(e=>e.status==='requested'&&JSON.stringify(e.source)===JSON.stringify(source));
                const existing=pending&&s.turns.find(t=>t.id===pending.expectedTurn&&t.input===pending.input&&t.status==='complete'&&t.result?.casino?.kind==='rules'&&t.result.casino.text===source.rule.rule[1]);
                let adopted,index;if(existing){adopted={ok:true,state:copy(s),turn:existing.id};index=current.imports.indexOf(pending);}else{const n=copy(current);n.imports=[...(n.imports||[]),{source:copy(source),status:'requested',expectedTurn:'turn-'+(s.turns.length+1),input:require('../../locales/'+s.locale+'.json')['shared.adoptRequest']}];save(n);index=n.imports.length-1;adopted=adoptRule(source.rule);if(!adopted.ok)throw Error(adopted.error||'save');}
                const end=copy(current);end.imports[index].status='adopted';end.imports[index].turn=adopted.turn;try{save(end);}catch(_){return {ok:false,error:'save',state:adopted.state,line:speak('import-save')};}
                return {ok:true,state:adopted.state,source};
            }
            if(op==='lobby-create'||op==='lobby-join'){
                if(current.remote||current.lobby||current.local&&!current.local.match?.b.result||Object.keys(pendingDrafts()).length)throw Error('busy');
                let entry;if(op==='lobby-create'){const e=state().game.casino.commands.find(e=>e.turn===arg.turn&&e.request.kind==='rules');if(!e)throw Error('rules-required');const rule=cards.readRule({contract:cards.CONTRACT,version:1,rule:[e.turn,e.request.text]}),uid=catalog.identity()?.uid;if(!uid)throw Error('account');if(typeof arg.title!=='string'||!arg.title.trim()||arg.title.length>80||/[\u0000-\u001f\u007f]/u.test(arg.title))throw Error('input');
                    const previous=current.lobbyRequest;if(previous&&(previous.uid!==uid||previous.title!==arg.title||JSON.stringify(previous.rule)!==JSON.stringify(rule)))throw Error('stale');
                    if(!previous){const n=copy(current);n.lobbyRequest={id:randomUUID(),uid,title:arg.title,rule};save(n);}
                    entry=await catalog.create(rule,{name:state().character.name,title:arg.title,requestId:current.lobbyRequest.id});}else entry=await catalog.join(arg.id,arg.expected);
                const n=copy(current);retainPreparation(n);n.rule=cards.readRule(entry.rule);n.profile=null;n.npc=null;n.lobby=entry;n.lobbyReady=false;n.control='manual';delete n.lobbyRequest;save(n);previewTicket=null;return {ok:true,lobby:entry,...view()};
            }
            if(op==='lobby-status')return {ok:true,...await catalog.status(current.lobby?.id)};
            if(op==='lobby-ready'){approved(arg.approval);if(JSON.stringify(current.lobby?.rule)!==JSON.stringify(current.rule))throw Error('stale');const r=await catalog.ready(current.lobby.id),n=copy(current);n.lobbyReady=true;save(n);return {ok:true,...r};}
            if(op==='lobby-start'){approved(arg.approval);return {ok:true,...await catalog.ready(current.lobby?.id,true)};}
            if(op==='lobby-connect'){
                const s=await catalog.status(current.lobby?.id);if(!s.lobby.guest||![s.lobby.host,s.lobby.guest].every(uid=>s.ready[uid]?.start))throw Error('busy');
                if(current.remote){if(s.uid===s.lobby.host&&!await catalog.connection(s.lobby.id))await catalog.connection(s.lobby.id,peers().code());return {ok:true,room:safeRemote(await remote('status'))};}
                const profile=approved(arg.approval);let result;
                if(s.uid===s.lobby.host){result=await peers().create({rule:current.rule,profile,limit:current.allowance});const n=copy(current);n.remote={origin:'peer:'+result.code,id:result.id,token:result.token};save(n);await catalog.connection(s.lobby.id,result.code);}
                else{const code=await catalog.connection(s.lobby.id);if(!code)return {ok:true,waiting:true};const received=await peers().connect(code);if(JSON.stringify(received.rule)!==JSON.stringify(current.rule))throw Error('incompatible');result=await peers().request('join',{profile});const n=copy(current);n.remote={origin:'peer:'+code,id:result.id,token:result.token};save(n);}
                if(result.view)await catalog.playing(s.lobby.id);previewTicket=null;return {ok:true,room:safeRemote(result)};
            }
            if(op==='lobby-close'){if(current.remote)throw Error('busy');await catalog.close(current.lobby?.id);const n=copy(current);n.lobby=null;n.lobbyReady=false;save(n);return {ok:true};}
            if(op==='control'){if(!['manual','auto'].includes(arg.mode))throw Error('input');const n=copy(current);n.control=arg.mode;save(n);return {ok:true,control:arg.mode};}
            if(op==='generate')return {ok:true,...await generate(arg.person||null)};
            if(op==='candidate'){const key=arg.person||'companion',d=copy(pendingDrafts()[key]);if(!d)throw Error('deck-required');cards.eligible(state(),d.profile.deck.person);if(JSON.stringify(d.rule)!==JSON.stringify(current.rule))throw Error('stale');d.id=randomUUID();d.revision=state().revision;drafts[key]=d;return {ok:true,candidate:copy(d),preview:copy(d.profile),approval:d.id};}
            if(op==='approve-candidate')return {ok:true,...approveCandidate(arg.approval)};
            if(op==='discard-candidate'){const key=arg.person||'companion',n=copy(current);n.drafts=pendingDrafts();delete n.drafts[key];save(n);delete drafts[key];return {ok:true};}
            if(['import','peer-receive','build'].includes(op)&&Object.keys(pendingDrafts()).length)throw Error('candidate-wait');
            if(current.lobby&&['import','peer-receive','build','local','create','join','peer-create','peer-join'].includes(op))throw Error('busy');
            if(current.remote?.waitingResult&&['peer-create','peer-receive','peer-join','local','create','join','import'].includes(op))throw Error('receipt-wait');
            if(op==='peer-copy'){if(!current.remote?.origin.startsWith('peer:')||!copyText)throw Error('connection');copyText(peers().code());return {ok:true};}
            if(op==='peer-invite'){if(peerTransport!=='steam')throw Error('connection');peers().invite();return {ok:true};}
            if(op==='peer-source')return {ok:true,source:copy(current.receivedSource||null)};
            if(op==='peer-reconnect'){if(!current.remote?.origin.startsWith('peer:')&&!(peerTransport==='steam'&&current.rule))throw Error('connection');const r=await peers().reconnect(arg.code);if(!current.remote&&r.token){const n=copy(current);n.remote={origin:'peer:'+r.code,id:r.id,token:r.token};save(n);}return {ok:true,connecting:r.connecting,code:r.code,peerInvitation:!current.remote};}
            if(op==='peer-status'){if(!current.remote?.origin.startsWith('peer:')||peers().error)throw Error('connection');return {ok:true,connected:peers().connected===true};}
            if(op==='peer-receive'){if(current.remote||current.local&&!current.local.match?.b.result)throw Error('busy');const received=await peers().connect(arg.code),n=copy(current);retainPreparation(n);n.rule=cards.readRule(received.rule);n.receivedSource=received.provenance?{...copy(received.provenance),rule:copy(n.rule)}:null;n.profile=null;n.npc=null;save(n);previewTicket=null;return {ok:true,...view(),peerInvitation:true};}
            if(op==='peer-create'){if(current.remote||current.local&&!current.local.match?.b.result)throw Error('busy');const profile=approved(arg.approval),result=await peers().create({rule:current.rule,profile,limit:current.allowance}),n=copy(current);n.remote={origin:'peer:'+result.code,id:result.id,token:result.token};save(n);previewTicket=null;return {ok:true,room:safeRemote(result),code:result.code};}
            if(op==='peer-join'){if(current.remote||current.local&&!current.local.match?.b.result)throw Error('busy');const profile=approved(arg.approval),result=await peers().request('join',{profile}),n=copy(current);n.remote={origin:'peer:'+peers().code(),id:result.id,token:result.token};save(n);previewTicket=null;return {ok:true,room:safeRemote(result)};}
            if(op==='export')return {ok:true,transfer:cards.rulePacket(state())};
            if(op==='import'){if(current.local&&!current.local.match?.b.result||current.remote)throw Error('busy');const rule=cards.readRule(arg.rule),n=copy(current);retainPreparation(n);n.rule=rule;n.profile=null;n.npc=null;save(n);previewTicket=null;return {ok:true,...view()};}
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
                cards.eligible(state(),current.npc.deck.person);cards.validateProfile(current.npc,current.rule);
                if(!(current.generated||[]).some(d=>JSON.stringify(d.rule)===JSON.stringify(current.rule)&&JSON.stringify(d.profile)===JSON.stringify(current.npc))){const pool=cards.ownPool(state(),current.npc.deck.person);cards.checkPool(current.rule,pool,current.npc.deck.deck);}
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
                if(arg.instruction!==undefined&&(typeof arg.instruction!=='string'||arg.instruction.length>1000||/[\u0000-\u001f\u007f]/u.test(arg.instruction)))throw Error('input');
                if((current.control||'manual')==='manual'&&arg.directed!==true&&arg.automatic===true){const r=current.remote?safeRemote(await remote('status')):summary(current.local);if(r.decisionSide===r.side)return {ok:true,room:r,waiting:true};}
                if(current.remote){const r=await remote('claim',{revision:arg.revision,locale:state().locale,instruction:arg.instruction||''});if(!r.ticket)return {ok:true,room:safeRemote(r)};
                    let result;try{result=await call(r.packet);}catch(error){result={ok:false,error:error.message};}
                    return roomResult(safeRemote(await remote('complete',{ticket:r.ticket,result:result.ok?{ok:true,proposal:result.proposal}:{ok:false,error:result.error}})));}
                const room=current.local;if(!room||room.status!=='active'||room.revision!==arg.revision||room.ack.c<room.receipts.length)throw Error('stale');
                let x;try{x=cards.reserve(room,engine.actor(room.match),'c',state().locale,engine.actor(room.match)==='c'?arg.instruction||'':'');}catch(error){if(!['packet-limit','limit'].includes(error.message))throw error;const n=copy(current);n.local=cards.pause(n.local,error.message);save(n);return roomResult(summary(n.local));}const n=copy(current);n.local=x.room;save(n);
                let r;try{r=await call(x.packet);}catch(error){r={ok:false,error:error.message};}
                const end=copy(current);if(!end.local.pending||JSON.stringify(end.local.pending)!==JSON.stringify(x.ticket))return roomResult(summary(end.local));try{end.local=cards.finish(end.local,x.ticket,r);}catch(_){end.local=cards.pause(end.local,'generation');}save(end);return roomResult(summary(end.local));
            }
            throw Error('input');
        }catch(error){const reason=['account','online-permission','cards-required','deck-required','unsupported-card','unsupported-rule','incompatible','rules-required','absent','packet-limit','capacity','save','quota','limit','stale','busy','connection','endpoint','generation','receipt-wait','candidate-wait'].includes(error.message)?error.message:'input';return {ok:false,error:reason,line:speak(reason),...(Array.isArray(error.ids)?{details:{cards:copy(error.ids)}}:{})};}
        finally{busy=false;}
    }
    async function decide(packet){if(busy)return {ok:false,error:'busy',explanation:speak('busy')};busy=true;try{load();if(packet?.kind!=='shared-move'||!cards.protocol.valid(packet))throw Error('packet-limit');if(current.remote||current.local&&!current.local.match?.b.result)throw Error('busy');const r=await call(packet);return r.ok?r:{...r,explanation:speak(['quota','limit','capacity','save'].includes(r.error)?r.error:'generation')};}catch(e){const reason=['save','limit','capacity','busy','stale','packet-limit'].includes(e.message)?e.message:'generation';return {ok:false,error:reason,explanation:speak(reason)};}finally{busy=false;}}
    return {invoke,decide,cancelDecision:()=>responder.cancel(),explain:speak,line:id=>line?.id===id?copy(line):null,playbackLine(id,index){if(playback?.owner!==active||id!==playback.plan.turnId)return null;const f=playback.plan.frames[index];if(!f?.speech)return null;
        const room=current.local,subject=room?(f.speech.side==='c'?getState().game.origin.appearance:require('../../experimental_word_llm_native_casino').PEOPLE[room.profiles.n.deck.person]?.subject):f.speech.side===(playback.plan.initial.c&&Array.isArray(playback.plan.initial.c.hand)?'c':'n')?getState().game.origin.appearance:null;
        return subject?{text:f.speech.text,subject,locale:playback.plan.locale}:null;},dispose(){responder.cancel();peer?.close();},get busy(){return busy;}};
}
module.exports={createClient,endpoint};
