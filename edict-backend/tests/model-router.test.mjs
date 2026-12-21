import {test} from 'node:test';
import assert from 'node:assert/strict';
import {z} from 'zod';
import {ModelRouter} from '../dist/agents/model-router.js';
import {AnthropicProvider} from '../dist/agents/anthropic-provider.js';
import {LocalProvider,looping} from '../dist/agents/local-provider.js';
import {neutralMessages} from '../dist/agents/model-input.js';
import {PROVIDER_MODELS,MODEL_PROVIDER,resolveModel} from '../dist/settings.js';
import {withPersonalData} from '../dist/privacy/personal-data.js';

const signal=new AbortController().signal;
const fake=name=>({calls:[],async respond(call){this.calls.push(call.model);return {text:name,model:name,inputTokens:0,outputTokens:0};},async embed(){return {vectors:[],model:'e',inputTokens:0};}});

test('flows ask for tiers: MODEL_PROVIDER serves them unless a flow names its own provider', async () => {
  const openai=fake('openai'),anthropic=fake('anthropic'),local=fake('local');
  const router=new ModelRouter({openai,anthropic,local});
  for(const tier of ['fast','balanced','strong']){
    assert.equal((await router.respond({model:tier,instructions:'',input:[],signal})).text,MODEL_PROVIDER);
    for(const provider of [...Object.keys(PROVIDER_MODELS),'local'])
      assert.equal((await router.respond({model:{provider,tier},instructions:'',input:[],signal})).text,provider);
  }
  assert.equal(resolveModel('strong').id,PROVIDER_MODELS[MODEL_PROVIDER].strong);
  assert.deepEqual(resolveModel({provider:'anthropic',tier:'fast'}),{provider:'anthropic',tier:'fast',id:'claude-haiku-5-5'});
  for(const invalid of ['gpt-4','sol',{provider:'other',tier:'fast'},{provider:'openai',tier:'huge'},null])assert.equal(resolveModel(invalid),null);
  await assert.rejects(router.respond({model:'gpt-4',instructions:'',input:[],signal}),/model_not_configured/);
  await assert.rejects(new ModelRouter({openai}).respond({model:{provider:'anthropic',tier:'strong'},instructions:'',input:[],signal}),/model_not_configured/);
  assert.deepEqual((await router.embed(['a'],signal)).model,'e');
});

test('neutral input joins same-role turns and reads images and PDFs from data URLs', () => {
  const messages=neutralMessages([
    {role:'user',content:'um'},{role:'user',content:[{type:'input_text',text:'dois'},{type:'input_image',image_url:'data:image/png;base64,AAA'},{type:'input_file',filename:'a.pdf',file_data:'data:application/pdf;base64,BBB'}]},
    {role:'assistant',content:'tres'},
  ]);
  assert.equal(messages.length,2);
  assert.deepEqual(messages[0].parts.map(part=>part.kind),['text','text','image','pdf']);
  assert.equal(messages[0].parts[2].mime,'image/png');
  assert.throws(()=>neutralMessages([{role:'user',content:[{type:'input_image',image_url:'https://x'}]}]),/provider_request_invalid/);
});

test('Anthropic provider sends markers, schema and blocks, and restores the numbers in the answer', async () => {
  let sent;
  const provider=new AnthropicProvider({anthropic:async()=>'key'},()=>({messages:{stream:request=>{sent=request;return {finalMessage:async()=>({
    model:'claude-opus-5-5',stop_reason:'end_turn',usage:{input_tokens:3,output_tokens:2},
    content:[{type:'thinking',thinking:''},{type:'text',text:'{"cpf":"[CPF_1]"}'}]})};}}}));
  const result=await withPersonalData(()=>provider.respond({model:{provider:'anthropic',tier:'strong'},instructions:'Leia.',schema:z.object({cpf:z.string()}),
    input:[{role:'user',content:[{type:'input_text',text:'CPF 529.982.247-25'},{type:'input_image',image_url:'data:image/png;base64,AAA'}]}],signal}));
  assert.equal(sent.model,'claude-opus-5-5');
  assert.equal(JSON.stringify(sent).includes('529.982.247-25'),false);
  assert.match(sent.system,/marcadores/);
  assert.equal(sent.output_config.format.type,'json_schema');
  assert.deepEqual(sent.thinking,{type:'adaptive'});
  assert.equal(sent.messages[0].content[1].type,'image');
  assert.equal(JSON.parse(result.text).cpf,'529.982.247-25');
  await provider.respond({model:{provider:'anthropic',tier:'balanced'},instructions:'Leia.',input:[{role:'user',content:'Teste'}],signal,maxOutputTokens:null});
  assert.equal(sent.max_tokens,128000);
  assert.equal(Object.hasOwn(sent.output_config,'effort'),false);
  await assert.rejects(provider.respond({model:{provider:'openai',tier:'balanced'},instructions:'',input:[],signal}),/model_not_configured/);
});

