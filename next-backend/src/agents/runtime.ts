import {CommonCapabilities,documentCapabilities,memoryCapabilities} from './capabilities.js';
import type {Trainings} from '../trainings.js';
import type {DocumentArchive} from '../document-processing/archive.js';
import {z} from 'zod';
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
 documents?:Pick<DocumentArchive,'context'|'tools'|'sources'|'archive'|'discardProcessed'>;
 trainings?:Trainings;
 workspace?:Pick<Workspace,'memories'|'getMemory'|'saveMemory'>;
 profile(authId:string):Promise<Actor>;
 organization?:OrganizationReader;
 conversations:Pick<Conversations,'prepare'|'saveSummary'|'finish'|'fail'|'search'>;
}
export class AgentRuntime {
 constructor(private readonly flow:AgentFlow,private readonly services:RuntimeServices,
  private readonly timeout=executionSettings.workers.runTimeoutMs,private readonly provider?:ModelProvider){}
 async run(task:RunTask):Promise<RunResult>{
  const signal=AbortSignal.timeout(task.input.documentIds?.length||task.input.purpose==='training'?executionSettings.documents.processingTimeoutMs:this.timeout);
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
   const documents=this.services.documents?await this.services.documents.context(actor,task.input.conversationId,task.input.documentIds??[],signal,authorize):{facts:[],usage:[]};
   if(task.input.purpose==='training'){
    if(!this.services.trainings||!this.services.documents)throw new ServiceError('training_unavailable');
    const generated=await this.services.trainings.generate(actor,task.input,this.services.documents,signal,authorize),training=generated.training,usage=[...documents.usage,...generated.usage];
    const text=training.understanding+'\n\nSeparei uma base comum e as orientações específicas. Podemos ajustar esta mesma memória por aqui, sem criar outra a cada correção.'+(training.questions.length?'\n\nPontos que ainda preciso esclarecer:\n'+training.questions.map((question:string)=>'- '+question).join('\n'):'');
    const result:RunResult={text,model:usage.at(-1)?.model??'',inputTokens:usage.reduce((sum,item)=>sum+item.inputTokens,0),outputTokens:usage.reduce((sum,item)=>sum+item.outputTokens,0),usage,reply:{version:1,conversationId:task.input.conversationId,requestId:task.input.requestId,kind:'reply',text,sources:documents.facts.flatMap(fact=>fact.sources),handoff:null,training:{id:training.id,title:training.title,skillCount:training.skills.length}}};
    await this.services.conversations.finish(actor,task.input,result);return result;
   }
   const teaching=this.services.trainings?await this.services.trainings.current(actor,task.input.conversationId):null;
   let memoryCharacters=0;
   const memories=(prepared.memories??[]).filter(item=>typeof item.id==='string'&&typeof item.content==='string'&&(memoryCharacters+=item.content.length)<=6000);
   const shared=new CommonCapabilities({actor,requestId:task.input.requestId,conversationId:task.input.conversationId,signal,authorize},[
    ...documentCapabilities(this.services.documents?.tools(actor,signal,task.input.conversationId)??[]),
    ...this.services.trainings?.readTools()??[],
    ...(this.services.workspace?memoryCapabilities(this.services.workspace,{actor,requestId:task.input.requestId,conversationId:task.input.conversationId,signal,authorize},memories.map(item=>item.id)):[]),
   ]);
   const result=await this.flow.run({actor,input:task.input,context,signal,authorize,
    facts:[organizationFacts(organization),...(teaching?[{text:JSON.stringify({proceduralMemory:{id:teaching.id,title:teaching.title,understanding:teaching.understanding,questions:teaching.questions,topics:teaching.skills.map(skill=>({id:skill.id,name:skill.name,published:skill.published}))},instruction:'Esta memória está sendo construída pelo chat. Aplique correções expressas com teaching_update, preservando o registro existente. Não peça para editar formulários. Use teaching_read para mostrar o conteúdo e teaching_publish só por aprovação expressa.'}),sources:[{id:'teaching:'+teaching.id,label:'Memória de procedimento desta conversa'}]}]:[]),...documents.facts,...memories.map(item=>({text:JSON.stringify({confirmedMemory:{id:item.id,scope:item.scope??'personal',content:item.content,truncated:item.truncated??false}}),sources:[{id:'memory:'+item.id,label:item.scope==='organization'?'Memória do escritório':'Memória pessoal confirmada'}]}))],
    saveSummary:(text,through,previous)=>this.services.conversations.saveSummary(actor,task.input.conversationId,text,through,previous),
    specialists:[
     ...(this.services.documents&&documents.facts.length?[{id:'document_archive',kind:'tool' as const,requestSchema:z.enum(documents.facts.flatMap(fact=>fact.sources.filter(source=>source.id.startsWith('document:')).map(source=>source.id.slice('document:'.length))) as [string,...string[]]),description:'Guardar o original no acervo pessoal SOMENTE quando o usuário pedir para guardar/arquivar o arquivo. O campo request recebe SOMENTE o UUID da versão, sem JSON ou prosa. Escolha o UUID oferecido no contrato, das fontes document:UUID. Não publica ao escritório. Se o original transitório já foi descartado, informa que é necessário reenviá-lo.',run:async(request:string)=>{
      let input:any;if(z.uuid().safeParse(request).success)input={id:request};else try{input=JSON.parse(request);}catch{throw new ServiceError('invalid_request',400);}
      if(!task.input.message.trim()||Object.keys(input).some(key=>key!=='id')||!documents.facts.some(fact=>fact.sources.some(source=>source.id==='document:'+input.id)))throw new ServiceError('invalid_request',400);
      try{const archived=await this.services.documents!.archive(actor,input.id,task.input.conversationId,task.input.requestId,signal,authorize);return {specialistId:'document_archive',text:JSON.stringify({stored:true,scope:'personal',shared:false,document:archived.document}),documents:[archived.document],sources:[{id:'document:'+input.id,label:archived.document.name}],usage:archived.usage};}
      catch(error){if(error instanceof ServiceError&&error.code==='document_expired')return {specialistId:'document_archive',text:JSON.stringify({stored:false,originalAvailable:false,instruction:'O original já foi descartado. A extração e o resultado da conversa continuam disponíveis, mas é necessário reenviar o original para arquivá-lo.'}),sources:documents.facts.filter(fact=>fact.sources.some(source=>source.id==='document:'+input.id)).flatMap(fact=>fact.sources)};throw error;}
     }}]:[]),
     ...(this.services.trainings&&this.services.documents?[{id:'teaching_create',kind:'tool' as const,description:'Consolidar uma memória de procedimento a partir de texto e/ou anexos desta conversa, SOMENTE quando o usuário pedir para ensinar, aprender ou construir essa memória. Recebe JSON {documentIds:[ids das fontes escolhidas]}; pode ser vazio para ensinamento em texto. Análise avulsa de arquivo não cria memória. Depois as correções são pelo chat nos mesmos registros.',run:async(request:string)=>{
      let selected=task.input.documentIds??[];if(request.trim().startsWith('{')){let data:any;try{data=JSON.parse(request);}catch{throw new ServiceError('invalid_request',400);}if(!Array.isArray(data.documentIds)||data.documentIds.length>5||data.documentIds.some((id:any)=>!documents.facts.some(fact=>fact.sources.some(source=>source.id==='document:'+id))))throw new ServiceError('invalid_request',400);selected=data.documentIds;}
      const generated=await this.services.trainings!.generate(actor,{...task.input,documentIds:selected.length?selected:undefined},this.services.documents!,signal,authorize);
      return {specialistId:'teaching_create',text:JSON.stringify({saved:true,id:generated.training.id,understanding:generated.training.understanding,questions:generated.training.questions,memories:generated.training.skills.map(skill=>({id:skill.id,name:skill.name})),published:false}),sources:[{id:'teaching:'+generated.training.id,label:'Memória de procedimento consolidada'}],usage:generated.usage};
     }}]:[]),
     ...(this.services.trainings?.teachingTools(actor,teaching,task.input.message,signal,authorize)??[]),
     ...(this.services.trainings&&this.provider?[this.services.trainings.agent(actor,this.provider,this.services.documents?.tools(actor,signal,task.input.conversationId)??[],signal,authorize,{documents:documents.facts},shared)]:[]),
     ...shared.forNav(),
     ...(this.services.workspace?[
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
     ...(this.provider?[organizationalAgent(this.provider,organization,signal,authorize,this.services.organization?{reader:this.services.organization,authId:task.authId,history:context}:undefined,shared)]:[]),
     {id:'conversation_history',kind:'tool',description:'Buscar uma expressao no historico desta conversa. E uma ferramenta de consulta, nao um subagente.',
      run:async query=>{
       const records=await this.services.conversations.search(actor,task.input.conversationId,query);
       return {specialistId:'conversation_history',text:JSON.stringify(records),sources:records.map(item=>({id:'message:'+item.id,label:'Historico desta conversa'})),sourceMessageIds:records.map(item=>item.id)};
      }},
    ],
   });
   result.usage=[...documents.usage,...result.usage??[]];
   result.inputTokens+=documents.usage.reduce((total,item)=>total+item.inputTokens,0);result.outputTokens+=documents.usage.reduce((total,item)=>total+item.outputTokens,0);
   signal.throwIfAborted();
   // finish revalidates access and writes the reply and execution audit in the same transaction.
   await this.services.conversations.finish(actor,task.input,result);return result;
  }catch(error){
   try{await this.services.conversations.fail(actor,task.input);}catch{ /* Refusal or a concurrent completion must not mask the original failure. */ }
   throw signal.aborted?new ServiceError('run_timeout',504):publicError(error);
  }finally{try{await this.services.documents?.discardProcessed(actor,task.input.documentIds??[]);}catch{ /* A transient cleanup failure is retried by maintenance, without masking a committed reply. */ }}
 }
}
