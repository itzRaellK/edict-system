import {Instructions} from './instructions.js';
import {TemporaryDocuments} from './document-processing/temporary.js';
import {Trainings} from './trainings.js';
import {PreparedDocuments} from './document-processing/prepared.js';
import {DocumentArchive} from './document-processing/archive.js';
import {Backblaze} from './integrations/backblaze.js';
import { Queue,Worker,type Job } from 'bullmq';
import { readConfig } from './config.js';
import { createDatabase,keepDatabaseWarm } from './database.js';
import { Identity } from './auth.js';
import { Documents } from './documents.js';
import { VaultSecrets } from './integrations/vault.js';
import { createModelProvider } from './agents/model-router.js';
import { RunPodControl,podSchedules } from './integrations/runpod.js';
import { Audit } from './audit.js';
import {captureProcessFailures,reportFailure,useFailureDatabase,guard} from './failures.js';
import { sophiaFlow } from './agents/flows.js';
import {Workspace} from './workspace.js';
import {Conversations} from './conversations.js';
import {OrganizationDirectory} from './organization-directory.js';
import { AgentRuntime,RETRYABLE_RUN_FAILURES } from './agents/runtime.js';
import {KnowledgeContext,type KnowledgeContextTask} from './knowledge-files.js';
import { documentProcessingJob,knowledgeContextJob,messagingSendJob,pleadingJob,queueNames,redisConnection,twilioInboundJob,twilioSyncJob } from './jobs.js';
import { Twilio } from './integrations/twilio.js';
import { publicAddress } from './integrations/tunnel.js';
import type { DocumentProcessingTask,RunTask,RunResult,ReportRunProgress } from './contracts.js';
import { RunProgressSchema } from './contracts.js';
import { billingNotice, documentRunNotice, publicError } from './errors.js';
import { DOCUMENT_SHARING, LOCAL_DOCUMENTS, executionSettings } from './settings.js';
import {CatalogReader} from './document-processing/catalog.js';
import { TraceWriter } from './traces.js';
import {ClientDocuments} from './client-documents.js';
import {Pleadings,type PleadingTask} from './pleadings/service.js';
import {PleadingFiles} from './pleadings/files.js';
import {RecordManagement} from './record-management.js';
import {recordSearchTool} from './record-search.js';
import {recordStatisticsTool} from './record-statistics.js';
import {clientContextTool} from './context-read.js';
import {personContextTool} from './context-manager.js';
import {caseSearchTool} from './case-records.js';
import {pleadingStatusTool} from './pleading-records.js';
import {PleadingNotices} from './pleading-notices.js';
import {Notifications} from './notifications.js';
import {syncAgentCatalog} from './agents/catalog-sync.js';
import {syncPermissionCatalog} from './permissions.js';
import {flushUsage,installUsageRecorder,syncAiCatalog} from './ai-usage.js';
import {auditQueryTool} from './audit-inspector.js';

