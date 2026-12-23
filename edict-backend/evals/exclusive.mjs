// Runs an eval experiment script on the host, alone (evals/README.md): `node evals/exclusive.mjs <comando...>`.
// Refuses when another experiment holds the lock (a live process) or when run.mjs is already running in the worker, so a
// second copy of a script (started twice by mistake) never switches models or rebuilds the container under the first one.
// The command receives EVALS_RUN_ID; pass it to run.mjs as --run-id and use it in the file names.
import {openSync,writeSync,closeSync,readFileSync,unlinkSync} from 'node:fs';import {spawnSync,spawn} from 'node:child_process';import {randomUUID} from 'node:crypto';import {fileURLToPath} from 'node:url';
// rmSync silently left the file in a folder with accents (Produção) on Windows; unlinkSync removes it.
const lockPath=fileURLToPath(new URL('./.experiment.lock',import.meta.url));
const command=process.argv.slice(2);
if(!command.length){console.error('Uso: node evals/exclusive.mjs <comando...>');process.exit(2);}
const remove=()=>{try{unlinkSync(lockPath);}catch(error){if(error.code!=='ENOENT')throw error;}};
const alive=pid=>{try{process.kill(pid,0);return true;}catch(error){return error.code==='EPERM';}};
function take(){
  try{const fd=openSync(lockPath,'wx');return fd;}catch(error){if(error.code!=='EEXIST')throw error;}
  let held=null;try{held=JSON.parse(readFileSync(lockPath,'utf8'));}catch{}
  if(held&&alive(held.pid)){console.error(`Experimento ${held.runId} em andamento desde ${held.startedAt} (processo ${held.pid}). Nada foi executado.`);process.exit(2);}
  remove();return openSync(lockPath,'wx');
}
const inWorker=spawnSync('docker',['exec','edict-backend-worker-1','sh','-c','pgrep -f "evals/run.mjs" || true'],{encoding:'utf8'});
if(inWorker.stdout?.trim()){console.error('O run.mjs já está rodando no worker. Nada foi executado.');process.exit(2);}
const runId=randomUUID().slice(0,8),fd=take();
writeSync(fd,JSON.stringify({runId,pid:process.pid,startedAt:new Date().toISOString(),command:command.join(' ')}));closeSync(fd);
console.log(`experimento ${runId}`);
const release=remove;
const child=spawn(command[0],command.slice(1),{stdio:'inherit',env:{...process.env,EVALS_RUN_ID:runId},shell:false});
for(const signal of ['SIGINT','SIGTERM'])process.on(signal,()=>{child.kill(signal);});
child.on('exit',code=>{release();process.exit(code??1);});
child.on('error',error=>{release();console.error(error.message);process.exit(1);});
