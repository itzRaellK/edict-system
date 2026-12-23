// Etapa 9 (docs/plans/avaliacao-etapa-9.md): the documental base through the real treatment code with the real models. Runs
// inside the worker container (the Vault key, the router and the ai.usage record are the Edict's). The image calls go to the
// OpenAI: the choice "local model" is turned into its tier, so the RunPod pod stays out of the evaluation (decision of the user).
// The keys of configuration B are parameters of this process only: settings.ts and production do not change.
//   docker cp edict-backend/evals edict-backend-worker-1:/app/evals
//   docker exec -w /app edict-backend-worker-1 node /app/evals/documents/real.mjs --config=A --experiment=etapa9 --budget=5 --out=/tmp/etapa9-A.json [lote,lote]
//   --config=B liga triagem, ficha, catálogo, transcrição e evidência; --estimate=0.15 (US$ por lote, para a reserva e a parada).
import {existsSync,writeFileSync} from 'node:fs';
import {Redis} from 'ioredis';
import {readConfig} from '/app/dist/config.js';
import {createDatabase} from '/app/dist/database.js';
import {VaultSecrets} from '/app/dist/integrations/vault.js';
import {createModelProvider} from '/app/dist/agents/model-router.js';
import {RunPodControl,podSchedules} from '/app/dist/integrations/runpod.js';
import {MODEL_PRICES} from '/app/dist/settings.js';
import {runBase} from './run.mjs';
import {catalog} from './catalog.mjs';

const flags=Object.fromEntries(process.argv.slice(2).filter(arg=>arg.startsWith('--')).map(arg=>{const [key,value]=arg.slice(2).split('=');return [key,value??true];}));
const only=process.argv.slice(2).find(arg=>!arg.startsWith('--'))?.split(',')??null;
const config=flags.config,out=flags.out,budget=Number(flags.budget),experiment=flags.experiment,estimate=Number(flags.estimate??0.15);
if(!['A','B'].includes(config)||!out||!(budget>0)||!experiment){console.error('Use --config=A|B --out=<arquivo> --budget=<US$> --experiment=<id>. Nada foi executado.');process.exit(2);}
if(existsSync(out)){console.error(`O arquivo ${out} já existe: cada execução tem o seu. Nada foi executado.`);process.exit(2);}
const keys=config==='B'?{nativeText:true,dossier:true,catalog,transcription:true}:{nativeText:false,dossier:false,catalog:undefined,transcription:false};

// Cost by the prices of the code, without the cache discount (the safe side for the budget); the real cost is in ai.usage.
const priceOf=model=>MODEL_PRICES.filter(item=>model?.startsWith(item.model)).sort((a,b)=>b.model.length-a.model.length)[0];
const costOf=usage=>usage.reduce((sum,use)=>{const price=priceOf(use.model);return sum+(price?(use.inputTokens*price.input+use.outputTokens*price.output)/1e6:0);},0);
const openai=choice=>choice&&typeof choice==='object'&&choice.provider==='local'?choice.tier:choice;

const settings=readConfig(),database=createDatabase(settings);
// The same lock of the Sophia evals: one evaluation at a time, whoever starts it.
const RUN_LOCK=7302417301,lock=await database.connect();
if(!(await lock.query('SELECT pg_try_advisory_lock($1) AS ok',[RUN_LOCK])).rows[0].ok){lock.release();await database.end();console.error('Outra avaliação está em andamento. Nada foi executado.');process.exit(2);}
const ledger=new Redis(settings.settings.redisUrl,{maxRetriesPerRequest:2}),ledgerKey=`evals:spent:${experiment}`;
writeFileSync(out,JSON.stringify({config,experiment,startedAt:new Date().toISOString(),lots:[]}),{flag:'wx'});
try{
  const vault=new VaultSecrets(database),router=createModelProvider(vault,new RunPodControl(vault,podSchedules(database)));
  const provider={respond:call=>router.respond({...call,model:openai(call.model)}),embed:(...input)=>router.embed(...input),inspectionsAtOnce:limit=>limit};
  const lots=[];let reserved=0,stopped=null;
  const real={provider,
    // Reserve the estimate of the lot in the experiment's ledger; over the cap, nothing more runs.
    async beforeLot(lot){
      const total=Number(await ledger.incrbyfloat(ledgerKey,estimate));
      if(total>budget){await ledger.incrbyfloat(ledgerKey,-estimate);stopped=`teto de US$ ${budget}: ${lots.length} lotes feitos, o próximo reservaria US$ ${estimate}`;return false;}
      reserved=estimate;return true;
    },
    // The reservation becomes the real cost; a first lot above 1.5 times the estimate stops the run for the proposal to be revised.
    async afterLot(lot,usage,ms){
      const cost=costOf(usage);await ledger.incrbyfloat(ledgerKey,cost-reserved);reserved=0;
      lots.push({id:lot.id,cost:Number(cost.toFixed(4)),ms,calls:usage.length,inputTokens:usage.reduce((s,u)=>s+u.inputTokens,0),outputTokens:usage.reduce((s,u)=>s+u.outputTokens,0)});
      console.log(`${lot.id.padEnd(24)} US$ ${cost.toFixed(4)}  ${(ms/1000).toFixed(1)} s  ${usage.length} chamadas`);
      if(lots.length===1&&cost>estimate*1.5){stopped=`o primeiro lote custou US$ ${cost.toFixed(4)}, mais de 1,5 vez a estimativa (US$ ${estimate}): revisar antes de continuar`;return false;}
      return true;
    }};
  const {scores,summary,attribution,byStage,routing}=await runBase({provider:'real',raster:'poppler',only,real,...keys});
  const report={config,experiment,startedAt:JSON.parse(JSON.stringify(new Date())),stopped,lots,summary,byStage,routing,
    scores:scores.map(({id,findings,documents,transcription,divergences,worst})=>({id,findings,documents,transcription,divergences,worst})),attribution,
    spent:Number(lots.reduce((s,l)=>s+l.cost,0).toFixed(4)),experimentSpent:Number(Number(await ledger.get(ledgerKey)??0).toFixed(4))};
  writeFileSync(out,JSON.stringify(report,null,1));
  console.log(stopped?`Parado: ${stopped}`:'Concluído.',`Gasto nesta execução: US$ ${report.spent}; no experimento: US$ ${report.experimentSpent}.`);
}finally{
  await ledger.quit();await lock.query('SELECT pg_advisory_unlock($1)',[RUN_LOCK]).catch(()=>{});lock.release();await database.end();
}
