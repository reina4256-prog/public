'use strict';
const sealed=require('../../experimental_word_llm_native_sealed');
// The referee's instance-to-card map, shuffle, hidden zones and checkpoints
// remain on the host. Finished matches retain the existing result disclosure.
function projectState(state){
    if(!state?.game?.casino?.sealed)return state;
    const result=structuredClone(state);
    result.game.casino.sealed=result.game.casino.sealed.map(m=>m.b.result?m:{
        version:m.version,id:m.id,rules:m.rules,
        source:{rival:{person:m.source?.rival?.person||'dealer'}},
        b:{result:null,c:{h:m.b.c.h},n:{h:m.b.n.h}},
        log:m.log.map(e=>({a:structuredClone(e.a),coin:e.coin})),
        browserView:sealed.view(m,'c')
    });
    return result;
}
module.exports={projectState};
