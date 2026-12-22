import {test} from 'node:test';
import assert from 'node:assert/strict';
import {ModelRouter} from '../dist/agents/model-router.js';
import {createFlowAgent,runAgent} from '../dist/agents/agent.js';
import {AGENTS} from '../dist/agents/catalog.js';
import {AI_FEATURES,flushUsage,installUsageRecorder,syncAiCatalog,withAgent,withUsage} from '../dist/ai-usage.js';
import {MODEL_PRICES,PROVIDER_MODELS} from '../dist/settings.js';
import {z} from 'zod';

const signal=new AbortController().signal;
const provider=name=>({async respond(){return {text:name,model:name+'-model',inputTokens:120,cachedInputTokens:20,outputTokens:30};},
  async embed(){return {vectors:[[0]],model:'embed-model',inputTokens:7};}});
const recorder=()=>{
  const batches=[];
  installUsageRecorder({async query(sql,params){batches.push({sql,rows:JSON.parse(params[0])});return {rows:[{changed:0}]};}});
  return batches;
};

test('each call is counted under the provider that served it, with the feature, agent, person and request in course', async () => {
  const batches=recorder();
  const router=new ModelRouter({openai:provider('openai'),anthropic:provider('anthropic'),local:provider('local')});
  const actorId='3f2a0f1e-5b6c-4d7e-8f90-1a2b3c4d5e6f',requestId='0123456789abcdef0123456789abcdef';
  await withUsage('chat',{actorId,requestId,agent:'sophia'},async()=>{
    await router.respond({model:'balanced',instructions:'',input:[],signal});
    await withAgent('record_management',()=>router.respond({model:{provider:'anthropic',tier:'fast'},instructions:'',input:[],signal}));
    await router.embed(['a'],signal);
  });
  await router.respond({model:'strong',instructions:'',input:[],signal});
  await flushUsage();
  assert.equal(batches.length,1);
  assert.match(batches[0].sql,/ai\.record_usage/);
  const [first,second,embedding,outside]=batches[0].rows;
  assert.deepEqual({...first,occurred_at:undefined},{occurred_at:undefined,provider:'openai',model:'openai-model',tier:'balanced',kind:'response',feature:'chat',agent:'sophia',
    actor_id:actorId,request_id:requestId,input_tokens:120,cached_input_tokens:20,output_tokens:30});
  assert.equal(second.provider,'anthropic');assert.equal(second.agent,'record_management');assert.equal(second.tier,'fast');
  assert.deepEqual([embedding.kind,embedding.tier,embedding.output_tokens,embedding.input_tokens,embedding.agent],['embedding',null,0,7,'sophia']);
  assert.deepEqual([outside.feature,outside.agent,outside.actor_id,outside.request_id],['other',null,null,null]);
});

test('the pod that does not answer is counted under the provider that served the call in its place', async () => {
  const batches=recorder();
  const local={async respond(){const error=new Error('down');throw error;}};
  const router=new ModelRouter({openai:provider('openai'),local});
  await withUsage('documents',{},()=>router.respond({model:{provider:'local',tier:'fast'},instructions:'',input:[],signal}));
  await flushUsage();
  assert.deepEqual(batches[0].rows.map(row=>[row.provider,row.feature]),[['openai','documents']]);
});

test('agents count their calls for themselves, inside the feature in course', async () => {
  const batches=recorder();
  const router=new ModelRouter({openai:provider('openai')});
  const flow=createFlowAgent(AGENTS.document_quality,{description:'d',requestSchema:z.string(),async run(){await router.respond({model:'fast',instructions:'',input:[],signal});return {status:'completed',text:'ok',sources:[]};}});
  await withUsage('chat',{agent:'sophia'},async()=>{
    await flow.run('x');
    await runAgent(AGENTS.document_reading,null,()=>router.respond({model:'fast',instructions:'',input:[],signal}));
  });
  await flushUsage();
  assert.deepEqual(batches[0].rows.map(row=>[row.feature,row.agent]),[['chat','document_quality'],['chat','document_reading']]);
});

test('a failed write never breaks the work; features and prices of the code go to ai.sync_features and ai.sync_prices', async () => {
  installUsageRecorder({async query(){throw new Error('offline');}});
  const router=new ModelRouter({openai:provider('openai')});
  assert.equal((await router.respond({model:'fast',instructions:'',input:[],signal})).text,'openai');
  await flushUsage();
  const calls=[];
  await syncAiCatalog({async query(sql,params){calls.push([sql,JSON.parse(params[0]),JSON.parse(params[1])]);return {rows:[{features:1,prices:0}]};}});
  assert.match(calls[0][0],/ai\.sync_features.*ai\.sync_prices/);
  assert.deepEqual(calls[0][1].map(item=>item.code),Object.keys(AI_FEATURES));
  assert.ok(calls[0][1].every(item=>item.name.trim()));
  assert.equal(calls[0][2].length,MODEL_PRICES.length);
  assert.ok(calls[0][2].every(item=>item.currency==='USD'&&item.input_price>=0&&item.output_price>=0&&!Number.isNaN(Date.parse(item.valid_from))));
  // Every model a flow can ask for has a price, so no call goes without cost.
  for(const models of Object.values(PROVIDER_MODELS))for(const model of Object.values(models))
    assert.ok(MODEL_PRICES.some(price=>price.model===model),`sem preço: ${model}`);
});
