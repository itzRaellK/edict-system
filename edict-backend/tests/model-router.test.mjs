import {test} from 'node:test';
import assert from 'node:assert/strict';
import {z} from 'zod';
import {ModelRouter} from '../dist/agents/model-router.js';
import {AnthropicProvider} from '../dist/agents/anthropic-provider.js';
import {neutralMessages} from '../dist/agents/model-input.js';
import {PROVIDER_MODELS,MODEL_PROVIDER,resolveModel} from '../dist/settings.js';
import {withPersonalData} from '../dist/privacy/personal-data.js';

const signal=new AbortController().signal;
const fake=name=>({calls:[],async respond(call){this.calls.push(call.model);return {text:name,model:name,inputTokens:0,outputTokens:0};},async embed(){return {vectors:[],model:'e',inputTokens:0};}});

test('flows ask for tiers: MODEL_PROVIDER serves them unless a flow names its own provider', async () => {
  const openai=fake('openai'),anthropic=fake('anthropic');
  const router=new ModelRouter({openai,anthropic});
  for(const tier of ['fast','balanced','strong']){
    assert.equal((await router.respond({model:tier,instructions:'',input:[],signal})).text,MODEL_PROVIDER);
    for(const provider of Object.keys(PROVIDER_MODELS))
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
  await assert.rejects(provider.respond({model:{provider:'openai',tier:'balanced'},instructions:'',input:[],signal}),/model_not_configured/);
});

test('Anthropic refusal and cut answers are incomplete, not text', async () => {
  for(const stop_reason of ['refusal','max_tokens']){
    const provider=new AnthropicProvider({anthropic:async()=>'key'},()=>({messages:{stream:()=>({finalMessage:async()=>({model:'m',stop_reason,usage:{input_tokens:1,output_tokens:1},content:[{type:'text',text:'parcial'}]})})}}));
    await assert.rejects(provider.respond({model:{provider:'anthropic',tier:'strong'},instructions:'',input:[{role:'user',content:'oi'}],signal}),/model_incomplete/);
  }
});
