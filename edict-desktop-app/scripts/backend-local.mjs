import {spawn} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {join} from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';
import {backendAddress} from '../shared/backend.ts';

const defaults={
  url:backendAddress,
  composeDirectory:fileURLToPath(new URL('../../edict-backend/',import.meta.url)),
  intervalMs:2000,
  startCompose:true,
};

/** Health is the only readiness signal; any other answer keeps the backend unavailable. */
export async function backendHealthy(url,signal,fetcher=fetch) {
  try {
    const timeout=AbortSignal.timeout(1500);
    const response=await fetcher(url+'/health/live',{signal:signal?AbortSignal.any([signal,timeout]):timeout,redirect:'error'});
    return response.ok&&(await response.json())?.status==='ok';
  } catch {return false;}
}

/** PATH first; Docker Desktop folders cover terminals opened before the installation. */
export function dockerCandidates(environment=process.env,platform=process.platform) {
  if(platform!=='win32')return ['docker'];
  return ['docker',
    environment.LOCALAPPDATA&&join(environment.LOCALAPPDATA,'Programs','DockerDesktop','resources','bin','docker.exe'),
    environment.ProgramFiles&&join(environment.ProgramFiles,'Docker','Docker','resources','bin','docker.exe'),
  ].filter(Boolean);
}

function runCompose(binary,directory,dependencies) {
  return new Promise(resolve=>{
    let child;
    try {child=(dependencies.spawn??spawn)(binary,['compose','up','-d'],{cwd:directory,stdio:['ignore','ignore','pipe'],windowsHide:true,shell:false});}
    catch {resolve('missing');return;}
    let diagnostics='',settled=false;
    const finish=result=>{if(!settled){settled=true;resolve(result);}};
    child.stderr?.on('data',chunk=>{diagnostics=(diagnostics+chunk).slice(-2000);});
    child.once('error',error=>finish(error?.code==='ENOENT'?'missing':'failed'));
    child.once('close',code=>{
      if(code!==0&&diagnostics.trim())console.error(diagnostics.trim());
      finish(code===0?'started':'failed');
    });
  });
}

/**
 * Starts the local Compose projects in the background; Docker owns the containers afterwards. The treatment stack
 * (edict-backend/treatment: OCR) comes first, because it owns the network the backend joins.
 */
export async function startCompose(directory,dependencies={}) {
  for(const binary of dependencies.candidates??dockerCandidates()) {
    const treatment=await runCompose(binary,join(directory,'treatment'),dependencies);
    if(treatment==='missing')continue;
    if(treatment!=='started')return false;
    return await runCompose(binary,directory,dependencies)==='started';
  }
  console.error('Docker não encontrado. Instale o Docker Desktop ou reabra o terminal após a instalação.');
  return false;
}

/**
 * Watches the local Docker backend for the launcher lifetime.
 * Reports every transition so the main process releases or holds Sophia calls.
 */
export function watchLocalBackend(options={},dependencies={}) {
  const settings={...defaults,...options};
  const report=settings.onState??(()=>{});
  const fetcher=dependencies.fetch??fetch;
  const done=(async()=>{
    // "connecting" holds Sophia calls briefly while Compose builds or containers warm up.
    let state=null,composeRequested=false,starting=Boolean(settings.startCompose);
    while(!settings.signal?.aborted) {
      const healthy=await backendHealthy(settings.url,settings.signal,fetcher);
      if(settings.signal?.aborted)break;
      if(!healthy&&settings.startCompose&&!composeRequested) {
        composeRequested=true;
        report('connecting');state='connecting';
        console.log('Iniciando o backend local no Docker (edict-backend)...');
        const started=await (dependencies.startCompose??startCompose)(settings.composeDirectory,dependencies);
        if(!started) {
          starting=false;
          console.error('Não foi possível iniciar o Docker Compose. Confira se o Docker Desktop está aberto e se existe o edict-backend/.env.local.');
        }
        continue;
      }
      if(healthy)starting=false;
      const next=healthy?'ready':starting?'connecting':'unavailable';
      if(next!==state) {
        state=next;report(next);
        if(next==='ready')console.log(`Backend local disponível em ${settings.url}.`);
        else if(next==='unavailable')console.error(`Backend local indisponível em ${settings.url}. Aguardando o Docker...`);
      }
      try {await delay(settings.intervalMs,undefined,{signal:settings.signal});} catch {break;}
    }
  })();
  return {done};
}

async function main() {
  const controller=new AbortController();
  for(const signal of ['SIGINT','SIGTERM'])process.once(signal,()=>controller.abort());
  await watchLocalBackend({signal:controller.signal}).done;
}
if(process.argv[1]&&fileURLToPath(import.meta.url)===process.argv[1])await main();