test('Anthropic refusal and cut answers are incomplete, not text', async () => {
  for(const stop_reason of ['refusal','max_tokens']){
    const provider=new AnthropicProvider({anthropic:async()=>'key'},()=>({messages:{stream:()=>({finalMessage:async()=>({model:'m',stop_reason,usage:{input_tokens:1,output_tokens:1},content:[{type:'text',text:'parcial'}]})})}}));
    await assert.rejects(provider.respond({model:{provider:'anthropic',tier:'strong'},instructions:'',input:[{role:'user',content:'oi'}],signal}),/model_incomplete/);
  }
});

test('the provider chosen for a request serves its tiers, and the run input accepts only known providers', async () => {
  const {withModelProvider,currentModelProvider,MODEL_PROVIDER:fallback}=await import('../dist/settings.js');
  const {RunInputSchema}=await import('../dist/contracts.js');
  const other=fallback==='openai'?'anthropic':'openai';
  await withModelProvider(other,async()=>{
    assert.equal(currentModelProvider(),other);
    assert.equal(resolveModel('strong').id,PROVIDER_MODELS[other].strong);
    assert.equal(resolveModel({provider:fallback,tier:'fast'}).provider,fallback);
  });
  assert.equal(currentModelProvider(),fallback);
  await withModelProvider(undefined,async()=>assert.equal(currentModelProvider(),fallback));
  const base={requestId:'00000000-0000-4000-8000-000000000001',conversationId:'00000000-0000-4000-8000-000000000002',message:'oi'};
  assert.equal(RunInputSchema.safeParse({...base,provider:'anthropic'}).success,true);
  assert.equal(RunInputSchema.safeParse({...base,provider:'gemini'}).success,false);
  // The own model only reads documents: the chat cannot choose it.
  assert.equal(RunInputSchema.safeParse({...base,provider:'local'}).success,false);
});

test('Anthropic: a schema too large for strict output goes in the instructions and the answer is checked against it', async () => {
  const Anthropic=(await import('@anthropic-ai/sdk')).default;
  const sent=[];
  const tooLarge=new Anthropic.BadRequestError(400,{type:'error',error:{type:'invalid_request_error',message:'The compiled grammar is too large'}},'The compiled grammar is too large, which would cause performance issues.',new Headers());
  let answer='Segue:\n```json\n{"ok":true}\n```';
  const provider=new AnthropicProvider({anthropic:async()=>'key'},()=>({messages:{stream:request=>{sent.push(request);return {finalMessage:async()=>{
    if(request.output_config.format)throw tooLarge;
    return {model:'claude-opus-5-5',stop_reason:'end_turn',usage:{input_tokens:1,output_tokens:1},content:[{type:'text',text:answer}]};}};}}}));
  const call={model:{provider:'anthropic',tier:'strong'},schemaName:'big_schema_test',schema:z.object({ok:z.boolean()}).strict(),instructions:'Base.',input:[{role:'user',content:'oi'}],signal};
  assert.equal((await provider.respond(call)).text,'{"ok":true}');
  assert.equal(sent.length,2);
  assert.match(sent[1].system,/JSON Schema/);
  assert.equal(sent[1].output_config.format,undefined);
  await provider.respond(call);
  assert.equal(sent.length,3,'a schema known to be too large is not tried in strict mode again');
  answer='{"ok":"sim"}';
  await assert.rejects(provider.respond(call),/model_incomplete/);
});

test('local provider: chat API with the schema guided on the server, text as it is, answer checked again', async () => {
  const requests=[];
  // The answer arrives in chunks (stream), usage in the last one.
  const reply=(content,finish='stop')=>[
    {model:'Qwen/Qwen2.5-VL-7B-Instruct',choices:[{delta:{content:content.slice(0,3)},finish_reason:null}]},
    {model:'Qwen/Qwen2.5-VL-7B-Instruct',choices:[{delta:{content:content.slice(3)},finish_reason:finish}]},
    {model:'Qwen/Qwen2.5-VL-7B-Instruct',choices:[],usage:{prompt_tokens:10,completion_tokens:5}},
  ];
  let answer=reply('{"tipo":"RG"}');
  const provider=new LocalProvider({async local(){return 'key';}},()=>({chat:{completions:{async create(body){requests.push(body);return (async function*(){yield* answer;})();}}}}),{touch(){},async modelEndpoint(){return {pod:{podId:'pod'},url:'https://pod-8000.proxy.runpod.net/v1',model:'vision-test'};}});
  const schema=z.object({tipo:z.string()}).strict();
  const result=await withPersonalData(()=>provider.respond({model:{provider:'local',tier:'balanced'},schema,schemaName:'leitura',instructions:'Leia.',input:[{role:'user',content:'CPF 529.982.247-25'}],signal}));
  assert.equal(result.text,'{"tipo":"RG"}');
  assert.equal(result.inputTokens,10);
  const body=requests[0];
  assert.equal(body.stream,true);
  assert.equal(body.response_format.type,'json_schema');
  assert.equal(body.response_format.json_schema.name,'leitura');
  assert.deepEqual(body.messages[0],{role:'system',content:'Leia.'});
  // Our own model reads the original: no markers.
  assert.deepEqual(body.messages[1].content,[{type:'text',text:'CPF 529.982.247-25'}]);
  answer=reply('{"outro":1}');
  await assert.rejects(provider.respond({model:{provider:'local',tier:'fast'},schema,instructions:'',input:[{role:'user',content:'x'}],signal}),/model_incomplete/);
  answer=reply('{"tipo"','length');
  await assert.rejects(provider.respond({model:{provider:'local',tier:'fast'},schema,instructions:'',input:[{role:'user',content:'x'}],signal}),/model_incomplete/);
  await assert.rejects(provider.respond({model:'strong',instructions:'',input:[],signal}),/model_not_configured/);
});