async function main() {
  const config=readConfig(),database=keepDatabaseWarm(createDatabase(config));
  useFailureDatabase(database);captureProcessFailures('worker');
  guard(syncAgentCatalog(database),'Worker · fichas dos agentes');
  guard(syncPermissionCatalog(database),'Worker · permission catalog');
  guard(syncAiCatalog(database),'Worker · funcionalidades e preços de IA');
  installUsageRecorder(database);
  const documents=new Documents(config.settings.documentsDirectory);
  const identity=new Identity(config,database);
  const vault=new VaultSecrets(database),pod=new RunPodControl(vault,podSchedules(database)),provider=createModelProvider(vault,pod);
  const storage=new Backblaze(vault);
  const analysisFiles=new TemporaryDocuments(config.settings.documentsDirectory,'analysis');
  const archive=new DocumentArchive(database,storage,provider,new TemporaryDocuments(config.settings.documentsDirectory),analysisFiles);
  const preparedFiles=new TemporaryDocuments(config.settings.documentsDirectory,'prepared');
  const preparedDocuments=new PreparedDocuments(database,preparedFiles);
  const conversations=new Conversations(database),traces=new TraceWriter(database);
  const flow=sophiaFlow(provider);
  // Etapa 6: the catalog is read only with the sharing key on (a short cache: an edit reaches the treatment within a minute).
  const documentCatalog=DOCUMENT_SHARING?new CatalogReader(database):undefined;
  const runtime=new AgentRuntime(flow,{
    documentCatalog,
    documentWindow:LOCAL_DOCUMENTS?signal=>provider.reservePod(()=>pod.requireDocumentWindow(signal),signal):undefined,
    profile:id=>identity.profile(id),documents:archive,preparedDocuments,clientDocuments:new ClientDocuments(database,storage,config.settings.documentsDirectory),trainings:new Trainings(database,provider),instructions:new Instructions(database,storage),conversations,workspace:new Workspace(database),organization:new OrganizationDirectory(database),
    traces,records:new RecordManagement(database),recordSearch:(actor,authorize)=>recordSearchTool(database,actor,authorize),recordStatistics:(actor,authorize)=>recordStatisticsTool(database,actor,authorize),clientContext:(actor,authorize)=>clientContextTool(database,actor,authorize),personContext:(actor,authorize)=>personContextTool(database,actor,authorize),auditQuery:(actor,authorize)=>auditQueryTool(database,actor,authorize),caseSearch:(actor,authorize)=>caseSearchTool(database,actor,authorize),pleadingStatus:(actor,authorize,conversationId)=>pleadingStatusTool(database,actor,authorize,conversationId),
  },config.settings.workers.runTimeoutMs,provider);
  const twilio=new Twilio(vault,database,publicAddress(vault));
  const connection=redisConnection(config.settings.redisUrl,true);
  const progressOf=(job:Pick<Job,'updateProgress'|'progress'>):ReportRunProgress=>{
    // A new attempt continues the numbering of its job, so the client does not take its progress for an old one (fase 3).
    const earlier=RunProgressSchema.safeParse(job.progress);
    let sequence=earlier.success?earlier.data.sequence:0,last='';
    return async update=>{
      const signature=JSON.stringify(update);
      if(signature===last)return;
      last=signature;
      await job.updateProgress({...update,sequence:++sequence}).catch(()=>{});
    };
  };
  const worker=new Worker<RunTask,RunResult,'sophia'>(queueNames.sophia,async job=>{
    // Time between the API queueing the request and this worker picking it up.
    console.info(JSON.stringify({event:'run.picked',requestId:job.data.input.requestId,queuedMs:Date.now()-job.timestamp}));
    const report=progressOf(job),actor={id:job.data.actorId,authId:job.data.authId};
    try{return await runtime.run(job.data,report);}
    catch(error){
      // The one new attempt (fase 3), inside the same job, so the client never sees it failed in between: the runtime
      // claimed it (run_retry) or the opening failed passing; the database refuses a second one or a request with a model call.
      const code=publicError(error).code;
      if(code!=='run_retry'&&!(RETRYABLE_RUN_FAILURES.has(code)&&await conversations.claimRetry(actor,job.data.input).catch(()=>false)))throw new Error(code);
      await report({stage:'retrying',extraSince:new Date(job.processedOn??job.timestamp).toISOString()});
      await new Promise(resolve=>setTimeout(resolve,config.settings.workers.retryDelayMs));
      console.info(JSON.stringify({event:'sophia.retried',requestId:job.data.input.requestId}));
      try{return await runtime.run(job.data,report);}catch(retryError){throw new Error(publicError(retryError).code);}
    }
  },{connection,concurrency:config.settings.workers.concurrency,maxStalledCount:0});
  const knowledgeContext=new KnowledgeContext(database,archive,provider);
  const processing=new Worker<DocumentProcessingTask|KnowledgeContextTask,void,string>(queueNames.processing,async job=>{
    // Reference files of a training or an instruction: read them and make the context card again (no person waiting).
    if(job.name===knowledgeContextJob){
      try{return await knowledgeContext.run(job.data as KnowledgeContextTask,AbortSignal.timeout(15*60*1000));}
      catch(error){throw new Error(publicError(error).code);}
    }
    if(job.name!==documentProcessingJob)throw new Error('unknown_processing_job');
    const task=await conversations.backgroundTask(job.data as DocumentProcessingTask);
    if(task)await runtime.run(task,progressOf(job));
  },{connection,concurrency:config.settings.workers.processingConcurrency,maxStalledCount:0});
  // Conversas por canal real: envio de cada mensagem e sincronização da Twilio (saldo, uso, estado e preço das mensagens).
  const messaging=new Worker<{messageId?:string},unknown>(queueNames.messaging,async job=>{
    if(job.name===messagingSendJob)return twilio.send(String(job.data.messageId));
    if(job.name===twilioSyncJob)return twilio.sync();
    if(job.name===twilioInboundJob)return twilio.pullInbound();
    throw new Error('unknown_messaging_job');
  },{connection,concurrency:4,maxStalledCount:0});
  // Pleadings have their own queue: a long writing never holds a place of the chat.
  const pleadingFiles=new PleadingFiles(config.settings.pleadingsDirectory,storage);
  const pleadings=new Pleadings({database,storage,files:pleadingFiles,archive,provider,clientDocuments:new ClientDocuments(database,storage,config.settings.documentsDirectory),audit:new Audit(database)});
  // When the agents finish or fail: the conversation that asked (if any) gets the notice, and the bell of who asked and of
  // the person responsible. Written by code; a notice never fails the run.
  const notices=new PleadingNotices(database),bell=new Notifications(database);
  const notify=(task:PleadingTask)=>{
    const actor={id:task.actorId,authId:task.authId,name:''};
    guard(notices.deliver(actor,task.generationId).then(()=>{}),'Peças · aviso na conversa',task.actorId);
    guard(bell.pleading(actor,task.generationId).then(()=>{}),'Peças · aviso no sino',task.actorId);
  };
  const pleadingWorker=new Worker<PleadingTask,void,typeof pleadingJob>(queueNames.pleadings,async job=>{
    try{await pleadings.run(job.data);}catch(error){throw new Error(publicError(error).code);}
    notify(job.data);
  },{connection,concurrency:executionSettings.pleadings.concurrency,maxStalledCount:0});
  const messagingQueue=new Queue(queueNames.messaging,{connection});
  const operations=new Queue(queueNames.operations,{connection});
  // The Sophia queue itself, to send a swept request back (fase 3).
  const sophiaQueue=new Queue<RunTask,RunResult,'sophia'>(queueNames.sophia,{connection});
  const maintenance=new Worker(queueNames.operations,async job=>{
    if(job.name==='pleadings.cleanup')return {removed:await pleadingFiles.purgeExpired(database),orphans:await pleadingFiles.cleanup(database)};
    // Start of the working hours: the GPU pod of our own model is up before the first document arrives.
    if(job.name==='gpu.opening'){
      const result=await pod.openingHours();
      if(result.started)await new Audit(database).pod('edict','runpod.pod_start',(await pod.main()).id,'Ligado pelo automático na abertura do horário.').catch(()=>{});
      return result;
    }
    if(job.name==='documents.knowledge-cleanup'){
      const {rows}=await database.query<{id:string;original_key:string;extracted_key:string|null}>('SELECT * FROM documents.claim_knowledge_cleanup(10)');
      let removed=0;
      for(const item of rows){
        try{
          const signal=AbortSignal.timeout(60000);
          await storage.removeKnowledgeObject(item.original_key,signal);
          if(item.extracted_key)await storage.removeKnowledgeObject(item.extracted_key,signal);
          await database.query('SELECT documents.finish_knowledge_cleanup($1)',[item.id]);
          removed++;
        }catch{
          // The unmarked version remains eligible for a retry.
          console.warn(JSON.stringify({event:'documents.knowledge_cleanup.failed',documentId:item.id}));
        }
      }
      if(removed!==rows.length)throw new Error('knowledge_cleanup_incomplete');
      return {removed};
    }
    // Requests past their deadline without a reply (fase 3): claimed for the one new attempt or failed in the database,
    // never twice by two sweeps; a claimed one goes back to the queue if its job failed, or fails if its job is gone.
    if(job.name==='sophia.sweep'){
      const swept=await conversations.sweepExpired(config.settings.workers.sweepBatch);
      let retried=0,failed=0;
      for(const row of swept.filter(item=>item.action==='retry')){
        const runJob=await sophiaQueue.getJob(`${row.actor_id}-${row.request_id}`);
        // Only a failed job goes back; one waiting or running was already sent by its handler.
        if(runJob&&await runJob.isFailed()){await sendAgain(runJob as Job<RunTask,RunResult,'sophia'>).then(()=>retried++,()=>{});continue;}
        if(!runJob){await conversations.fail({id:row.actor_id,authId:row.auth_id},{conversationId:row.conversation_id,requestId:row.request_id},null,'run_expired').catch(()=>{});failed++;}
      }
      return {expired:swept.length,retried,failed:failed+swept.filter(item=>item.action==='failed').length};
    }
    if(job.name!=='documents.cleanup')throw new Error('unknown_operation');
    const protectedKeys=await conversations.pendingDocumentKeys();
    return {removed:await documents.cleanup()+await new TemporaryDocuments(config.settings.documentsDirectory).cleanup(config.settings.documents.retentionMs,protectedKeys)
      +await preparedFiles.cleanup(config.settings.documents.retentionMs)+await analysisFiles.cleanup(config.settings.documents.retentionMs),traces:await traces.purgeExpired(),snapshots:await traces.purgeSnapshots(),
      failures:(await database.query<{removed:number}>('SELECT failures.purge_expired() AS removed')).rows[0]?.removed??0};
  },{connection,concurrency:config.settings.workers.maintenanceConcurrency});
  const connectionFailed=()=>console.error(JSON.stringify({event:'worker.connection.failed'}));
  worker.on('error',connectionFailed);operations.on('error',connectionFailed);maintenance.on('error',connectionFailed);
  processing.on('error',connectionFailed);messaging.on('error',connectionFailed);pleadingWorker.on('error',connectionFailed);messagingQueue.on('error',connectionFailed);
  messaging.on('failed',(job,error)=>{const code=publicError(error).code;void reportFailure({origin:'job',where:job?.name===twilioSyncJob?'Worker · sincronização da Twilio':job?.name===twilioInboundJob?'Worker · busca de mensagens recebidas (Twilio)':'Worker · envio de mensagem (Twilio)',
    code,detail:publicError(error).detail??null,correlationId:job?.id?`job-${job.id}`:null});});
  processing.on('failed',(job,error)=>{
    if(!job)return;
    const code=publicError(error).code;
    if(job.name===knowledgeContextJob){
      const task=job.data as KnowledgeContextTask;
      void reportFailure({origin:'job',where:'Worker · ficha de treinamento ou instrução',code:/^[a-z_]{3,60}$/.test(error?.message??'')?error.message:code,actorId:task.actorId,correlationId:task.trainingId??task.instructionId});
      return;
    }
    const {actorId,authId,conversationId,requestId}=job.data as DocumentProcessingTask;
    void conversations.fail({id:actorId,authId},{requestId,conversationId,message:''},documentRunNotice(code),code).catch(()=>{});
    void reportFailure({origin:'job',where:'Worker · tratamento documental',code,actorId,correlationId:requestId});
  });
  pleadingWorker.on('failed',(job,error)=>{
    if(!job)return;
    const code=/^[a-z_]{3,60}$/.test(error?.message??'')?error.message:'other',{actorId,authId,generationId}=job.data;
    void pleadings.fail({id:actorId,authId,name:''},generationId,code).catch(()=>{}).then(()=>notify(job.data));
    void reportFailure({origin:'job',where:'Worker · criação de peça',code,actorId,correlationId:generationId});
  });
  // Maintenance and schedules (cleanup, GPU opening): each failed attempt is recorded with the job's own reason.
  maintenance.on('failed',(job,error)=>{void reportFailure({origin:'job',where:`Worker · ${job?.name??'manutenção'}`,code:/^[a-z_]{3,60}$/.test(error?.message??'')?error.message:'other',
    detail:error?String(error.message).slice(0,200):null,correlationId:job?.id?`job-${job.id}`:null});});
  // A job whose process died (stalled) or one left behind by the sweep goes back to the queue once (fase 3), right away
  // (the stall was already detected after a while), telling the client it is being retried.
  const sendAgain=async(job:Job<RunTask,RunResult,'sophia'>)=>{
    const previous=RunProgressSchema.safeParse(job.progress);
    await job.updateProgress({stage:'retrying',extraSince:new Date(job.processedOn??job.timestamp).toISOString(),sequence:(previous.success?previous.data.sequence:0)+1}).catch(()=>{});
    await job.retry('failed');
    console.info(JSON.stringify({event:'sophia.retried',requestId:job.data.input.requestId}));
  };
  worker.on('failed',job=>{
    if(!job)return;
    // Only internal codes (like agent_step_limit) are logged; other messages may carry data and stay out.
    const reason=job.failedReason&&/^[a-z_]{3,60}$/.test(job.failedReason)?job.failedReason:/stalled/i.test(job.failedReason??'')?'run_stalled':'other';
    const actor={id:job.data.actorId,authId:job.data.authId};
    void (async()=>{
      // Passing failures were already retried inside the job; here only a process that died.
      const retry=reason==='run_stalled'&&await conversations.claimRetry(actor,job.data.input).catch(()=>false);
      if(retry){
        try{await sendAgain(job);return;}
        catch{
          // Someone else (the sweep, or another handler) already sent it back: the new attempt is on its way, no failure.
          if(['waiting','active','delayed','prioritized','waiting-children'].includes(await job.getState().catch(()=>'unknown')))return;
        }
      }
      console.warn(JSON.stringify({event:'sophia.failed',requestId:job.data.input.requestId,reason}));
      await conversations.fail(actor,job.data.input,billingNotice(reason),reason).catch(()=>{});
      await reportFailure({origin:'job',where:'Worker · pedido da Sophia',code:reason,actorId:job.data.actorId,correlationId:job.data.input.requestId});
    })();
  });
  await operations.upsertJobScheduler('documents.cleanup',{pattern:config.settings.documents.cleanupCron,tz:config.settings.documents.cleanupTimezone},{
    name:'documents.cleanup',data:{},
    opts:{attempts:3,backoff:{type:'exponential',delay:5000},removeOnComplete:24,removeOnFail:24},
  });
  await operations.upsertJobScheduler('sophia.sweep',{every:config.settings.workers.sweepEveryMs},{
    name:'sophia.sweep',data:{},opts:{attempts:1,removeOnComplete:12,removeOnFail:12},
  });
  await operations.upsertJobScheduler('pleadings.cleanup',{every:60*1000},{
    name:'pleadings.cleanup',data:{},opts:{attempts:3,backoff:{type:'exponential',delay:5000},removeOnComplete:12,removeOnFail:12},
  });
  await operations.upsertJobScheduler('documents.knowledge-cleanup',{every:5*60*1000},{
    name:'documents.knowledge-cleanup',data:{},opts:{attempts:3,backoff:{type:'exponential',delay:5000},removeOnComplete:12,removeOnFail:12},
  });
  {
    const pod=config.settings.integrations.local.pod;
    await operations.upsertJobScheduler('gpu.opening',{pattern:pod.openingCron,tz:pod.timeZone},{
      name:'gpu.opening',data:{},opts:{attempts:1,removeOnComplete:12,removeOnFail:12},
    });
  }
  {
    const sync=config.settings.integrations.twilio;
    await messagingQueue.upsertJobScheduler(twilioSyncJob,{pattern:sync.syncCron,tz:sync.syncTimezone},{
      name:twilioSyncJob,data:{},opts:{attempts:1,removeOnComplete:24,removeOnFail:24},
    });
    await messagingQueue.upsertJobScheduler(twilioInboundJob,{every:sync.inboundPullMs},{
      name:twilioInboundJob,data:{},opts:{attempts:1,removeOnComplete:10,removeOnFail:50},
    });
  }
  let closing=false;
  const close=async()=>{
    if(closing)return;closing=true;
    await Promise.all([worker.close(),processing.close(),maintenance.close(),messaging.close(),pleadingWorker.close()]);
    await operations.close();await messagingQueue.close();await sophiaQueue.close();await flushUsage();await database.end();
  };
  for(const signal of ['SIGTERM','SIGINT'] as const)process.once(signal,()=>{void close();});
  console.info(JSON.stringify({event:'worker.ready',concurrency:config.settings.workers.concurrency}));
}
main().catch(()=>{console.error(JSON.stringify({event:'worker.start.failed'}));process.exitCode=1;});
