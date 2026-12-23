// Deterministic ending of an agent (docs/plans/diagnostico-agente-de-registros.md): a question only the person can answer ends the
// agent without another model call, and the opt-in guard ends a repetition without progress instead of failing. Fake provider only.
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {z} from 'zod';
import {createAgent} from '../dist/agents/agent.js';
import {AGENTS} from '../dist/agents/catalog.js';

const source={id:'records:lead',label:'Registro'};
const request={operation:'create',fields:['a']};
const schema=z.object({operation:z.string(),fields:z.array(z.string())}).strict();
const toolCall=(req=request,cited=false)=>({kind:'tools',text:'',toolCalls:[{toolId:'prepare_lead_change',request:req}],sourceIds:cited?['records:lead']:[]});
const clarify={kind:'clarify',text:'Qual é o canal?',toolCalls:[],sourceIds:['records:lead']};

/** outputs: one decision per model call (the last one repeats). answer: what the tool returns. */
function setup({outputs,answer,guard,rounds=2}){
  const seen={model:0,tool:0};
  const provider={respond:async()=>{const output=outputs[Math.min(seen.model,outputs.length-1)];seen.model++;
    return {text:JSON.stringify(output),model:'falso',inputTokens:1,outputTokens:1};}};
  const tool={id:'prepare_lead_change',description:'Prepara a proposta.',requestSchema:schema,run:async()=>{seen.tool++;return answer(seen.tool);}};
  const agent=createAgent(AGENTS.record_management,{description:'x',instructions:'x',model:'balanced',provider,tools:[tool],
    signal:new AbortController().signal,authorize:async()=>{},maxToolRounds:rounds,...(guard?{repeatGuard:guard}:{})});
  return {agent,seen};
}

test('pergunta para a pessoa encerra o agente sem outra chamada ao modelo e não é a resposta final',async()=>{
  const {agent,seen}=setup({outputs:[toolCall(),clarify],answer:()=>({text:'Nenhuma proposta foi preparada. Informe o canal.',sources:[source],conclude:'clarify'})});
  const result=await agent.run('Cadastre o lead.');
  assert.equal(seen.model,1);
  assert.equal(result.status,'clarification');
  assert.equal(result.text,'Nenhuma proposta foi preparada. Informe o canal.');
  assert.deepEqual(result.sources,[source]);
  assert.equal(result.final,undefined);
});

test('cartão preparado continua encerrando como resposta final',async()=>{
  const {agent,seen}=setup({outputs:[toolCall()],answer:()=>({text:'Proposta preparada para revisão: Lead.',sources:[source],conclude:true})});
  const result=await agent.run('Cadastre o lead.');
  assert.equal(seen.model,1);
  assert.equal(result.status,'completed');
  assert.equal(result.final,true);
});

test('pergunta para o agente mantém a rodada de correção',async()=>{
  let fixed=false;
  const {agent,seen}=setup({outputs:[toolCall(),toolCall({operation:'create',fields:['b']},true),clarify],guard:{state:()=>String(fixed)},rounds:3,
    answer:n=>n===1?{text:'Nenhuma proposta foi preparada. Na criação não há cadastro de referência.',sources:[source]}:(fixed=true,{text:'Proposta preparada.',sources:[source],conclude:true})});
  const result=await agent.run('Cadastre o lead.');
  assert.equal(seen.model,2);
  assert.equal(seen.tool,2);
  assert.equal(result.final,true);
});

test('repetição sem progresso encerra com o último resultado, mesmo sem citar a fonte (o erro do Terra)',async()=>{
  const {agent,seen}=setup({outputs:[toolCall()],guard:{state:()=>'sem proposta'},
    answer:()=>({text:'Nenhuma proposta foi preparada. Na criação não há cadastro de referência.',sources:[source]})});
  const result=await agent.run('Cadastre o lead.');
  assert.equal(seen.model,2);
  assert.equal(seen.tool,1);
  assert.equal(result.status,'clarification');
  assert.match(result.text,/cadastro de referência/);
  assert.equal(result.final,undefined);
});

test('repetição depois de esgotar as rodadas também encerra sem falhar',async()=>{
  const {agent,seen}=setup({outputs:[toolCall()],guard:{state:()=>''},rounds:1,answer:()=>({text:'Nenhuma proposta foi preparada.',sources:[source]})});
  const result=await agent.run('Cadastre o lead.');
  assert.equal(seen.tool,1);
  assert.equal(result.status,'clarification');
});

test('a mesma ferramenta com outro pedido não é repetição',async()=>{
  const {agent,seen}=setup({outputs:[toolCall(),toolCall({operation:'create',fields:['b']},true),clarify],guard:{state:()=>''},rounds:3,
    answer:()=>({text:'Nenhuma proposta foi preparada.',sources:[source]})});
  await agent.run('Cadastre o lead.');
  assert.equal(seen.tool,2);
});

test('o mesmo pedido depois de mudar o estado da execução não é repetição',async()=>{
  // The state changes between the two decisions (another tool of the agent, for example), not in the repeated call.
  const {agent,seen}=setup({outputs:[toolCall(),toolCall(request,true),clarify],guard:{state:()=>String(seen.model>1)},rounds:3,
    answer:()=>({text:'Nenhuma proposta foi preparada.',sources:[source]})});
  await agent.run('Cadastre o lead.');
  assert.equal(seen.tool,2);
});

test('pedido com a ordem das chaves trocada é a mesma chamada',async()=>{
  const {agent,seen}=setup({outputs:[toolCall(),toolCall({fields:['a'],operation:'create'})],guard:{state:()=>''},
    answer:()=>({text:'Nenhuma proposta foi preparada.',sources:[source]})});
  const result=await agent.run('Cadastre o lead.');
  assert.equal(seen.tool,1);
  assert.equal(result.status,'clarification');
});

test('sem a proteção ligada, os outros agentes seguem como antes: a repetição sem fonte é recusada',async()=>{
  const {agent}=setup({outputs:[toolCall()],answer:()=>({text:'Nenhuma proposta foi preparada.',sources:[source]})});
  await assert.rejects(agent.run('Cadastre o lead.'),error=>error.code==='invalid_model_response');
});
