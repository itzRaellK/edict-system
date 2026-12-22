// Runs the Sophia eval cases through the real queue and worker, as the fictitious eval user (evals/README.md). Saves the
// raw answers to a file for evals/score.mjs, which reads the traces on the host. The conversations stay until --cleanup,
// because the traces go with them. Runs inside the worker container:
//   docker exec edict-backend-worker-1 node /app/evals/run.mjs /tmp/evals-context.json /tmp/evals-raw.json [openai] [casos]
//   docker exec edict-backend-worker-1 node /app/evals/run.mjs --cleanup /tmp/evals-context.json /tmp/evals-raw.json
import {randomUUID} from 'node:crypto';import {readFileSync,writeFileSync} from 'node:fs';import {Readable} from 'node:stream';
import {readConfig} from '/app/dist/config.js';import {createDatabase} from '/app/dist/database.js';
import {Conversations} from '/app/dist/conversations.js';import {RunQueue} from '/app/dist/jobs.js';
import {VaultSecrets} from '/app/dist/integrations/vault.js';import {Backblaze} from '/app/dist/integrations/backblaze.js';
import {createModelProvider} from '/app/dist/agents/model-router.js';import {RunPodControl,podSchedules} from '/app/dist/integrations/runpod.js';
import {DocumentArchive} from '/app/dist/document-processing/archive.js';import {TemporaryDocuments} from '/app/dist/document-processing/temporary.js';
import {cases} from './cases.mjs';
const cleanup=process.argv[2]==='--cleanup',[contextPath,rawPath,provider='openai',only]=process.argv.slice(cleanup?3:2);
const context=JSON.parse(readFileSync(contextPath,'utf8')),actor=context.actor;
const config=readConfig(),database=createDatabase(config),conversations=new Conversations(database);
try{
  if(cleanup){
    const raw=JSON.parse(readFileSync(rawPath,'utf8'));
    const ids=raw.cases.map(item=>item.conversationId);
    if(ids.length)await conversations.inactivateMany(actor,ids);
    console.log(`${ids.length} conversas de avaliação excluídas`);
  }else{
    const vault=new VaultSecrets(database);
    const archive=new DocumentArchive(database,new Backblaze(vault),createModelProvider(vault,new RunPodControl(vault,podSchedules(database))),
      new TemporaryDocuments(config.settings.documentsDirectory),new TemporaryDocuments(config.settings.documentsDirectory,'analysis'));
    const runs=new RunQueue({redisUrl:config.settings.redisUrl,...config.settings.workers});await runs.ready();
    const selected=cases(context).filter(item=>!only||only.split(',').includes(item.id));
    const results=[];
    try{
      for(const item of selected){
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
        results.push({id:item.id,conversationId,turns});
        console.log(`${item.id.padEnd(22)} ${turns.map(turn=>`${turn.kind??turn.error} ${(turn.ms/1000).toFixed(1)}s`).join(' | ')}`);
        writeFileSync(rawPath,JSON.stringify({provider,startedAt:context.preparedAt,cases:results}));
      }
    }finally{await runs.close();}
  }
}finally{await database.end();}
