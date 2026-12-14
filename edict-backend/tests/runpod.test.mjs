import test from 'node:test';
import assert from 'node:assert/strict';
import OpenAI from 'openai';
import {RunPodControl,RunPodRefused,stopTime,workingHoursEnd,openingWindow} from '../dist/integrations/runpod.js';
import {LocalProvider} from '../dist/agents/local-provider.js';
import {localModelUrl} from '../dist/settings.js';

// 2026-12-10 is a Thursday; São Paulo is UTC-3. The configuration comes from runpod.pods (Configurações → RunPod).
const at=(iso)=>new Date(iso);
const schedule=(changes={})=>({id:'b3eb824c-18c5-46c2-ab25-c00070a86691',podId:'4aiuw7hmsygvcr',name:'Leitura de documentos',automatic:true,
  startTime:'08:00:00',stopTime:'20:00:00',weekdays:[1,2,3,4,5],idleMinutes:30,...changes});
const schedules=(changes)=>async()=>[schedule(changes)];

test('gpu inventory includes migrated Secure Cloud pods and excludes other clouds',async()=>{
  const request=async(url,init)=>{
    const path=new URL(url);
    assert.equal(path.pathname,'/v2/pods');
    assert.equal(path.searchParams.get('limit'),'100');
    assert.equal(path.searchParams.get('cursor'),'opaque+/cursor');
    assert.equal(init.method,'GET');
    return Response.json({pods:[
      {id:'migrated',name:'edict-vlm-migration',status:'EXITED',cloud:'SECURE',gpu:{id:'NVIDIA A40',count:1},cost:0.59,env:{secret:'private'},args:'private'},
      {id:'community',name:'Community Cloud',status:'RUNNING',cloud:'COMMUNITY',gpu:{id:'NVIDIA A40',count:1}},
      {id:'unknown',name:'Nuvem desconhecida',status:'RUNNING',gpu:{id:'NVIDIA A40',count:1}},
      {id:'cpu',name:'Processamento sem GPU',status:'EXITED',cloud:'SECURE'},
    ],pagination:{nextCursor:'next',hasNextPage:true}});
  };
  const control=new RunPodControl({runpod:async()=> 'test-key'},schedules(),request);
  assert.deepEqual(await control.inventory('opaque+/cursor'),{pods:[
    {id:'migrated',name:'edict-vlm-migration',status:'EXITED',gpu:'NVIDIA A40',gpuCount:1,costPerHour:0.59,startedAt:null,stopAt:null},
  ],nextCursor:'next'});
});

test('gpu pod: automatic stop at the end of the working hours, or after the idle time outside them', () => {
  const hours=schedule();
  assert.equal(workingHoursEnd(at('2026-12-10T13:00:00Z'),hours).toISOString(),'2026-12-10T23:00:00.000Z'); // 10:00 → 20:00
  assert.equal(workingHoursEnd(at('2026-12-10T23:30:00Z'),hours),null); // 20:30
  assert.equal(workingHoursEnd(at('2026-12-12T13:00:00Z'),hours),null); // Saturday
  assert.equal(workingHoursEnd(at('2026-12-13T13:00:00Z'),schedule({weekdays:[7]})).toISOString(),'2026-12-13T23:00:00.000Z'); // Sunday = 7
  assert.equal(stopTime(at('2026-12-10T13:00:00Z'),hours).toISOString(),'2026-12-10T23:00:00.000Z');
  // 19:50: the idle time goes past the end of the hours.
  assert.equal(stopTime(at('2026-12-10T22:50:00Z'),hours).toISOString(),'2026-12-10T23:20:00.000Z');
  assert.equal(stopTime(at('2026-12-12T13:00:00Z'),hours).toISOString(),'2026-12-12T13:30:00.000Z');
  // Started at the opening (07:55), it stays on until the end of the day, not only for the idle time.
  assert.equal(stopTime(at('2026-12-10T10:55:00Z'),hours).toISOString(),'2026-12-10T23:00:00.000Z');
});

