import {TemporaryDocuments} from './document-processing/temporary.js';
import {Trainings} from './trainings.js';
import {DocumentArchive} from './document-processing/archive.js';
import {Backblaze} from './integrations/backblaze.js';
import { Queue,Worker } from 'bullmq';
import { readConfig } from './config.js';
import { createDatabase } from './database.js';
import { Identity } from './auth.js';
import { Documents } from './documents.js';
import { VaultSecrets } from './integrations/vault.js';
import { OpenAIProvider } from './agents/provider.js';
import { navFlow } from './agents/flows.js';
import {Workspace} from './workspace.js';
import {Conversations} from './conversations.js';
import {OrganizationDirectory} from './organization-directory.js';
import { AgentRuntime } from './agents/runtime.js';
import { queueNames,redisConnection } from './jobs.js';
import type { RunTask,RunResult } from './contracts.js';
import { publicError } from './errors.js';

async function main() {
  const config=readConfig(),database=createDatabase(config);
  const documents=new Documents(config.settings.documentsDirectory);
  const identity=new Identity(config,database);
  const vault=new VaultSecrets(database),provider=new OpenAIProvider(vault);
  const archive=new DocumentArchive(database,new Backblaze(vault),provider,new TemporaryDocuments(config.settings.documentsDirectory));
  const conversations=new Conversations(database);
  const flow=navFlow(provider);
  const runtime=new AgentRuntime(flow,{
    profile:id=>identity.profile(id),documents:archive,trainings:new Trainings(database,provider),conversations,workspace:new Workspace(database),organization:new OrganizationDirectory(database),
  },config.settings.workers.runTimeoutMs,provider);
  const connection=redisConnection(config.settings.redisUrl,true);
  const worker=new Worker<RunTask,RunResult,'nav'>(queueNames.nav,async job=>{
    try{return await runtime.run(job.data);}
    catch(error){throw new Error(publicError(error).code);}
  },{connection,concurrency:config.settings.workers.concurrency,maxStalledCount:0});
  const operations=new Queue(queueNames.operations,{connection});
  const maintenance=new Worker(queueNames.operations,async job=>{
    if(job.name!=='documents.cleanup')throw new Error('unknown_operation');
    return {removed:await documents.cleanup()+await new TemporaryDocuments(config.settings.documentsDirectory).cleanup(config.settings.documents.retentionMs)};
  },{connection,concurrency:config.settings.workers.maintenanceConcurrency});
  const connectionFailed=()=>console.error(JSON.stringify({event:'worker.connection.failed'}));
  worker.on('error',connectionFailed);operations.on('error',connectionFailed);maintenance.on('error',connectionFailed);
  worker.on('failed',job=>{
    console.warn(JSON.stringify({event:'nav.failed',requestId:job?.data.input.requestId}));
    if(job)void conversations.fail({id:job.data.actorId,authId:job.data.authId},job.data.input).catch(()=>{});
  });
  await operations.upsertJobScheduler('documents.cleanup',{pattern:config.settings.documents.cleanupCron,tz:config.settings.documents.cleanupTimezone},{
    name:'documents.cleanup',data:{},
    opts:{attempts:3,backoff:{type:'exponential',delay:5000},removeOnComplete:24,removeOnFail:24},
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
