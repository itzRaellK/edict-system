import {Instructions} from './instructions.js';
import {KnowledgeFiles} from './knowledge-files.js';
import {TemporaryDocuments} from './document-processing/temporary.js';
import {VaultSecrets} from './integrations/vault.js';
import {Backblaze} from './integrations/backblaze.js';
import {createModelProvider} from './agents/model-router.js';
import {flushUsage,installUsageRecorder} from './ai-usage.js';
import {PreparedDocuments} from './document-processing/prepared.js';
import {DocumentArchive} from './document-processing/archive.js';
import { readConfig } from './config.js';
import { createDatabase,keepDatabaseWarm } from './database.js';
import { Identity } from './auth.js';
import { Audit } from './audit.js';
import { Documents } from './documents.js';
import { Queue } from 'bullmq';
import { RunQueue,knowledgeContextJob,messagingSendJob,pleadingJob,queueNames,redisConnection } from './jobs.js';
import { createApp } from './app.js';
import {Workspace} from './workspace.js';
import {Conversations} from './conversations.js';
import {Trainings} from './trainings.js';
import {ClientDocuments} from './client-documents.js';
import {Voice} from './voice.js';
import {RunPodControl,podSchedules} from './integrations/runpod.js';
import {captureProcessFailures,guard,recordFailure,useFailureDatabase} from './failures.js';
import {RecordManagement} from './record-management.js';
import {recordAdapters} from './record-adapters.js';
import {Messaging} from './messaging.js';
import {Pleadings} from './pleadings/service.js';
import {PleadingFiles} from './pleadings/files.js';
import {PleadingEditing} from './pleadings/editing.js';
import {DocumentEditor} from './editor.js';
import {Presence,stateRedis} from './presence.js';
import {executionSettings} from './settings.js';
import {openTunnel,publicAddress} from './integrations/tunnel.js';

