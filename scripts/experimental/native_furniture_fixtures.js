'use strict';
// Reuse synthetic progression helpers without registering or running test cases.
// No player profile, playtest evidence or archived runtime is used as a fixture.
const fs=require('node:fs'),path=require('node:path'),{createRequire}=require('node:module');
const file=path.resolve(__dirname,'../../tests/experimental_word_llm_native_game.test.js'),localRequire=createRequire(file),fixtureModule={exports:{}};
const source=fs.readFileSync(file,'utf8')+'\nmodule.exports={chestFixture,bedFixture,furnitureOrder,furnitureWalk,craftMaterials,homeOrder};';
new Function('require','module','exports',source)(name=>name==='node:test'?{test(){}}:localRequire(name),fixtureModule,fixtureModule.exports);
module.exports=fixtureModule.exports;
