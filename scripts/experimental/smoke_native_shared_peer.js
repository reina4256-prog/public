'use strict';
const path=require('node:path'),fs=require('node:fs');
if(!process.versions.electron){const env={...process.env};delete env.ELECTRON_RUN_AS_NODE;require('node:child_process').spawn(require('electron'),[__filename,...process.argv.slice(2)],{env,stdio:'inherit',windowsHide:true}).on('exit',c=>process.exitCode=c??1);}
else{
    const {app}=require('electron'),assert=require('node:assert/strict'),directory=fs.mkdtempSync(path.resolve(__dirname,'../../docs/.local-history/verification-runs/peer-rtc-')),checks=[],cleanup=[],directories=[],real=process.argv.includes('--firebase');
    const crypto=require('node:crypto'),files=['native_shared_peer.js','native_shared_directory.js','native_shared_peer_rtc.js','native_shared_peer_preload.js','native_shared_peer_worker.js','native_shared_peer_worker.html','native_shared_room.js','native_shared_client.js'];
    const hashes=()=>Object.fromEntries(files.map(file=>[file,crypto.createHash('sha256').update(fs.readFileSync(path.join(__dirname,file))).digest('hex')])),initial=hashes();
    app.disableHardwareAcceleration();app.setPath('userData',path.join(directory,'profile'));app.on('window-all-closed',()=>{});
    const timer=setTimeout(()=>{fs.writeFileSync(path.join(directory,'timeout.json'),JSON.stringify({checks}));app.exit(1);},120000);
    app.whenReady().then(async()=>{
        const file=path.resolve(__dirname,'../../tests/experimental_word_llm_native_shared.test.js'),req=require('node:module').createRequire(file),mod={exports:{}};
        new Function('require','module','__dirname',fs.readFileSync(file,'utf8'))(id=>id==='node:test'?{test(){}}:req(id),mod,path.dirname(file));
        for(const person of real?['dealer']:['dealer','adventurer','building']){
            const h=mod.exports.peerHarness({after:fn=>cleanup.push(fn)},{directory:path.join(directory,person),rtcFactory:require('./native_shared_peer_rtc').createRTC,...(real?{matchmakingFactory:()=>{const d=require('./native_shared_directory').createDirectory();directories.push(d);return d;}}:{})});
            const a=await h.a.create({rule:mod.exports.rule,profile:mod.exports.profile('A',person)}),r=await h.b.connect(a.code);assert.deepEqual(r.rule,mod.exports.rule);
            const b=await h.b.request('join',{profile:mod.exports.profile('B',person)});let s=await h.a.request('status',{},a.token);s=await h.a.request('resume',{revision:s.revision},a.token);
            const v=JSON.parse(fs.readFileSync(path.join(h.base,'c','peer-checkpoint-v1.json'))),actor=require('../../experimental_word_llm_native_sealed').authored.actor(v.value.room.match),api=actor==='c'?h.a:h.b,token=actor==='c'?a.token:b.token;
            const x=await api.request('claim',{revision:s.revision,locale:'en'},token);assert.ok(x.ticket);assert.ok(!JSON.stringify(x.packet).includes((actor==='c'?'B':'A')+' PRIVATE TRAP'));
            s=await api.request('complete',{ticket:x.ticket,result:{ok:true,proposal:{action:{kind:'end'}}}},token);assert.equal(s.records.length,1);
            assert.equal(fs.readFileSync(path.join(h.base,'c','peer-checkpoint-v1.json'),'utf8'),fs.readFileSync(path.join(h.base,'n','peer-checkpoint-v1.json'),'utf8'));
            checks.push({person,connected:true,ownerOnly:true,oneSavedMove:true,identicalReplicas:true});if(real)await directories[0].request(a.code.split('-')[0],'','DELETE');h.a.close();h.b.close();
        }
        assert.deepEqual(hashes(),initial);fs.writeFileSync(path.join(directory,'summary.json'),JSON.stringify({checks,hashes:initial,environment:real?'Real Firebase anonymous auth + RTDB signaling/lease and real Electron WebRTC on one PC; synthetic model action; no external NAT, model or TTS':'Real Electron WebRTC on one PC; synthetic in-memory Firebase directory; synthetic model action; no real Firebase, external NAT, model or TTS'},null,2));console.log(JSON.stringify({directory,checks}));clearTimeout(timer);app.exit(0);
    }).catch(error=>{const diagnostics=directories.map(d=>d.diagnostic());for(const fn of cleanup)fn();fs.writeFileSync(path.join(directory,'summary.json'),JSON.stringify({checks,error:error.stack,diagnostics},null,2));console.error(directory,error,diagnostics);clearTimeout(timer);app.exit(1);});
}