test('gpu pod: the opening window is the five minutes before the start, on the configured weekdays', () => {
  const hours=schedule({startTime:'07:03:00'});
  assert.equal(openingWindow(at('2026-12-10T09:55:00Z'),hours),false); // 06:55
  assert.equal(openingWindow(at('2026-12-10T10:00:00Z'),hours),true); // 07:00
  assert.equal(openingWindow(at('2026-12-10T10:05:00Z'),hours),false); // 07:05
  assert.equal(openingWindow(at('2026-12-12T10:00:00Z'),hours),false); // Saturday
});

function fakeApi(initial){
  const calls=[];let status=initial,serving=false,modelChecks=0;
  const request=async(url,init={})=>{
    const method=init.method??'GET',body=init.body?JSON.parse(init.body):undefined;
    calls.push({url,method,body});
    const json=(code,data)=>new Response(JSON.stringify(data),{status:code});
    if(url.endsWith('/models')){modelChecks++;if(status==='RUNNING'&&modelChecks>=2)serving=true;return json(serving?200:502,{data:[{id:'vision-test'}]});}
    if(url.endsWith('/action')){status=body.action==='stop'?'EXITED':'RUNNING';return json(200,{id:'p',status,stopAt:body.stopAt??null,actions:[]});}
    if(method==='PATCH')return json(200,{id:'p',status,stopAt:body.stopAt,actions:[]});
    return json(200,{id:'p',status,stopAt:null,actions:[],cloud:'SECURE',gpu:{id:'NVIDIA A40',count:1},cost:0.59,startedAt:'2026-12-10T12:00:00Z'});
  };
  return {calls,request};
}
const vault={async runpod(){return 'api';},async local(){return 'vllm';}};

test('document pod catalog filters hardware and creation reuses a request without charging twice',async()=>{
  const selection={requestId:'a1e12532-b50d-4dd5-8460-7ca125b4c4e5',gpuId:'NVIDIA A40',dataCenterId:'CA-MTL-1',maxPricePerHour:0.59};
  const type=(id,memory,price,availability='LOW')=>({id,name:id,manufacturer:'NVIDIA',memory,price:{secure:price},dataCenters:[{id:'CA-MTL-1',availability}]});
  let pod,posted=0,rate=0.59;
  const control=new RunPodControl(vault,schedules(),async(url,init)=>{
    const {pathname,searchParams}=new URL(url);
    if(pathname.endsWith('/catalog/gpus')){
      assert.equal(searchParams.get('cloud'),'SECURE');
      assert.equal(searchParams.get('include'),'AVAILABILITY');
      return Response.json({gpus:[type('NVIDIA A40',48,rate),type('Small',24,0.2),type('Unavailable',48,0.1,'NONE'),type('Other',48,0.69)]});
    }
    assert.equal(pathname,'/v2/pods');
    if(init.method==='GET')return Response.json({pods:pod?[pod]:[]});
    posted++;
    const body=JSON.parse(init.body);
    assert.deepEqual(body.gpu,{id:selection.gpuId,count:1});
    assert.deepEqual(body.dataCenterIds,[selection.dataCenterId]);
    assert.equal(body.mounts.global[0].path,'/workspace');
    assert.deepEqual(body.ports,['8000/http']);
    assert.equal(body.env.LLAMA_API_KEY,'vllm');
    assert.match(body.cmd[0],/sha256sum/);
    assert.equal(body.stopAt,undefined);
    pod={id:'newpod',name:body.name,status:'PROVISIONING',cloud:body.cloud,gpu:body.gpu,cost:rate,env:body.env};
    return Response.json(pod,{status:201});
  });
  assert.deepEqual((await control.catalog()).map(offer=>offer.gpuId),['NVIDIA A40','Other']);
  rate=0.60;
  await assert.rejects(control.createDocumentPod(selection),{code:'pod_price_changed'});
  assert.equal(posted,0);
  rate=0.59;
  const [first,concurrent]=await Promise.all([control.createDocumentPod(selection),control.createDocumentPod(selection)]);
  assert.equal(first.id,'newpod');
  assert.equal(first.env,undefined);
  assert.deepEqual(concurrent,first);
  assert.deepEqual(await control.createDocumentPod(selection),first);
  assert.equal(posted,1);
});

