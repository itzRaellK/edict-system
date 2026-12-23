// Free measurement (docs/plans/auditoria-dos-agentes.md, Registros): how much the Sophia's input grows when the Records tools
// are offered to her directly (architecture B) instead of the Records agent (A), in both prompt layouts. A fake provider
// captures the call; no model is called.
import {randomUUID} from 'node:crypto';
import {z} from 'zod';
import {sophiaFlow} from '../dist/agents/flows.js';
import {recordAdapters} from '../dist/record-adapters.js';
const adapters=recordAdapters({defaultUnit:{id:randomUUID(),name:'Unidade'}});
const run=async()=>({specialistId:'x',text:'',sources:[]});
const lookups=['record_search','client_context','case_search'].map(id=>({id,kind:'tool',description:'Consulta somente leitura de '+id+'.',requestSchema:z.object({query:z.string()}).strict(),run}));
const agentA={id:'record_management',kind:'agent',description:'Registros do sistema. '+'x'.repeat(480),requestSchema:z.object({objective:z.string(),attachments:z.enum(['none','first','next']),documentIds:z.array(z.uuid()).nullable()}).strict(),run};
const toolsB=adapters.map(a=>({id:'prepare_'+a.entity+'_change',kind:'tool',description:a.proposalDescription,requestSchema:a.requestSchema,run}));
async function measure(layout,specialists){
  let call;const input={requestId:randomUUID(),conversationId:randomUUID(),message:'Cadastra o lead João, CPF 000.000.000-00.'};
  await sophiaFlow({respond:async c=>{call=c;return {text:JSON.stringify({kind:'reply',text:'ok',delegations:[],sourceIds:[],handoff:null}),model:'m',inputTokens:1,outputTokens:1};}},{layout}).run({
    actor:{id:randomUUID(),authId:randomUUID(),name:'Avaliação',role:'admin'},input,
    context:{summary:'',summarizedThroughTurn:0,messages:[{id:randomUUID(),requestId:input.requestId,turn:1,role:'user',text:input.message,createdAt:new Date().toISOString(),reply:null}]},
    signal:new AbortController().signal,authorize:async()=>{},saveSummary:async()=>{},specialists});
  const instructions=call.instructions.length,inputChars=JSON.stringify(call.input).length,schema=JSON.stringify(call.schema??{}).length;
  return {instructions,input:inputChars,schema,total:instructions+inputChars+schema};
}
for(const layout of ['current','cached']){
  const a=await measure(layout,[agentA,...lookups]),b=await measure(layout,[...toolsB,...lookups]);
  console.log(layout,{A:a,B:b,diferenca_chars:b.total-a.total,diferenca_tokens_estimados:Math.round((b.total-a.total)/4),
    onde:{instrucoes:b.instructions-a.instructions,entrada:b.input-a.input,formato:b.schema-a.schema}});
}
