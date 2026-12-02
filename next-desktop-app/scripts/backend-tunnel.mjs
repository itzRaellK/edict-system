import {spawn} from 'node:child_process';
import {access} from 'node:fs/promises';
import {createServer} from 'node:net';
import {homedir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {backendEndpoint} from '../shared/backend.ts';

const defaults = {
  configFile:join(homedir(),'.ssh','next-backend.conf'),
  hostAlias:'next-backend-vps',
  host:backendEndpoint.host,
  port:backendEndpoint.port,
  remoteHost:'127.0.0.1',
  remotePort:3100,
  timeoutMs:15000,
  intervalMs:150,
};

async function assertPortFree(host,port) {
  const server=createServer();
  await new Promise((resolve,reject)=>{
    server.once('error',()=>reject(new Error(`A porta local ${port} já está em uso. Feche a outra instância do Next ou do túnel.`)));
    server.listen({host,port,exclusive:true},()=>server.close(resolve));
  });
}

export async function startBackendTunnel(options={},dependencies={}) {
  const settings={...defaults,...options};
  settings.signal?.throwIfAborted();
  try {await access(settings.configFile);}
  catch {throw new Error('Configure o perfil SSH local ~/.ssh/next-backend.conf antes de abrir o Next pela VPS.');}
  await assertPortFree(settings.host,settings.port);
  const args=[
    '-F',settings.configFile,
    '-N','-T',
    '-o','BatchMode=yes',
    '-o','StrictHostKeyChecking=yes',
    '-o','IdentitiesOnly=yes',
    '-o','ExitOnForwardFailure=yes',
    '-o','ConnectTimeout=10',
    '-o','ServerAliveInterval=15',
    '-o','ServerAliveCountMax=3',
    '-L',`${settings.host}:${settings.port}:${settings.remoteHost}:${settings.remotePort}`,
    settings.hostAlias,
  ];
  const child=(dependencies.spawn??spawn)('ssh',args,{stdio:['ignore','ignore','pipe'],windowsHide:true,shell:false});
  let exited=false,stopping=false,exitCode=null,transportError=false;
  // Consume diagnostics without logging server credentials or host configuration.
  child.stderr?.on('data',()=>{});
  const ended=new Promise(resolve=>{
    child.once('error',()=>{transportError=true;exited=true;});
    child.once('exit',code=>{exitCode=code;exited=true;});
    child.once('close',()=>resolve());
  });
  const close=async()=>{
    if(stopping)return ended;
    stopping=true;
    if(!exited)child.kill();
    await ended;
  };
  const aborted=()=>{void close();};
  settings.signal?.addEventListener('abort',aborted,{once:true});
  void ended.then(()=>settings.signal?.removeEventListener('abort',aborted));
  if(settings.signal?.aborted)void close();
  const url=`http://${settings.host}:${settings.port}/health/live`;
  const deadline=Date.now()+settings.timeoutMs;
  try {
    while(Date.now()<deadline) {
      settings.signal?.throwIfAborted();
      if(exited)throw new Error('Não foi possível abrir o túnel SSH. Confira o perfil local, a chave cadastrada e o acesso à VPS.');
      try {
        const response=await (dependencies.fetch??fetch)(url,{signal:settings.signal?AbortSignal.any([settings.signal,AbortSignal.timeout(1000)]):AbortSignal.timeout(1000),redirect:'error'});
        const body=response.ok?await response.json():null;
        if(body?.status==='ok'&&!exited) {
          return {url:`http://${settings.host}:${settings.port}`,pid:child.pid,close,closed:ended.then(()=>({expected:stopping,code:exitCode,transportError}))};
        }
      } catch { /* SSH establishment and remote API readiness have separate timing. */ }
      await new Promise(resolve=>setTimeout(resolve,settings.intervalMs));
    }
    throw new Error('O backend da VPS não respondeu pelo túnel. Confira a conexão SSH e o serviço next-backend.');
  } catch(error) {await close();throw error;}
}

async function main() {
  let tunnel;
  try {
    tunnel=await startBackendTunnel();
    console.log(`Backend da VPS acessível em ${tunnel.url}. Encerre com Ctrl+C.`);
    for(const signal of ['SIGINT','SIGTERM'])process.once(signal,()=>{void tunnel.close();});
    const result=await tunnel.closed;
    if(!result.expected){console.error('O túnel SSH foi interrompido.');process.exitCode=1;}
  } catch(error) {console.error(error.message);process.exitCode=1;}
}
if(process.argv[1]&&fileURLToPath(import.meta.url)===process.argv[1])await main();
