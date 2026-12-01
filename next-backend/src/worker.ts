import { Queue,Worker } from 'bullmq';
import { readConfig } from './config.js';
import { createDatabase } from './database.js';
import { Identity } from './auth.js';
import { Audit } from './audit.js';
import { Documents } from './documents.js';
import { VaultSecrets } from './integrations/vault.js';
import { OpenAIProvider } from './agents/provider.js';
import { navFlow,documentAnalysisFlow } from './agents/flows.js';
import { AgentRuntime } from './agents/runtime.js';
import { queueNames,redisConnection } from './jobs.js';
import type { RunTask,RunResult } from './contracts.js';
import { publicError } from './errors.js';

async function main() {
  const config=readConfig(),database=createDatabase(config);
  const documents=new Documents(config.DOCUMENTS_DIRECTORY);
  const identity=new Identity(config,database),audit=new Audit(database);
  const provider=new OpenAIProvider(new VaultSecrets(database,config),config);
  const flow=navFlow(provider,documentAnalysisFlow(provider));
  const runtime=new AgentRuntime(flow,{
    profile:id=>identity.profile(id),readDocument:(actor,id)=>documents.read(actor,id),
    event:(...args)=>audit.event(...args),
  },config.RUN_TIMEOUT_MS);
  const connection=redisConnection(config.REDIS_URL,true);
  const worker=new Worker<RunTask,RunResult,'nav'>(queueNames.nav,async job=>{
    try{return await runtime.run(job.data);}
    catch(error){throw new Error(publicError(error).code);}
  },{connection,concurrency:config.WORKER_CONCURRENCY,maxStalledCount:0});
  const operations=new Queue(queueNames.operations,{connection});
  const maintenance=new Worker(queueNames.operations,async job=>{
    if(job.name!=='documents.cleanup')throw new Error('unknown_operation');
    return {removed:await documents.cleanup()};
  },{connection,concurrency:1});
  const connectionFailed=()=>console.error(JSON.stringify({event:'worker.connection.failed'}));
  worker.on('error',connectionFailed);operations.on('error',connectionFailed);maintenance.on('error',connectionFailed);
  worker.on('failed',job=>console.warn(JSON.stringify({event:'nav.failed',requestId:job?.data.input.requestId})));
  await operations.upsertJobScheduler('documents.cleanup',{pattern:'0 0 * * * *',tz:'UTC'},{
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
  console.info(JSON.stringify({event:'worker.ready',concurrency:config.WORKER_CONCURRENCY}));
}
main().catch(()=>{console.error(JSON.stringify({event:'worker.start.failed'}));process.exitCode=1;});
