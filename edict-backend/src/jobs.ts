import { createHash } from 'node:crypto';
import { Queue,QueueEvents, type ConnectionOptions, type QueueEventsListener } from 'bullmq';
import { executionSettings } from './settings.js';
import {backgroundDocumentRun,RunProgressSchema,type Actor,type DocumentProcessingTask,type RunInput,type RunResult,type RunTask,type RunView} from './contracts.js';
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

export const queueNames={sophia:'edict-sophia',operations:'edict-operations',processing:'edict-processing',messaging:'edict-messaging',pleadings:'edict-pleadings'};
/** A run of the pleading agents; the id of the generation is the id of the job. */
export const pleadingJob='pleadings.generate';
/** Envio de uma mensagem das Conversas por um canal real (Twilio); o id da mensagem é o id do job, sem duplicar. */
export const messagingSendJob='messaging.send';
export const twilioSyncJob='twilio.sync';
export const twilioInboundJob='twilio.inbound';
export const documentProcessingJob='documents.process';
/** Reading of the reference files of a training or an instruction and its context card (processing queue). */
export const knowledgeContextJob='knowledge.context';
export class RunQueue implements Runs {
  readonly queue:Queue<RunTask,RunResult,'sophia'>;
  readonly processing:Queue<DocumentProcessingTask,void,typeof documentProcessingJob>;
  private readonly events:QueueEvents;
  private readonly processingEvents:QueueEvents;
  constructor(private readonly config:{redisUrl:string;maxPendingRuns:number;concurrency:number},name=queueNames.sophia) {
    this.queue=new Queue<RunTask,RunResult,'sophia'>(name,{
      connection:redisConnection(config.redisUrl),
      defaultJobOptions:{
        attempts:1,
        removeOnComplete:{age:executionSettings.workers.retentionSeconds,count:executionSettings.workers.retainedJobs},
        removeOnFail:{age:executionSettings.workers.retentionSeconds,count:executionSettings.workers.retainedJobs},
      },
    });
    const processingName=name===queueNames.sophia?queueNames.processing:name+'-processing';
    this.processing=new Queue(processingName,{connection:redisConnection(config.redisUrl),defaultJobOptions:{
      attempts:1,
      removeOnComplete:{age:executionSettings.workers.retentionSeconds,count:executionSettings.workers.retainedJobs},
      removeOnFail:{age:executionSettings.workers.retentionSeconds,count:executionSettings.workers.retainedJobs},
    }});
    this.events=new QueueEvents(name,{connection:redisConnection(config.redisUrl,true)});
    this.processingEvents=new QueueEvents(processingName,{connection:redisConnection(config.redisUrl,true)});
    this.events.setMaxListeners(executionSettings.workers.maxPendingRuns+64);
    this.processingEvents.setMaxListeners(executionSettings.workers.maxPendingRuns+64);
    const queueError=()=>console.error(JSON.stringify({event:'queue.connection.failed'}));
    this.events.on('error',queueError);this.queue.on('error',queueError);
    this.processingEvents.on('error',queueError);this.processing.on('error',queueError);
  }
  async ready() {
    await Promise.all([this.queue.waitUntilReady(),this.events.waitUntilReady(),this.processing.waitUntilReady(),this.processingEvents.waitUntilReady()]);
    await Promise.all([this.queue.setGlobalConcurrency(this.config.concurrency),
      this.processing.setGlobalConcurrency(executionSettings.workers.processingConcurrency)]);
  }
  private id(actor:Actor,id:string) {return actor.id+'-'+id;}
  private async job(id:string) {return await this.queue.getJob(id)??await this.processing.getJob(id);}
  async submit(actor:Actor,input:RunInput):Promise<RunView> {
    const id=this.id(actor,input.requestId);
    const fingerprint=createHash('sha256').update(JSON.stringify(input)).digest('hex');
    const previous=await this.job(id);
    if(previous) {
      if(previous.data.fingerprint!==fingerprint)throw new ServiceError('request_conflict',409);
      return this.get(actor,input.requestId,input.conversationId);
    }
    const background=backgroundDocumentRun(input);
    const queue=background?this.processing:this.queue;
    const counts=await queue.getJobCounts('wait','active','delayed');
    if(Object.values(counts).reduce((a,b)=>a+b,0)>=this.config.maxPendingRuns)
      throw new ServiceError('queue_busy',429);
    if(background)await this.processing.add(documentProcessingJob,{
      actorId:actor.id,authId:actor.authId,conversationId:input.conversationId,requestId:input.requestId,
      provider:input.provider,documentAction:input.documentAction,fingerprint,
    },{jobId:id});
    else await this.queue.add('sophia',{actorId:actor.id,authId:actor.authId,input,fingerprint},{jobId:id});
    // Another submission may have won a race with this ID. Reject different content.
    const stored=await this.job(id);
    if(stored?.data.fingerprint!==fingerprint)throw new ServiceError('request_conflict',409);
    return this.get(actor,input.requestId,input.conversationId);
  }
  async get(actor:Actor,id:string,conversationId?:string):Promise<RunView> {
    const job=await this.job(this.id(actor,id));
    if(!job||job.data.actorId!==actor.id||job.data.authId!==actor.authId)throw new ServiceError('run_not_found',404);
    const data=job.data;
    const ownerConversation='input' in data?data.input.conversationId:data.conversationId;
    if(conversationId&&ownerConversation!==conversationId)throw new ServiceError('run_not_found',404);
    const background=job.name===documentProcessingJob?{background:true as const}:{};
    const state=await job.getState();
    if(state==='completed')return {requestId:id,status:'completed',...(job.returnvalue?{result:job.returnvalue}:{}),...background};
    // A job whose process died is sent again by the worker within moments (fase 3): until then it is not failed for the client.
    if(state==='failed'&&/stalled/i.test(job.failedReason??'')&&Date.now()-(job.finishedOn??0)<executionSettings.workers.stalledGraceMs)
      return {requestId:id,status:'waiting',...background};
    if(state==='failed')return {requestId:id,status:'failed',error:'run_failed',...background};
    const progress=RunProgressSchema.safeParse(job.progress);
    // A request waiting for its one new attempt still tells it is being retried, for the notice in the client.
    return {requestId:id,status:state==='active'?'active':'waiting',...background,...((state==='active'||progress.success&&progress.data.stage==='retrying')&&progress.success?{progress:progress.data}:{})};
  }

