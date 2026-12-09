import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {EventEmitter} from 'node:events';
import {backendHealthy,dockerCandidates,startCompose,watchLocalBackend} from '../../scripts/backend-local.mjs';

async function healthServer(body) {
 const server=createServer((_request,response)=>{response.setHeader('content-type','application/json');response.end(JSON.stringify(body()));});
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 return {url:`http://127.0.0.1:${server.address().port}`,close:()=>new Promise(resolve=>server.close(resolve))};
}

test('only an ok health response counts as a ready backend',async()=>{
 const healthy=await healthServer(()=>({status:'ok'}));
 const wrong=await healthServer(()=>({status:'unavailable'}));
 try {
  assert.equal(await backendHealthy(healthy.url),true);
  assert.equal(await backendHealthy(wrong.url),false);
  assert.equal(await backendHealthy('http://127.0.0.1:9'),false);
 } finally {await healthy.close();await wrong.close();}
});

test('compose starts the treatment stack, then the backend, without a shell, and reports Docker failures',async()=>{
 const calls=[];
 const fake=code=>(binary,args,options)=>{
  calls.push({binary,args,options});
  const child=new EventEmitter();child.stderr=new EventEmitter();
  queueMicrotask(()=>child.emit('close',code));return child;
 };
 assert.equal(await startCompose('C:/fixture',{spawn:fake(0)}),true);
 assert.deepEqual(calls.map(call=>call.args),[['compose','up','-d'],['compose','up','-d']]);
 // The treatment stack owns the network the backend joins, so it comes first.
 assert.deepEqual(calls.map(call=>call.options.cwd.replaceAll('\\','/')),['C:/fixture/treatment','C:/fixture']);
 assert.equal(calls[0].binary,'docker');assert.equal(calls[0].options.shell,false);
 calls.length=0;
 assert.equal(await startCompose('C:/fixture',{spawn:fake(1)}),false);
 assert.equal(calls.length,1);
 assert.equal(await startCompose('C:/fixture',{candidates:['docker'],spawn:()=>{throw new Error('ENOENT');}}),false);
});

test('a docker binary missing from PATH falls back to the Docker Desktop folders',async()=>{
 const tried=[];
 const spawnFake=(binary)=>{
  tried.push(binary);
  const child=new EventEmitter();child.stderr=new EventEmitter();
  queueMicrotask(()=>binary==='docker'?child.emit('error',Object.assign(new Error('missing'),{code:'ENOENT'})):child.emit('close',0));
  return child;
 };
 assert.equal(await startCompose('C:/fixture',{candidates:['docker','C:/Desktop/docker.exe'],spawn:spawnFake}),true);
 assert.deepEqual(tried,['docker','C:/Desktop/docker.exe','C:/Desktop/docker.exe']);
 const candidates=dockerCandidates({LOCALAPPDATA:'C:\\Users\\x\\AppData\\Local'},'win32');
 assert.equal(candidates[0],'docker');assert.match(candidates[1],/Programs[\\/]DockerDesktop[\\/]resources[\\/]bin[\\/]docker\.exe$/);
 assert.deepEqual(dockerCandidates({},'linux'),['docker']);
});

test('the watch starts Compose once, holds calls while starting and follows health transitions',async()=>{
 const controller=new AbortController(),states=[];let healthy=false,composeCalls=0;
 const watch=watchLocalBackend({url:'http://fixture',intervalMs:5,signal:controller.signal,onState:state=>states.push(state)},{
  fetch:async()=>({ok:healthy,json:async()=>({status:healthy?'ok':'down'})}),
  startCompose:async()=>{composeCalls++;return true;},
 });
 const until=async expected=>{const deadline=Date.now()+2000;while(states.at(-1)!==expected&&Date.now()<deadline)await new Promise(resolve=>setTimeout(resolve,5));assert.equal(states.at(-1),expected);};
 await until('connecting');
 healthy=true;await until('ready');
 healthy=false;await until('unavailable');
 healthy=true;await until('ready');
 controller.abort();await watch.done;
 assert.equal(composeCalls,1);
 assert.deepEqual(states,['connecting','ready','unavailable','ready']);
});

test('a failed Compose start marks the backend unavailable instead of waiting forever',async()=>{
 const controller=new AbortController(),states=[];
 const watch=watchLocalBackend({url:'http://fixture',intervalMs:5,signal:controller.signal,onState:state=>{states.push(state);if(state==='unavailable')controller.abort();}},{
  fetch:async()=>{throw new Error('offline');},
  startCompose:async()=>false,
 });
 await watch.done;
 assert.deepEqual(states,['connecting','unavailable']);
});
