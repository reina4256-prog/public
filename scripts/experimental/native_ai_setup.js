'use strict';
// Startup-only checks. No model request, token read, game save or renderer UI.
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const artifact=require('./antigravity_install');
function locations(directory){return {binary:path.join(directory,'runtime',artifact.release.version,'agy.exe'),credential:path.join(directory,'antigravity-home','.gemini','antigravity-cli','antigravity-oauth-token'),report:path.join(directory,'startup-check.json')};}
function regularFile(file){try{const s=fs.lstatSync(file);return s.isFile()&&!s.isSymbolicLink()&&s.size>0;}catch(_){return false;}}
async function prepare(directory,options={}){
    const files=locations(directory),verify=options.verify||artifact.verify;
    const report={version:1,checkedAt:new Date().toISOString(),binaryVerified:false,credentialPresent:false,downloadAttempted:false,status:'checking'};
    function save(){try{fs.mkdirSync(directory,{recursive:true});fs.writeFileSync(files.report,JSON.stringify(report,null,2));}catch(_){/* Diagnostics must not expose paths or credentials. */}}
    try{
        report.binaryVerified=regularFile(files.binary)&&verify(files.binary);
        if(!report.binaryVerified&&options.installMissing!==false){
            // One bounded official download; installer verifies SHA512 before rename.
            report.downloadAttempted=true;
            await (options.install||artifact.install)({file:files.binary});
            report.binaryVerified=regularFile(files.binary)&&verify(files.binary);
        }
        report.credentialPresent=regularFile(files.credential);
        report.status=!report.binaryVerified?'runtime_missing':!report.credentialPresent?'login_required':'ready';
    }catch(_){report.status='runtime_setup_failed';}
    save();
    return {ok:report.status==='ready',status:report.status,report,responderOptions:{binary:files.binary,binarySha512:artifact.release.sha512}};
}
async function main(args){
    const directory=path.join(process.env.APPDATA||path.join(os.homedir(),'.config'),'AIPetGame-WordLearning-Gemini');
    const result=await prepare(directory,{installMissing:!args.includes('--check')});
    if(args.includes('--login')&&result.report.binaryVerified){
        // Explicit separate setup only. Never launch login from gameplay/startup.
        const config=require('./gemini_reply').configuration(directory);
        const child=require('node:child_process').spawn(result.responderOptions.binary,['--settings',config.session],{cwd:config.cwd,env:config.env,stdio:'inherit',windowsHide:false});
        child.on('error',()=>{console.error('[word-native] AI login could not start.');process.exitCode=1;});
        child.on('exit',code=>{process.exitCode=code===0?0:1;});return;
    }
    if(!result.ok){console.error('[word-native] AI setup: '+result.status+'. Use Setup-AI.cmd outside the game.');process.exitCode=1;}
}
if(require.main===module)main(process.argv.slice(2)).catch(()=>{console.error('[word-native] AI setup failed.');process.exitCode=1;});
module.exports={locations,prepare};
