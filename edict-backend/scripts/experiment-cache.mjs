// Prompt cache experiment of the Sophia (docs/plans/diagnostico-de-custos-de-ia.md): the same prompt of the Sophia, sent
// several times with the response format that changes per request (A, as today), a fixed format (B) and a fixed format with
// the parts that change per turn at the end (C). Calls the provider directly: nothing goes to ai.usage, so the experiment
// stays apart from the use of the application. Prints tokens and cache per call; no answer is kept.
// Usage: node scripts/experiment-cache.mjs [repeticoes]
import {randomUUID} from 'node:crypto';import {z} from 'zod';
import {readConfig} from '../dist/config.js';import {createDatabase} from '../dist/database.js';import {VaultSecrets} from '../dist/integrations/vault.js';
import {OpenAIProvider} from '../dist/agents/provider.js';import {SOPHIA_PERSONA} from '../dist/agents/sophia-persona.js';
import {SophiaDecisionSchema} from '../dist/agents/sophia-contract.js';import {AGENTS} from '../dist/agents/catalog.js';import {MODEL_PRICES} from '../dist/settings.js';
const repetitions=Number(process.argv[2]??6),database=createDatabase(readConfig()),provider=new OpenAIProvider(new VaultSecrets(database));
// The catalog the Sophia receives, fixed between calls (as in a conversation with the same capabilities).
const catalog=JSON.stringify(Object.values(AGENTS).filter(agent=>agent.id!=='sophia').map(agent=>({id:agent.id,kind:'agent',description:agent.purpose})));
const variants={
  A:{label:'formato muda a cada pedido (como hoje)',fixedFormat:false,tailVariable:false},
  B:{label:'formato fixo',fixedFormat:true,tailVariable:false},
  C:{label:'formato fixo e partes do turno no fim',fixedFormat:true,tailVariable:true},
  D:{label:'formato muda e partes do turno no fim',fixedFormat:false,tailVariable:true},
};
// Optional list of variants to run (default: all), as the third argument: A,B,C,D.
const only=process.argv[3]?.split(',');
const price=MODEL_PRICES.find(item=>item.model==='gpt-5.6-terra');
const rows=[];
try{
  for(const [name,variant] of Object.entries(variants).filter(([key])=>!only||only.includes(key))){
    for(let index=1;index<=repetitions;index++){
      const messageId=randomUUID(),turn=`\nO pedido deste turno está na mensagem ${JSON.stringify(messageId)} do histórico.\nNome do colaborador autenticado: "Usuária de Avaliação"`;
      const schema=SophiaDecisionSchema.extend({sourceIds:variant.fixedFormat?z.array(z.string().max(80)).max(20):z.array(z.enum([`message:${messageId}`])).max(20)});
      const instructions=SOPHIA_PERSONA+(variant.tailVariable?'':turn)+'\nCapacidades disponíveis (agentes e ferramentas): '+catalog;
      const input=[{role:'user',content:'Identificadores das mensagens disponíveis para referência: '+JSON.stringify([{id:messageId,role:'user',turn:1}])+(variant.tailVariable?turn:'')},
        {role:'user',content:'Oi, tudo bem?'}];
      const started=performance.now();
      const result=await provider.respond({model:'strong',schema,schemaName:'sophia_response',instructions,input,signal:AbortSignal.timeout(60000)});
      const cost=((result.inputTokens-result.cachedInputTokens)*price.input+result.cachedInputTokens*price.cachedInput+result.outputTokens*price.output)/1e6;
      rows.push({variante:name,chamada:index,entrada:result.inputTokens,cache:result.cachedInputTokens,pct:Math.round(100*result.cachedInputTokens/result.inputTokens),saida:result.outputTokens,ms:Math.round(performance.now()-started),custo:Number(cost.toFixed(5))});
    }
  }
}finally{await database.end();}
console.table(rows);
const summary=Object.entries(variants).filter(([key])=>!only||only.includes(key)).map(([name,variant])=>{const list=rows.filter(row=>row.variante===name),warm=list.slice(1);
  return {variante:name,descricao:variant.label,custo_total:Number(list.reduce((s,r)=>s+r.custo,0).toFixed(4)),cache_apos_a_1a:Math.round(100*warm.reduce((s,r)=>s+r.cache,0)/Math.max(1,warm.reduce((s,r)=>s+r.entrada,0)))+'%',
    custo_medio_apos_a_1a:Number((warm.reduce((s,r)=>s+r.custo,0)/Math.max(1,warm.length)).toFixed(5)),ms_medio:Math.round(list.reduce((s,r)=>s+r.ms,0)/list.length)};});
console.table(summary);
console.log(JSON.stringify({total:Number(rows.reduce((s,r)=>s+r.custo,0).toFixed(4))}));