  async wait(actor:Actor,id:string,conversationId:string,after?:number):Promise<RunView>{
    const current=await this.get(actor,id,conversationId);
    const sequence=after??current.progress?.sequence??0;
    const changed=(run:RunView)=>run.status==='completed'||run.status==='failed'||(!run.background&&(run.progress?.sequence??0)>sequence);
    if(changed(current))return current;

    const jobId=this.id(actor,id);
    const events:RunWaitEvent[]=current.background?['completed','failed']:['progress','completed','failed'];
    const names=events.map(name=>`${name}:${jobId}` as const);
    const listener=current.background?this.processingEvents:this.events;
    let wake!:()=>void;
    const update=new Promise<void>(resolve=>{wake=resolve;});
    const timer=setTimeout(wake,executionSettings.server.runWaitMs);
    for(const name of names)listener.on<RunWaitEvents>(name,wake);
    try{
      // A change between the first snapshot and the event subscriptions is visible here.
      const latest=await this.get(actor,id,conversationId);
      if(changed(latest))return latest;
      await update;
      return await this.get(actor,id,conversationId);
    }finally{
      clearTimeout(timer);
      for(const name of names)listener.off<RunWaitEvents>(name,wake);
    }
  }
  async close(){await Promise.all([this.queue.close(),this.events.close(),this.processing.close(),this.processingEvents.close()]);}
}