test('an already registered Community Cloud pod is hidden from the panel state lookup',async()=>{
  const control=new RunPodControl(vault,schedules(),async()=>Response.json({id:'community',status:'RUNNING',cloud:'COMMUNITY'}));
  await assert.rejects(control.stateOf(schedule().id),{code:'pod_not_found'});
});

test('document pod stops a creation charged above the confirmed hourly rate',async()=>{
  const selection={requestId:'a1e12532-b50d-4dd5-8460-7ca125b4c4e5',gpuId:'NVIDIA A40',dataCenterId:'CA-MTL-1',maxPricePerHour:0.59};
  const actions=[];
  const control=new RunPodControl(vault,schedules(),async(url,init)=>{
    if(url.includes('/catalog/gpus'))return Response.json({gpus:[{id:'NVIDIA A40',name:'A40',manufacturer:'NVIDIA',memory:48,
      price:{secure:0.59},dataCenters:[{id:'CA-MTL-1',availability:'LOW'}]}]});
    if(init.method==='GET')return Response.json({pods:[]});
    if(url.endsWith('/action')){actions.push(JSON.parse(init.body));return Response.json({status:'EXITED'});}
    return Response.json({id:'newpod',status:'STARTING',cost:0.69},{status:201});
  });
  await assert.rejects(control.createDocumentPod(selection),{code:'pod_price_changed'});
  assert.deepEqual(actions,[{action:'stop'}]);
});

test('gpu document window respects a manual limit and keeps only automatic runs alive',async()=>{
 const now=at('2026-12-10T13:00:00Z'),signal=AbortSignal.timeout(5000);
 for(const automatic of [false,true]){
  let stopAt='2026-12-10T13:10:00.000Z';
  const writes=[];
  const request=async(url,init={})=>{
   if(url.endsWith('/models'))return Response.json({data:[{id:'vision-test'}]});
   if(init.method==='PATCH'){stopAt=JSON.parse(init.body).stopAt;writes.push(stopAt);}
   return Response.json({id:'p',status:'RUNNING',stopAt,actions:[]});
  };
  const control=new RunPodControl(vault,schedules({automatic}),request,()=>now);
  if(automatic){
   await control.requireDocumentWindow(signal);
   assert.deepEqual(writes,['2026-12-10T13:30:00.000Z']);
  }else{
   await assert.rejects(control.requireDocumentWindow(signal),{code:'gpu_window_too_short'});
   assert.deepEqual(writes,[]);
   stopAt=null;
   await control.requireDocumentWindow(signal);
   assert.deepEqual(writes,[]);
  }
 }
});

test('gpu pod: a stopped pod is started once with its stopAt, and the wait ends when the model answers', async () => {
  const api=fakeApi('EXITED');
  const pod=new RunPodControl(vault,schedules(),api.request,()=>at('2026-12-10T13:00:00Z'),async()=>{});
  const signal=AbortSignal.timeout(5000);
  const endpoints=await Promise.all([pod.modelEndpoint('vision',signal),pod.modelEndpoint('vision',signal)]);
  assert.deepEqual(endpoints.map(endpoint=>endpoint.model),['vision-test','vision-test']);
  const starts=api.calls.filter(call=>call.url.endsWith('/action'));
  assert.equal(starts.length,1);
  assert.deepEqual(starts[0].body,{action:'start',stopAt:'2026-12-10T23:00:00.000Z'});
  assert.equal(starts[0].url,'https://api.runpod.io/v2/pods/4aiuw7hmsygvcr/action');
});

