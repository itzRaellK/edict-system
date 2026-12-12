import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {Worker,Queue} from 'bullmq';
import {RunQueue,queueNames,redisConnection} from '../dist/jobs.js';

const url=process.env.TEST_REDIS_URL;
const actor=()=>({id:randomUUID(),authId:randomUUID(),name:'Fixture',role:'admin'});
const input=()=>({requestId:randomUUID(),conversationId:randomUUID(),message:'Queue fixture'});
test('Redis: isolated ownership, duplicate IDs, capacity, worker concurrency and schedules',{skip:!url},async()=>{
 const name='edict-test-'+randomUUID();
 const runs=new RunQueue({redisUrl:url,maxPendingRuns:500,concurrency:3},name);
 let worker,operations;
 try{
  await runs.ready();
  const a=actor(),b=actor(),request=input();
  await Promise.all([runs.submit(a,request),runs.submit(a,request)]);
  const counts=await runs.queue.getJobCounts('wait');
  assert.equal(counts.wait,1);
  assert.equal((await runs.get(a,request.requestId)).status,'waiting');
  await assert.rejects(runs.get(b,request.requestId),/run_not_found/);
  await assert.rejects(runs.submit(a,{...request,message:'Different content'}),/request_conflict/);

  // 200 fictional users/jobs; not a benchmark of the model or the host.
  const batch=Array.from({length:200},()=>({actor:actor(),input:input()}));
  for(const item of batch)await runs.submit(item.actor,item.input);
  let active=0,peak=0;
  worker=new Worker(name,async job=>{
   active++;peak=Math.max(peak,active);
   try {await new Promise(r=>setTimeout(r,10));return {text:job.data.actorId,model:'fixture',inputTokens:0,outputTokens:0};}
   finally{active--;}
  },{connection:redisConnection(url,true),concurrency:10,maxStalledCount:0});
  const delivered=await runs.wait(a,request.requestId,request.conversationId);
  assert.equal(delivered.status,'completed');
  await assert.rejects(runs.wait(b,request.requestId,request.conversationId),/run_not_found/);
  const deadline=Date.now()+15000;
  while(Date.now()<deadline) {
   const count=await runs.queue.getJobCounts('completed');
   if(count.completed===201)break;
   await new Promise(r=>setTimeout(r,30));
  }
  assert.equal((await runs.queue.getJobCounts('completed')).completed,201);
  assert.ok(peak<=3);assert.ok(peak>=1);
  const result=await runs.get(batch[0].actor,batch[0].input.requestId);
  assert.equal(result.result.text,batch[0].actor.id);
  assert.equal((await runs.queue.getJob(batch[0].actor.id+'-'+batch[0].input.requestId)).opts.attempts,1);

  operations=new Queue(name+'-operations',{connection:redisConnection(url,true)});
  await operations.upsertJobScheduler('fixture-cleanup',{pattern:'0 0 * * * *',tz:'UTC'},{name:'fixture-cleanup',data:{}});
  await operations.upsertJobScheduler('fixture-cleanup',{pattern:'0 0 * * * *',tz:'UTC'},{name:'fixture-cleanup',data:{}});
  assert.equal((await operations.getJobSchedulers()).length,1);
  await operations.removeJobScheduler('fixture-cleanup');
 }finally{
  await worker?.close();await operations?.obliterate({force:true});await operations?.close();await runs.queue.obliterate({force:true});await runs.close();
 }
});


test('Redis: wait wakes on an authorized progress update before the run finishes',{skip:!url},async()=>{
 const name='edict-progress-test-'+randomUUID();
 const runs=new RunQueue({redisUrl:url,maxPendingRuns:3,concurrency:1},name);
 const a=actor(),request=input();
 let ready,finish,worker;
 const active=new Promise(resolve=>{ready=resolve;});
 const hold=new Promise(resolve=>{finish=resolve;});
 try{
  await runs.ready();
  worker=new Worker(name,async job=>{
   await job.updateProgress({sequence:1,stage:'reading_document',pages:{completed:0,total:6}});
   ready(job);
   await hold;
   return {text:'Resultado',model:'fixture',inputTokens:0,outputTokens:0};
  },{connection:redisConnection(url,true)});
  await runs.submit(a,request);
  const job=await active;
  assert.equal((await runs.get(a,request.requestId)).progress.sequence,1);
  await assert.rejects(runs.wait(actor(),request.requestId,request.conversationId,1),/run_not_found/);
  const wait=runs.wait(a,request.requestId,request.conversationId,1);
  await new Promise(resolve=>setTimeout(resolve,50));
  const update={sequence:2,stage:'reading_document',pages:{completed:3,total:6}};
  const started=performance.now();
  await job.updateProgress(update);
  const wake=await wait;
  assert.ok(performance.now()-started<3000,'progress waited for the long-poll timeout');
  assert.equal(wake.status,'active');
  assert.deepEqual(wake.progress,update);
  finish();
  const completed=await runs.wait(a,request.requestId,request.conversationId,2);
  assert.equal(completed.status,'completed');
  assert.equal(completed.progress,undefined);
 }finally{
  finish();
  await worker?.close();
  await runs.queue.obliterate({force:true});
  await runs.close();
 }
});

test('Redis: a pending document keeps its own capacity and leaves conversation requests free',{skip:!url},async()=>{
 const name='edict-background-test-'+randomUUID();
 const runs=new RunQueue({redisUrl:url,maxPendingRuns:5,concurrency:1},name);
 const owner=actor(),document={...input(),documentIds:[randomUUID()]};
 const chat={...input(),conversationId:document.conversationId};
 let finish,entered,processing,chatWorker;
 const hold=new Promise(resolve=>{finish=resolve;});
 const running=new Promise(resolve=>{entered=resolve;});
 try{
  await runs.ready();
  assert.equal(await runs.processing.getGlobalConcurrency(),1);
  const queued=await runs.submit(owner,document);
  assert.deepEqual(queued,{requestId:document.requestId,status:'waiting',background:true});
  await runs.submit(owner,document);
  assert.equal((await runs.processing.getJobCounts('wait')).wait,1);
  assert.equal((await runs.queue.getJobCounts('wait')).wait,0);
  const job=await runs.processing.getJob(owner.id+'-'+document.requestId);
  assert.equal(Object.hasOwn(job.data,'input'),false);
  assert.equal(JSON.stringify(job.data).includes(document.message),false);
  assert.equal(JSON.stringify(job.data).includes(document.documentIds[0]),false);
  await assert.rejects(runs.get(owner,document.requestId,randomUUID()),/run_not_found/);

  processing=new Worker(runs.processing.name,async()=>{entered();await hold;},{connection:redisConnection(url,true)});
  await running;
  chatWorker=new Worker(name,async()=>({text:'Outra resposta',model:'fixture',inputTokens:0,outputTokens:0}),
    {connection:redisConnection(url,true)});
  await runs.submit(owner,chat);
  const result=await runs.wait(owner,chat.requestId,chat.conversationId);
  assert.equal(result.result.text,'Outra resposta');
  assert.equal((await runs.get(owner,document.requestId)).status,'active');
  finish();
  assert.deepEqual(await runs.wait(owner,document.requestId,document.conversationId),
    {requestId:document.requestId,status:'completed',background:true});
 }finally{
  finish();await processing?.close();await chatWorker?.close();
  await Promise.all([runs.queue.obliterate({force:true}),runs.processing.obliterate({force:true})]);await runs.close();
 }
});
