import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {z} from 'zod';
const {sophiaFlow}=await import('../dist/agents/flows.js');

const actor={id:randomUUID(),authId:randomUUID(),name:'Usuária de Avaliação',role:'user'};
const turn=(text,id=randomUUID(),requestId=randomUUID())=>({actor,signal:new AbortController().signal,authorize:async()=>{},saveSummary:async()=>{},
  input:{requestId,conversationId:randomUUID(),message:text},
  context:{summary:'',summarizedThroughTurn:0,messages:[{id,requestId,turn:1,role:'user',text,createdAt:new Date().toISOString(),reply:null}]},
  specialists:[{id:'record_search',kind:'tool',description:'Buscar cadastros.',requestSchema:z.object({query:z.string().min(1)}).strict(),run:async()=>({specialistId:'record_search',text:'{}',sources:[{id:'records:client',label:'Clientes'}]})}]});
const reply=(text,extra={})=>JSON.stringify({kind:'reply',text,delegations:[],sourceIds:[],handoff:null,...extra});

test('cached layout: instructions and response format are identical between different requests; the turn goes to the end',async()=>{
  const calls=[];
  const provider={respond:async call=>{calls.push(call);return {text:reply('Oi!'),model:'m',inputTokens:1,outputTokens:1};}};
  const flow=sophiaFlow(provider,{layout:'cached'});
  await flow.run(turn('Oi'));await flow.run(turn('Tudo bem?'));
  assert.equal(calls[0].instructions,calls[1].instructions);
  assert.equal(JSON.stringify(z.toJSONSchema(calls[0].schema)),JSON.stringify(z.toJSONSchema(calls[1].schema)));
  const last=calls[0].input.at(-1).content;
  assert.match(last,/Dados deste turno/);assert.match(last,/fontesValidas/);assert.match(last,/esquemaDoPedido/);
  // The current layout still puts the turn in the instructions.
  const current=[];await sophiaFlow({respond:async call=>{current.push(call);return {text:reply('Oi!'),model:'m',inputTokens:1,outputTokens:1};}},{layout:'current'}).run(turn('Oi'));
  assert.match(current[0].instructions,/Nome do colaborador autenticado/);
});

test('cached layout: an unknown source, a capability outside the turn or a request outside its schema gets the one correction',async()=>{
  for(const bad of [{sourceIds:['message:inventada']},{kind:'delegate',delegations:[{specialistId:'audit_query',request:'{}'}]},{kind:'delegate',delegations:[{specialistId:'record_search',request:'{"q":1}'}]}]){
    const calls=[];
    const provider={respond:async call=>{calls.push(call);return {text:calls.length===1?reply('x',{text:bad.kind==='delegate'?'':'x',...bad}):reply('Corrigido.'),model:'m',inputTokens:1,outputTokens:1};}};
    const result=await sophiaFlow(provider,{layout:'cached'}).run(turn('Pergunta'));
    assert.equal(calls.length,2);assert.equal(result.text,'Corrigido.');
    // The correction goes at the end of the input; the instructions stay the same.
    assert.equal(calls[0].instructions,calls[1].instructions);assert.match(calls[1].input.at(-1).content,/decisão anterior foi rejeitada/);
  }
});
