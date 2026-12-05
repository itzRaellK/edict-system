import {TemporaryDocuments} from './document-processing/temporary.js';
import {Trainings} from './trainings.js';
import {PreparedDocuments} from './document-processing/prepared.js';
import {DocumentArchive} from './document-processing/archive.js';
import {Backblaze} from './integrations/backblaze.js';
import { Queue,Worker } from 'bullmq';
import { readConfig } from './config.js';
import { createDatabase } from './database.js';
import { Identity } from './auth.js';
import { Documents } from './documents.js';
import { VaultSecrets } from './integrations/vault.js';
import { OpenAIProvider } from './agents/provider.js';
import { sophiaFlow } from './agents/flows.js';
import {Workspace} from './workspace.js';
import {Conversations} from './conversations.js';
import {OrganizationDirectory} from './organization-directory.js';
import { AgentRuntime } from './agents/runtime.js';
import { queueNames,redisConnection } from './jobs.js';
import type { RunTask,RunResult,ReportRunProgress } from './contracts.js';
import { publicError,ServiceError } from './errors.js';
import {z} from 'zod';
import {WorkflowContexts,executeWorkflowStep} from './workflow-context.js';
import {documentQualityAgent} from './agents/document-quality.js';
import {ClientDocuments} from './client-documents.js';

const QualityStepSchema=z.object({
  actorId:z.uuid(),authId:z.uuid(),executionId:z.uuid(),stepId:z.uuid(),documentId:z.uuid(),
}).strict();

async function main() {
  const config=readConfig(),database=createDatabase(config);
  const documents=new Documents(config.settings.documentsDirectory);
  const identity=new Identity(config,database);
  const vault=new VaultSecrets(database),provider=new OpenAIProvider(vault);
  const storage=new Backblaze(vault);
  const archive=new DocumentArchive(database,storage,provider,new TemporaryDocuments(config.settings.documentsDirectory));
  const preparedFiles=new TemporaryDocuments(config.settings.documentsDirectory,'prepared');
  const preparedDocuments=new PreparedDocuments(database,preparedFiles);
  const conversations=new Conversations(database);
  const contexts=new WorkflowContexts(database);
  const flow=sophiaFlow(provider);
  const runtime=new AgentRuntime(flow,{
    profile:id=>identity.profile(id),documents:archive,preparedDocuments,clientDocuments:new ClientDocuments(database,storage,config.settings.documentsDirectory),trainings:new Trainings(database,provider),conversations,workspace:new Workspace(database),organization:new OrganizationDirectory(database),
  },config.settings.workers.runTimeoutMs,provider);
  const connection=redisConnection(config.settings.redisUrl,true);
  const worker=new Worker<RunTask,RunResult,'sophia'>(queueNames.sophia,async job=>{
    let sequence=0,last='';
    const progress:ReportRunProgress=async update=>{
      const signature=JSON.stringify(update);
      if(signature===last)return;
      last=signature;
      await job.updateProgress({...update,sequence:++sequence}).catch(()=>{});
    };
    try{return await runtime.run(job.data,progress);}
    catch(error){throw new Error(publicError(error).code);}
  },{connection,concurrency:config.settings.workers.concurrency,maxStalledCount:0});
  const operations=new Queue(queueNames.operations,{connection});
  const maintenance=new Worker(queueNames.operations,async job=>{
    if(job.name==='workflows.document-quality'){
      const input=QualityStepSchema.safeParse(job.data);
      if(!input.success)throw new ServiceError('invalid_agent_task',400);
      const {actorId,authId,executionId,stepId,documentId}=input.data;
      const resolveActor=async()=>{
        const actor=await identity.profile(authId);
        if(actor.id!==actorId)throw new ServiceError('access_denied',403);
        return actor;
      };
      const actor=await resolveActor(),signal=AbortSignal.timeout(config.settings.documents.processingTimeoutMs);
      const authorize=async()=>{signal.throwIfAborted();await resolveActor();};
      const document=await archive.get(actor,documentId);
      if(document.retention!=='archive')throw new ServiceError('document_not_found',404);
      await contexts.open(actor,executionId);
      const scope={actor,signal,authorize,requestId:stepId};
      const reference={id:'document:'+documentId,label:document.name};
      const agent=documentQualityAgent(provider,scope,[reference],id=>archive.qualityInput(actor,undefined,id,signal));
      if(!agent)throw new ServiceError('invalid_agent_task',400);
      const outcome=await executeWorkflowStep(contexts,scope,
        {executionId,stepId,objective:JSON.stringify({documentId})},()=>agent);
      return {executionId,stepId,status:outcome.result?.status??'completed'};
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
    if(job.name!=='documents.cleanup')throw new Error('unknown_operation');
    return {removed:await documents.cleanup()+await new TemporaryDocuments(config.settings.documentsDirectory).cleanup(config.settings.documents.retentionMs)
      +await preparedFiles.cleanup(config.settings.documents.retentionMs)};
  },{connection,concurrency:config.settings.workers.maintenanceConcurrency});
  const connectionFailed=()=>console.error(JSON.stringify({event:'worker.connection.failed'}));
  worker.on('error',connectionFailed);operations.on('error',connectionFailed);maintenance.on('error',connectionFailed);
  worker.on('failed',job=>{
    console.warn(JSON.stringify({event:'sophia.failed',requestId:job?.data.input.requestId}));
    if(job)void conversations.fail({id:job.data.actorId,authId:job.data.authId},job.data.input).catch(()=>{});
  });
  await operations.upsertJobScheduler('documents.cleanup',{pattern:config.settings.documents.cleanupCron,tz:config.settings.documents.cleanupTimezone},{
    name:'documents.cleanup',data:{},
    opts:{attempts:3,backoff:{type:'exponential',delay:5000},removeOnComplete:24,removeOnFail:24},
  });
  await operations.upsertJobScheduler('documents.knowledge-cleanup',{every:5*60*1000},{
    name:'documents.knowledge-cleanup',data:{},opts:{attempts:3,backoff:{type:'exponential',delay:5000},removeOnComplete:12,removeOnFail:12},
  });
  let closing=false;
  const close=async()=>{
    if(closing)return;closing=true;
    await Promise.all([worker.close(),maintenance.close()]);
    await operations.close();await database.end();
  };
  for(const signal of ['SIGTERM','SIGINT'] as const)process.once(signal,()=>{void close();});
  console.info(JSON.stringify({event:'worker.ready',concurrency:config.settings.workers.concurrency}));
}
main().catch(()=>{console.error(JSON.stringify({event:'worker.start.failed'}));process.exitCode=1;});
