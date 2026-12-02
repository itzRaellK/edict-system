import type {Actor,RunResult,RunTask} from '../contracts.js';
import {canUseNav} from '../auth.js';
import {ServiceError,publicError} from '../errors.js';
import type {AgentFlow} from './flows.js';
import type {Conversations} from '../conversations.js';
import {executionSettings} from '../settings.js';
import {organizationFacts} from '../organization.js';
import {organizationalAgent} from './organization.js';
import type {OrganizationReader} from '../organization-directory.js';
import type {ModelProvider} from './provider.js';

export interface RuntimeServices {
 profile(authId:string):Promise<Actor>;
 organization?:OrganizationReader;
 conversations:Pick<Conversations,'prepare'|'saveSummary'|'finish'|'fail'|'search'>;
}
export class AgentRuntime {
 constructor(private readonly flow:AgentFlow,private readonly services:RuntimeServices,
  private readonly timeout=executionSettings.workers.runTimeoutMs,private readonly provider?:ModelProvider){}
 async run(task:RunTask):Promise<RunResult>{
  const signal=AbortSignal.timeout(this.timeout);
  // Identity, authorization, lease, history and organization are resolved atomically in one round-trip.
  const prepared=await this.services.conversations.prepare(task),{actor,context,organization}=prepared;
  if(actor.id!==task.actorId||actor.authId!==task.authId||!canUseNav(actor))throw new ServiceError('access_denied',403);
  let firstBoundary=true;
  const authorize=async()=>{
   signal.throwIfAborted();
   if(firstBoundary){firstBoundary=false;return;}
   const current=await this.services.profile(task.authId);
   if(current.id!==task.actorId||!canUseNav(current))throw new ServiceError('access_denied',403);
  };
  try{
   const result=await this.flow.run({actor,input:task.input,context,signal,authorize,
    facts:[organizationFacts(organization)],
    saveSummary:(text,through,previous)=>this.services.conversations.saveSummary(actor,task.input.conversationId,text,through,previous),
    specialists:[
     ...(this.provider?[organizationalAgent(this.provider,organization,signal,authorize,this.services.organization?{reader:this.services.organization,authId:task.authId,history:context}:undefined)]:[]),
     {id:'conversation_history',kind:'tool',description:'Buscar uma expressao no historico desta conversa. E uma ferramenta de consulta, nao um subagente.',
      run:async query=>{
       const records=await this.services.conversations.search(actor,task.input.conversationId,query);
       return {specialistId:'conversation_history',text:JSON.stringify(records),sources:records.map(item=>({id:'message:'+item.id,label:'Historico desta conversa'})),sourceMessageIds:records.map(item=>item.id)};
      }},
    ],
   });
   signal.throwIfAborted();
   // finish revalidates access and writes the reply and execution audit in the same transaction.
   await this.services.conversations.finish(actor,task.input,result);return result;
  }catch(error){
   try{await this.services.conversations.fail(actor,task.input);}catch{ /* Refusal or a concurrent completion must not mask the original failure. */ }
   throw signal.aborted?new ServiceError('run_timeout',504):publicError(error);
  }
 }
}
