import {setModelGate,withModelGate} from '../run-gate.js';
import type {Instructions} from '../instructions.js';
import {z} from 'zod';
import {randomUUID} from 'node:crypto';
import {withPersonalData} from '../privacy/personal-data.js';
import {allowDocuments,withDocumentAccess} from '../document-processing/access.js';
import {CommonCapabilities,documentCapabilities,memoryCapabilities} from './capabilities.js';
import type {Trainings} from '../trainings.js';
import type {DocumentArchive,TreatmentReading} from '../document-processing/archive.js';
import {KnowledgeTurn} from './knowledge.js';
import type {Workspace} from '../workspace.js';
import type {Actor,RunResult,RunTask,ReportRunProgress,Usage} from '../contracts.js';
import {attachmentIntent} from './attachment-intent.js';
import type {Specialist} from './sophia-contract.js';
import {ServiceError,billingNotice,documentRunNotice,publicError} from '../errors.js';
import type {AgentFlow} from './flows.js';
import type {Conversations} from '../conversations.js';
import {DETERMINISTIC_SERVICES,ORGANIZATION_ARCHITECTURE,currentModelProvider,executionSettings,withModelProvider} from '../settings.js';
import {traceStep,type TraceWriter} from '../traces.js';
import {withUsage,type AiFeature} from '../ai-usage.js';
import {backgroundDocumentRun} from '../contracts.js';
import {organizationFacts} from '../organization.js';
import {organizationalKnowledgeAgent,organizationalTools} from './organizational-knowledge.js';
import {contextManagerAgent,contextManagerTool} from '../context-manager.js';
import {auditInspectorAgent,auditInspectorTool} from '../audit-inspector.js';
import {clientDocumentScope,clientFolderConsult,clientFolderSave,saveOriginals} from './client-folder.js';
import type {DeliveredDocuments} from '../client-documents.js';

import {documentPreparationAgent,documentQualityAgent} from './document-quality.js';
import type {OrganizationReader} from '../organization-directory.js';
import type {PreparedDocuments} from '../document-processing/prepared.js';
import type {ModelProvider} from './provider.js';
import type {ClientDocuments} from '../client-documents.js';
import type {CatalogReader} from '../document-processing/catalog.js';
import {recordAdapters} from '../record-adapters.js';
import type {RecordManagement} from '../record-management.js';
import {RecordManagementTurn} from './record-management.js';

