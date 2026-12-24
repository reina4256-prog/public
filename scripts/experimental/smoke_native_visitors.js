'use strict';
const fs=require('node:fs'),path=require('node:path');
if(!process.versions.electron){const env={...process.env};delete env.ELECTRON_RUN_AS_NODE;const child=require('node:child_process').spawn(require('electron'),[__filename,...process.argv.slice(2)],{env,stdio:'inherit',windowsHide:true});child.on('exit',code=>process.exitCode=code??1);child.on('error',e=>{console.error(e);process.exitCode=1;});}
else{
    const assert=require('node:assert/strict'),{app}=require('electron'),core=require('../../experimental_word_llm_native_runtime'),c=core.game.casino;
    const directory=fs.mkdtempSync(path.resolve(__dirname,'../../docs/.local-history/verification-runs/native-visitors-'));app.disableHardwareAcceleration();app.setPath('userData',path.join(directory,'profile'));app.on('window-all-closed',()=>{});
    const decks=process.argv.includes('--decks'),talks=process.argv.includes('--talk'),errors=[],checks=[],packets=[],voices=[],events=[],sleep=ms=>new Promise(r=>setTimeout(r,ms));let window,session,voice,now=Date.now();
    const files=['scripts/experimental/smoke_native_visitors.js','tests/experimental_word_llm_native_game.test.js','casino_map_core.js','experimental_word_llm_native_casino.js','experimental_word_llm_native_casino_ui.js','experimental_word_llm_native_game.js','experimental_word_llm_native_walk.js','experimental_word_llm_native_practice.js','experimental_word_llm_native_compass.js','experimental_word_llm_native_runtime.js','scripts/experimental/native_practice.js','scripts/experimental/native_mentor.js','scripts/experimental/native_voice.js','scripts/experimental/native_store.js','scripts/experimental/native_window.js','localization_catalog.js',...core.locales.map(l=>'locales/'+l+'.json')];
    files.push('dungeon_render.js','adventurer_dungeon_walk.png','experimental_word_dungeon_visuals.json','experimental_word_llm_native_mentor_ui.js','experimental_word_llm_native_island_ui.js');
    const hashes=Object.fromEntries(files.map(f=>[f,require('node:crypto').createHash('sha256').update(fs.readFileSync(path.resolve(__dirname,'../..',f))).digest('hex')]));
    const evaluate=s=>window.webContents.executeJavaScript(s,true),until=async fn=>{for(let i=0;i<1800;i++){if(await fn())return;await sleep(30);}throw Error('Timeout');};
    const timer=setTimeout(()=>{fs.writeFileSync(path.join(directory,'timeout.json'),JSON.stringify({checks,errors}));app.exit(1);},decks?900000:600000);
    const capture=async file=>{await evaluate('document.activeElement?.blur();new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))');window.webContents.invalidate();await sleep(200);
        // Hidden-window capture can return the previous compositor frame after a
        // resize/language change. Prime it, then capture the committed new frame.
        await window.webContents.capturePage();await evaluate('new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))');window.webContents.invalidate();await sleep(200);
        fs.writeFileSync(path.join(directory,file),(await window.webContents.capturePage()).toPNG());};
    function wav(){const b=Buffer.alloc(4844);b.write('RIFF');b.writeUInt32LE(b.length-8,4);b.write('WAVEfmt ',8);b.writeUInt32LE(16,16);b.writeUInt16LE(1,20);b.writeUInt16LE(1,22);b.writeUInt32LE(24000,24);b.writeUInt32LE(48000,28);b.writeUInt16LE(2,32);b.writeUInt16LE(16,34);b.write('data',36);b.writeUInt32LE(4800,40);return b;}
    async function open(){window=require('./native_window').openWindow(session,{show:false,voice});window.webContents.setBackgroundThrottling(false);window.webContents.on('console-message',(_e,level,message)=>{if(level===3)errors.push(message);});await until(()=>evaluate('!document.getElementById("entry").hidden'));await evaluate('document.getElementById("logo").click()');await until(()=>evaluate('!document.getElementById("continue-game").hidden'));await evaluate('document.getElementById("continue-game").click()');await until(()=>evaluate('!document.getElementById("play").hidden'));}
    async function close(){await evaluate('window.requestAnimationFrame=()=>0;document.addEventListener("visibilitychange",event=>event.stopImmediatePropagation(),true);window.NativeVoiceUI.stop();true');await sleep(300);const closed=new Promise(resolve=>window.once('closed',resolve));window.destroy();await closed;session.dispose();}
    async function visibleRoom(name){
        const result=await evaluate('('+((g)=>{
            const render=game=>{const canvas=document.createElement('canvas');canvas.width=800;canvas.height=480;window.NativeCasinoInterior.draw(canvas.getContext('2d'),800,480,game);return canvas;};
            const actual=render(g),absent=structuredClone(g);absent.walk.roaming.target=null;
            const other=render(absent),a=actual.getContext('2d').getImageData(0,0,800,480).data,b=other.getContext('2d').getImageData(0,0,800,480).data;
            let changed=0;for(let i=0;i<a.length;i+=4)if(a[i]!==b[i]||a[i+1]!==b[i+1]||a[i+2]!==b[i+2])changed++;
            return {changed,png:actual.toDataURL('image/png')};
        }).toString()+')('+JSON.stringify(session.load().state.game)+')');
        assert.ok(result.changed>1000,'Actual room must contain visible adventurer pixels: '+result.changed);
        fs.writeFileSync(path.join(directory,name+'.png'),Buffer.from(result.png.split(',')[1],'base64'));
        return result.changed;
    }
    async function submit(input){await until(()=>evaluate('!document.getElementById("send").disabled'));const count=session.load().state.turns.length;await evaluate('document.getElementById("input").value='+JSON.stringify(input)+';document.getElementById("send").click();true');await until(()=>session.load().state.turns.length>count&&session.load().state.turns.at(-1).status!=='pending');assert.equal(session.load().state.turns.at(-1).status,'complete');if(!talks)await until(()=>evaluate('!window.NativeCasinoUI.pending&&!window.NativeVoiceUI.pending&&!document.getElementById("send").disabled'));}
    async function adventurerArt(){
        const source=fs.readFileSync(path.resolve(__dirname,'../../dungeon_render.js'),'utf8');
        const start=source.indexOf('window.createDungeonSprite = function');
        const end=source.indexOf('window.applyDungeonWalkCosmetics = function',start);
        assert.ok(start>=0&&end>start);const legacy=source.slice(start,end);
        const projected=JSON.parse(fs.readFileSync(path.resolve(__dirname,'../../experimental_word_dungeon_visuals.json'),'utf8'));
        const result=await evaluate('('+asyncArt.toString()+')((()=>{const window={DUNGEON_SPRITES:globalThis.DUNGEON_SPRITES};'+legacy+'return window.createDungeonSprite;})())');
        const expected=[171358,171014,143360,143034];
        assert.equal(result.total,expected.reduce((a,b)=>a+b,0));
        for(const [i,pose] of result.poses.entries()){
            assert.equal(pose.alpha,expected[i]);assert.deepEqual(pose.inset,[4,4,4,4]);assert.ok(pose.rendered>2000);
            assert.deepEqual(pose.art,projected['adventurer_'+pose.direction]);
            assert.equal(pose.css.position,`-${pose.art.sx}px -${pose.art.sy}px`);
            assert.equal(pose.css.width,pose.art.sw+'px');assert.equal(pose.css.height,pose.art.sh+'px');
        }
        fs.writeFileSync(path.join(directory,'adventurer-four-directions.png'),Buffer.from(result.png.split(',')[1],'base64'));
        fs.writeFileSync(path.join(directory,'adventurer-pixels.json'),JSON.stringify(result.poses,null,2));
        checks.push('adventurer: all four full figures, transparent 4px border, no duplicated/clipped source pixels, visible native pixels and shared legacy CSS/projected atlas');
    }
    async function asyncArt(legacySprite){
        const image=new Image();image.src='adventurer_dungeon_walk.png';await image.decode();
        const atlas=document.createElement('canvas');atlas.width=image.naturalWidth;atlas.height=image.naturalHeight;
        const ac=atlas.getContext('2d',{willReadFrequently:true});ac.drawImage(image,0,0);
        const alpha=(data)=>{let n=0;for(let i=3;i<data.length;i+=4)if(data[i])n++;return n;};
        const total=alpha(ac.getImageData(0,0,atlas.width,atlas.height).data);
        const sheet=document.createElement('canvas');sheet.width=800;sheet.height=250;const sc=sheet.getContext('2d');sc.fillStyle='#22383b';sc.fillRect(0,0,800,250);
        const poses=[];
        for(const [i,direction] of ['down','up','left','right'].entries()){
            const art=window.DUNGEON_SPRITES['adventurer_'+direction];
            if(art.sx<0||art.sy<0||art.sx+art.sw>atlas.width||art.sy+art.sh>atlas.height)throw Error('Out of atlas');
            const data=ac.getImageData(art.sx,art.sy,art.sw,art.sh).data;let x0=art.sw,y0=art.sh,x1=-1,y1=-1;
            for(let y=0;y<art.sh;y++)for(let x=0;x<art.sw;x++)if(data[(y*art.sw+x)*4+3]){x0=Math.min(x0,x);y0=Math.min(y0,y);x1=Math.max(x1,x);y1=Math.max(y1,y);}
            const sprite=document.createElement('canvas');sprite.width=200;sprite.height=220;const ctx=sprite.getContext('2d');window.NativeCasinoInterior.character(ctx,'adventurer',direction,100,210,180);
            const rendered=alpha(ctx.getImageData(0,0,200,220).data);sc.drawImage(sprite,i*200,0);sc.fillStyle='#fff';sc.font='18px sans-serif';sc.fillText(direction,i*200+65,240);
            const inner=legacySprite('adventurer_'+direction,1).firstChild;
            poses.push({direction,art,alpha:alpha(data),inset:[x0,y0,art.sw-x1-1,art.sh-y1-1],rendered,css:{position:inner.style.backgroundPosition,width:inner.style.width,height:inner.style.height}});
        }
        return {total,poses,png:sheet.toDataURL('image/png')};
    }
    app.whenReady().then(async()=>{
        const fixture=path.resolve(__dirname,'../../tests/experimental_word_llm_native_game.test.js'),req=require('node:module').createRequire(fixture),mod={exports:{}};
        new Function('require','module',fs.readFileSync(fixture,'utf8')+'\nmodule.exports={casinoMatchFixture,casinoBoard,casinoOrder,npcDefinition,casinoInvitationFixture};')(name=>name==='node:test'?{test(){}}:req(name),mod);
        const {createProfiles,createSession}=require('./native_store');
        if(talks){for(const npc of ['adventurer','building']){
            const state=mod.exports.casinoInvitationFixture(false,true),g=state.game,r=npc==='building'?g.walk.builder:g.walk.roaming;r.target=c.ID;now=r.nextAt-1;
            const store=createProfiles(path.join(directory,npc,'save'));assert.ok(store.save(state).ok);
            const protocol=require('./native_practice'),pr=core.game.practice,options={store,record:e=>events.push(e),wallClock:()=>now,
                responder:{cancel(){},dispose(){},async reply(p){packets.push(p);assert.ok(core.validPacket(p));const inviting=p.input.startsWith('Contact '),chat=p.input.startsWith('Hello ');
                    if(inviting||chat){assert.equal(p.practice,undefined);assert.equal(p.inventory.water,1);assert.equal(p.inventory.bottle,'full');assert.ok(!JSON.stringify(p).includes('See you again.'));}
                    return {ok:true,proposal:{reply:'I will respond.',interpretation:{kind:'request',summary:'The current request.'},memories:[],references:[],terms:[],action:null,focus:null,confirmation:null,...(inviting?{compass:{kind:'call',contact:npc,purpose:'invite',quote:p.input}}:chat?{}:{casino:{kind:'talk',opponent:npc,quote:p.input}})}};}},
                practiceResponder:{cancel(){},dispose(){},async reply(p){packets.push(p);assert.ok(protocol.protocol.valid(p));assert.equal(p.mentor.id,npc==='building'?'building':'explore');
                    if(p.context.goal==='compass-call'){assert.equal(p.context.purpose,'invite');return {ok:true,proposal:{text:p.stage==='offer'?'I will head to the casino.':'Thank you for coming.',choice:null,agree:true}};}
                    assert.equal(p.context.place,'casino');
                    const text=p.stage==='offer'?'Hello. Exchange contacts?':p.stage==='decision'?'I accept your contact.':'Thank you. See you again.',proposal={text,choice:null,...(p.context.link?(p.stage==='offer'?{linkOffer:{quote:text}}:p.stage==='decision'?{linkAccept:{quote:text}}:{}):{})};assert.ok(protocol.validResult(proposal,p.stage,p.context));return {ok:true,proposal};}}};
            const makeVoice=()=>require('./native_voice').createVoice({directory:path.join(directory,npc,'voice'),session,key:()=> 'fixture',fetcher:async(_u,o)=>{voices.push(JSON.parse(o.body));return new Response(JSON.stringify({steps:[{type:'model_output',content:[{type:'audio',data:wav().toString('base64')}]}]}));}});
            session=createSession(options);voice=makeVoice();assert.ok(voice.save({version:1,enabled:true,voices:{'mentor-builder':'Orus',[g.origin.appearance]:'Kore'}}).ok);await open();
            await evaluate('(()=>{const after=window.NativePracticeUI.afterChat;window.NativePracticeUI.afterChat=s=>{try{return after(s);}catch(e){window.indoorError=e.stack;throw e;}};})()');
            await submit('Talk to the '+(npc==='building'?'builder':'adventurer'));
            const ui=await evaluate('({error:window.indoorError,hidden:document.hidden,status:document.getElementById("status").textContent,pending:window.NativePracticeUI.pending,voice:window.NativeVoiceUI.pending,dialog:document.getElementById("mentor-close").closest("dialog").open})');fs.writeFileSync(path.join(directory,npc+'-after-submit.json'),JSON.stringify(ui));assert.equal(ui.error,undefined);
            await until(()=>pr.current(session.load().state.game)?.phase==='done');await until(()=>evaluate('!window.NativePracticeUI.pending&&!window.NativeVoiceUI.pending'));
            assert.ok(await evaluate('document.getElementById("mentor-close").closest("dialog").open'));const saved=session.load().state,p=pr.current(saved.game);assert.equal(p.lines.length,3);assert.ok(core.validState(saved));assert.ok(pr.compass.contacts(saved.game).includes(npc));
            const utterance=text=>voices.findLast(v=>v.input?.some(row=>row.content?.some(item=>item.text===text)));assert.equal(utterance('Hello. Exchange contacts?').generation_config.speech_config[0].voice,npc==='building'?'Orus':'Leda');assert.equal(utterance('I accept your contact.').generation_config.speech_config[0].voice,'Kore');
            const before=[packets.length,voices.length];for(const locale of core.locales)for(const width of [1160,420]){window.setSize(width,850);await evaluate('window.GameI18n.setLanguage('+JSON.stringify(locale)+');true');const catalog=require('../../locales/'+locale+'.json');assert.ok(await evaluate('document.getElementById("mentor-log").textContent.includes("See you again")'));await capture(npc+'-talk-'+locale+'-'+width+'.png');
                for(const [id,expected] of [['mentor-close',catalog['話を終える']],['mentor-history-title',catalog['会話をふりかえる']],['mentor-status',catalog['またお話ししよう。']],['word-master-name',catalog[c.PEOPLE[npc].name]]])assert.equal(await evaluate('document.getElementById('+JSON.stringify(id)+').textContent'),expected);
                const speech=await evaluate('(()=>{const n=document.getElementById("word-master-text");return {hidden:n.hidden,text:n.textContent,height:n.getBoundingClientRect().height};})()');assert.equal(speech.hidden,false);assert.ok(speech.text.includes('See you again.'));assert.ok(speech.height>0);}
            assert.deepEqual([packets.length,voices.length],before);await evaluate('document.getElementById("mentor-close").click();true');await submit('Hello after the indoor conversation');
            await until(()=>evaluate('!window.NativePracticeUI.pending&&!window.NativeVoiceUI.pending'));const afterChat=[packets.length,voices.length];
            assert.ok(session.load().state.turns.at(-1).practice);assert.ok(core.validState(session.load().state));await close();session=createSession(options);voice=makeVoice();await open();assert.deepEqual(pr.current(session.load().state.game).lines,p.lines);assert.ok(core.validState(session.load().state));assert.deepEqual([packets.length,voices.length],afterChat);assert.equal(await evaluate('document.getElementById("mentor-close").closest("dialog").open'),false);
            for(let i=0;i<30&&c.visitors(session.load().state.game).includes(npc);i++){now+=core.game.walk.stayMs+1;assert.ok(session.pulse(false).ok);}assert.ok(!c.visitors(session.load().state.game).includes(npc));
            await submit('Contact the '+(npc==='building'?'builder':'adventurer')+' and invite '+(npc==='building'?'him':'her')+' to the casino');
            await until(()=>pr.current(session.load().state.game)?.remote?.trip);await until(()=>evaluate('!window.NativePracticeUI.pending&&!window.NativeVoiceUI.pending'));
            const invited=session.load().state,trip=structuredClone(pr.current(invited.game).remote.trip);assert.ok(core.validState(invited));assert.equal(pr.possessions(invited.game).water,1);
            const backup=JSON.parse(fs.readFileSync(path.join(directory,npc,'save','native-memory.json.backup'),'utf8'));assert.ok(core.validState(backup));await close();const afterInvite=[packets.length,voices.length];session=createSession(options);voice=makeVoice();await open();assert.deepEqual(pr.current(session.load().state.game).remote.trip,trip);assert.ok(core.validState(session.load().state));assert.deepEqual([packets.length,voices.length],afterInvite);await close();
            checks.push(npc+': actual indoor modal, three original lines, contact evidence, actor-specific voice subjects, seven locales/two widths; next normal input and compass invitation preserve full water bottle, atomic backup, fresh window/session resume and original trip without regeneration/audio');
        }assert.deepEqual(errors,[]);fs.writeFileSync(path.join(directory,'summary.json'),JSON.stringify({ok:true,directory,checks,errors,hashes,packets,voices,events},null,2));console.log(JSON.stringify({ok:true,directory,checks,errors,calls:packets.length,voices:voices.length}));clearTimeout(timer);app.exit(0);return;}
        for(const npc of ['adventurer','building']){
            let state=mod.exports.casinoMatchFixture(false);
            if(decks){state=mod.exports.casinoOrder(state,'Create rules','rules',{text:'Start NPC turn1 with companion slot1 HP3 attack1, NPC slot1 with one damage and NPC slot6 on field. Both start with one resource. Alternate turns. Gain one resource and draw one at turn start. Pay printed costs. Win at ten points. Keep all pending effects.'});state=mod.exports.casinoOrder(state,'Create cards','cards',{cards:[['card-2',state.game.casino.album[0].id,'Guard','1','[unit:basic] HP2, attack1. Remains on the field; may attack once per turn.']]});state=mod.exports.casinoOrder(state,'Build a deck','deck',{ids:Array(20).fill('card-2')});}
            const g=state.game,w=core.game.walk,r=npc==='building'?g.walk.builder:g.walk.roaming;now=r.nextAt;
            for(let i=0;i<100&&r.target!==c.ID;i++){(npc==='building'?w.roamBuilder:w.roam)(g,now);now+=w.stayMs;}assert.equal(r.target,c.ID);now=r.nextAt-1;assert.ok(core.validState(state));
            const store=createProfiles(path.join(directory,npc,'save'));assert.ok(store.save(state).ok);
            const options={store,record:e=>events.push(e),wallClock:()=>now,responder:{cancel(){},dispose(){},async reply(p){packets.push(p);assert.ok(core.validPacket(p));assert.match(core.prompt(p),/ACTUAL VISITING OPPONENT/);let casino;
                if(c.directive(p.input,'rival'))casino={kind:'rival',quote:p.input,...mod.exports.npcDefinition(npc)};
                else if(c.directive(p.input,'start')){const board=JSON.parse(mod.exports.casinoBoard(c.unpackSupply(p.casino).deck));
                    if(decks){board.active='npc';board.c.hand=board.c.hand.filter(id=>id!=='c1');board.c.field=[['c1',3,1]];board.n.hand=board.n.hand.filter(id=>id!=='n1');board.n.deck=board.n.deck.filter(id=>id!=='n6');board.n.field=[['n1',npc==='building'?2:1,1],['n6',1,npc==='building'?0:1]];board.pending=['Existing delayed effect; source kept, expires turn3.'];}
                    const {opponent,...design}=mod.exports.npcDefinition(npc);casino={kind:'start',quote:p.input,opponent:npc,board:JSON.stringify(board),...(p.casino.rivalMissing?{design}:{})};}
                else{const b=JSON.parse(p.casino.match.board);b.c.vp=10;b.fx=[['stat','c','vp',10]];b.talk=[[0,'I remember that final point.','n']];if(decks){b.turn=2;b.active='companion';b.n.res=0;b.n.field[1][3]='Used ability on turn1';
                    if(npc==='building'){b.n.field[0][1]=3;b.fx=[['stat','n','res',-1],['hit','n6','n1',1],['turn',2,'c'],['stat','c','vp',10]];b.talk=[[1,'I repair this damaged machine once.','n']];}
                    else{b.c.field[0][1]=1;b.fx=[['aim','n6','n1'],['stat','n','res',-1],['hit','n1','c1',-2],['turn',2,'c'],['stat','c','vp',10]];b.talk=[[0,'My spirit guides the beetle.','n'],[2,'The beetle attacks with support.','n']];}
                }casino={kind:'play',quote:p.input,board:JSON.stringify(b),finished:true,winner:'companion'};}
                return {ok:true,proposal:{reply:'Let us play together.',interpretation:{kind:'request',summary:'A card match.'},memories:[],references:[],terms:[],action:null,focus:null,confirmation:null,casino}};}}};
            const makeVoice=()=>require('./native_voice').createVoice({directory:path.join(directory,npc,'voice'),session,key:()=> 'fixture',fetcher:async(_u,o)=>{voices.push(JSON.parse(o.body));return new Response(JSON.stringify({steps:[{type:'model_output',content:[{type:'audio',data:wav().toString('base64')}]}]}));}});
            session=createSession(options);voice=makeVoice();assert.ok(voice.save({version:1,enabled:true,voices:{'mentor-builder':'Orus',[state.game.origin.appearance]:'Kore'}}).ok);await open();
            await until(()=>evaluate('!!window.NativeCasinoInterior'));await sleep(500);
            if(npc==='adventurer'){await adventurerArt();await visibleRoom('adventurer-room-pixels');}
            const room=await evaluate('(()=>{const canvas=document.createElement("canvas"),ctx=canvas.getContext("2d"),draw=ctx.drawImage,files=[];ctx.drawImage=function(img,...args){files.push(img.src.split("/").at(-1));return draw.call(this,img,...args);};window.NativeCasinoInterior.draw(ctx,800,480,'+JSON.stringify(session.load().state.game)+');return files;})()');assert.ok(room.includes(c.PEOPLE[npc].skin+'_dungeon_walk.png'));await capture(npc+'-room.png');
            await submit('Start a card match with the '+(npc==='building'?'builder':'adventurer'));assert.equal(c.library(session.load().state.game.casino).match.opponent,npc);
            await submit('Continue the card match');const spokenText=decks?(npc==='building'?'I repair this damaged machine once.':'My spirit guides the beetle.'):'I remember that final point.',spoken=voices.findLast(v=>v.input?.some(row=>row.content?.some(item=>item.text===spokenText)));assert.ok(spoken,'The actual NPC declaration must be spoken');assert.equal(spoken.generation_config.speech_config[0].voice,npc==='building'?'Orus':'Leda');
            if(decks){const companion=voices.findLast(v=>v.input?.some(row=>row.content?.some(item=>item.text==='The victory points will become 10.')));assert.ok(companion);assert.equal(companion.generation_config.speech_config[0].voice,'Kore');}
            if(decks){for(let i=0;i<5;i++){await submit('Start a card match with the '+(npc==='building'?'builder':'adventurer'));const m=c.matches(session.load().state.game.casino).at(-1);assert.equal(m.duel.rival.revision,i===4?2:1);await submit('Continue the card match');}
                const records=c.matches(session.load().state.game.casino),first=records[0].duel,last=records.at(-1).duel;
                assert.equal(last.rival.version,2);assert.deepEqual(last.n.cards,last.rival.cards);assert.ok(last.n.cards.every(a=>!last.c.cards.some(b=>a[4]===b[4])));assert.equal(last.rival.basis.length,5);assert.deepEqual(last.rival.deck.slice(0,-4),first.rival.deck.slice(0,-4));assert.ok(last.rival.deck.filter((id,i)=>id!==first.rival.deck[i]).length<=4);
                const art=await evaluate('(()=>{const item=document.querySelector("[data-instance=n1]");return {text:item.textContent,alpha:Array.from(item.querySelector("canvas").getContext("2d").getImageData(0,0,240,190).data).filter((v,i)=>i%4===3&&v>0).length};})()');assert.ok(art.alpha>1000);assert.ok(art.text.includes(npc==='building'?'Chassis':'Scout'));checks.push(npc+': independent guide-attack / finite-repair mock trace, dedicated visible card pixels, full frozen snapshots and revision2 only on sixth start after five committed completions');}
            const saved=session.load().state,records=c.matches(saved.game.casino),before=[packets.length,voices.length];assert.ok(c.recollection(saved.game.casino,npc));
            for(const locale of core.locales)for(const width of [1160,420]){window.setSize(width,850);await evaluate('window.GameI18n.setLanguage('+JSON.stringify(locale)+');window.NativeCasinoUI.render('+JSON.stringify(saved.game)+');true');const catalog=require('../../locales/'+locale+'.json');assert.equal(await evaluate('document.querySelector(".native-opponent-hud .native-dealer").getAttribute("aria-label")'),catalog[c.PEOPLE[npc].name]);assert.ok(await evaluate('document.querySelector(".native-opponent-hud .native-dealer").style.backgroundImage.includes('+JSON.stringify(c.PEOPLE[npc].skin+'_battle_enemy.png')+')'));assert.ok(await evaluate('document.querySelector(".native-match-history").textContent.includes('+JSON.stringify(catalog['対戦記録'])+')'));assert.equal(await evaluate('document.querySelectorAll(".native-text-cutin,.native-cutin").length'),0);await capture(npc+'-'+locale+'-'+width+'.png');}
            await close();session=createSession(options);voice=makeVoice();await open();assert.ok(core.validState(session.load().state));assert.deepEqual(c.matches(session.load().state.game.casino),records);assert.deepEqual([packets.length,voices.length],before);
            if(npc==='adventurer'){await sleep(500);await visibleRoom('adventurer-resumed-room-pixels');}
            const backup=JSON.parse(fs.readFileSync(path.join(directory,npc,'save','native-memory.json.backup'),'utf8'));assert.ok(core.validState(backup));assert.deepEqual(saved.game.casino.commands.slice(0,backup.game.casino.commands.length),backup.game.casino.commands);
            assert.equal(await evaluate('document.querySelectorAll(".native-text-cutin,.native-cutin,.native-action-line").length'),0);await capture(npc+'-resumed.png');await close();checks.push(npc+': real roaming occupancy, rendered visitor and opponent, persona, existing voice subject, seven locales/two widths, immutable records and atomic backup/fresh window/session resume without generation/audio/replay');
        }
        assert.deepEqual(errors,[]);fs.writeFileSync(path.join(directory,'summary.json'),JSON.stringify({ok:true,directory,checks,errors,hashes,packets,voices,events},null,2));console.log(JSON.stringify({ok:true,directory,checks,errors,calls:packets.length,voices:voices.length}));clearTimeout(timer);app.exit(0);
    }).catch(async e=>{errors.push(e.stack||String(e));try{if(window)await capture('failure.png');fs.writeFileSync(path.join(directory,'failure-state.json'),JSON.stringify(session?.load()));}catch(_){}fs.writeFileSync(path.join(directory,'summary.json'),JSON.stringify({ok:false,directory,checks,errors,hashes,packets,voices,events},null,2));console.error(e.stack);clearTimeout(timer);app.exit(1);});
}
