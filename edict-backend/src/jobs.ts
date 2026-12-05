import { createHash } from 'node:crypto';
import { Queue,QueueEvents, type ConnectionOptions, type QueueEventsListener } from 'bullmq';
import { executionSettings } from './settings.js';
import {RunProgressSchema,type Actor,type RunInput,type RunResult,type RunTask,type RunView} from './contracts.js';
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
  wait?(actor:Actor,id:string,conversationId:string,after?:number):Promise<RunView>;
}
type RunWaitEvent='progress'|'completed'|'failed';
type RunWaitEvents=QueueEventsListener&Record<`${RunWaitEvent}:${string}`,()=>void>;

export const queueNames={sophia:'edict-sophia',operations:'edict-operations'};
export class RunQueue implements Runs {
  readonly queue:Queue<RunTask,RunResult,'sophia'>;
  private readonly events:QueueEvents;
  constructor(private readonly config:{redisUrl:string;maxPendingRuns:number;concurrency:number},name=queueNames.sophia) {
    this.queue=new Queue<RunTask,RunResult,'sophia'>(name,{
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
    await this.queue.add('sophia',{actorId:actor.id,authId:actor.authId,input,fingerprint},{jobId:id});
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
    const progress=RunProgressSchema.safeParse(job.progress);
    return {requestId:id,status:state==='active'?'active':'waiting',...(state==='active'&&progress.success?{progress:progress.data}:{})};
  }

  async wait(actor:Actor,id:string,conversationId:string,after?:number):Promise<RunView>{
    const current=await this.get(actor,id,conversationId);
    const sequence=after??current.progress?.sequence??0;
    const changed=(run:RunView)=>run.status==='completed'||run.status==='failed'||(run.progress?.sequence??0)>sequence;
    if(changed(current))return current;

    const jobId=this.id(actor,id);
    const events:RunWaitEvent[]=['progress','completed','failed'];
    const names=events.map(name=>`${name}:${jobId}` as const);
    let wake!:()=>void;
    const update=new Promise<void>(resolve=>{wake=resolve;});
    const timer=setTimeout(wake,executionSettings.server.runWaitMs);
    for(const name of names)this.events.on<RunWaitEvents>(name,wake);
    try{
      // A change between the first snapshot and the event subscriptions is visible here.
      const latest=await this.get(actor,id,conversationId);
      if(changed(latest))return latest;
      await update;
      return await this.get(actor,id,conversationId);
    }finally{
      clearTimeout(timer);
      for(const name of names)this.events.off<RunWaitEvents>(name,wake);
    }
  }
  async close(){await Promise.all([this.queue.close(),this.events.close()]);}
}
