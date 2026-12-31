'use strict';
const {app,safeStorage}=require('electron');
if(process.argv.includes('--steam-p2p'))require('../../services/native-steam/sdk').enableOverlay();
const fs=require('node:fs'),path=require('node:path');
const phoneConfig=require('./native_phone_mic_config');
// Consume before any CLI or credential-reader child can inherit these values.
const suppliedPhoneConfig=phoneConfig.takeEnvironment(process.env);
const core=require('../../experimental_word_llm_native_runtime');
const {randomUUID}=require('node:crypto');
const {createCurrentProfiles}=require('./native_store');
const {createSession}=require('./native_card_approval');
const directory=path.join(app.getPath('appData'),'AIPetGame-WordLearning-LLMNative');
app.setPath('userData',directory);
if(!app.requestSingleInstanceLock()){
    console.error(process.argv.includes('--account-debug')?'[word-native] Native game is running; account setup was not opened.':'[word-native] Another native window is already running; activating it.');app.quit();
}
else {
    let window,session;
    app.on('second-instance',(_event,argv)=>{if(argv.includes('--account-debug'))return;if(window){window.show();window.focus();}});
    app.whenReady().then(async()=>{
        console.log('[word-native] Preparing the native window.');
        const steamP2P=process.argv.includes('--steam-p2p');
        let aiOptions={};
        if(steamP2P){
            const readiness=await require('./native_ai_setup').prepare(path.join(app.getPath('appData'),'AIPetGame-WordLearning-Gemini'));
            if(!readiness.ok)throw Error('AI setup: '+readiness.status+'. Use Setup-AI.cmd outside the game.');
            aiOptions=readiness.responderOptions;
        }
        if(steamP2P)require('../../services/native-steam/sdk').getSDK();
        const steamMode=!steamP2P&&(process.argv.includes('--steam')||!!process.env.SteamAppId||!!process.env.WORD_STEAM_APP_ID||!!process.env.WORD_STEAM_AUTH_URL);
        const steamAppId=Number(process.env.WORD_STEAM_APP_ID||process.env.SteamAppId),steamOrigin=process.env.WORD_STEAM_AUTH_URL;
        delete process.env.WORD_STEAM_AUTH_URL;delete process.env.WORD_STEAM_APP_ID;
        const account=require('./native_shared_catalog').createCatalog({vault:require('./native_account_vault').createVault(directory,safeStorage),
            steam:steamMode?require('./native_steam_account').createSteamLogin({appId:steamAppId,origin:steamOrigin}):null});
        if(!steamP2P)await account.restore();
        if(process.argv.includes('--account-debug')){await require('./native_account_window').openAccount(account,{debug:true});app.quit();return;}
        const store=createCurrentProfiles(directory);
        const suppliedVoiceKey=process.env.WORD_GEMINI_TTS_KEY;delete process.env.WORD_GEMINI_TTS_KEY;
        const voiceKey=suppliedVoiceKey||await require('./native_voice_key').loadKey(directory,{executable:process.execPath});
        // Reuse the existing CLI's dedicated login. Never copy/read its token or a game save.
        const responder=require('./gemini_reply').createResponder(path.join(app.getPath('appData'),'AIPetGame-WordLearning-Gemini'),{...aiOptions,protocol:require('./native_sealed_chat').protocol(core.protocol),measure:true});
        const mentorResponder=require('./gemini_reply').createResponder(path.join(app.getPath('appData'),'AIPetGame-WordLearning-Gemini'),{...aiOptions,protocol:require('./native_mentor').protocol});
        const practiceResponder=require('./gemini_reply').createResponder(path.join(app.getPath('appData'),'AIPetGame-WordLearning-Gemini'),{...aiOptions,protocol:require('./native_practice').protocol});
        const resumeResponder=require('./gemini_reply').createResponder(path.join(app.getPath('appData'),'AIPetGame-WordLearning-Gemini'),{...aiOptions,protocol:require('./native_resume').protocol});
        const recorder=require('./playtest_store').createRecorder({files:['scripts/experimental/native_account_window.js','scripts/experimental/native_account_preload.js','scripts/experimental/native_account_ui.js','scripts/experimental/native_account_vault.js','scripts/experimental/native_account.html','scripts/experimental/native_account.css','scripts/experimental/native_steam_account.js','scripts/experimental/native_shared_conversation.js','experimental_word_llm_native_shared_ui.js','scripts/experimental/native_shared_cards.js','scripts/experimental/native_shared_client.js','scripts/experimental/native_shared_room.js','scripts/experimental/native_shared_store.js','experimental_word_llm_native_authored.js','experimental_word_llm_native_sealed_labels.js','experimental_word_llm_native_sealed.js','experimental_word_llm_native_sealed_ui.js','experimental_word_llm_native_casino.js','experimental_word_llm_native_casino_ui.js','experimental_word_llm_native_casino_art.js','casino_map_core.js','experimental_word_llm_native_furniture.js','experimental_word_llm_native_ground.js','experimental_word_llm_native_storage.js','experimental_word_llm_native_home.js','myhome_map_core.js','dungeon_render.js','experimental_word_llm_native_absence.js','scripts/experimental/native_resume.js','experimental_word_llm_native.js','experimental_word_llm_native_ui.js',
            'experimental_word_llm_native_shared_labels.js','experimental_word_llm_native.html','experimental_word_llm_native.css','scripts/experimental/native_store.js','scripts/experimental/native_sealed_chat.js','scripts/experimental/native_sealed_presentation.js','scripts/experimental/native_sealed_companion.js',
            'scripts/experimental/native_electron.js','scripts/experimental/native_ai_setup.js','scripts/experimental/native.js','scripts/experimental/native_preload.js','scripts/experimental/native_window.js','scripts/experimental/gemini_reply.js',
            'scripts/experimental/native_shared_catalog.js','scripts/experimental/native_shared_journey_locales.js','scripts/experimental/native_shared_directory.js','scripts/experimental/native_shared_peer.js','scripts/experimental/native_shared_peer_rtc.js','scripts/experimental/native_shared_peer_preload.js','scripts/experimental/native_shared_peer_worker.js','scripts/experimental/native_shared_peer_worker.html',
            'scripts/experimental/native_shared_steam.js','services/native-steam/sdk.js','services/native-steam/wire.js',
            'scripts/experimental/antigravity_install.js','scripts/experimental/playtest_store.js','experimental_word_reply_awareness.js',
            'experimental_word_llm_native_runtime.js','experimental_word_llm_native_game.js','experimental_word_llm_native_perception.js','experimental_word_llm_native_island.html',
            'experimental_word_environment.js','experimental_word_environment_art.js','experimental_word_environment_labels.js','experimental_word_environment_ui.js','scripts/experimental/native_weather.js',
            'experimental_word_llm_native_reference.js','experimental_word_llm_native_island_ui.js','experimental_word_llm_native_scene.js','experimental_word_llm_native_passage.js','experimental_word_llm_native_book.js',
            'experimental_word_llm_native_drawing.js','experimental_word_llm_native_stars.js','scripts/experimental/native_island.js',
            'experimental_word_llm_native_book.css','experimental_word_llm_native_island.css','experimental_word_start_questions.js',
            'experimental_word_island_boot.js','experimental_word_island_navigation.js','data.js','island_shared.js','game_settings_core.js','experimental_word_llm_native_music.js',
            'view_renderer.js','localization_core.js','localization_catalog.js','locales/ja.json','locales/en.json','locales/zh-CN.json','locales/ru.json','locales/es-ES.json','locales/pt-BR.json','locales/de.json','experimental_word_llm_native_voice.js',
            'experimental_word_llm_native_voice_ui.js','experimental_word_llm_native_own_voice_ui.js','experimental_word_llm_native_phone_mic_ui.js','experimental_word_phone_mic_peer.js','scripts/experimental/native_phone_mic.js','scripts/experimental/native_phone_mic_config.js','experimental_word_llm_native_voice_design.js','scripts/experimental/native_voice_designs.js','scripts/experimental/native_voice.js','scripts/experimental/native_voice_replication.js','scripts/experimental/native_voice_routing.js','scripts/experimental/native_voice_credentials.js','scripts/experimental/native_voice_key.js',
            'scripts/experimental/native_card_approval.js','scripts/experimental/native_card_approval_locales.js',
            'scripts/experimental/native_mentor.js','experimental_word_llm_native_mentor_ui.js','experimental_word_llm_native_mentor.css','experimental_word_master_window.js','experimental_word_master_window.css','experimental_word_llm_native_walk.js',
            'experimental_word_llm_native_calendar.js','experimental_word_llm_native_compass.js','experimental_word_llm_native_practice.js','scripts/experimental/native_practice.js']});
        const sessionId=randomUUID();let sequence=0;
        recorder.append({sessionId,sequence:++sequence,event:{kind:'session',at:Date.now(),mode:'llm-native',runtime:recorder.version}});
        let voice,shared;
        session=createSession({store,responder,mentorResponder,practiceResponder,resumeResponder,handCapacity:true,speechStyle:species=>voice?.speechStyle(species)||'',sealedDecider:{reply:p=>shared.decide(p),cancel:()=>shared?.cancelDecision(),explain:reason=>shared.explain(reason)},record:event=>{
            fs.appendFileSync(path.join(directory,'native-playtest.jsonl'),JSON.stringify(event)+'\n','utf8');
            recorder.append({sessionId,sequence:++sequence,event:event.kind.startsWith('mentor_')?event:event.kind==='input'?{...event,kind:'player',text:event.packet.input}:event.kind==='reference_input'?{...event,kind:'player'}:{...event,kind:'native_result'}});
        }});
        // The cloud voice key belongs to this main process, never the CLI or renderer.
        voice=require('./native_voice').createVoice({directory,session,key:()=>voiceKey});
        const sharedResponder=require('./gemini_reply').createResponder(path.join(app.getPath('appData'),'AIPetGame-WordLearning-Gemini'),{...aiOptions,protocol:require('./native_shared_cards').protocol,measure:true});
        shared=require('./native_shared_client').createClient({getState:()=>session.load().state,getFile:()=>store.file,responder:sharedResponder,catalog:account,style:species=>voice.speechStyle(species),peerFactory:steamP2P?require('./native_shared_steam').createPeer:require('./native_shared_peer').createPeer,peerTransport:steamP2P?'steam':'firebase',copyText:text=>require('electron').clipboard.writeText(text),adoptRule:rule=>session.adoptSharedRule(rule)});
        session.sharedLine=id=>shared.line(id);session.sharedPlaybackLine=(id,index)=>shared.playbackLine(id,index);
        const phoneMic=require('./native_phone_mic').createPhoneMic(phoneConfig.load(directory,safeStorage,suppliedPhoneConfig));
        const weather=require('./native_weather').createWeather({enabled:process.env.WORD_WEATHER_EVALUATION==='1'});delete process.env.WORD_WEATHER_EVALUATION;
        window=require('./native_window').openWindow(session,{voice,phoneMic,shared,account:steamP2P?null:account,weather});
        window.on('show',()=>console.log('[word-native] Window visibility: '+String(window.isVisible())));
        window.webContents.on('did-fail-load',(_event,code)=>console.error('[word-native] Page load failed: '+code));
        window.webContents.on('render-process-gone',(_event,details)=>console.error('[word-native] Renderer stopped: '+details.reason+', code='+details.exitCode));
        window.on('unresponsive',()=>console.error('[word-native] The native window is not responding.'));
        window.on('closed',()=>{shared.dispose();window=null;});
    }).catch(error=>{console.error('[word-native] Startup failed:',error.stack || error.message);app.exit(1);});
    app.on('before-quit',()=>session?.dispose());
    app.on('window-all-closed',()=>app.quit());
}