export interface RuntimeServices {
 documentWindow?:(signal:AbortSignal)=>Promise<void>;
 /** Etapa 6 (DOCUMENT_SHARING): the office's document type catalog, with a short cache. */
 documentCatalog?:Pick<CatalogReader,'get'>;
 documents?:Pick<DocumentArchive,'context'|'tools'|'sources'|'discardProcessed'|'qualityInput'> & Partial<Pick<DocumentArchive,'listByCpf'|'openOriginal'|'discardOriginal'|'get'|'linkClientContext'|'clientContext'|'clientContextFromReading'|'recordAttachments'|'summarizeTreatment'|'treatmentCheckpoints'|'names'|'readCase'|'archive'>>;
 preparedDocuments?:Pick<PreparedDocuments,'stage'>;
 /** Destination of documents prepared for a client: the client's folder. */
 clientDocuments?:Pick<ClientDocuments,'deliverPrepared'|'deliver'|'find'|'clientsByName'|'place'> & Partial<Pick<ClientDocuments,'clientByDocument'|'caseOf'>>;
 records?:Pick<RecordManagement,'prepare'> & Partial<Pick<RecordManagement,'attachmentContinuation'>>;
 /** Read-only lookup of clients and leads, with the person's session (chat and voice). */
 recordSearch?:(actor:Actor,authorize:()=>Promise<void>)=>Specialist;
 /** Counts, groups and lists of clients, leads, processes and pleadings, made by the database. */
 recordStatistics?:(actor:Actor,authorize:()=>Promise<void>)=>Specialist;
 caseSearch?:(actor:Actor,authorize:()=>Promise<void>)=>Specialist;
 /** Where the pleadings stand, of a process or asked in this conversation (pleading_status). */
 pleadingStatus?:(actor:Actor,authorize:()=>Promise<void>,conversationId:string)=>Specialist;
 /** Read-only context of a person in layers (schema context), chat and voice. */
 clientContext?:(actor:Actor,authorize:()=>Promise<void>)=>Specialist;
 /** Exact data about a person, read by the context administrator. */
 personContext?:(actor:Actor,authorize:()=>Promise<void>)=>Specialist;
 /** Audit trail and failure record, read by the audit inspector in the session of whoever asks. */
 auditQuery?:(actor:Actor,authorize:()=>Promise<void>)=>Specialist;
 trainings?:Trainings;
 /** Instructions for the agents (Memórias → Instruções): every agent reads them by their context cards. */
 instructions?:Pick<Instructions,'readTools'>;
 workspace?:Pick<Workspace,'memories'|'getMemory'|'saveMemory'>;
 profile(authId:string):Promise<Actor>;
 organization?:OrganizationReader;
 /** Execution traces (schema traces); absent in tests and tools that do not record them. */
 traces?:Pick<TraceWriter,'record'>;
 conversations:Pick<Conversations,'prepare'|'saveSummary'|'finish'|'fail'|'search'|'sourceMessages'>&Partial<Pick<Conversations,'cancel'|'running'|'waitFor'|'extend'|'markModelStarted'|'claimRetry'>>;
}
/** Failures of the database that may pass: worth the one new attempt of a request, before any model call (fase 3). */
export const RETRYABLE_RUN_FAILURES=new Set(['unavailable','database_statement_timeout','database_session_capacity']);
export class AgentRuntime {
 constructor(private readonly flow:AgentFlow,private readonly services:RuntimeServices,
  private readonly timeout=executionSettings.workers.runTimeoutMs,private readonly provider?:ModelProvider){}
 /** One Sophia request: every model call in it shares the same markers for personal numbers. */
 run(task:RunTask,progress?:ReportRunProgress):Promise<RunResult>{
  const feature:AiFeature=task.input.purpose==='voice'?'voice':task.input.purpose==='training'?'trainings':backgroundDocumentRun(task.input)?'documents':'chat';
  return withUsage(feature,{actorId:task.actorId,requestId:task.input.requestId,agent:'sophia'},()=>withPersonalData(()=>withDocumentAccess(()=>withModelGate(()=>withModelProvider(task.input.provider,()=>{
   const traces=this.services.traces;
   if(!traces)return this.execute(task,progress);
   return traces.record({requestId:task.input.requestId,conversationId:task.input.conversationId,actorId:task.actorId,
    provider:currentModelProvider(),question:task.input.message},()=>this.execute(task,progress));
  })))));
 }
 private async execute(task:RunTask,progress?:ReportRunProgress):Promise<RunResult>{
  // Time of each phase of the run (ms since it started), in the log at the end: no content, only where the time goes.
  const started=performance.now(),phases:Record<string,number>={};
  const mark=(name:string)=>{phases[name]=Math.round(performance.now()-started);};
  await progress?.({stage:'preparing'});
  // Time limit of the run. A treatment confirmed in a message without attachments takes as long as the one that has them.
  const limit=new AbortController(),{signal}=limit,expire=(ms:number)=>setTimeout(()=>limit.abort(new DOMException('run_timeout','TimeoutError')),ms).unref();
  let long=Boolean(task.input.documentIds?.length||task.input.purpose==='training'),timer=expire(long?executionSettings.documents.processingTimeoutMs:this.timeout);
  const extend=async()=>{
   if(long)return;
   long=true;clearTimeout(timer);timer=expire(executionSettings.documents.processingTimeoutMs);
   await this.services.conversations.extend?.(actor,task.input.conversationId,task.input.requestId,executionSettings.documents.processingTimeoutMs);
  };
  const longRun=(tool:Specialist):Specialist=>({...tool,run:async request=>{await extend();return tool.run(request);}});
  // Identity, authorization, lease, history and organization are resolved atomically in one round-trip.
  // The token of this execution (docs/plans/idempotencia-dos-pedidos.md, fase 2): a repeated opening with it reopens the
  // request instead of being refused, and only this execution can finish it.
  const attempt=randomUUID();
  const prepared=await this.services.conversations.prepare(task,attempt),{actor,context,organization}=prepared;
  // Before the first model call, the mark in the database (fase 3); one write, shared by concurrent calls.
  let marking:Promise<void>|undefined;
  const conversationsService=this.services.conversations;
  if(conversationsService.markModelStarted)setModelGate(()=>marking??=conversationsService.markModelStarted!(actor,task.input,attempt));
  // A new attempt: the person has waited beyond the usual since the first one began; the client warns after 5 s.
  if(prepared.retry?.extraSince)await progress?.({stage:'retrying',extraSince:new Date(prepared.retry.extraSince).toISOString()});
  mark('prepare');
  if(actor.id!==task.actorId||actor.authId!==task.authId)throw new ServiceError('access_denied',403);
  let firstBoundary=true;
  let authorizationInFlight:Promise<void>|undefined;
  const authorize=async()=>{
   signal.throwIfAborted();
   if(firstBoundary){firstBoundary=false;return;}
   // Concurrent model calls in one request share the check only while it is pending.
   authorizationInFlight??=(async()=>{
    const current=await this.services.profile(task.authId);
    if(current.id!==task.actorId)throw new ServiceError('access_denied',403);
    if(this.services.conversations.running&&!await this.services.conversations.running(actor,task.input.conversationId,task.input.requestId))
     throw new ServiceError('run_cancelled',409);
   })().finally(()=>{authorizationInFlight=undefined;});
   await authorizationInFlight;
   signal.throwIfAborted();
  };
  const retainedOriginals=new Set<string>();
  const preparedOriginals=new Set<string>(),savedOriginals=new Set<string>();
  try{
   const intentUsage:Usage[]=[],attached=task.input.documentIds??[],archiveNames=this.services.documents?.names;
   // By voice, and in the client's folder, the person already chose; in the chat, the Sophia understands it from the message.
   const intent=task.input.documentAction?{action:task.input.documentAction,readIds:[]}:attached.length&&task.background&&this.provider&&archiveNames
    ?await attachmentIntent(this.provider,task.input.message,context.messages.filter(message=>message.requestId!==task.input.requestId),await archiveNames.call(this.services.documents,actor,attached),signal,intentUsage)
    :{action:'read' as const,readIds:attached};
   mark('intent');
   const treatment=intent.action==='treat';
   const storeOriginals=task.input.documentAction==='store'&&Boolean(task.input.documentIds?.length);
   let visionWindow:Promise<void>|undefined;
   const beforeVision=(!task.background||task.visualAttachments)&&!storeOriginals&&this.services.documentWindow
    ?()=>visionWindow??=this.services.documentWindow!(signal):undefined;
   if(task.background&&intent.action==='read')await beforeVision?.();
   const allowPdfFallback=!!this.provider&&task.input.purpose!=='training';
   // Independent reads, in parallel: the database is far and each one is at least one round trip.
   const [documents,teaching]=await Promise.all([
    this.services.documents?this.services.documents.context(actor,task.input.conversationId,task.input.documentIds??[],signal,authorize,progress,allowPdfFallback,
     storeOriginals||intent.action==='store'?'none':treatment?'skipVisual':intent.readIds.length<attached.length?intent.readIds:'all',task.background):{facts:[],usage:[]},
    this.services.trainings?this.services.trainings.current(actor,task.input.conversationId):null,
   ]);
   mark('documents');
   // The attachments of this message are shown to the model, so they can be opened in this request.
   allowDocuments([...task.input.documentIds??[],...documents.facts.flatMap(fact=>fact.sources)]);
   const knowledge=new KnowledgeTurn({
    actor,input:task.input,pending:prepared.pendingKnowledge??null,signal,authorize,
    conversations:this.services.conversations,documents:this.services.documents,documentFacts:documents.facts,
    trainings:this.services.trainings,teaching,memoriesEnabled:!!this.services.workspace,
   });
   if(task.input.purpose==='training'){
    // Compatibility with existing callers. This path also only proposes.
    await progress?.({stage:'consolidating'});
    const proposed=await knowledge.proposeTeaching({documentIds:task.input.documentIds??[],messageIds:[],useCurrentMessage:true});
    const usage=[...documents.usage,...proposed.usage??[]];
    const text=knowledge.event?'Conteúdo preparado.':proposed.text;
    const result=knowledge.complete({text,model:usage.at(-1)?.model??'',inputTokens:usage.reduce((sum,item)=>sum+item.inputTokens,0),
     outputTokens:usage.reduce((sum,item)=>sum+item.outputTokens,0),usage,reply:{version:1,conversationId:task.input.conversationId,
      requestId:task.input.requestId,kind:'reply',text,sources:documents.facts.flatMap(fact=>fact.sources),handoff:null}});
    await progress?.({stage:'finishing'});
    await this.services.conversations.finish(actor,task.input,result,knowledge.event,undefined,attempt);return result;
   }
   const userMessages=[task.input.message,...context.messages.filter(message=>message.role==='user').map(message=>message.text)];
   // A document search is about one client (and one process of theirs) or the office's knowledge, never every client's folder.
   const clients=this.services.clientDocuments;
   const searchScope=clients?.clientByDocument&&clients.caseOf?clientDocumentScope({clientByDocument:clients.clientByDocument.bind(clients),clientsByName:clients.clientsByName.bind(clients),caseOf:clients.caseOf.bind(clients)},actor,userMessages):undefined;
   const documentTools=()=>this.services.documents?.tools(actor,signal,task.input.conversationId,searchScope)??[];
   let memoryCharacters=0;
   const memories=(prepared.memories??[]).filter(item=>typeof item.id==='string'&&typeof item.content==='string'&&(memoryCharacters+=item.content.length)<=6000);
   const shared=new CommonCapabilities({actor,requestId:task.input.requestId,conversationId:task.input.conversationId,signal,authorize},[
    ...(storeOriginals?[]:documentCapabilities(documentTools())),
    ...this.services.trainings?.readTools()??[],
    ...this.services.instructions?.readTools()??[],
    ...(this.services.workspace?memoryCapabilities(this.services.workspace,{actor,requestId:task.input.requestId,conversationId:task.input.conversationId,signal,authorize},memories.map(item=>item.id)):[]),
   ]);
   // Office memory and the instructions reach every agent; trainings teach people (the Sophia reads them) and personal
   // memories stay with the Sophia, who talks to the person.
   const agentScope={actor,requestId:task.input.requestId,conversationId:task.input.conversationId,signal,authorize};
   const officeMemory=memories.filter(item=>item.scope==='organization');
   const officeTools=[...this.services.instructions?.readTools()??[],
    ...(this.services.workspace?memoryCapabilities(this.services.workspace,agentScope,officeMemory.map(item=>item.id),true):[])];
   const office=new CommonCapabilities(agentScope,officeTools);
   const agentShared=new CommonCapabilities(agentScope,[...(storeOriginals?[]:documentCapabilities(documentTools())),...officeTools]);
   const archive=this.services.documents;
   const checkpoints=archive?.treatmentCheckpoints?.(actor);
   const documentScope={actor,requestId:task.input.requestId,conversationId:task.input.conversationId,signal,authorize,background:task.background,beforeVision,checkpoints,
    ...(this.services.documentCatalog?{documentCatalog:()=>this.services.documentCatalog!.get()}:{})};
   // Record Management loads the selected attachments only for a proposal that uses them.
   const recordsService=this.services.records;
   const personContext=this.services.personContext?.(actor,authorize),auditQuery=this.services.auditQuery?.(actor,authorize);
   const caseSearch=this.services.caseSearch?.(actor,authorize);
   // H2 (DETERMINISTIC_SERVICES): the Context Manager and the Audit Inspector as agents (default) or as tools; same id and output.
   const asTools=DETERMINISTIC_SERVICES==='tools';
   const contextManager=personContext?(asTools?contextManagerTool:contextManagerAgent)(personContext):undefined;
   const auditInspector=auditQuery?(asTools?auditInspectorTool:auditInspectorAgent)(auditQuery):undefined;
   const attachmentIds=task.input.documentIds?.length?task.input.documentIds:documents.facts.flatMap(fact=>fact.sources).filter(source=>source.id.startsWith('document:')).map(source=>source.id.slice(9));
   const readRecordAttachments=archive?.recordAttachments?.bind(archive);
   const recordAttachmentInput=!storeOriginals&&recordsService&&readRecordAttachments?{
    documentIds:attachmentIds,
    read:(ids:readonly string[])=>readRecordAttachments(actor,task.input.conversationId,ids,signal),
    continuation:async()=>await recordsService.attachmentContinuation?.(actor,task.input.conversationId)??null,
   }:undefined;
   const records=recordsService&&this.provider?new RecordManagementTurn(recordsService,documentScope,task.input.message,recordAttachmentInput,task.input.documentIds??[]):undefined;
   const documentReferences=documents.facts.flatMap(fact=>fact.sources);
   // Client folder: find documents by the CPF/CNPJ the person typed and open one (its context is built once and kept).
   const consult=archive?.clientContext&&this.services.clientDocuments?clientFolderConsult(this.services.clientDocuments,{clientContext:archive.clientContext.bind(archive)},documentScope,userMessages):[];
   // Each document saved to a client folder (treated or as it is) gets its context with the client in view (whose it
   // is, relation, condition). A background document job waits for this step before publishing its reply. The transcription of the
   // attachments it came from is reused (only its pages); only the analysis is made again. Without that reading, the
   // saved file itself is read.
   const linkContexts=async(delivered:DeliveredDocuments,origin?:(ref:string)=>{parts:{sourceId:string;pages?:number[]}[];reading?:TreatmentReading}|undefined)=>{
    const contextPending:string[]=[],indexPending:string[]=[];
    if(!archive?.clientContext)return {contextPending,indexPending};
    const indexing=Promise.all(delivered.saved.map(async saved=>{
     const contextSignal=task.background?signal:AbortSignal.timeout(executionSettings.documents.processingTimeoutMs);
     const source=saved.ref!==undefined?origin?.(saved.ref):undefined;
     if(source?.reading?.summaryPending)contextPending.push(saved.name);
     try{
      if(source?.reading&&archive.linkClientContext){
       await traceStep('tool','document_context_publish',null,
        ()=>archive.linkClientContext!(actor,saved.id,source.reading!,contextSignal),()=>({output:null}));
       return;
      }
      const parts=source?.parts;
      const reused=parts?.length&&archive.clientContextFromReading?await archive.clientContextFromReading(actor,saved.id,parts,contextSignal).catch(error=>{
       console.warn(JSON.stringify({event:'document.context.reuse_failed',document:saved.id,reason:error instanceof Error?(error as {code?:string}).code??error.constructor.name:'unknown'}));return null;
      }):null;
      if(!parts?.length)console.info(JSON.stringify({event:'document.context.read_again',document:saved.id,reason:'no_origin'}));
      if(reused===null)await archive.clientContext!(actor,saved.id,contextSignal);
     }catch(error){
      if(publicError(error).code==='document_context_index_pending')indexPending.push(saved.name);
      else if(!source?.reading?.summaryPending)contextPending.push(saved.name);
     }
    }));
    if(task.background)await indexing;
    return {contextPending,indexPending};
   };
   // Attachments of this conversation (any type) can be saved as they are to the client's folder.
   const attachments=documents.facts.flatMap(fact=>fact.sources).filter(source=>source.id.startsWith('document:')).map(source=>({id:source.id.slice(9),name:source.label}));
   const folderSave=archive?.openOriginal&&archive.discardOriginal&&this.services.clientDocuments
    ?clientFolderSave({openOriginal:archive.openOriginal.bind(archive),discardOriginal:archive.discardOriginal.bind(archive)},this.services.clientDocuments,
      {...documentScope,conversationId:task.input.conversationId},attachments,userMessages,id=>savedOriginals.add(id),
      async delivered=>{if(!storeOriginals)await linkContexts(delivered,ref=>({parts:[{sourceId:ref}]}));}):null;
   const readDocument=(id:string)=>archive!.qualityInput(actor,task.input.conversationId,id,signal);
   const quality=!storeOriginals&&this.provider&&archive?.qualityInput
    ?documentQualityAgent(this.provider,documentScope,documentReferences,readDocument,progress):null;
   const preparedDocuments=this.services.preparedDocuments;
   const holderReviewShown=(requestId:string)=>context.messages.some(message=>
    message.role==='assistant'&&message.requestId===requestId&&message.reply?.kind!=='error');
   const preparation=!storeOriginals&&this.provider&&archive?.qualityInput&&preparedDocuments
    ?documentPreparationAgent(this.provider,{...documentScope,holderReviewShown},documentReferences,readDocument,
      (...args)=>preparedDocuments.stage(...args),userMessages,progress,
      {retain:id=>retainedOriginals.add(id),prepared:id=>preparedOriginals.add(id)},
      this.services.clientDocuments?async(owner,cpf,files,target)=>{
       const delivered=await this.services.clientDocuments!.deliverPrepared(owner,cpf,files.map((file,index)=>({name:file.name,bytes:file.bytes,ref:String(index),...(file.category?{category:file.category}:{})})),target);
       // The reading of the attachments becomes the context of each prepared document, only with its own pages.
       const contextStatus=await linkContexts(delivered,ref=>files[Number(ref)]);
       return {...delivered,...contextStatus};
      }:undefined,
      this.services.clientDocuments?(owner,name)=>this.services.clientDocuments!.clientsByName(owner,name):undefined,
      // Files of the batch that need no treatment are stored as they are, like the save tool does.
      archive?.openOriginal&&archive.discardOriginal&&this.services.clientDocuments?async(_owner,cpf,files,target)=>{
       const {result,unavailable}=await saveOriginals({openOriginal:archive.openOriginal!.bind(archive),discardOriginal:archive.discardOriginal!.bind(archive)},this.services.clientDocuments!,
        {...documentScope,conversationId:task.input.conversationId},attachments,files,cpf,id=>savedOriginals.add(id),async delivered=>{await linkContexts(delivered,ref=>({parts:[{sourceId:ref}]}));},target);
       return {client:result.client,saved:result.saved,failed:result.failed,unavailable};
      }:undefined,
      this.services.clientDocuments?.clientByDocument?(owner,cpf)=>this.services.clientDocuments!.clientByDocument!(owner,cpf):undefined,
      archive.summarizeTreatment?(extraction,kind,qualityPoints,work)=>archive.summarizeTreatment!(extraction,kind,signal,authorize,checkpoints,qualityPoints,work):undefined,
      this.services.clientDocuments?(owner,cpf,target)=>this.services.clientDocuments!.place(owner,cpf,target):undefined,
      archive.readCase?(bytes,extraction,report)=>archive.readCase!(bytes,extraction,signal,authorize,checkpoints,report):undefined):null;
   // Other requests of this conversation still being worked on, in parallel with this one.
   const pending=(prepared.pendingRequests??[]).filter(item=>typeof item.requestId==='string'&&item.requestId!==task.input.requestId).slice(0,5);
   const conversations=this.services.conversations;
   const requestTools=pending.length?requestCapabilities(pending,{
    cancel:conversations.cancel?id=>conversations.cancel!(actor,task.input.conversationId,id):undefined,
    wait:conversations.waitFor?id=>conversations.waitFor!(actor,task.input.conversationId,id,signal):undefined,
   },authorize):[];
   mark('setup');
   const answer=await this.flow.run({actor,input:task.input,context,signal,authorize,progress,
    facts:[organizationFacts(organization),...(pending.length?[{text:JSON.stringify({pendingRequests:pending.map(item=>({requestId:item.requestId,request:item.text})),
     instruction:'Pedidos desta conversa ainda em andamento, em paralelo com este; cada um terá a própria resposta quando terminar. Não refaça nenhum deles. Se a pessoa perguntar pelo andamento, diga que ainda está em curso e que você avisa ao terminar. Para cancelar a pedido da pessoa, use request_cancel. Se o pedido atual depender do resultado de um deles, use request_wait antes de continuar.'}),
     sources:pending.map(item=>({id:'request:'+item.requestId,label:'Pedido em andamento'}))}]:[]),...knowledge.pendingFact(),...(teaching?[{text:JSON.stringify({proceduralMemory:{id:teaching.id,understanding:teaching.understanding},instruction:'Treinamento guardado neste chat. Use teaching_update para propor uma revisão. A proposta precisa de confirmação em um turno posterior.'}),sources:[{id:'teaching:'+teaching.id,label:'Memória de procedimento desta conversa'}]}]:[]),...documents.facts,...attachmentsOfMessage(task.input.documentIds??[]),...memories.map(item=>({text:JSON.stringify({confirmedMemory:{id:item.id,scope:item.scope??'personal',content:item.content,truncated:item.truncated??false}}),sources:[{id:'memory:'+item.id,label:item.scope==='organization'?'Memória do escritório':'Memória pessoal confirmada'}]}))],
    saveSummary:(text,through,previous)=>this.services.conversations.saveSummary(actor,task.input.conversationId,text,through,previous),
    specialists:[
     ...requestTools,
     ...knowledge.tools(),
     ...(records&&this.provider?[records.agent(this.provider,recordAdapters({defaultUnit:organization.unit}),
       [this.services.recordSearch?.(actor,authorize),this.services.clientContext?.(actor,authorize),caseSearch],{common:office,memory:officeMemory})]:[]),
     ...(this.services.recordSearch?[this.services.recordSearch(actor,authorize)]:[]),
     ...(this.services.recordStatistics?[this.services.recordStatistics(actor,authorize)]:[]),
     ...(caseSearch?[caseSearch]:[]),
     ...(this.services.pleadingStatus?[this.services.pleadingStatus(actor,authorize,task.input.conversationId)]:[]),
     ...(contextManager?[contextManager]:this.services.clientContext?[this.services.clientContext(actor,authorize)]:[]),
     ...(auditInspector?[auditInspector]:[]),
     ...(quality?[quality]:[]),
     ...(preparation?[longRun(preparation)]:[]),
     ...consult,
     ...(folderSave?[longRun(folderSave)]:[]),
     ...shared.forSophia(),
     // Experiment A/B (ORGANIZATION_ARCHITECTURE): the agent (A, default) or its tools straight to the Sophia (B).
     ...(ORGANIZATION_ARCHITECTURE==='tools'?organizationalTools(organization,authorize,this.services.organization?{reader:this.services.organization,authId:task.authId,history:context}:undefined)
      :this.provider?[organizationalKnowledgeAgent(this.provider,organization,signal,authorize,this.services.organization?{reader:this.services.organization,authId:task.authId,history:context}:undefined,agentShared,officeMemory)]:[]),
     {id:'conversation_history',kind:'tool',description:'Buscar uma expressao no historico desta conversa. E uma ferramenta de consulta, nao um agente.',
      run:async query=>{
       const records=await this.services.conversations.search(actor,task.input.conversationId,query);
       return {specialistId:'conversation_history',text:JSON.stringify(records),sources:records.map(item=>({id:'message:'+item.id,label:'Historico desta conversa'})),sourceMessageIds:records.map(item=>item.id)};
      }},
    ],
   });
   mark('flow');
   const knowledgeResult=knowledge.complete(answer);
   const result=knowledge.event?knowledgeResult:records?.complete(knowledgeResult,task.input.purpose==='voice')??knowledgeResult;
   const before=[...intentUsage,...documents.usage];
   result.usage=[...before,...result.usage??[]];
   result.inputTokens+=before.reduce((total,item)=>total+item.inputTokens,0);result.outputTokens+=before.reduce((total,item)=>total+item.outputTokens,0);
   signal.throwIfAborted();
   // A confirmed training keeps the chat attachments it came from as its files: they go to Backblaze first (best effort; one
   // whose original already expired stays out, its content is in the text).
   const teachingSource=prepared.pendingKnowledge;
   if(knowledge.event?.kind==='confirm'&&teachingSource?.operation==='create_training'&&archive?.archive){
    for(const id of teachingSource.documentIds??[])await archive.archive(actor,id,task.input.conversationId,task.input.requestId,signal,authorize).catch(error=>{
     signal.throwIfAborted();console.warn(JSON.stringify({event:'training.source.archive_failed',document:id,reason:publicError(error).code}));});
   }
   // finish revalidates access and writes the reply and execution audit in the same transaction.
   try{
    await progress?.({stage:'finishing'});
    await this.services.conversations.finish(actor,task.input,result,knowledge.event,result.reply?.recordChange?records?.proposal?.data:undefined,attempt);
    return result;
   }catch(error){
    const code=publicError(error).code;
    if(knowledge.event?.kind!=='confirm'||!result.reply||!['knowledge_conflict','knowledge_proposal_conflict','access_denied','training_not_found'].includes(code))throw error;
    const text=code==='access_denied'?'Essa proposta precisa da confirmação de alguém com a permissão Treinar a Sophia.':
      'Essa proposta mudou desde que foi apresentada. Vamos revisar a versão atual antes de confirmar.';
    const declined={...result,text,reply:{...result.reply,kind:'clarify' as const,text}};
    await this.services.conversations.finish(actor,task.input,declined,undefined,undefined,attempt);
    return declined;
   }
  }catch(error){
   // A passing failure before any model call: the one new attempt, silent, instead of the failure (fase 3). The database
   // refuses it when a model was already called, the request already ended (cancelled included) or it was tried again.
   const code=publicError(error).code;
   if(!task.background&&RETRYABLE_RUN_FAILURES.has(code)&&!signal.aborted&&await this.services.conversations.claimRetry?.(actor,task.input).catch(()=>false))
    throw new ServiceError('run_retry',503);
   // With the token: an attempt that lost the request to another never writes its failure over it.
   try{await this.services.conversations.fail(actor,task.input,task.background?documentRunNotice(code):billingNotice(code),code,attempt);}catch{ /* Refusal or a concurrent completion must not mask the original failure. */ }
   throw signal.aborted?new ServiceError('run_timeout',504):publicError(error);
  }finally{
   clearTimeout(timer);
   mark('total');
   console.info(JSON.stringify({event:'run.timing',requestId:task.input.requestId,...phases}));
   try{
    // Originals stay on the private volume until they are prepared or saved to a client folder (or the daily cleanup),
    // so a file can be saved in a later message, after the person gives the CPF.
    const discard=new Set([...preparedOriginals,...savedOriginals]);
    for(const id of retainedOriginals)discard.delete(id);
    await this.services.documents?.discardProcessed(actor,[...discard]);
   }catch{ /* Scheduled cleanup handles files left behind after a failed removal. */ }
  }
 }
}

