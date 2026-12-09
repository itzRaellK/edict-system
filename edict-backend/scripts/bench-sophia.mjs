// Timing bench of Sophia requests, end to end through the real queue and worker (only the desktop leg is missing).
// Each scenario runs in a new conversation, once per provider; prints total time, time per stage, models and tokens,
// never the answers. The bench conversations are deleted at the end. Runs inside the worker container:
//   docker cp scripts/bench-sophia.mjs edict-backend-worker-1:/app/bench-sophia.mjs
//   docker cp <alvo.json> edict-backend-worker-1:/tmp/bench-target.json   (from scripts/bench-target.mjs)
//   docker exec edict-backend-worker-1 node /app/bench-sophia.mjs [openai,anthropic] [rodadas]
import {randomUUID} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {readConfig} from '/app/dist/config.js';
import {createDatabase} from '/app/dist/database.js';
import {Conversations} from '/app/dist/conversations.js';
import {RunQueue} from '/app/dist/jobs.js';

const providers=(process.argv[2]??'openai,anthropic').split(',');
const rounds=Number(process.argv[3]??1);
const {actor,client}=JSON.parse(readFileSync('/tmp/bench-target.json','utf8'));
// Read-only scenarios: each exercises one capability of the agents.
const scenarios=[
  {id:'conversa',message:'Olá, tudo bem?'},
  {id:'organizacao',message:'Qual é o meu setor e a minha unidade? E quem são as lideranças?'},
  {id:'contagem',message:'Quantos leads temos cadastrados no comercial externo e no online?'},
  {id:'lista',message:'Liste os leads cadastrados, com a situação de cada um.'},
  ...(client?[{id:'contexto',message:`Me conta tudo o que temos sobre o cliente ${client}.`}]:[]),
];

const config=readConfig(),database=createDatabase(config),conversations=new Conversations(database);
const runs=new RunQueue({redisUrl:config.settings.redisUrl,...config.settings.workers});
await runs.ready();
const created=[],rows=[];
try{
  for(let round=1;round<=rounds;round++)for(const provider of providers)for(const scenario of scenarios){
    const input={requestId:randomUUID(),conversationId:randomUUID(),message:scenario.message,provider};
    created.push(input.conversationId);
    const started=performance.now(),stages=[];
    let registered=0,submitted=0;
    let view;
    try{
      await conversations.register(actor,input);registered=performance.now()-started;
      view=await runs.submit(actor,input);submitted=performance.now()-started;
      while(view.status!=='completed'&&view.status!=='failed'){
        const stage=view.progress?.stage;
        if(stage&&stages.at(-1)?.stage!==stage)stages.push({stage,at:performance.now()-started});
        view=await runs.wait(actor,input.requestId,input.conversationId,view.progress?.sequence);
      }
    }catch(error){view={status:'failed',error:error.code??error.message};}
    const total=performance.now()-started;
    const timeline=stages.map((item,index)=>`${item.stage} ${(((stages[index+1]?.at??total)-item.at)/1000).toFixed(1)}s`).join(' → ');
    const usage=view.result?.usage??[];
    const models=[...new Set(usage.map(item=>item.model))].join('+')||view.result?.model||'-';
    const tokens=usage.reduce((sum,item)=>({in:sum.in+item.inputTokens,out:sum.out+item.outputTokens}),{in:0,out:0});
    const kind=view.result?.reply?.kind??view.error??view.status;
    rows.push({provider,scenario:scenario.id,total,kind,failed:view.status==='failed'});
    console.log(`${provider.padEnd(9)} ${scenario.id.padEnd(11)} ${(total/1000).toFixed(1).padStart(5)}s  ${String(kind).padEnd(12)} ${models} (${tokens.in}/${tokens.out} tokens, ${usage.length} chamadas)`);
    console.log(`${''.padEnd(22)}registro ${(registered/1000).toFixed(1)}s, fila ${((submitted-registered)/1000).toFixed(1)}s${timeline?' → '+timeline:''}`);
  }
  console.log('\nMédia por provedor:');
  for(const provider of providers){
    const mine=rows.filter(row=>row.provider===provider);
    console.log(`  ${provider.padEnd(9)} ${(mine.reduce((sum,row)=>sum+row.total,0)/mine.length/1000).toFixed(1)}s em ${mine.length} pedidos, ${mine.filter(row=>row.failed).length} falhas`);
  }
}finally{
  if(created.length)await conversations.inactivateMany(actor,created).catch(error=>console.log('limpeza falhou:',error.code??error.message));
  await runs.close();await database.end();
}