test('gpu pod: a running pod only has the stopAt pushed forward; the opening does nothing outside its window', async () => {
  const api=fakeApi('RUNNING');
  const pod=new RunPodControl(vault,schedules(),api.request,()=>at('2026-12-10T13:00:00Z'),async()=>{});
  await pod.start();
  assert.deepEqual(api.calls.map(call=>call.method),['GET','PATCH']);
  assert.deepEqual(await pod.openingHours(),{started:false});
  const opening=fakeApi('EXITED');
  const early=new RunPodControl(vault,schedules(),opening.request,()=>at('2026-12-10T10:55:00Z'));
  assert.deepEqual(await early.openingHours(),{started:true});
  assert.deepEqual(opening.calls.find(call=>call.url.endsWith('/action')).body,{action:'start',stopAt:'2026-12-10T23:00:00.000Z'});
});

test('gpu pod by hand: started without automatic stop, stopped, and its state read for the panel', async () => {
  const api=fakeApi('EXITED');
  const pod=new RunPodControl(vault,schedules({automatic:false}),api.request,()=>at('2026-12-10T13:00:00Z'));
  const id=schedule().id;
  const started=await pod.startByHand(id);
  assert.deepEqual(api.calls.find(call=>call.url.endsWith('/action')).body,{action:'start'});
  assert.equal(started.status,'RUNNING');
  const stopped=await pod.stopByHand(id);
  assert.deepEqual(api.calls.filter(call=>call.url.endsWith('/action')).at(-1).body,{action:'stop'});
  assert.equal(stopped.status,'EXITED');
  const state=await pod.stateOf(id);
  assert.deepEqual({gpu:state.gpu,costPerHour:state.costPerHour,name:state.name},{gpu:'NVIDIA A40',costPerHour:0.59,name:'Leitura de documentos'});
  await assert.rejects(pod.stateOf('00000000-0000-4000-8000-000000000000'),/pod_not_found/);
});

test('local provider discovers the advertised model and switches pods after a proxy 404', async () => {
  assert.equal(localModelUrl('text','replacement'),'https://replacement-8001.proxy.runpod.net/v1');
  let ready='previous';
  const calls=[];
  const pods=async()=>['previous','replacement'].map(podId=>schedule({podId,automatic:false}));
  const control=new RunPodControl(vault,pods,async url=>{
    assert.match(url,/-8000\.proxy\.runpod\.net\/v1\/models$/);
    return url===localModelUrl('vision',ready)+'/models'
      ?Response.json({data:[{id:ready+'-model'}]})
      :new Response(null,{status:404});
  });
  const chunks=[{model:'m',choices:[{delta:{content:'ok'},finish_reason:'stop'}]}];
  const provider=new LocalProvider(vault,(key,url)=>({chat:{completions:{async create({model}){
    calls.push({url,model});
    if(url!==localModelUrl('vision',ready))throw new OpenAI.NotFoundError(404,undefined,'Not Found',new Headers());
    return (async function*(){yield* chunks;})();
  }}}}),control);
  const call={model:{provider:'local',tier:'fast'},instructions:'',input:[{role:'user',content:'x'}],signal:AbortSignal.timeout(5000)};
  assert.equal((await provider.respond(call)).text,'ok');
  ready='replacement';
  assert.equal((await provider.respond(call)).text,'ok');
  assert.deepEqual(calls.map(call=>call.model),['previous-model','previous-model','replacement-model']);
  assert.equal(calls.at(-1).url,localModelUrl('vision','replacement'));
});

