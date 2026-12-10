import test from 'node:test';
import assert from 'node:assert/strict';
import {RunPodControl,stopTime,workingHoursEnd} from '../dist/integrations/runpod.js';
import {LocalProvider} from '../dist/agents/local-provider.js';
import {localModelUrl,executionSettings} from '../dist/settings.js';

// The tests of the automatic control turn it on; it is off in the settings until its panel exists.
const pod=executionSettings.integrations.local.pod;
const automatic=pod.automatic;
test.beforeEach(()=>{pod.automatic=true;});
test.afterEach(()=>{pod.automatic=automatic;});

// 2026-12-10 is a Thursday; São Paulo is UTC-3.
const at=(iso)=>new Date(iso);

test('gpu pod: automatic stop at the end of the working hours, or after the idle time outside them', () => {
  assert.equal(workingHoursEnd(at('2026-12-10T13:00:00Z')).toISOString(),'2026-12-10T23:00:00.000Z'); // 10:00 → 20:00
  assert.equal(workingHoursEnd(at('2026-12-10T23:30:00Z')),null); // 20:30
  assert.equal(workingHoursEnd(at('2026-12-12T13:00:00Z')),null); // Saturday
  assert.equal(stopTime(at('2026-12-10T13:00:00Z')).toISOString(),'2026-12-10T23:00:00.000Z');
  // 19:50: the idle time goes past the end of the hours.
  assert.equal(stopTime(at('2026-12-10T22:50:00Z')).toISOString(),'2026-12-10T23:20:00.000Z');
  assert.equal(stopTime(at('2026-12-12T13:00:00Z')).toISOString(),'2026-12-12T13:30:00.000Z');
});

function fakeApi(initial){
  const calls=[];let status=initial,serving=false,modelChecks=0;
  const request=async(url,init={})=>{
    const method=init.method??'GET',body=init.body?JSON.parse(init.body):undefined;
    calls.push({url,method,body});
    const json=(code,data)=>({status:code,ok:code<300,json:async()=>data});
    if(url.endsWith('/models')){modelChecks++;if(modelChecks>=2)serving=true;return json(serving?200:502,{});}
    if(url.endsWith('/action')){status='RUNNING';return json(200,{id:'p',status,stopAt:body.stopAt,actions:[]});}
    if(method==='PATCH')return json(200,{id:'p',status,stopAt:body.stopAt,actions:[]});
    return json(200,{id:'p',status,stopAt:null,actions:[]});
  };
  return {calls,request};
}
const vault={async runpod(){return 'api';},async local(){return 'vllm';}};

test('gpu pod: a stopped pod is started once with its stopAt, and the wait ends when the model answers', async () => {
  const api=fakeApi('EXITED');
  const pod=new RunPodControl(vault,api.request,()=>at('2026-12-10T13:00:00Z'),async()=>{});
  await Promise.all([pod.ensure('https://x/v1'),pod.ensure('https://x/v1')]);
  const starts=api.calls.filter(call=>call.url.endsWith('/action'));
  assert.equal(starts.length,1);
  assert.deepEqual(starts[0].body,{action:'start',stopAt:'2026-12-10T23:00:00.000Z'});
  assert.equal(starts[0].url,'https://api.runpod.io/v2/pods/4aiuw7hmsygvcr/action');
});

test('gpu pod: a running pod only has the stopAt pushed forward; opening hours do nothing on the weekend', async () => {
  const api=fakeApi('RUNNING');
  const pod=new RunPodControl(vault,api.request,()=>at('2026-12-10T13:00:00Z'),async()=>{});
  await pod.start();
  assert.deepEqual(api.calls.map(call=>call.method),['GET','PATCH']);
  const weekend=new RunPodControl(vault,api.request,()=>at('2026-12-12T13:00:00Z'));
  assert.deepEqual(await weekend.openingHours(),{started:false});
});

test('local provider: stopped pod → started, then the call goes once more; each model on its own server', async () => {
  assert.equal(localModelUrl('openai/gpt-oss-20b'),'https://4aiuw7hmsygvcr-8001.proxy.runpod.net/v1');
  let attempts=0,ensured=0;const urls=[];
  const chunks=[{model:'m',choices:[{delta:{content:'ok'},finish_reason:'stop'}]}];
  const provider=new LocalProvider({async local(){return 'key';}},(key,url)=>{urls.push(url);return {chat:{completions:{async create(){
    if(++attempts===1)throw Object.assign(new Error('connect ECONNREFUSED'),{});
    return (async function*(){yield* chunks;})();
  }}}};},{async ensure(){ensured++;},touch(){}});
  const result=await provider.respond({model:{provider:'local',tier:'fast'},instructions:'',input:[{role:'user',content:'x'}],signal:AbortSignal.timeout(5000)});
  assert.equal(result.text,'ok');
  assert.equal(ensured,1);
  assert.equal(attempts,2);
  assert.equal(urls[0],'https://4aiuw7hmsygvcr-8000.proxy.runpod.net/v1');
});

test('gpu pod with the automatic control off: never started by a reading, the opening or the use', async () => {
  pod.automatic=false;
  const calls=[];
  const control=new RunPodControl({async runpod(){return 'k';},async local(){return 'k';}},async(url,init)=>{calls.push(init?.method??'GET');return new Response('{}',{status:200});},()=>at('2026-12-10T11:00:00Z'),async()=>{});
  await assert.rejects(control.ensure('https://x/v1'),/provider_unavailable/);
  assert.deepEqual(await control.openingHours(),{started:false});
  control.touch();
  await new Promise(resolve=>setTimeout(resolve,10));
  assert.deepEqual(calls,[]);
});
