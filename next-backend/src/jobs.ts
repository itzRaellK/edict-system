import { createHash } from 'node:crypto';
import { Queue, type ConnectionOptions } from 'bullmq';
import type { Config } from './config.js';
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
  get(actor:Actor,id:string):Promise<RunView>;
}
export const queueNames={nav:'next-nav',operations:'next-operations'};
export class RunQueue implements Runs {
  readonly queue:Queue<RunTask,RunResult,'nav'>;
  constructor(private readonly config:Pick<Config,'REDIS_URL'|'MAX_PENDING_RUNS'|'WORKER_CONCURRENCY'>,name=queueNames.nav) {
    this.queue=new Queue<RunTask,RunResult,'nav'>(name,{
      connection:redisConnection(config.REDIS_URL),
      defaultJobOptions:{
        attempts:1,
        removeOnComplete:{age:86400,count:500},
        removeOnFail:{age:86400,count:500},
      },
    });
    this.queue.on('error',()=>console.error(JSON.stringify({event:'queue.connection.failed'})));
  }
  async ready() {
    await this.queue.waitUntilReady();
    await this.queue.setGlobalConcurrency(this.config.WORKER_CONCURRENCY);
  }
  private id(actor:Actor,id:string) {return actor.id+'-'+id;}
  async submit(actor:Actor,input:RunInput):Promise<RunView> {
    const id=this.id(actor,input.requestId);
    const fingerprint=createHash('sha256').update(JSON.stringify(input)).digest('hex');
    const previous=await this.queue.getJob(id);
    if(previous) {
      if(previous.data.fingerprint!==fingerprint)throw new ServiceError('request_conflict',409);
      return this.get(actor,input.requestId);
    }
    const counts=await this.queue.getJobCounts('wait','active','delayed');
    if(Object.values(counts).reduce((a,b)=>a+b,0)>=this.config.MAX_PENDING_RUNS)
      throw new ServiceError('queue_busy',429);
    await this.queue.add('nav',{actorId:actor.id,authId:actor.authId,input,fingerprint},{jobId:id});
    // Another submission may have won a race with this ID. Reject different content.
    const stored=await this.queue.getJob(id);
    if(stored?.data.fingerprint!==fingerprint)throw new ServiceError('request_conflict',409);
    return this.get(actor,input.requestId);
  }
  async get(actor:Actor,id:string):Promise<RunView> {
    const job=await this.queue.getJob(this.id(actor,id));
    if(!job||job.data.actorId!==actor.id)throw new ServiceError('run_not_found',404);
    const state=await job.getState();
    if(state==='completed')return {requestId:id,status:'completed',result:job.returnvalue};
    if(state==='failed')return {requestId:id,status:'failed',error:'run_failed'};
    return {requestId:id,status:state==='active'?'active':'waiting'};
  }
  async close(){await this.queue.close();}
}