async function main(){
  const config=readConfig(),database=keepDatabaseWarm(createDatabase(config));
  useFailureDatabase(database);captureProcessFailures('api');installUsageRecorder(database);
  const identity=new Identity(config,database),audit=new Audit(database);
  const documents=new Documents(config.settings.documentsDirectory),vault=new VaultSecrets(database);
  const pods=new RunPodControl(vault,podSchedules(database)),provider=createModelProvider(vault,pods);
  const storage=new Backblaze(vault);
  const archive=new DocumentArchive(database,storage,provider,new TemporaryDocuments(config.settings.documentsDirectory),new TemporaryDocuments(config.settings.documentsDirectory,'analysis'));
  const preparedDocuments=new PreparedDocuments(database,new TemporaryDocuments(config.settings.documentsDirectory,'prepared'));
  const publicUrl=publicAddress(vault);
  const runs=new RunQueue({redisUrl:config.settings.redisUrl,...config.settings.workers});
  const outbound=new Queue(queueNames.messaging,{connection:redisConnection(config.settings.redisUrl)});
  outbound.on('error',()=>console.error(JSON.stringify({event:'queue.connection.failed'})));
  const dispatch=async(messageId:string)=>{await outbound.add(messagingSendJob,{messageId},{jobId:messageId,attempts:1,removeOnComplete:{age:86400,count:1000},removeOnFail:{age:7*86400,count:1000}});};
  const pleadingQueue=new Queue(queueNames.pleadings,{connection:redisConnection(config.settings.redisUrl)});
  const knowledgeQueue=new Queue(queueNames.processing,{connection:redisConnection(config.settings.redisUrl)});
  knowledgeQueue.on('error',()=>console.error(JSON.stringify({event:'queue.connection.failed'})));
  // One card at a time per record: a change while one is queued joins it; the job makes it again if the set changed.
  const knowledgeFiles=new KnowledgeFiles(database,storage,async task=>{
    await knowledgeQueue.add(knowledgeContextJob,task,{jobId:'knowledge-'+(task.trainingId??task.instructionId),attempts:2,backoff:{type:'exponential',delay:10000},removeOnComplete:true,removeOnFail:{age:7*86400,count:1000}});
  });
  pleadingQueue.on('error',()=>console.error(JSON.stringify({event:'queue.connection.failed'})));
  const clientDocuments=new ClientDocuments(database,storage,config.settings.documentsDirectory);
  const pleadingFiles=new PleadingFiles(config.settings.pleadingsDirectory,storage);
  const pleadings=new Pleadings({database,storage,files:pleadingFiles,archive,provider,clientDocuments,audit,
    dispatch:async task=>{await pleadingQueue.add(pleadingJob,task,{jobId:task.generationId,attempts:1,removeOnComplete:{age:86400,count:1000},removeOnFail:{age:7*86400,count:1000}});}});
  const redis=stateRedis(config.settings.redisUrl),presence=new Presence(redis),editor=new DocumentEditor(()=>vault.editor());
  const editing=new PleadingEditing({pleadings,editor,presence,redis});pleadings.editing=editing;
  // Files of the documents of a deleted client leave storage after the deletion commits (screen and Sophia alike).
  const removeObjects=async(keys:string[])=>{
    await pleadings.removeFiles(keys.filter(key=>key.startsWith('pleadings/')));
    await clientDocuments.removeObjects(keys.filter(key=>!key.startsWith('pleadings/')));
  };
  try {
    await runs.ready();
    const app=await createApp({
      workspace:new Workspace(database),authenticate:header=>identity.authenticate(header),runs,documents,archive,preparedDocuments,conversations:new Conversations(database),
      trainings:new Trainings(database,provider),instructions:new Instructions(database,storage),knowledgeFiles,clientDocuments,voice:new Voice(vault),
      records:new RecordManagement(database,recordAdapters({removeObjects,pleadings,archive}),removeObjects),
      messaging:new Messaging(database,provider,audit,dispatch),
      pleadings,presence,editing,
      twilioWebhook:async(path,signature,pairs)=>{
        const base=await publicUrl();
        if(!base)return 'not_configured';
        return (await database.query<{result:string}>('SELECT twilio.receive_webhook($1,$2,$3::jsonb) AS result',[base+path,signature,JSON.stringify(pairs)])).rows[0]!.result;
      },
      ready:async()=>{await database.query('SELECT 1');await runs.queue.getJobCounts('wait');},
      documentUploaded:(actor,id)=>audit.event(actor,'document.uploaded',id),
      pods,podChanged:(actor,event,id)=>audit.pod(actor.id,event,id,event==='runpod.pod_start'?'Ligado à mão em Integrações → RunPod.':'Desligado à mão em Integrações → RunPod.'),
      requestFailed:failure=>recordFailure(database,{origin:'request',where:`${failure.method} ${failure.route} → ${failure.status}`,code:failure.code,
        detail:[failure.detail,failure.cause?'Origem: '+failure.cause:null].filter(Boolean).join('\n')||null,actorId:failure.actorId,correlationId:failure.requestId}),
      desktopFailure:(actorId,failure)=>recordFailure(database,{origin:'client',client:failure.client??'desktop',
        where:`${({screen:'tela',main:'processo principal',bridge:'ponte'} as const)[failure.where]} · ${failure.place}`,code:failure.code,actorId,
        correlationId:failure.correlationId??null,exceptionMessage:failure.message??null,exceptionStacktrace:failure.stack??null,appVersion:failure.appVersion??null}),
    },config.settings.server.webOrigins);
    app.addHook('onClose',async()=>{await runs.close();await outbound.close();await pleadingQueue.close();await knowledgeQueue.close();redis.disconnect();await flushUsage();await database.end();});
    for(const signal of ['SIGTERM','SIGINT'] as const)process.once(signal,()=>{void app.close();});
    // Túnel público só do webhook da Twilio, com as secrets do conjunto ngrok; sem elas, a API segue sem túnel.
    // O fechamento é registrado antes do listen (o Fastify não aceita hooks depois) e o túnel abre com a API ouvindo.
    let closeTunnel=async()=>{};
    app.addHook('onClose',async()=>{await closeTunnel();});
    await app.listen({host:config.settings.server.host,port:config.settings.server.port});
    guard(editor.publishKey(executionSettings.editor.keyFile),'Editor Word · chave');
    closeTunnel=openTunnel(vault,config.settings.server.port);
  } catch {await runs.close();await outbound.close();await pleadingQueue.close();redis.disconnect();await database.end();throw new Error('backend_start_failed');}
}
main().catch(()=>{console.error(JSON.stringify({event:'backend.start.failed'}));process.exitCode=1;});
