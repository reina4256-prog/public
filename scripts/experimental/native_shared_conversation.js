'use strict';
// Only direct player input is interpreted. Published text is rendered as data.
function createConversation({invoke,getState,getOwner=()=>'',getContext=()=>''}){
    let list=null,selected=null,pending=null,approval=null,busy=false,owner=null;
    const norm=x=>String(x).normalize('NFKC').trim().toLocaleLowerCase();
    return {async handle(input){
        if(busy)return {ok:false,error:'busy'};busy=true;
        try{
            const s=getState();if(owner!==getOwner()){list=null;selected=null;pending=null;approval=null;owner=getOwner();}
            const c=require('../../locales/'+s.locale+'.json'),t=(k,...a)=>(c[k]||k).replace(/\{\{(\d+)\}\}/g,(_,i)=>String(a[i]??'')),x=norm(input);
            if(!x||x.length>1000)return {ok:false,error:'input'};
            const aliases={'shared.createRoom':'create','shared.askAdopt':'adopt','shared.enterRoom':'join','shared.generate':'generate','shared.candidate':'candidate','shared.approveCandidate':'save','shared.markReady':'ready','shared.confirmStart':'start','shared.auto':'auto','shared.manual':'manual','shared.pause':'stop','shared.peer.reconnect':'reconnect','shared.resume':'resume','sealed.resultConfirm':'result'};
            const is=(key,re)=>x===norm(t(key))||aliases[key]&&x===norm(t('talk.command.'+aliases[key]))||s.locale==='ja'&&re?.test(x);
            const answer=(message,extra={})=>({ok:true,message,...extra});
            const ask=value=>{pending={...value,context:getContext()};};
            const run=async(op,arg={})=>{const r=await invoke(op,arg);if(!r.ok)throw Object.assign(Error(r.error),{result:r});return r;};
            async function fetchList(kind,purpose=null){list=null;selected=null;pending=null;const r=await run(kind==='rules'?'catalog-rules':kind==='lobbies'?'catalog-lobbies':'world-rules');list={kind,purpose,items:r.items};
                return answer(t('talk.list')+'\n'+(r.items.length?r.items.map((v,i)=>`${i+1}. ${v.title||t('talk.savedRule',i+1)}${v.name?' · '+v.name:''}`).join('\n'):t('shared.empty'))+'\n'+t('talk.selectHelp'),{stage:'list',kind,items:r.items});}
            async function previewCandidate(){const r=await run('candidate');approval=r.approval;pending=null;return answer(t('shared.candidateReview'),{...r,stage:'candidate'});}
            if(is('shared.findCommand',/^(?:他の人|公開).*(?:ルール).*(?:探|見せ|一覧)/))return await fetchList('rules');
            if(is('shared.lobbyCommand',/^(?:オンライン.*)?ロビー.*(?:探|開|見せ)/))return await fetchList('lobbies');
            if(is('talk.command.publish',/^(?:保存|自分|この).*(?:ルール).*(?:公開)/))return await fetchList('world','publish');
            if(is('shared.createRoom',/^(?:ルーム|部屋).*(?:作|開)/))return await fetchList('world');
            if(is('talk.cancel',/^(?:やめる|取り消し|キャンセル)$/)){pending=null;return answer(t('talk.cancelled'));}
            if(is('talk.yes',/^(?:はい|うん|承認する|確認した)$/)){
                if(!pending)return answer(t('talk.help'));
                const p=pending;pending=null;if(p.context!==getContext())return answer(t('talk.changed'));
                if(p.kind==='adopt'){const r=await run('adopt-rule',{id:p.id,expected:p.source});selected=null;list=null;return answer(t('shared.adopted')+'\n'+t('shared.worldNext'),r);}
                if(p.kind==='join'){const r=await run('lobby-join',{id:p.id,expected:p.rule});list=null;selected=null;return answer(t('shared.roomStorage')+'\n'+r.lobby.rule.rule[1]+'\n'+t('shared.generateInfo'),{...r,stage:'prepare'});}
                if(p.kind==='create'){const r=await run('lobby-create',{turn:p.turn,title:p.title});list=null;return answer(r.lobby.rule.rule[1]+'\n'+t('shared.roomStorage')+'\n'+t('shared.generateInfo'),{...r,stage:'prepare'});}
                if(p.kind==='publish'){const r=await run('publish-rule',{turn:p.turn,title:p.title});list=null;selected=null;return answer(t('talk.published'),r);}
                if(p.kind==='generate'){const v=await run('view');if(v.candidates?.some(d=>!d.profile.deck.person))return await previewCandidate();const r=await run('generate');approval=r.approval;return answer(t('shared.candidateReview'),{...r,stage:'candidate'});}
                if(p.kind==='ready'||p.kind==='start'){const r=await run(p.kind==='ready'?'lobby-ready':'lobby-start',{approval:p.approval});return answer(t(p.kind==='ready'?'shared.ready':'shared.startConfirmed'),{...r,stage:'prepare',startArmed:p.kind==='start',approval:p.approval});}
                if(p.kind==='resume'){const r=await run('status');if(r.room.revision!==p.revision)return answer(t('talk.resumeHelp'));await run('ack',{sequence:Math.max(r.room.acknowledged||0,r.room.records.at(-1)?.sequence||0),result:false});const resumed=await run('resume',{revision:p.revision});return answer(t('shared.resume'),{...resumed,armed:true});}
            }
            if(is('talk.choose',/選んで|選ぶ|選択/ )||/^\d+$/.test(x)||x.startsWith(norm(t('talk.choose'))+' ')){
                if(!list)return answer(t('talk.noList'));
                let query=x.replace(norm(t('talk.choose')),'').trim();if(s.locale==='ja')query=query.replace(/(?:この中から|のルールを|のルームを|を)?(?:選んで|選ぶ|選択)(?:ください)?$/,'').trim();
                let matches=/^\d+$/.test(query)?list.items.filter((_,i)=>i===Number(query)-1):list.items.filter((v,i)=>norm(v.title||t('talk.savedRule',i+1))===query);
                if(s.locale==='ja'&&/^この中から選んで$/.test(x))matches=list.items.slice(0,1);
                if(matches.length!==1)return answer(t('talk.ambiguous'));
                selected=structuredClone(matches[0]);pending=null;
                if(list.kind==='world'){const publish=list.purpose==='publish';ask({kind:publish?'publish':'create',turn:selected.rule[0],title:s.character.name});return answer(selected.rule[1]+'\n'+t(publish?'talk.publishConfirm':'talk.createConfirm',s.character.name));}
                return answer(selected.title+'\n'+selected.name+'\n'+selected.rule.rule[1]+'\n'+t(list.kind==='rules'?'talk.adoptHelp':'talk.joinHelp'));
            }
            if(is('shared.askAdopt',/^(?:この|選んだ).*(?:ルール).*(?:取り込|採用)/)){
                if(!selected||list?.kind!=='rules')return answer(t('talk.ambiguous'));ask({kind:'adopt',id:selected.id,source:structuredClone(selected)});return answer(selected.rule.rule[1]+'\n'+t('talk.adoptConfirm'));}
            if(is('shared.enterRoom',/^(?:この|選んだ).*(?:部屋|ルーム).*(?:参加|入)/)){
                if(!selected||list?.kind!=='lobbies')return answer(t('talk.ambiguous'));ask({kind:'join',id:selected.id,rule:structuredClone(selected.rule)});return answer(selected.rule.rule[1]+'\n'+t('talk.joinConfirm'));}
            if(is('shared.generate',/^(?:このルールに[合あ]う)?(?:独自の)?(?:カード|デッキ).*(?:作|生成|組)/)){
                const v=await run('view');if(!v.lobby)return answer(t('shared.worldNext'));if(v.candidates?.some(d=>!d.profile.deck.person))return await previewCandidate();
                ask({kind:'generate'});return answer(t('shared.generateInfo')+'\n'+t('talk.confirm'));}
            if(is('shared.candidate',/^(?:候補|内容|カードとデッキ).*(?:見せ|確認)/))return await previewCandidate();
            if(is('shared.approveCandidate',/^(?:この内容|候補).*(?:保存を承認|保存して)$/)){
                if(!approval)return answer(t('shared.candidateReview'));const r=await run('approve-candidate',{approval});approval=null;return answer(t('shared.candidateSaved'),{...r,stage:'prepare'});}
            if(is('shared.markReady',/^(?:準備完了|準備できた)$/)||is('shared.confirmStart',/^(?:対戦を始め|対戦開始|開始を確認)/)){
                const p=await run('preview'),v=await run('view');approval=p.approval;const start=is('shared.confirmStart',/^(?:対戦を始め|対戦開始|開始を確認)/);
                ask({kind:start?'start':'ready',approval});return answer(t(start?'shared.startInfo':'talk.readyConfirm')+'\n'+t('talk.confirm'),{preview:p.preview,stage:'review',lobby:v.lobby});}
            if(is('shared.auto',/^(?:おまかせ|全部任せる)$/)||is('shared.manual',/^(?:本人指示|自分で指示)$/)){
                const mode=is('shared.auto',/^(?:おまかせ|全部任せる)$/)?'auto':'manual';await run('control',{mode});return answer(t('shared.moveCost')+'\n'+t('talk.resumeHelp'),{control:mode,armed:false});}
            if(is('shared.pause',/^(?:停止|止めて|中断して)$/)){const r=await run('status');return answer(t('shared.pause'),{...await run('pause',{revision:r.room.revision}),armed:false});}
            if(is('shared.resume',/^(?:再開して|再開)$/)){const r=await run('status');ask({kind:'resume',revision:r.room.revision});return answer(t('shared.moveCost')+'\n'+t('talk.confirm'));}
            if(is('shared.peer.reconnect',/^(?:再接続して|再接続)$/))return answer(t('shared.peer.connecting'),{...await run('peer-reconnect'),reconnecting:true,armed:false});
            if(is('sealed.resultConfirm',/^(?:結果を確認|結果を見せて)$/)){const r=await run('status');if(r.room.status!=='result')return answer(t('shared.state',t('shared.status.'+r.room.status),r.room.used,r.room.limit),r);return answer(t('sealed.resultConfirm'),{...await run('ack',{sequence:Math.max(r.room.acknowledged||0,r.room.records.at(-1)?.sequence||0),result:true})});}
            if(is('shared.takeSeat',/^(?:対戦の席に着く)$/)){const p=await run('preview');return answer(t('shared.takeSeat'),{startArmed:true,approval:p.approval,stage:'prepare'});}
            if(is('shared.refresh',/^(?:更新|状態を確認)$/)){const v=await run('view');if(v.lobby)return answer(t('shared.roomStorage'),{...await run('lobby-status'),stage:'prepare'});if(list)return await fetchList(list.kind,list.purpose);return answer(t('talk.help'));}
            const v=await run('view');if(v.connected||v.local){const r=await run('status');if(r.room?.status==='active'&&v.control!=='auto')return answer(t('shared.sendInstruction'),{instruction:input,revision:r.room.revision});}
            return answer(t('talk.help'));
        }catch(e){return e.result||{ok:false,error:e.message};}finally{busy=false;}
    },reset(){list=null;selected=null;pending=null;approval=null;owner=null;}};
}
module.exports={createConversation};
