import { createHash } from 'node:crypto';
import { Queue,QueueEvents, type ConnectionOptions } from 'bullmq';
import { executionSettings } from './settings.js';
import type { Actor,RunInput,RunResult,RunTask,RunView } from './contracts.js';
import { ServiceError } from './errors.js';

export function redisConnection(urlText:string,worker=false):ConnectionOptions {
  const url=new URL(urlText);
  return {host:url.hostname,port:Number(url.port||6379),
    username:url.username?decodeURIComponent(url.username):undefined,
    password:url.password?decodeURIComponent(url.password):undefined,
    db:Number(url.pathname.slice(1)||0),
    ...(url.protocol==='rediss:'?{tls:{rejectUnauthorized:true}}:{}),
    maxRetriesPerRequest:worker?null:1,enableOfflineQueue:worker,
    connectTimeout:5000,
  };
}
export interface Runs {
  submit(actor:Actor,input:RunInput):Promise<RunView>;
  get(actor:Actor,id:string,conversationId?:string):Promise<RunView>;
  wait?(actor:Actor,id:string,conversationId:string):Promise<RunView>;
}
export const queueNames={nav:'next-nav',operations:'next-operations'};
export class RunQueue implements Runs {
  readonly queue:Queue<RunTask,RunResult,'nav'>;
  private readonly events:QueueEvents;
  constructor(private readonly config:{redisUrl:string;maxPendingRuns:number;concurrency:number},name=queueNames.nav) {
    this.queue=new Queue<RunTask,RunResult,'nav'>(name,{
      connection:redisConnection(config.redisUrl),
      defaultJobOptions:{
        attempts:1,
        removeOnComplete:{age:executionSettings.workers.retentionSeconds,count:executionSettings.workers.retainedJobs},
        removeOnFail:{age:executionSettings.workers.retentionSeconds,count:executionSettings.workers.retainedJobs},
      },
    });
    this.events=new QueueEvents(name,{connection:redisConnection(config.redisUrl,true)});
    this.events.setMaxListeners(executionSettings.workers.maxPendingRuns+64);
    this.events.on('error',()=>console.error(JSON.stringify({event:'queue.connection.failed'})));
    this.queue.on('error',()=>console.error(JSON.stringify({event:'queue.connection.failed'})));
  }
  async ready() {
    await Promise.all([this.queue.waitUntilReady(),this.events.waitUntilReady()]);
    await this.queue.setGlobalConcurrency(this.config.concurrency);
  }
  private id(actor:Actor,id:string) {return actor.id+'-'+id;}
  async submit(actor:Actor,input:RunInput):Promise<RunView> {
    const id=this.id(actor,input.requestId);
    const fingerprint=createHash('sha256').update(JSON.stringify(input)).digest('hex');
    const previous=await this.queue.getJob(id);
    if(previous) {
      if(previous.data.fingerprint!==fingerprint)throw new ServiceError('request_conflict',409);
      return this.get(actor,input.requestId,input.conversationId);
    }
    const counts=await this.queue.getJobCounts('wait','active','delayed');
    if(Object.values(counts).reduce((a,b)=>a+b,0)>=this.config.maxPendingRuns)
      throw new ServiceError('queue_busy',429);
    await this.queue.add('nav',{actorId:actor.id,authId:actor.authId,input,fingerprint},{jobId:id});
    // Another submission may have won a race with this ID. Reject different content.
    const stored=await this.queue.getJob(id);
    if(stored?.data.fingerprint!==fingerprint)throw new ServiceError('request_conflict',409);
    return this.get(actor,input.requestId,input.conversationId);
  }
  async get(actor:Actor,id:string,conversationId?:string):Promise<RunView> {
    const job=await this.queue.getJob(this.id(actor,id));
    if(!job||job.data.actorId!==actor.id||(conversationId&&job.data.input.conversationId!==conversationId))throw new ServiceError('run_not_found',404);
    const state=await job.getState();
    if(state==='completed')return {requestId:id,status:'completed',result:job.returnvalue};
    if(state==='failed')return {requestId:id,status:'failed',error:'run_failed'};
    return {requestId:id,status:state==='active'?'active':'waiting'};
  }
  async wait(actor:Actor,id:string,conversationId:string):Promise<RunView>{
    const current=await this.get(actor,id,conversationId);
    if(current.status==='completed'||current.status==='failed')return current;
    const job=await this.queue.getJob(this.id(actor,id));
    if(!job||job.data.actorId!==actor.id||job.data.input.conversationId!==conversationId)throw new ServiceError('run_not_found',404);
    try{await job.waitUntilFinished(this.events,executionSettings.server.runWaitMs);}
    catch{ /* A bounded wait returns the current state; terminal failures remain explicit. */ }
    return this.get(actor,id,conversationId);
  }
  async close(){await Promise.all([this.queue.close(),this.events.close()]);}
}