test('local provider: a loop of repeated text stops the answer at once', () => {
  assert.equal(looping('Notas: 50.0 ; 58.0'+' |  '.repeat(80)),true);
  assert.equal(looping('ab'.repeat(200)),true);
  assert.equal(looping('Histórico escolar, 1º ano: aprovado. '.repeat(3)),false);
  assert.equal(looping('curto |  |  |'),false);
  // Varied text with repeated grades is not a loop.
  assert.equal(looping(Array.from({length:30},(_,i)=>'Matéria '+i+' ; 50.0 ; 66:40').join(String.fromCharCode(10))),false);
});

test('readings in parallel: at most the limit at once, each end frees a place, results in order, first failure stops new ones', async () => {
  const {inParallel}=await import('../dist/parallel.js');
  let running=0,peak=0;
  const results=await inParallel([30,10,20,5,15,1],3,async(ms,index)=>{
    running++;peak=Math.max(peak,running);
    await new Promise(resolve=>setTimeout(resolve,ms));
    running--;return index;
  });
  assert.deepEqual(results,[0,1,2,3,4,5]);
  assert.equal(peak,3);
  const started=[];
  await assert.rejects(inParallel([1,2,3,4,5],2,async item=>{started.push(item);if(item===1)throw new Error('falhou');await new Promise(r=>setTimeout(r,20));}),/falhou/);
  assert.ok(!started.includes(5));
});

test('our own model comes first; while its pod does not answer, the provider in use serves the same tier', async () => {
  const {executionSettings,withModelProvider}=await import('../dist/settings.js'),{ServiceError}=await import('../dist/errors.js');
  const call={model:{provider:'local',tier:'balanced'},instructions:'',input:[],signal};
  const build=error=>{const openai=fake('openai'),anthropic=fake('anthropic'),local={calls:0,error,async respond(){this.calls++;if(this.error)throw this.error;return {text:'local',model:'local',inputTokens:0,outputTokens:0};}};return {openai,local,router:new ModelRouter({openai,anthropic,local})};};
  for(const code of ['provider_unavailable','gpu_unavailable','integration_unavailable','integration_not_configured']){
    const {openai,local,router}=build(new ServiceError(code));
    for(const name of ['openai','anthropic'])assert.equal((await withModelProvider(name,()=>router.respond(call))).text,name);
    assert.deepEqual(openai.calls,['balanced']);
    // The next pages do not wait for a pod that is down; after the interval, it is the first again.
    await router.respond(call);assert.equal(local.calls,1);
    local.error=null;const kept=executionSettings.integrations.local.fallbackMs;
    try{executionSettings.integrations.local.fallbackMs=-1;const again=build(new ServiceError(code));await again.router.respond(call);again.local.error=null;assert.equal((await again.router.respond(call)).text,'local');}
    finally{executionSettings.integrations.local.fallbackMs=kept;}
  }
  // What concerns the answer, and not the pod, stays with the flow that asked.
  const incomplete=build(new ServiceError('model_incomplete',502));await assert.rejects(incomplete.router.respond(call),{code:'model_incomplete'});assert.equal(incomplete.openai.calls.length,0);
  const stopped=new AbortController();stopped.abort();const cancelled=build(new ServiceError('provider_unavailable'));
  await assert.rejects(cancelled.router.respond({...call,signal:stopped.signal}));assert.equal(cancelled.openai.calls.length,0);
  // Without the pod, a whole reading is not refused before starting.
  const window=build(null);await window.router.reservePod(async()=>{throw new ServiceError('document_model_unavailable',503);},signal);
  assert.equal((await window.router.respond(call)).text,MODEL_PROVIDER);assert.equal(window.local.calls,0);
});
