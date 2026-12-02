import {spawn} from 'node:child_process';
import {mkdir,writeFile,rename,rm} from 'node:fs/promises';
import {join} from 'node:path';
import {randomUUID} from 'node:crypto';
import {setTimeout as delay} from 'node:timers/promises';
import electron from 'electron';
import {startBackendTunnel} from './backend-tunnel.mjs';

/** Local UI preparation and the private backend connection have independent lifecycles. */
export async function launchDesktop({directory,prepare=async()=>({})},dependencies={}) {
  const controller=new AbortController();
  const sessionId=randomUUID(),statusDirectory=join(directory,'.cache/backend-connections');
  const statusFile=join(statusDirectory,sessionId+'.json'),temporary=statusFile+'.tmp';
  let local,tunnel,child,closing=false,childClosed=Promise.resolve();
  let preparing=Promise.resolve(),connecting=Promise.resolve();
  let updates=mkdir(statusDirectory,{recursive:true});
  const publish=state=>{
    updates=updates.then(async()=>{
      await writeFile(temporary,JSON.stringify({type:'next.backend',state}),{mode:0o600});
      // Windows can briefly deny replacement while another process reads the marker.
      for(let attempt=0;;attempt++) {
        try {await rename(temporary,statusFile);break;}
        catch(error) {
          if(attempt>=49||!['EPERM','EBUSY','EACCES'].includes(error.code))throw error;
          await delay(20);
        }
      }
    });
    // Keep rejections handled while preparation is still running.
    void updates.catch(()=>{});
    return updates;
  };
  await publish('connecting');
  async function close(code=0) {
    if(closing)return;
    closing=true;controller.abort();
    if(child&&child.exitCode===null&&child.signalCode===null)child.kill();
    await Promise.allSettled([preparing,connecting]);
    await Promise.allSettled([local?.close?.(),tunnel?.close(),childClosed,updates]);
    await Promise.all([rm(statusFile,{force:true}),rm(temporary,{force:true})]);
    for(const signal of ['SIGINT','SIGTERM'])process.removeListener(signal,interrupt);
    if(dependencies.finish)dependencies.finish(code);else process.exitCode=code;
  }
  const interrupt=()=>{void close();};
  for(const signal of ['SIGINT','SIGTERM'])process.once(signal,interrupt);
  connecting=(dependencies.startTunnel??startBackendTunnel)({signal:controller.signal}).then(async connection=>{
    tunnel=connection;
    if(closing)return connection.close();
    await publish('ready');
    void connection.closed.then(result=>{
      if(!result.expected&&!closing){void publish('unavailable');console.error('A conexão com o backend foi interrompida. Reinicie o Next para restabelecê-la.');}
    });
  }).catch(async error=>{
    if(!closing){await publish('unavailable');console.error('Backend indisponível: '+error.message);}
  });
  try {
    preparing=prepare(controller.signal);
    local=await preparing;
    if(closing){await local?.close?.();return {close};}
    await updates;
    const environment={...process.env,...(local?.developmentUrl?{NEXT_DEV_SERVER_URL:local.developmentUrl}:{})};
    delete environment.ELECTRON_RUN_AS_NODE;
    // Electron is the visible application; only background helpers may hide their windows.
    child=(dependencies.spawn??spawn)(electron,['.','--next-backend-session='+sessionId],{cwd:directory,env:environment,stdio:'inherit',windowsHide:false});
    childClosed=new Promise(resolve=>child.once('close',resolve));
    child.on('exit',code=>{void close(code??0);});
    child.on('error',()=>{console.error('Não foi possível abrir o Electron.');void close(1);});
  } catch(error) {
    if(!closing)console.error(error.message);
    await close(1);
  }
  return {close};
}
