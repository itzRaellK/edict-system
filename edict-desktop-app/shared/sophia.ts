/** Public transport contract. Credentials remain in Electron's main process. */
export interface SophiaReply {
  recordChange?:RecordChange;
  documents?:SophiaDocument[];
  retrievedDocuments?:SophiaDocument[];
  preparedDocuments?:PreparedSophiaDocument[];
  knowledgePreview?:string;
  training?:{id:string;title:string;skillCount:number};
  memorySuggestions?:{id:string;content:string;scope?:MemoryScope}[];
  /** Voice: the window to choose or drop files opens for this client and action, already confirmed with the person. */
  requestFiles?:VoiceFileRequest;
  /** Voice: the person said goodbye; the voice conversation ends after this reply is spoken. */
  endConversation?:true;
  version: 1; conversationId: string; requestId: string;
  kind: 'reply' | 'clarify' | 'unavailable' | 'handoff_draft' | 'error';
  text: string; sources: {id:string;label:string}[];
  handoff: {status:'draft';recipientName:string;summary:string;sourceMessageIds:string[]}|null;
}
export interface RecordChange {
  entity:string;
  operation:'create'|'update'|'inactivate'|'reactivate'|'delete';
  title:string;
  /** Name of the action when it is more than the operation (a lead converted into a client). */
  action?:string;
  details:{label:string;value:string}[];
  /** Batch: one card per record. blocked is never written; notice is informative; result arrives after the decision. */
  items?:RecordChangeItem[];
  state:'pending'|'applied'|'discarded';
}
export interface RecordChangeItem {
  key:string;title:string;details:{label:string;value:string}[];
  blocked:string|null;notice:string|null;result:'applied'|'failed'|'skipped'|null;error:string|null;
}
/** skip: keys of batch items the person took out before confirming. */
export interface RecordChangeDecision {conversationId:string;requestId:string;decision:'apply'|'discard';skip?:string[]}
export interface VoiceFileRequest {client:string;action:'treat'|'store'}
/** area 'client': a document of a client folder, downloaded through the folder's streaming download. */
export interface SophiaDocument {id:string;name:string;mimeType:string;bytes:number;state:string;coverage:string;retention?:'chat'|'archive';area?:'client';thumbnail?:boolean}
export interface PreparedSophiaDocument {id:string;name:string;sourcePages:number[];saved?:boolean}
export interface PreparedBatchLocator {conversationId:string;requestId:string}
export interface PreparedLocator extends PreparedBatchLocator {id:string}
export interface StoredSophiaMessage {documents?:SophiaDocument[];id:string;requestId:string;turn:number;role:'user'|'assistant';text:string;createdAt:string;reply:SophiaReply|null;backgroundProcessing?:true}
export interface ConversationPage {items:{id:string;title:string;folderId?:string|null;updatedAt:string}[];nextCursor:string|null}
export type MemoryScope='personal'|'organization';
export interface MemoryRecord {id:string;ownerId?:string;scope?:MemoryScope;truncated?:boolean;content:string;sourceConversationId:string|null;confirmed:boolean;status:string;updatedAt:string}
export interface TrainingRecord {id:string;title:string;skillCount:number;publishedCount:number;published?:boolean;updatedAt:string}
export interface TrainingDetail {
 id:string;title:string;understanding:string;questions:string[];revision:string;
 skills:{id:string;name:string;kind:'common'|'procedure';content:string;published:boolean}[];
}
export interface SkillRecord {id:string;name:string;trainingTitle?:string;published:boolean;updatedAt:string}
export interface SkillDetail {id:string;name:string;content:string;revision:string}
export type KnowledgeEdit={id:string;revision:string;name?:string;content?:string};
type KnowledgeQuery={offset?:number;search?:string;state?:'confirmed'|'pending'};
export interface SophiaFolderRecord {id:string;name:string;updatedAt:string}
export interface ConversationDetail {folderId?:string|null;memoryStates?:{id:string;status:string;confirmed:boolean}[];id:string;title:string;updatedAt:string;activeRequestId:string|null;activeRequestIds?:string[];messages:StoredSophiaMessage[];beforeTurn:number|null}
export interface SophiaProgress {
  sequence:number;
  stage:'preparing'|'opening_document'|'reading_document'|'checking_document'|'consolidating'|'saving_documents'|'consulting'|'responding'|'finishing';
  pages?:{completed:number;total:number};
  /** The capability running now (tool or agent id). */
  activity?:string;
  files?:{completed:number;total:number};
}
export interface SophiaRun {progress?:SophiaProgress;requestId:string;status:'waiting'|'active'|'completed'|'failed';background?:true;result?:{text:string;reply?:SophiaReply};error?:string}
export interface SophiaDocumentTask {
  kind:'document_processing';requestId:string;conversationId:string;name:string|null;fileCount:number;
  createdAt:string;finishedAt:string|null;status:SophiaRun['status'];progress?:SophiaProgress;
}
export type SophiaResult<T> = {ok:true;data:T}|{ok:false;code:string};
export interface SophiaBridge {
  /** The file itself goes to the preload, which streams it from disk (or sends the bytes of pasted content). */
  uploadDocument(input:{documentId:string;file:File;mode:'chat';conversationId:string}):Promise<SophiaResult<SophiaDocument>>;
  downloadDocument(input:{id:string}|PreparedLocator):Promise<SophiaResult<{name:string;mimeType:string;bytes:Uint8Array}>>;
  folders(input?:{after?:string;search?:string;offset?:number}):Promise<SophiaResult<{items:SophiaFolderRecord[];nextCursor:string|null;nextOffset?:number|null}>>;
  saveFolder(input:{id:string;name:string}):Promise<SophiaResult<SophiaFolderRecord>>;
  deleteFolder(input:{id:string}):Promise<SophiaResult<null>>;
  saveWorkspace(input:{conversationId:string;folderId?:string|null}):Promise<SophiaResult<{id:string;title:string;folderId:string|null;updatedAt:string}>>;
  getMemory(input:{id:string}):Promise<SophiaResult<MemoryRecord>>;
  memories(input?:{after?:string;search?:string;scope?:MemoryScope;state?:'confirmed'|'pending'}):Promise<SophiaResult<{items:MemoryRecord[];nextCursor:string|null}>>;
  saveMemory(input:{id:string;scope?:MemoryScope;content:string;sourceConversationId?:string|null;previousContent?:string}):Promise<SophiaResult<MemoryRecord>>;
  setMemory(input:{id:string;action:'confirm'|'forget'}):Promise<SophiaResult<MemoryRecord>>;
  trainings(input?:KnowledgeQuery):Promise<SophiaResult<{items:TrainingRecord[];nextOffset:number|null}>>;
  getTraining(input:{id:string}):Promise<SophiaResult<TrainingDetail>>;
  saveTraining(input:KnowledgeEdit):Promise<SophiaResult<{updatedAt:string}>>;
  skills(input?:KnowledgeQuery):Promise<SophiaResult<{items:SkillRecord[];nextOffset:number|null}>>;
  getSkill(input:{id:string}):Promise<SophiaResult<SkillDetail>>;
  saveSkill(input:KnowledgeEdit):Promise<SophiaResult<{updatedAt:string}>>;
  createTraining(input:{id:string;name:string;content:string}):Promise<SophiaResult<{id:string;updatedAt:string}>>;
  createSkill(input:{id:string;name:string;content:string}):Promise<SophiaResult<{id:string;updatedAt:string}>>;
  deleteTraining(input:{id:string}):Promise<SophiaResult<null>>;
  deleteSkill(input:{id:string}):Promise<SophiaResult<null>>;
  list(input?:{after?:string}):Promise<SophiaResult<ConversationPage>>;
  get(input:{conversationId:string;beforeTurn?:number}):Promise<SophiaResult<ConversationDetail>>;
  submit(input:{conversationId:string;requestId:string;message:string;documentIds?:string[];purpose?:'training'|'voice';documentAction?:'treat'|'store';provider?:string}):Promise<SophiaResult<SophiaRun>>;
  /** Model providers the chat can choose, and the backend default. */
  providers():Promise<SophiaResult<SophiaProviders>>;
  documentTasks?():Promise<SophiaResult<{items:SophiaDocumentTask[]}>>;
  status(input:{conversationId:string;requestId:string;wait?:boolean;after?:number}):Promise<SophiaResult<SophiaRun>>;
  decideRecordChange(input:RecordChangeDecision):Promise<SophiaResult<{change:RecordChange}>>;
  /** Historical bridge name; permanently deletes the owner’s chats. */
  inactivate(input:{conversationId:string}|{conversationIds:string[]}):Promise<SophiaResult<null>>;
}
/** A model provider offered in the chat (id and visible name only). */
export interface SophiaProviders {default:string;providers:{id:string;label:string}[]}
export type SophiaOperation = Exclude<keyof SophiaBridge,'uploadDocument'|'downloadDocument'>;
const uuid = (value:unknown):value is string => typeof value==='string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
export function sophiaRequest(operation:SophiaOperation,input:unknown):{path:string;method:'GET'|'POST';body?:string}|null {
  if(operation==='documentTasks')return input===undefined?{path:'/v1/sophia/document-tasks',method:'GET'}:null;
  if(input!==undefined && (!input || typeof input!=='object' || Array.isArray(input)))return null;
  const value=(input??{}) as Record<string,unknown>;
  if(operation==='decideRecordChange'){
    const {conversationId,requestId,decision,skip}=value;
    const keys=Object.keys(value);
    if(!uuid(conversationId)||!uuid(requestId)||decision!=='apply'&&decision!=='discard'||keys.some(key=>!['conversationId','requestId','decision','skip'].includes(key)))return null;
    if(skip!==undefined&&(!Array.isArray(skip)||skip.length>50||skip.some(key=>typeof key!=='string'||!/^\d{1,8}$/.test(key))))return null;
    return {method:'POST',path:`/v1/sophia/conversations/${conversationId}/record-changes/${requestId}`,body:JSON.stringify(skip?.length?{decision,skip}:{decision})};
  }
  const allowed:Record<Exclude<SophiaOperation,'decideRecordChange'|'documentTasks'>,string[]>={folders:['after','search','offset'],saveFolder:['id','name'],deleteFolder:['id'],saveWorkspace:['conversationId','folderId'],getMemory:['id'],memories:['after','search','scope','state'],saveMemory:['id','scope','content','sourceConversationId','previousContent'],setMemory:['id','action'],trainings:['offset','search','state'],getTraining:['id'],saveTraining:['id','name','content','revision'],skills:['offset','search','state'],getSkill:['id'],saveSkill:['id','name','content','revision'],createTraining:['id','name','content'],createSkill:['id','name','content'],deleteTraining:['id'],deleteSkill:['id'],list:['after'],get:['conversationId','beforeTurn'],submit:['conversationId','requestId','message','documentIds','purpose','documentAction','provider'],providers:[],status:['conversationId','requestId','wait','after'],inactivate:['conversationId','conversationIds']};
  if(!allowed[operation] || Object.keys(value).some(key=>!allowed[operation].includes(key)))return null;
  const post=(path:string,body:unknown)=>({path,method:'POST' as const,body:JSON.stringify(body)});
  const catalog=operation==='trainings'||operation==='skills';
  if(operation==='folders'||operation==='memories'||catalog){
    if(value.after!==undefined&&(typeof value.after!=='string'||value.after.length>300))return null;
    if(value.search!==undefined&&(typeof value.search!=='string'||value.search.length>200))return null;
    if(value.offset!==undefined&&(!Number.isSafeInteger(value.offset)||(value.offset as number)<0||(value.offset as number)>(catalog?2147483647:100000)))return null;
    if(operation==='folders'&&value.after&&value.search!==undefined)return null;
    if(value.scope!==undefined&&!['personal','organization'].includes(value.scope as string))return null;
    if(value.state!==undefined&&!['confirmed','pending'].includes(value.state as string))return null;
    const query=new URLSearchParams();if(value.offset!==undefined)query.set('offset',String(value.offset));if(value.after)query.set('after',value.after as string);if(value.search!==undefined)query.set('search',value.search as string);
    if(value.scope!==undefined)query.set('scope',value.scope as string);if(value.state!==undefined)query.set('state',value.state as string);
    return {path:'/v1/sophia/'+operation+(query.size?'?'+query:''),method:'GET'};
  }
  if(operation==='getMemory')return uuid(value.id)?{path:'/v1/sophia/memories/'+value.id,method:'GET'}:null;
  if(operation==='getTraining'||operation==='getSkill'){
    const resource=operation==='getTraining'?'trainings':'skills';
    return uuid(value.id)?{path:'/v1/sophia/'+resource+'/'+value.id,method:'GET'}:null;
  }
  if(operation==='createTraining'||operation==='createSkill'){
    const {id,name,content}=value;
    if(!uuid(id)||typeof name!=='string'||!name.trim()||name.trim().length>120||typeof content!=='string'||!content.trim())return null;
    return post('/v1/sophia/'+(operation==='createTraining'?'trainings':'skills'),{id,name,content});
  }
  if(operation==='deleteTraining'||operation==='deleteSkill'){
    return uuid(value.id)?post('/v1/sophia/'+(operation==='deleteTraining'?'trainings':'skills')+'/'+value.id+'/delete',{}):null;
  }
  if(operation==='saveTraining'||operation==='saveSkill'){
    const {id,name,content,revision}=value;
    if(!uuid(id)||typeof revision!=='string'||revision.length>40||!Number.isFinite(Date.parse(revision))
      ||name===undefined&&content===undefined||name!==undefined&&(typeof name!=='string'||!name.trim()||name.trim().length>120)
      ||content!==undefined&&(typeof content!=='string'||!content.trim()))return null;
    const resource=operation==='saveTraining'?'trainings':'skills';
    return post('/v1/sophia/'+resource+'/'+id,{name,content,revision});
  }
  if(operation==='saveFolder')return uuid(value.id)&&typeof value.name==='string'&&!!value.name.trim()&&value.name.length<=60?post('/v1/sophia/folders',value):null;
  if(operation==='deleteFolder')return uuid(value.id)?post('/v1/sophia/folders/'+value.id+'/delete',{}):null;
  if(operation==='saveMemory')return (value.scope===undefined||['personal','organization'].includes(value.scope as string))&&uuid(value.id)&&typeof value.content==='string'&&!!value.content.trim()&&value.content.length<=32000&&(value.previousContent===undefined||typeof value.previousContent==='string'&&value.previousContent.length<=32000)&&(value.sourceConversationId==null||uuid(value.sourceConversationId))?post('/v1/sophia/memories',value):null;
  if(operation==='setMemory')return uuid(value.id)&&['confirm','forget'].includes(value.action as string)?post('/v1/sophia/memories/'+value.id+'/state',{action:value.action}):null;
  if(operation==='saveWorkspace'){
    if(!uuid(value.conversationId)||value.folderId!==undefined&&value.folderId!==null&&!uuid(value.folderId))return null;
    const {conversationId,...body}=value;return post('/v1/sophia/conversations/'+conversationId+'/workspace',body);
  }
  if(operation==='providers')return {path:'/v1/sophia/providers',method:'GET'};
  if(operation==='list') {
    if(value.after!==undefined && (typeof value.after!=='string' || value.after.length>300))return null;
    return {path:'/v1/sophia/conversations'+(value.after?'?after='+encodeURIComponent(value.after as string):''),method:'GET'};
  }
  if(operation==='inactivate'&&value.conversationIds!==undefined){
    const ids=value.conversationIds;
    if(value.conversationId!==undefined||!Array.isArray(ids)||!ids.length||ids.length>1000||ids.some(id=>!uuid(id))||new Set(ids).size!==ids.length)return null;
    return {path:'/v1/sophia/conversations/delete',method:'POST',body:JSON.stringify({conversationIds:ids})};
  }
  if(!uuid(value.conversationId))return null;
  if(operation==='get') {
    if(value.beforeTurn!==undefined && (!Number.isSafeInteger(value.beforeTurn) || (value.beforeTurn as number)<1))return null;
    return {path:'/v1/sophia/conversations/'+value.conversationId+(value.beforeTurn?'?beforeTurn='+value.beforeTurn:''),method:'GET'};
  }
  if(operation==='inactivate')return {path:'/v1/sophia/conversations/'+value.conversationId+'/delete',method:'POST'};
  if(!uuid(value.requestId))return null;
  if(operation==='status'){
    if(value.wait!==undefined&&typeof value.wait!=='boolean')return null;
    const after=value.after;
    if(after!==undefined&&(typeof after!=='number'||!Number.isInteger(after)||after<0||after>9999999999))return null;
    return {path:'/v1/sophia/runs/'+value.requestId+'?conversationId='+value.conversationId
      +(value.wait===false?'':'&wait=true')+(after===undefined?'':'&after='+after),method:'GET'};
  }
  if(value.purpose!==undefined&&value.purpose!=='training'&&value.purpose!=='voice')return null;
  if(value.provider!==undefined&&(typeof value.provider!=='string'||!/^[a-z]{2,20}$/.test(value.provider)))return null;
  if(value.documentAction!==undefined&&(value.documentAction!=='treat'&&value.documentAction!=='store'||!value.documentIds))return null;
  if(value.documentIds!==undefined&&(!Array.isArray(value.documentIds)||!value.documentIds.length||value.documentIds.length>20||value.documentIds.some(id=>!uuid(id))||new Set(value.documentIds).size!==value.documentIds.length))return null;
  if(typeof value.message!=='string' || !value.message.trim()&&!value.documentIds || value.message.trim().length>12000)return null;
  return {path:'/v1/sophia/runs',method:'POST',body:JSON.stringify({...value,message:value.message.trim()})};
}
