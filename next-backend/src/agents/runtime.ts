import type { Actor,RunResult,RunTask } from '../contracts.js';
import { canUseNav } from '../auth.js';
import { ServiceError,publicError } from '../errors.js';
import type { AgentFlow } from './flows.js';
import type { Conversations } from '../conversations.js';
import { executionSettings } from '../settings.js';

export interface RuntimeServices {
  profile(authId:string):Promise<Actor>;
  conversations:Pick<Conversations,'begin'|'saveSummary'|'finish'|'fail'|'search'>;
  event(actor:Actor,event:string,requestId:string,result?:RunResult):Promise<void>;
}
export class AgentRuntime {
  constructor(private readonly flow:AgentFlow,private readonly services:RuntimeServices,private readonly timeout=executionSettings.workers.runTimeoutMs) {}
  async run(task:RunTask):Promise<RunResult> {
    const signal=AbortSignal.timeout(this.timeout);
    const actor=await this.services.profile(task.authId);
    const authorize=async()=>{
      signal.throwIfAborted();const current=await this.services.profile(task.authId);
      if(current.id!==task.actorId||!canUseNav(current))throw new ServiceError('access_denied',403);
    };
    await authorize();
    const context=await this.services.conversations.begin(actor,task.input);
    await this.services.event(actor,'nav.started',task.input.requestId);
    try{
      const result=await this.flow.run({
        actor,input:task.input,context,signal,authorize,
        saveSummary:(text,through,previous)=>this.services.conversations.saveSummary(actor,task.input.conversationId,text,through,previous),
        specialists:[
          {id:'my_profile',description:'Consultar o nome e o papel do próprio colaborador autenticado, sem dados de outros usuários.',
            run:async()=>({specialistId:'my_profile',text:JSON.stringify({name:actor.name,role:actor.role}),sources:[{id:'my-profile',label:'Seu perfil cadastrado'}]})},
          {id:'conversation_history',description:'Buscar uma palavra ou expressão no histórico desta conversa, inclusive mensagens anteriores ao resumo. O pedido deve ser a expressão a pesquisar.',
            run:async query=>{
              const records=await this.services.conversations.search(actor,task.input.conversationId,query);
              return {specialistId:'conversation_history',text:JSON.stringify(records),
                sources:records.map(item=>({id:'message:'+item.id,label:'Histórico desta conversa'})),sourceMessageIds:records.map(item=>item.id)};
            }},
        ],
      });
      await authorize();
      await this.services.conversations.finish(actor,task.input,result);
      await this.services.event(actor,'nav.completed',task.input.requestId,result);return result;
    }catch(error){
      await this.services.conversations.fail(actor,task.input);
      await this.services.event(actor,'nav.failed',task.input.requestId);
      throw signal.aborted?new ServiceError('run_timeout',504):publicError(error);
    }
  }
}
