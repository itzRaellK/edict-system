import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,writeFile,readFile,rename,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve,dirname,basename} from 'node:path';
import {EventEmitter} from 'node:events';
import {PassThrough} from 'node:stream';
import {createRequire} from 'node:module';
import {launchDesktop} from '../../scripts/desktop-launcher.mjs';
const require=createRequire(import.meta.url);
const {BackendConnection}=require('../../dist-electron/electron/backend-connection.cjs');
async function publish(file,state) {
 await writeFile(file+'.tmp',JSON.stringify({type:'next.backend',state}));
 for(let attempt=0;;attempt++){try{await rename(file+'.tmp',file);break;}catch(error){if(attempt>=49||!['EPERM','EBUSY','EACCES'].includes(error.code))throw error;await new Promise(resolve=>setTimeout(resolve,20));}}
}
async function fixture(work) {
 const directory=await mkdtemp(join(tmpdir(),'next-connection-'));
 try {await work(directory);}
 finally {
  const target=resolve(directory);
  if(dirname(target)!==resolve(tmpdir())||!basename(target).startsWith('next-connection-'))throw new Error('Unexpected fixture directory.');
  await rm(target,{recursive:true,force:true});
 }
}
test('backend calls wait for their launcher, coalesce, and stop after connection failure',async()=>fixture(async directory=>{
 const file=join(directory,'state.json');
 await publish(file,'connecting');
 const connection=new BackendConnection(file,3000,10);
 const a=connection.wait(),b=connection.wait();
 assert.equal(a,b);let finished=false;void a.then(()=>{finished=true;});
 await new Promise(resolve=>setTimeout(resolve,25));assert.equal(finished,false);
 await publish(file,'ready');await a;
 await publish(file,'unavailable');
 await assert.rejects(connection.wait(),/backend_unavailable/);connection.close();
}));
test('missing or invalid session files never release backend requests, and closing cancels waiters',async()=>fixture(async directory=>{
 const file=join(directory,'state.json');let connection=new BackendConnection(file,100,5);
 await assert.rejects(connection.wait(),/backend_unavailable/);connection.close();
 await writeFile(file,JSON.stringify({state:'ready'}));connection=new BackendConnection(file,100,5);
 await assert.rejects(connection.wait(),/backend_unavailable/);connection.close();
 await publish(file,'connecting');connection=new BackendConnection(file,500,5);
 const waiting=connection.wait();connection.close();await assert.rejects(waiting);
}));
test('desktop starts while SSH is pending and cleans only the resources it owns',async()=>fixture(async directory=>{
 const statusDirectory=join(directory,'.cache/backend-connections');await mkdir(statusDirectory,{recursive:true});
 const other=join(statusDirectory,'other-session.json');await writeFile(other,'preserve');
 let release,closed,ownedClosed=0,localClosed=0,killed=0,sessionFile;
 const connecting=new Promise(resolve=>{release=resolve;});
 const child=new EventEmitter();child.stdout=new PassThrough();child.exitCode=null;child.signalCode=null;
 child.kill=()=>{killed++;child.signalCode='SIGTERM';queueMicrotask(()=>{child.emit('exit',null);child.emit('close');});return true;};
 const launcher=await launchDesktop({directory,prepare:async()=>({close:async()=>{localClosed++;}})},{
  startTunnel:()=>connecting,finish:()=>{},
  spawn:(_binary,args,options)=>{
   assert.equal(options.windowsHide,false);
   const id=args.find(arg=>arg.startsWith('--next-backend-session=')).split('=')[1];
   sessionFile=join(statusDirectory,id+'.json');return child;
  },
 });
 assert.ok(sessionFile);assert.equal(JSON.parse(await readFile(sessionFile,'utf8')).state,'connecting');
 const ended=new Promise(resolve=>{closed=resolve;});
 release({close:async()=>{ownedClosed++;closed({expected:true});},closed:ended});
 const deadline=Date.now()+2500;
 while(JSON.parse(await readFile(sessionFile,'utf8')).state!=='ready'&&Date.now()<deadline)await new Promise(resolve=>setTimeout(resolve,10));
 assert.equal(JSON.parse(await readFile(sessionFile,'utf8')).state,'ready');
 await launcher.close();assert.equal(killed,1);assert.equal(localClosed,1);assert.equal(ownedClosed,1);
 await assert.rejects(readFile(sessionFile),'Session metadata must be removed');assert.equal(await readFile(other,'utf8'),'preserve');
}));
