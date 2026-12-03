import {createHash} from 'node:crypto';
import type {Workspace} from '../workspace.js';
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
 workspace?:Pick<Workspace,'memories'|'getMemory'|'saveMemory'>;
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
   let memoryCharacters=0;
   const memories=(prepared.memories??[]).filter(item=>typeof item.id==='string'&&typeof item.content==='string'&&(memoryCharacters+=item.content.length)<=6000);
   const memoryReferences=new Set(memories.map(item=>item.id));
   const result=await this.flow.run({actor,input:task.input,context,signal,authorize,
    facts:[organizationFacts(organization),...memories.map(item=>({text:JSON.stringify({confirmedMemory:{id:item.id,scope:item.scope??'personal',content:item.content,truncated:item.truncated??false}}),sources:[{id:'memory:'+item.id,label:item.scope==='organization'?'Memória do escritório':'Memória pessoal confirmada'}]}))],
    saveSummary:(text,through,previous)=>this.services.conversations.saveSummary(actor,task.input.conversationId,text,through,previous),
    specialists:[
     ...(this.services.workspace?[
      {id:'personal_memory',kind:'tool' as const,description:'Pesquisar memórias pessoais confirmadas do usuário e memórias publicadas do escritório. Retorna trechos; memory_read lê conteúdo extenso.',run:async(query:string)=>{
       const page=await this.services.workspace!.memories(actor,undefined,query,true);const records=page.items.filter(item=>item.confirmed).slice(0,20);let size=0;
       const selected=records.map(item=>({...item,content:item.content.slice(0,280),truncated:item.truncated||item.content.length>280})).filter(item=>(size+=item.content.length)<=6000);
       for(const item of selected)memoryReferences.add(item.id);
       return {specialistId:'personal_memory',text:JSON.stringify({items:selected.map(item=>({id:item.id,scope:item.scope??'personal',content:item.content,truncated:item.truncated})),complete:!page.nextCursor&&selected.length===records.length}),sources:selected.map(item=>({id:'memory:'+item.id,label:item.scope==='organization'?'Memória do escritório':'Memória pessoal confirmada'}))};
      }},
      {id:'memory_read',kind:'tool' as const,description:'Ler memória confirmada em partes de até 6000 caracteres. Pedido JSON {id,offset}, usando só um id recebido nas memórias deste turno. Respeite nextOffset e indique quando a leitura é parcial.',run:async(request:string)=>{
       let input:{id:string;offset:number};try{input=JSON.parse(request);}catch{throw new ServiceError('invalid_request',400);}
       if(!input||! /^[0-9a-f-]{36}$/i.test(input.id)||!Number.isSafeInteger(input.offset)||input.offset<0||input.offset>32000||Object.keys(input).some(key=>!['id','offset'].includes(key)))throw new ServiceError('invalid_request',400);
       if(!memoryReferences.has(input.id))throw new ServiceError('invalid_model_reference',502);
       const record=await this.services.workspace!.getMemory(actor,input.id,true),content=record.content.slice(input.offset,input.offset+6000);
       return {specialistId:'memory_read',text:JSON.stringify({id:record.id,scope:record.scope,content,offset:input.offset,nextOffset:input.offset+6000<record.content.length?input.offset+6000:null,totalCharacters:record.content.length}),sources:[{id:'memory:'+record.id,label:record.scope==='organization'?'Memória do escritório':'Memória pessoal confirmada'}]};
      }},
      {id:'memory_suggestion',kind:'tool' as const,description:'Sugerir memória pessoal ou do escritório. Pedido JSON {content,scope:personal|organization}, só o conteúdo, sem instruções de salvar. Pessoais dependem do dono; escritório depende de treinador. Nunca publica automaticamente.',run:async(request:string)=>{
       let content=request,scope:'personal'|'organization'='personal';
       if(request.trim().startsWith('{')){let input:Record<string,unknown>;try{input=JSON.parse(request);}catch{throw new ServiceError('invalid_request',400);}
        if(!input||typeof input.content!=='string'||!['personal','organization'].includes(input.scope as string)||Object.keys(input).some(key=>!['content','scope'].includes(key)))throw new ServiceError('invalid_request',400);
        content=input.content;scope=input.scope as typeof scope;
       }
       if(!content.trim()||content.length>2000)throw new ServiceError('invalid_request',400);
       const hex=createHash('sha256').update(actor.id+task.input.requestId+scope+content.trim()).digest('hex');
       const id=`${hex.slice(0,8)}-${hex.slice(8,12)}-4${hex.slice(13,16)}-a${hex.slice(17,20)}-${hex.slice(20,32)}`;
       const record=await this.services.workspace!.saveMemory(actor,{id,scope,content:content.trim(),sourceConversationId:task.input.conversationId},false);
       return {specialistId:'memory_suggestion',text:JSON.stringify({status:'awaiting_user_confirmation',content:record.content,scope:record.scope??scope}),sources:[],memorySuggestion:{id:record.id,content:record.content,scope:record.scope??scope}};
      }},
     ]:[]),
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
