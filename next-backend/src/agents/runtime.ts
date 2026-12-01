import type { Actor,RunResult,RunTask } from '../contracts.js';
import { canUseNav } from '../auth.js';
import { ServiceError,publicError } from '../errors.js';
import type { AgentFlow } from './flows.js';

export interface RuntimeServices {
  profile(authId:string):Promise<Actor>;
  readDocument(actorId:string,id:string):Promise<string>;
  event(actor:Actor,event:string,requestId:string,result?:RunResult):Promise<void>;
}
export class AgentRuntime {
  constructor(private readonly flow:AgentFlow,private readonly services:RuntimeServices,private readonly timeout=120000) {}
  async run(task:RunTask):Promise<RunResult> {
    const signal=AbortSignal.timeout(this.timeout);
    const actor=await this.services.profile(task.authId);
    const authorize=async()=>{
      signal.throwIfAborted();
      const current=await this.services.profile(task.authId);
      if(current.id!==task.actorId||!canUseNav(current))throw new ServiceError('access_denied',403);
    };
    await authorize();
    await this.services.event(actor,'nav.started',task.input.requestId);
    try {
      const result=await this.flow.run({actor,input:task.input,signal,authorize,
        readDocument:id=>this.services.readDocument(actor.id,id)});
      signal.throwIfAborted();
      await authorize();
      await this.services.event(actor,'nav.completed',task.input.requestId,result);
      return result;
    } catch(error) {
      await this.services.event(actor,'nav.failed',task.input.requestId);
      throw publicError(error);
    }
  }
}