/**
 * Tools over the other requests of the conversation still in progress: cancel one at the person's request, or wait for
 * one whose result the current request depends on. Only the ids listed to the model are accepted.
 */
export function requestCapabilities(pending:readonly {requestId:string}[],actions:{cancel?:(id:string)=>Promise<boolean>;wait?:(id:string)=>Promise<string|null>},authorize:()=>Promise<void>){
 const ids=pending.map(item=>item.requestId) as [string,...string[]];
 const schema=z.object({requestId:z.enum(ids).describe('ID de um pedido em andamento listado em pendingRequests.')}).strict();
 const parse=(request:string)=>{let value:unknown;try{value=JSON.parse(request);}catch{throw new ServiceError('invalid_request',400);}
  const input=schema.safeParse(value);if(!input.success)throw new ServiceError('invalid_request',400);return input.data.requestId;};
 const tools=[];
 if(actions.cancel)tools.push({id:'request_cancel',kind:'tool' as const,requestSchema:schema,
  description:'Cancelar, a pedido da pessoa, um pedido desta conversa ainda em andamento. A resposta daquele pedido passa a ser o aviso de cancelamento.',
  async run(request:string){const id=parse(request);await authorize();const cancelled=await actions.cancel!(id);
   return {specialistId:'request_cancel',text:JSON.stringify({requestId:id,cancelled,note:cancelled?'Pedido cancelado.':'Esse pedido já tinha terminado.'}),sources:[]};}});
 if(actions.wait)tools.push({id:'request_wait',kind:'tool' as const,requestSchema:schema,
  description:'Esperar terminar um pedido desta conversa em andamento, quando o pedido atual depende do resultado dele, e receber a resposta dele.',
  async run(request:string){const id=parse(request);await authorize();const reply=await actions.wait!(id);
   return {specialistId:'request_wait',text:JSON.stringify(reply===null?{requestId:id,failed:true,note:'Esse pedido não foi concluído.'}:{requestId:id,reply}),sources:[]};}});
 return tools;
}

/**
 * Two or more attachments in one message may be of different people, and none of them has a client yet: told to the
 * Sophia with the attachments, so each person is answered only with their own document (ponto 1, ressalva da opção A).
 */
export function attachmentsOfMessage(documentIds:readonly string[]){
 if(documentIds.length<2)return [];
 return [{text:JSON.stringify({attachmentsOfThisMessage:documentIds.length,instruction:'Os anexos desta mensagem podem ser de pessoas diferentes. Para cada pessoa, use só o anexo dela (o titular aparece no resumo de cada um) e cite esse anexo. Se não estiver claro de quem é um anexo ou a qual anexo a pergunta se refere, pergunte antes de responder.'}),
  sources:[{id:'attachments:message',label:'Anexos desta mensagem'}]}];
}
