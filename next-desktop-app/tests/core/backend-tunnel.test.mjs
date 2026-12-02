import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {createServer} from 'node:net';
import {mkdtemp,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve,dirname,basename} from 'node:path';
import {startBackendTunnel} from '../../scripts/backend-tunnel.mjs';

async function fixture(work) {
 const directory=await mkdtemp(join(tmpdir(),'next-tunnel-'));
 const configFile=join(directory,'ssh.conf');await writeFile(configFile,'Host fixture\n');
 const probe=createServer();await new Promise(resolve=>probe.listen(0,'127.0.0.1',resolve));
 const port=probe.address().port;await new Promise(resolve=>probe.close(resolve));
 try {await work({configFile,port,intervalMs:20,timeoutMs:3000});}
 finally {
  const target=resolve(directory);
  if(dirname(target)!==resolve(tmpdir())||!basename(target).startsWith('next-tunnel-'))throw new Error('Unexpected fixture directory.');
  await rm(target,{recursive:true,force:true});
 }
}
function launchServer(port,healthy=true) {
 return spawn(process.execPath,['--input-type=module','-e',`import{createServer}from'node:http';createServer((_q,r)=>{r.setHeader('content-type','application/json');r.end(JSON.stringify({status:'${healthy?'ok':'unavailable'}'}));}).listen(${port},'127.0.0.1');`],{stdio:['ignore','ignore','pipe'],windowsHide:true});
}
async function available(port) {
 const server=createServer();
 return new Promise(resolve=>{
  server.once('error',()=>resolve(false));
  server.listen(port,'127.0.0.1',()=>server.close(()=>resolve(true)));
 });
}
test('a foreign listener is preserved and SSH is not launched for an occupied port',async()=>fixture(async settings=>{
 const existing=createServer();await new Promise(resolve=>existing.listen(settings.port,'127.0.0.1',resolve));
 let launched=false;
 try {
  await assert.rejects(startBackendTunnel(settings,{spawn:()=>{launched=true;}}),/já está em uso/);
  assert.equal(launched,false);assert.equal(existing.listening,true);
 } finally {await new Promise(resolve=>existing.close(resolve));}
}));
test('the tunnel waits for health, pins SSH identity checks and closes only its owned child',async()=>fixture(async settings=>{
 let args,options,child;
 const tunnel=await startBackendTunnel(settings,{spawn:(_binary,received,opts)=>{args=received;options=opts;child=launchServer(settings.port);return child;}});
 assert.ok(args.includes('StrictHostKeyChecking=yes'));assert.ok(args.includes('BatchMode=yes'));assert.ok(args.includes('ExitOnForwardFailure=yes'));
 assert.ok(args.includes(`127.0.0.1:${settings.port}:127.0.0.1:3100`));
 assert.equal(options.shell,false);assert.equal(options.windowsHide,true);
 assert.equal((await fetch(tunnel.url+'/health/live')).ok,true);
 await tunnel.close();await tunnel.close();
 assert.equal((await tunnel.closed).expected,true);
 assert.equal(await available(settings.port),true);
}));
test('a healthy TCP listener with a wrong HTTP response never becomes a usable backend',async()=>fixture(async settings=>{
 let child;
 await assert.rejects(startBackendTunnel({...settings,timeoutMs:350},{spawn:()=>{child=launchServer(settings.port,false);return child;}}),/não respondeu/);
 assert.ok(child.exitCode!==null||child.signalCode!==null);assert.equal(await available(settings.port),true);
}));
test('cancelling startup terminates the owned transport and releases the port',async()=>fixture(async settings=>{
 const controller=new AbortController();let child;
 const opening=startBackendTunnel({...settings,signal:controller.signal},{spawn:()=>{child=launchServer(settings.port,false);return child;}});
 const cancel=setTimeout(()=>controller.abort(),150);
 try {await assert.rejects(opening);assert.ok(child.exitCode!==null||child.signalCode!==null);assert.equal(await available(settings.port),true);}
 finally {clearTimeout(cancel);}
}));
