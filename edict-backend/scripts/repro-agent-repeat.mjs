// Free reproduction (docs/plans/diagnostico-agente-de-registros.md, Sol x Terra): what the agent loop does when the proposal
// tool answers with a card (conclude) or with a clarification (no proposal), for a model that concludes (as Sol did) and for
// one that repeats the same tool call (as Terra did). A fake provider; no model is called.
import {z} from 'zod';
import {createAgent} from '../dist/agents/agent.js';
import {AGENTS} from '../dist/agents/catalog.js';
const request={operation:'create',fields:[]};
const tool=answer=>({id:'prepare_lead_change',description:'Prepara a proposta.',requestSchema:z.object({operation:z.string(),fields:z.array(z.string())}).strict(),
  run:async()=>answer==='card'?{text:'Proposta preparada para revisão: Lead.',sources:[{id:'records:lead',label:'Registro'}],conclude:true}
    :{text:'Nenhuma proposta foi preparada. Informe o canal: comercial externo ou online.',sources:[{id:'records:lead',label:'Registro'}]}});
async function run(answer,model,lookups){
  let calls=0;
  const provider={respond:async()=>{calls++;
    const decision=calls===1||model==='repete'?{kind:'tools',text:'Vou preparar.',toolCalls:[{toolId:'prepare_lead_change',request}],sourceIds:[]}
      :{kind:'clarify',text:'É do comercial externo ou online?',toolCalls:[],sourceIds:['records:lead']};
    return {text:JSON.stringify(decision),model:'falso',inputTokens:1,outputTokens:1};}};
  const agent=createAgent(AGENTS.record_management,{description:'x',instructions:'x',model:'balanced',provider,tools:[tool(answer)],
    signal:new AbortController().signal,authorize:async()=>{},maxToolRounds:lookups?2:1});
  try{const result=await agent.run('Cadastre o lead.');return `${result.status}, ${calls} chamada(s) ao modelo`;}
  catch(error){return `falha ${error.code}, ${calls} chamada(s) ao modelo`;}
}
for(const answer of ['card','clarification'])for(const model of ['conclui','repete'])for(const lookups of [false,true])
  console.log(`ferramenta devolve ${answer==='card'?'cartão':'pergunta'}, modelo que ${model}, ${lookups?'com':'sem'} consultas:`,await run(answer,model,lookups));
