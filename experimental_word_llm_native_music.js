'use strict';
// Screen routing only. Playback, volume and mute remain owned by the legacy manager.
(()=>{
    let key=null,screen='logo',game=null,table=null;
    function sync(nextScreen,nextGame,nextTable){
        screen=nextScreen;game=nextGame;table=nextTable;
        const manager=window.audioManager;if(!manager)return;
        let track=screen==='logo'?null:screen==='title'?'title':screen==='questions'||screen==='setup'?'personality':game?.origin.appearance||null;
        if(screen==='play'&&game?.casino?.inside){
            track='card_lobby';
            if(table?.visible){const view=table.view;
                track=table.finished?({companion:'card_victory',npc:'card_lose'})[table.winner]||'card_lobby'
                    :Number.isFinite(view?.n.hp)&&view.n.hp<50?'card_chance':Number.isFinite(view?.c.hp)&&view.c.hp<50?'card_pinch':'card_main';
            }else if(table?.buildingDeck)track='card_deck_build';
        }
        if(track===key)return;
        if(key==='title')manager.stopTitleMusic();
        key=track;
        if(track==='title')manager.playTitleMusic(game?[game.origin.appearance]:[]);
        else if(track)manager.playBGM(track);
        else manager.stopBGM();
    }
    // Autoplay rejection is retried only at a real gesture, never on every redraw.
    document.addEventListener('pointerdown',()=>{if(key&&(!window.audioManager.currentAudio||window.audioManager.currentAudio.paused)){
        const manager=window.audioManager;if(manager.currentAudio)void manager.currentAudio.play().catch(()=>{});
        else{key=null;manager.isPlayingTitle=false;sync(screen,game,table);}
    }});
    window.addEventListener('pagehide',()=>{window.audioManager.stopTitleMusic();window.audioManager.stopBGM();key=null;});
    window.NativeMusic={sync};
})();
