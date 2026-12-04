import {CommonCapabilities,documentCapabilities,memoryCapabilities} from './capabilities.js';
import type {Trainings} from '../trainings.js';
import type {DocumentArchive} from '../document-processing/archive.js';
import {z} from 'zod';
import {KnowledgeTurn} from './knowledge.js';
import type {Workspace} from '../workspace.js';
import type {Actor,RunResult,RunTask,ReportRunProgress} from '../contracts.js';
import {canUseNav} from '../auth.js';
import {ServiceError,publicError} from '../errors.js';
import type {AgentFlow} from './flows.js';
import type {Conversations} from '../conversations.js';
import {executionSettings} from '../settings.js';
import {organizationFacts} from '../organization.js';
import {organizationalAgent} from './organization.js';
import {documentQualityAgent} from './document-quality.js';
import type {OrganizationReader} from '../organization-directory.js';
import type {ModelProvider} from './provider.js';

export interface RuntimeServices {
 documents?:Pick<DocumentArchive,'context'|'tools'|'sources'|'archive'|'discardProcessed'|'qualityInput'>;
 trainings?:Trainings;
 workspace?:Pick<Workspace,'memories'|'getMemory'|'saveMemory'>;
 profile(authId:string):Promise<Actor>;
 organization?:OrganizationReader;
 conversations:Pick<Conversations,'prepare'|'saveSummary'|'finish'|'fail'|'search'|'sourceMessages'>;
}
export class AgentRuntime {
 constructor(private readonly flow:AgentFlow,private readonly services:RuntimeServices,
  private readonly timeout=executionSettings.workers.runTimeoutMs,private readonly provider?:ModelProvider){}
 async run(task:RunTask,progress?:ReportRunProgress):Promise<RunResult>{
  await progress?.({stage:'preparing'});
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
   const documents=this.services.documents?await this.services.documents.context(actor,task.input.conversationId,task.input.documentIds??[],signal,authorize,progress):{facts:[],usage:[]};
   const teaching=this.services.trainings?await this.services.trainings.current(actor,task.input.conversationId):null;
   const knowledge=new KnowledgeTurn({
    actor,input:task.input,pending:prepared.pendingKnowledge??null,signal,authorize,
    conversations:this.services.conversations,documents:this.services.documents,documentFacts:documents.facts,
    trainings:this.services.trainings,teaching,memoriesEnabled:!!this.services.workspace,
   });
   if(task.input.purpose==='training'){
    // Compatibility with existing callers. This path also only proposes.
    await progress?.({stage:'consolidating'});
    const proposed=await knowledge.proposeTeaching({type:'training',documentIds:task.input.documentIds??[],messageIds:[],useCurrentMessage:true});
    const usage=[...documents.usage,...proposed.usage??[]];
    const text=knowledge.event?'Conteúdo preparado.':proposed.text;
    const result=knowledge.complete({text,model:usage.at(-1)?.model??'',inputTokens:usage.reduce((sum,item)=>sum+item.inputTokens,0),
     outputTokens:usage.reduce((sum,item)=>sum+item.outputTokens,0),usage,reply:{version:1,conversationId:task.input.conversationId,
      requestId:task.input.requestId,kind:'reply',text,sources:documents.facts.flatMap(fact=>fact.sources),handoff:null}});
    await progress?.({stage:'finishing'});
    await this.services.conversations.finish(actor,task.input,result,knowledge.event);return result;
   }
   let memoryCharacters=0;
   const memories=(prepared.memories??[]).filter(item=>typeof item.id==='string'&&typeof item.content==='string'&&(memoryCharacters+=item.content.length)<=6000);
   const shared=new CommonCapabilities({actor,requestId:task.input.requestId,conversationId:task.input.conversationId,signal,authorize},[
    ...documentCapabilities(this.services.documents?.tools(actor,signal,task.input.conversationId)??[]),
    ...this.services.trainings?.readTools()??[],
    ...(this.services.workspace?memoryCapabilities(this.services.workspace,{actor,requestId:task.input.requestId,conversationId:task.input.conversationId,signal,authorize},memories.map(item=>item.id)):[]),
   ]);
   const archive=this.services.documents;
   const quality=this.provider&&archive?.qualityInput?documentQualityAgent(this.provider,
    {actor,requestId:task.input.requestId,conversationId:task.input.conversationId,signal,authorize},
    documents.facts.flatMap(fact=>fact.sources),
    id=>archive.qualityInput(actor,task.input.conversationId,id,signal),progress):null;
   const answer=await this.flow.run({actor,input:task.input,context,signal,authorize,progress,
    facts:[organizationFacts(organization),...knowledge.pendingFact(),...(teaching?[{text:JSON.stringify({proceduralMemory:{id:teaching.id,title:teaching.title,understanding:teaching.understanding,questions:teaching.questions,topics:teaching.skills.map(skill=>({id:skill.id,name:skill.name,published:skill.published}))},instruction:'Treinamento guardado neste chat. Use teaching_update para propor uma revisão. teaching_publish serve para disponibilizar um treinamento antigo que ainda está fora do catálogo do escritório. A proposta precisa de confirmação em um turno posterior.'}),sources:[{id:'teaching:'+teaching.id,label:'Memória de procedimento desta conversa'}]}]:[]),...documents.facts,...memories.map(item=>({text:JSON.stringify({confirmedMemory:{id:item.id,scope:item.scope??'personal',content:item.content,truncated:item.truncated??false}}),sources:[{id:'memory:'+item.id,label:item.scope==='organization'?'Memória do escritório':'Memória pessoal confirmada'}]}))],
    saveSummary:(text,through,previous)=>this.services.conversations.saveSummary(actor,task.input.conversationId,text,through,previous),
    specialists:[
     ...(this.services.documents&&documents.facts.length?[{id:'document_archive',kind:'tool' as const,requestSchema:z.enum(documents.facts.flatMap(fact=>fact.sources.filter(source=>source.id.startsWith('document:')).map(source=>source.id.slice('document:'.length))) as [string,...string[]]),description:'Guardar o original no acervo pessoal SOMENTE quando o usuário pedir para guardar/arquivar o arquivo. O campo request recebe SOMENTE o UUID do documento, sem JSON ou prosa. Escolha o UUID oferecido no contrato, das fontes document:UUID. Não publica ao escritório. Se o original transitório já foi descartado, informa que é necessário reenviá-lo.',run:async(request:string)=>{
      let input:any;if(z.uuid().safeParse(request).success)input={id:request};else try{input=JSON.parse(request);}catch{throw new ServiceError('invalid_request',400);}
      if(!task.input.message.trim()||Object.keys(input).some(key=>key!=='id')||!documents.facts.some(fact=>fact.sources.some(source=>source.id==='document:'+input.id)))throw new ServiceError('invalid_request',400);
      try{const archived=await this.services.documents!.archive(actor,input.id,task.input.conversationId,task.input.requestId,signal,authorize);return {specialistId:'document_archive',text:JSON.stringify({stored:true,scope:'personal',shared:false,document:archived.document}),documents:[archived.document],sources:[{id:'document:'+input.id,label:archived.document.name}],usage:archived.usage};}
      catch(error){if(error instanceof ServiceError&&error.code==='document_expired')return {specialistId:'document_archive',text:JSON.stringify({stored:false,originalAvailable:false,instruction:'O original já foi descartado. A extração e o resultado da conversa continuam disponíveis, mas é necessário reenviar o original para arquivá-lo.'}),sources:documents.facts.filter(fact=>fact.sources.some(source=>source.id==='document:'+input.id)).flatMap(fact=>fact.sources)};throw error;}
     }}]:[]),
     ...knowledge.tools(),
     ...(quality?[quality]:[]),
     ...(this.services.trainings&&this.provider?[this.services.trainings.agent(actor,this.provider,this.services.documents?.tools(actor,signal,task.input.conversationId)??[],signal,authorize,{documents:documents.facts},shared)]:[]),
     ...shared.forNav(),
     ...(this.provider?[organizationalAgent(this.provider,organization,signal,authorize,this.services.organization?{reader:this.services.organization,authId:task.authId,history:context}:undefined,shared)]:[]),
     {id:'conversation_history',kind:'tool',description:'Buscar uma expressao no historico desta conversa. E uma ferramenta de consulta, nao um subagente.',
      run:async query=>{
       const records=await this.services.conversations.search(actor,task.input.conversationId,query);
       return {specialistId:'conversation_history',text:JSON.stringify(records),sources:records.map(item=>({id:'message:'+item.id,label:'Historico desta conversa'})),sourceMessageIds:records.map(item=>item.id)};
      }},
    ],
   });
   const result=knowledge.complete(answer);
   result.usage=[...documents.usage,...result.usage??[]];
   result.inputTokens+=documents.usage.reduce((total,item)=>total+item.inputTokens,0);result.outputTokens+=documents.usage.reduce((total,item)=>total+item.outputTokens,0);
   signal.throwIfAborted();
   // finish revalidates access and writes the reply and execution audit in the same transaction.
   try{
    await progress?.({stage:'finishing'});
    await this.services.conversations.finish(actor,task.input,result,knowledge.event);
    return result;
   }catch(error){
    const code=publicError(error).code;
    if(knowledge.event?.kind!=='confirm'||!result.reply||!['skill_conflict','knowledge_proposal_conflict','access_denied','training_not_found'].includes(code))throw error;
    const text=code==='access_denied'?'Essa proposta precisa da confirmação de alguém com a permissão Treinar a Nav.':
      'Essa proposta mudou desde que foi apresentada. Vamos revisar a versão atual antes de confirmar.';
    const declined={...result,text,reply:{...result.reply,kind:'clarify' as const,text}};
    await this.services.conversations.finish(actor,task.input,declined);
    return declined;
   }
  }catch(error){
   try{await this.services.conversations.fail(actor,task.input);}catch{ /* Refusal or a concurrent completion must not mask the original failure. */ }
   throw signal.aborted?new ServiceError('run_timeout',504):publicError(error);
  }finally{try{await this.services.documents?.discardProcessed(actor,task.input.documentIds??[]);}catch{ /* A transient cleanup failure is retried by maintenance, without masking a committed reply. */ }}
 }
}