test('gpu pod with the automatic control off: never started by a reading, the opening or the use', async () => {
  const calls=[];
  const control=new RunPodControl(vault,schedules({automatic:false}),async(url,init)=>{calls.push(init?.method??'GET');return new Response('{}',{status:200});},()=>at('2026-12-10T10:55:00Z'),async()=>{});
  await assert.rejects(control.modelEndpoint('vision',AbortSignal.timeout(5000)),/provider_unavailable/);
  assert.deepEqual(await control.openingHours(),{started:false});
  control.touch(schedule({automatic:false}));
  await new Promise(resolve=>setTimeout(resolve,10));
  assert.deepEqual(calls,['GET']);
});

test('gpu pod: a refusal keeps what RunPod answered (status and message) for the log and audit', async () => {
  const request=async(url,init={})=>(init.method==='POST'?new Response(JSON.stringify({error:'stopAt is required'}),{status:400})
    :new Response(JSON.stringify({id:'p',status:'EXITED',stopAt:null,actions:['start']}),{status:200}));
  const pod=new RunPodControl(vault,schedules({automatic:false}),request,()=>at('2026-12-10T13:00:00Z'));
  await assert.rejects(pod.startByHand(schedule().id),error=>error instanceof RunPodRefused&&error.code==='provider_unavailable'&&error.providerStatus===400&&error.providerMessage==='stopAt is required');
});

test('gpu pod: the specific reason of RunPod goes before its generic title', async () => {
  const request=async(url,init={})=>(init.method==='POST'?new Response(JSON.stringify({title:'Bad Request',status:400,detail:'stopAt must be in the future',errors:[{location:'body.stopAt'}]}),{status:400})
    :new Response(JSON.stringify({id:'p',status:'EXITED',stopAt:null,actions:['start']}),{status:200}));
  const pod=new RunPodControl(vault,schedules({automatic:false}),request,()=>at('2026-12-10T13:00:00Z'));
  await assert.rejects(pod.startByHand(schedule().id),error=>error.providerMessage==='stopAt must be in the future · [{"location":"body.stopAt"}]');
});

test('gpu pod: no GPU free on the machine (RunPod 400) is told apart, so the panel says so', async () => {
  const request=async(url,init={})=>(init.method==='POST'?new Response(JSON.stringify({title:'Bad Request',detail:'There are not enough free GPUs on the host machine to start this pod.'}),{status:400})
    :new Response(JSON.stringify({id:'p',status:'EXITED',stopAt:null,actions:['start']}),{status:200}));
  const pod=new RunPodControl(vault,schedules({automatic:false}),request,()=>at('2026-12-10T13:00:00Z'));
  await assert.rejects(pod.startByHand(schedule().id),error=>error.code==='gpu_unavailable'&&error.status===409&&/not enough free GPUs/.test(error.detail));
});

test('runpod billing: balance, and spend of today and of the month in Brasília time', async () => {
  const calls=[];
  const request=async(url)=>{calls.push(url);
    if(url.endsWith('/billing/balance'))return new Response(JSON.stringify({balanceAmount:4.9,billingMode:'PREPAID'}),{status:200});
    return new Response(JSON.stringify({records:[
      {startTime:'2026-12-10T12:00:00Z',totalAmount:1,gpuAmount:0.9,diskAmount:0.1},
      {startTime:'2026-12-11T02:00:00Z',totalAmount:0.5,gpuAmount:0.5,diskAmount:0}, // 23h of the 10th in Brasília
      {startTime:'2026-12-11T13:00:00Z',totalAmount:0.25,gpuAmount:0.2,diskAmount:0.05},
    ]}),{status:200});};
  const pod=new RunPodControl(vault,schedules(),request,()=>at('2026-12-11T15:00:00Z'));
  const billing=await pod.billing();
  assert.deepEqual({balance:billing.balance,today:billing.today,month:billing.month,monthDisk:Math.round(billing.monthDisk*100)/100},{balance:4.9,today:0.25,month:1.75,monthDisk:0.15});
  assert.match(calls.find(url=>url.includes('/billing/pods')),/bucketSize=hour&startTime=2026-12-01T00%3A00%3A00-03%3A00&endTime=2026-12-11T15%3A00%3A00.000Z/);
});
