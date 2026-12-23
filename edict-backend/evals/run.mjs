// Runs the Sophia eval cases through the real queue and worker, as the fictitious eval user (evals/README.md). Saves the
// raw answers to a file for evals/score.mjs, which reads the traces on the host. The conversations stay until --cleanup,
// because the traces go with them. Runs inside the worker container:
//   docker exec edict-backend-worker-1 node /app/evals/run.mjs /tmp/evals-context.json /tmp/evals-raw.json [openai] [casos]
//   docker exec edict-backend-worker-1 node /app/evals/run.mjs --cleanup /tmp/evals-context.json /tmp/evals-raw.json
import {randomUUID} from 'node:crypto';import {readFileSync,writeFileSync,existsSync} from 'node:fs';import {Redis} from 'ioredis';import {Readable} from 'node:stream';
import {readConfig} from '/app/dist/config.js';import {createDatabase} from '/app/dist/database.js';
import {Conversations} from '/app/dist/conversations.js';import {RunQueue} from '/app/dist/jobs.js';
import {VaultSecrets} from '/app/dist/integrations/vault.js';import {Backblaze} from '/app/dist/integrations/backblaze.js';
import {createModelProvider} from '/app/dist/agents/model-router.js';import {RunPodControl,podSchedules} from '/app/dist/integrations/runpod.js';
import {DocumentArchive} from '/app/dist/document-processing/archive.js';import {TemporaryDocuments} from '/app/dist/document-processing/temporary.js';
import {suiteCases} from './cases.mjs';
import {MODEL_PRICES} from '/app/dist/settings.js';
// --suite=organizacao picks the A/B cases; --label=A names the arm of an experiment. Both stay in the raw file.
const flags=Object.fromEntries(process.argv.filter(arg=>arg.startsWith('--')&&arg.includes('=')).map(arg=>arg.slice(2).split('=')));
const positional=process.argv.slice(2).filter(arg=>!(arg.startsWith('--')&&arg.includes('=')));
const cleanup=positional[0]==='--cleanup',[contextPath,rawPath,provider='openai',only]=positional.slice(cleanup?1:0);
const suite=flags.suite??'geral',label=flags.label??null;
// --budget=1.70 (USD): each case reserves its estimated cost before it starts and stops if the reservation would pass the cap;
// at the end of the case the reservation becomes the real cost. Estimate: the most expensive turn seen so far (in the experiment
// or in this run, at least US$ 0.10) times the turns of the case. Cost by tokens without the cache discount (on the safe side).
// The model calls run in the worker, so the reservation is per case, not per call: a case can only pass the cap by costing more
// than its estimate. A run that dies in the middle of a case leaves its reservation counted (on the safe side).
// --experiment=<id>: the budget is the experiment's, shared by every run that names it (one ledger in Redis, also for
// runs at the same time); without it, the budget is this run's.
const budget=flags.budget?Number(flags.budget):Infinity,experiment=flags.experiment??null;
// Every run has an id (--run-id, or a new one): it goes into the raw file, and the raw file is never overwritten.
const runId=flags['run-id']??randomUUID().slice(0,8);
// One run at a time, whoever starts it (two copies of a script, two terminals): a session lock in the database, held to the end.
const RUN_LOCK=7302417301;
const priceOf=model=>MODEL_PRICES.filter(item=>model.startsWith(item.model)).sort((a,b)=>b.model.length-a.model.length)[0];
const costOf=usage=>usage.reduce((sum,use)=>{const p=priceOf(use.model??'');return sum+(p?(use.inputTokens*p.input+use.outputTokens*p.output)/1e6:0);},0);
let spent=0;
const context=JSON.parse(readFileSync(contextPath,'utf8')),actor=context.actor;
const config=readConfig(),database=createDatabase(config),conversations=new Conversations(database);
const lock=await database.connect();
if(!(await lock.query('SELECT pg_try_advisory_lock($1) AS ok',[RUN_LOCK])).rows[0].ok){
  lock.release();await database.end();
  console.error('Outra execução dos evals está em andamento. Espere terminar; nada foi executado.');process.exit(2);
}
try{
  if(cleanup){
    const raw=JSON.parse(readFileSync(rawPath,'utf8'));
    const ids=raw.cases.map(item=>item.conversationId);
    if(ids.length)await conversations.inactivateMany(actor,ids);
    console.log(`${ids.length} conversas de avaliação excluídas`);
  }else{
    if(existsSync(rawPath)){console.error(`O arquivo ${rawPath} já existe: escolha outro nome (cada execução tem o seu). Nada foi executado.`);process.exitCode=2;throw new Error('raw_exists');}
    // The file is created at once: the name is this run's from the start, and a second run with it stops above.
    writeFileSync(rawPath,JSON.stringify({runId,experiment,provider,suite,label,startedAt:context.preparedAt,spentUpperBound:0,cases:[]}),{flag:'wx'});
    const ledger=experiment?new Redis(config.settings.redisUrl,{maxRetriesPerRequest:2}):null,ledgerKey=`evals:spent:${experiment}`,maxKey=`evals:max-turn:${experiment}`;
    let maxTurn=0;
    const spentSoFar=async()=>ledger?Number(await ledger.get(ledgerKey)??0):spent;
    console.log(`execução ${runId}${experiment?`, experimento ${experiment} (já gasto: US$ ${(await spentSoFar()).toFixed(4)})`:''}`);
    const vault=new VaultSecrets(database);
    const archive=new DocumentArchive(database,new Backblaze(vault),createModelProvider(vault,new RunPodControl(vault,podSchedules(database))),
      new TemporaryDocuments(config.settings.documentsDirectory),new TemporaryDocuments(config.settings.documentsDirectory,'analysis'));
    const runs=new RunQueue({redisUrl:config.settings.redisUrl,...config.settings.workers});await runs.ready();
    const selected=suiteCases(context,suite).filter(item=>!only||only.split(',').includes(item.id));
    const results=[];
    try{
      for(const item of selected){
        const perTurn=Math.max(0.10,maxTurn,ledger?Number(await ledger.get(maxKey)??0):0),reserved=perTurn*item.turns.length;
        const total=ledger?Number(await ledger.incrbyfloat(ledgerKey,reserved)):spent+reserved;
        if(total>budget){
          if(ledger)await ledger.incrbyfloat(ledgerKey,-reserved);
          console.log(`teto de US$ ${budget} alcançado${experiment?' no experimento':''}: ${results.length} de ${selected.length} casos, US$ ${(total-reserved).toFixed(4)} gastos, o próximo reservaria US$ ${reserved.toFixed(4)}`);break;
        }
        const conversationId=randomUUID(),turns=[];
        for(const raw of item.turns){
          const turn=typeof raw==='string'?{message:raw}:raw;
          const input={requestId:randomUUID(),conversationId,message:turn.message,provider};
          if(turn.attachments?.length){
            input.documentIds=[];
            for(const file of turn.attachments){const id=randomUUID();await archive.upload(actor,{filename:file.fileName,file:Readable.from([Buffer.from(file.text)])},id,{mode:'chat',conversationId});input.documentIds.push(id);}
          }
          const started=performance.now();let view;
          try{
            await conversations.register(actor,input);view=await runs.submit(actor,input);
            while(view.status!=='completed'&&view.status!=='failed')view=await runs.wait(actor,input.requestId,conversationId,view.progress?.sequence);
          }catch(error){view={status:'failed',error:error.code??error.message};}
          // A message with attachments runs in the background: its answer is read from the conversation.
          let result=view.result??{};
          if(view.status==='completed'&&!result.reply)result=(await conversations.storedResult(actor,conversationId,input.requestId)).result??result;
          const reply=result.reply??{};
          turns.push({requestId:input.requestId,message:turn.message,ms:Math.round(performance.now()-started),status:view.status,error:view.error??null,
            kind:reply.kind??null,text:reply.text??result.text??'',sources:reply.sources??[],recordChange:reply.recordChange??null,memorySuggestions:reply.memorySuggestions??[],
            usage:result.usage??[]});
          if(view.status!=='completed')break;
        }
        const cost=turns.reduce((sum,turn)=>sum+costOf(turn.usage),0);
        // The reservation becomes the real cost; the most expensive turn raises the next estimates.
        spent+=cost;
        if(ledger)await ledger.incrbyfloat(ledgerKey,cost-reserved);
        for(const turn of turns){const value=costOf(turn.usage);if(value>maxTurn){maxTurn=value;if(ledger)await ledger.set(maxKey,String(Math.max(value,Number(await ledger.get(maxKey)??0))));}}
        results.push({id:item.id,conversationId,turns});
        console.log(`${item.id.padEnd(22)} ${turns.map(turn=>`${turn.kind??turn.error} ${(turn.ms/1000).toFixed(1)}s`).join(' | ')}`);
        writeFileSync(rawPath,JSON.stringify({runId,experiment,provider,suite,label,startedAt:context.preparedAt,spentUpperBound:Number(spent.toFixed(4)),cases:results}));
      }
    }finally{await runs.close();await ledger?.quit();}
  }
}catch(error){if(error.message!=='raw_exists')throw error;
}finally{await lock.query('SELECT pg_advisory_unlock($1)',[RUN_LOCK]).catch(()=>{});lock.release();await database.end();}
