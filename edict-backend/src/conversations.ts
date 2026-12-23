import {withRetry} from './retry.js';
import type {KnowledgeEvent,KnowledgeProposal} from './agents/knowledge.js';
import type pg from 'pg';
import {backgroundDocumentRun,RunInputSchema,type Actor,type DocumentProcessingTask,type RunInput,type RunResult,type RunTask} from './contracts.js';
import type { ConversationContext, StoredMessage, SourceReference } from './agents/sophia-contract.js';
import {parseOrganization,type OrganizationContext} from './organization.js';
import { ServiceError,publicError } from './errors.js';
import { executionSettings } from './settings.js';

export interface ConversationSummary {id:string;title:string;updatedAt:string}
/** Another request of the same conversation still being worked on (no reply yet). */
export interface PendingRequest {requestId:string;turn:number;text:string}
const message = (row:Record<string,any>):StoredMessage => ({
  id:row.id,requestId:row.request_id,turn:row.turn_index,role:row.role,text:row.content,
  ...(row.background_processing?{backgroundProcessing:true as const}:{}),
  ...(row.documents?.length?{documents:row.documents}:{}),createdAt:new Date(row.created_at).toISOString(),reply:row.response?.reply??null,
});
type StoredRun={result:(RunResult&{recordCommand?:unknown})|null;activeUntil:number|null};
function publicResult<T extends StoredRun>(run:T):T {
  if(!run.result||!Object.hasOwn(run.result,'recordCommand'))return run;
  const {recordCommand:_,...result}=run.result;
  return {...run,result};
}
export class Conversations {
  constructor(private readonly database:pg.Pool) {}
  private async owned(client:Pick<pg.Pool,'query'>,actor:Actor,id:string,lock=false) {
    const result=await client.query(`SELECT * FROM sophia.conversations WHERE id=$1 AND owner_id=$2 AND status='active'${lock?' FOR UPDATE':''}`,[id,actor.id]);
    if(!result.rows[0])throw new ServiceError('conversation_not_found',404);
    return result.rows[0];
  }
  async list(actor:Actor,after?:string) {
    let cursor:{updatedAt:string;id:string}|null=null;
    if(after){
      try{cursor=JSON.parse(Buffer.from(after,'base64url').toString());}
      catch{throw new ServiceError('invalid_cursor',400);}
      if(!cursor||! /^[0-9a-f-]{36}$/i.test(cursor.id)||!Number.isFinite(Date.parse(cursor.updatedAt)))throw new ServiceError('invalid_cursor',400);
    }
    const result=await this.database.query(
      `SELECT id,title,folder_id,updated_at,updated_at::text AS cursor_time FROM sophia.conversations WHERE owner_id=$1 AND status='active'
       AND ($2::timestamptz IS NULL OR (updated_at,id)<($2::timestamptz,$3::uuid))
       ORDER BY updated_at DESC,id DESC LIMIT 101`,[actor.id,cursor?.updatedAt??null,cursor?.id??null]);
    const rows=result.rows.slice(0,100),last=rows.at(-1);
    return {items:rows.map(row=>({id:row.id,title:row.title,folderId:row.folder_id,updatedAt:new Date(row.updated_at).toISOString()})),
      nextCursor:result.rows.length>100&&last?Buffer.from(JSON.stringify({updatedAt:last.cursor_time,id:last.id})).toString('base64url'):null};
  }
  async get(actor:Actor,id:string,before?:number) {
    // Requests still without a reply, oldest first. The newest is kept apart for older clients.
    const found=await this.database.query(`SELECT c.*,coalesce((SELECT jsonb_agg(u.request_id ORDER BY u.turn_index) FROM sophia.messages u WHERE u.conversation_id=c.id AND u.role='user' AND u.status='active'
      AND NOT EXISTS(SELECT 1 FROM sophia.messages a WHERE a.conversation_id=u.conversation_id AND a.request_id=u.request_id AND a.role='assistant')),'[]'::jsonb) AS active_request_ids
      FROM sophia.conversations c WHERE c.id=$1 AND c.owner_id=$2 AND c.status='active'`,[id,actor.id]);
    const conversation=found.rows[0];
    if(!conversation)throw new ServiceError('conversation_not_found',404);
    const result=await this.database.query(
      `SELECT m.*,coalesce(attached.items,'[]'::jsonb) AS documents FROM sophia.messages m
       LEFT JOIN LATERAL (SELECT jsonb_agg(jsonb_build_object('id',v.id,'name',v.name,'mimeType',v.mime_type,'bytes',v.byte_size,'state',v.processing_state,'coverage',v.coverage,'retention',v.retention) ORDER BY md.position) AS items
         FROM documents.message_documents md JOIN documents.document_overview v ON v.id=md.document_id
         WHERE md.message_id=m.id AND md.status='active' AND (v.owner_id=$4 OR v.scope='organization')) attached ON true
       WHERE m.conversation_id=$1 AND m.status='active' AND ($2::integer IS NULL OR m.turn_index<$2)
       ORDER BY m.turn_index DESC,(m.role='assistant') DESC LIMIT $3`,[id,before??null,executionSettings.agents.historyPageSize+1,actor.id]);
    const rows=result.rows.slice(0,executionSettings.agents.historyPageSize);
    if(result.rows.length>rows.length&&rows.at(-1)?.role==='assistant')rows.pop();
    rows.reverse();
    const preparedIds=rows.flatMap(row=>row.response?.reply?.preparedDocuments?.map((item:{id:string})=>item.id)??[]);
    if(preparedIds.length){
      const saved=await this.database.query<{id:string}>(
        "SELECT id FROM documents.document_overview WHERE owner_id=$1 AND id=ANY($2::uuid[]) AND retention='archive' AND original_file_id IS NOT NULL",
        [actor.id,preparedIds]);
      const savedIds=new Set(saved.rows.map(row=>row.id));
      for(const row of rows){
        const files=row.response?.reply?.preparedDocuments;
        if(files)row.response.reply.preparedDocuments=files.map((item:{id:string})=>({...item,saved:savedIds.has(item.id)}));
      }
    }
    const suggestionIds=rows.flatMap(row=>row.response?.reply?.memorySuggestions?.map((item:{id:string})=>item.id)??[]);
    const states=suggestionIds.length?(await this.database.query(`SELECT id,status,confirmed_at FROM sophia.memories WHERE id=ANY($2::uuid[]) AND (owner_id=$1 OR scope='organization')`,[actor.id,suggestionIds])).rows:[];
    return {id,title:conversation.title,folderId:conversation.folder_id,memoryStates:states.map(row=>({id:row.id,status:row.status,confirmed:!!row.confirmed_at})),updatedAt:new Date(conversation.updated_at).toISOString(),
      activeRequestId:(conversation.active_request_ids??[]).at(-1)??conversation.active_request_id??null as string|null,
      activeRequestIds:(conversation.active_request_ids??(conversation.active_request_id?[conversation.active_request_id]:[])) as string[],
      messages:rows.map(message),beforeTurn:result.rows.length>rows.length?rows[0].turn_index:null};
  }
  /**
   * Opening and finishing a request are tried again on a passing failure of the database (retry.ts). Every one is safe to
   * repeat: registering returns the stored request, failing and cancelling do nothing twice (unique reply per request),
   * and a finish that finds its own reply already written is recognised in finish().
   */
  private static readonly RETRIED=new Set(['register_run','register_document_run','register_processing_run','prepare_run','finish_run','finish_knowledge_run','fail_run','get_run_result','mark_model_started','claim_retry']);
  private async rpc<T>(name:string,args:unknown[],onAttempt?:(attempt:number)=>void):Promise<T>{
    const calls:Record<string,string>={register_processing_run:'$1,$2,$3,$4,$5,$6::uuid[]',register_document_run:'$1,$2,$3,$4,$5,$6::uuid[]',register_run:'$1,$2,$3,$4,$5',prepare_run:'$1,$2,$3,$4,$5,$6',
      finish_run:'$1,$2,$3,$4,$5,$6',cancel_run:'$1,$2,$3,$4',finish_knowledge_run:'$1,$2,$3,$4,$5,$6,$7',fail_run:'$1,$2,$3,$4,$5,$6,$7',mark_model_started:'$1,$2,$3,$4,$5',claim_retry:'$1,$2,$3,$4',get_run_result:'$1,$2,$3,$4',save_run_summary:'$1,$2,$3,$4,$5,$6'};
    if(!Object.hasOwn(calls,name))throw new ServiceError('invalid_request',400);
    const call=async(attempt:number)=>{onAttempt?.(attempt);return (await this.database.query(`SELECT sophia.${name}(${calls[name]}) AS data`,args)).rows[0].data as T;};
    try{
      if(!Conversations.RETRIED.has(name))return await call(1);
      return await withRetry(call,{onRetry:(attempt,error)=>console.warn(JSON.stringify({event:'database.retry',operation:name,attempt,code:(error as {code?:string})?.code??null}))});
    }catch(error){throw publicError(error);}
  }
  async register(actor:Actor,input:RunInput){
    return publicResult(await this.rpc<StoredRun&{created:boolean}>(backgroundDocumentRun(input)?'register_processing_run':input.documentIds?.length?'register_document_run':'register_run',
      [actor.authId,actor.id,input.conversationId,input.requestId,input.message,...(input.documentIds?.length?[input.documentIds]:[])]));
  }
  async backgroundTask(job:DocumentProcessingTask):Promise<RunTask|null>{
    const {rows}=await this.database.query<{message:string;documents:string[];visual_attachments:boolean}>(`
      SELECT u.content AS message,attachments.documents,attachments.visual_attachments
      FROM sophia.messages u JOIN sophia.conversations c ON c.id=u.conversation_id
      CROSS JOIN LATERAL (
        SELECT array_agg(md.document_id ORDER BY md.position) AS documents,
          coalesce(bool_or(d.mime_type='application/pdf' OR d.mime_type LIKE 'image/%'),false) AS visual_attachments
        FROM documents.message_documents md JOIN documents.document_overview d ON d.id=md.document_id AND d.owner_id=c.owner_id
        WHERE md.message_id=u.id AND md.status='active'
      ) attachments
      WHERE u.conversation_id=$1 AND u.request_id=$2 AND c.owner_id=$3 AND c.status='active' AND u.role='user'
        AND u.status='active' AND u.background_processing
        AND NOT EXISTS(SELECT 1 FROM sophia.messages a WHERE a.conversation_id=c.id AND a.request_id=u.request_id AND a.role='assistant')`,
      [job.conversationId,job.requestId,job.actorId]);
    const row=rows[0];
    if(!row)return null;
    const input=RunInputSchema.parse({conversationId:job.conversationId,requestId:job.requestId,message:row.message,
      documentIds:row.documents,provider:job.provider,documentAction:job.documentAction});
    return {actorId:job.actorId,authId:job.authId,fingerprint:job.fingerprint,input,background:true,visualAttachments:row.visual_attachments};
  }
  async pendingDocumentKeys(){
    const {rows}=await this.database.query<{original_key:string}>(`
      SELECT DISTINCT d.original_key FROM sophia.messages u
      JOIN documents.message_documents md ON md.message_id=u.id AND md.status='active'
      JOIN documents.document_overview d ON d.id=md.document_id AND d.retention='chat' AND d.original_key IS NOT NULL
      WHERE u.role='user' AND u.status='active' AND u.background_processing
        AND NOT EXISTS(SELECT 1 FROM sophia.messages a WHERE a.conversation_id=u.conversation_id AND a.request_id=u.request_id AND a.role='assistant')`);
    return new Set(rows.map(row=>row.original_key));
  }
  async documentTasks(actor:Actor){
    const {rows}=await this.database.query<{
      request_id:string;conversation_id:string;name:string|null;file_count:number;created_at:Date;finished_at:Date|null;failed:boolean;
    }>(`SELECT u.request_id,u.conversation_id,u.created_at,a.created_at AS finished_at,
      coalesce(a.response->'reply'->>'kind'='error',false) AS failed,files.name,files.file_count
      FROM sophia.conversations c JOIN sophia.messages u ON u.conversation_id=c.id
      LEFT JOIN sophia.messages a ON a.conversation_id=u.conversation_id AND a.request_id=u.request_id AND a.role='assistant'
      LEFT JOIN LATERAL (
        SELECT (array_agg(d.name ORDER BY md.position))[1] AS name,count(*)::integer AS file_count
        FROM documents.message_documents md JOIN documents.document_overview d ON d.id=md.document_id AND d.owner_id=c.owner_id
        WHERE md.message_id=u.id AND md.status='active'
      ) files ON true
      WHERE c.owner_id=$1 AND c.status='active' AND u.role='user' AND u.status='active' AND u.background_processing
        AND (a.id IS NULL OR a.created_at>=now()-interval '1 hour')
      ORDER BY (a.id IS NOT NULL),coalesce(a.created_at,u.created_at) DESC LIMIT 40`,[actor.id]);
    return rows.map(row=>({requestId:row.request_id,conversationId:row.conversation_id,
      name:row.name,fileCount:row.file_count,createdAt:row.created_at.toISOString(),finishedAt:row.finished_at?.toISOString()??null,failed:row.failed}));
  }
  /** attempt: the token of this execution (fase 2); the same token reopens a request it already opened. */
  async prepare(task:RunTask,attempt:string|null=null){
    const data=await this.rpc<{actor:Actor;context:ConversationContext;organization:OrganizationContext;pendingRequests?:PendingRequest[];pendingKnowledge?:KnowledgeProposal|null;retry?:{retriedAt:string;extraSince:string|null}|null;memories?:{id:string;content:string;scope?:'personal'|'organization';truncated?:boolean}[]}>('prepare_run',
      [task.authId,task.actorId,task.input.conversationId,task.input.requestId,task.input.documentIds?.length||task.input.purpose==='training'?executionSettings.documents.processingTimeoutMs:executionSettings.workers.runTimeoutMs,attempt]);
    if(data.actor.id!==task.actorId||data.actor.authId!==task.authId)throw new ServiceError('access_denied',403);
    return {...data,organization:parseOrganization(data.organization,data.actor.id)};
  }
  async saveSummary(actor:Actor,id:string,text:string,through:number,previous:number){
    await this.rpc('save_run_summary',[actor.authId,actor.id,id,text,through,previous]);
  }
  async finish(actor:Actor,input:RunInput,result:RunResult,knowledgeEvent?:KnowledgeEvent,recordCommand?:Record<string,unknown>,attempt:string|null=null){
    // Tokens are use, kept in ai.usage: the message stores the reply, not what it cost.
    const {usage:_usage,inputTokens:_input,outputTokens:_output,cachedInputTokens:_cached,...stored}=result;
    let repeated=false;
    try{
      await this.rpc(knowledgeEvent?'finish_knowledge_run':'finish_run',
        [actor.authId,actor.id,input.conversationId,input.requestId,recordCommand?{...stored,recordCommand}:stored,...(knowledgeEvent?[knowledgeEvent]:[]),attempt],
        attempt=>{repeated=attempt>1;});
    }catch(error){
      // A repetition that finds the reply already written: the earlier attempt was committed and only its answer was lost.
      if(!repeated||publicError(error).code!=='run_not_pending')throw error;
      const written=await this.storedResult(actor,input.conversationId,input.requestId).catch(()=>null) as {result?:{text?:string;reply?:{requestId?:string}}|null}|null;
      if(written?.result?.reply?.requestId!==input.requestId||written.result.text!==stored.text)throw error;
    }
    return result;
  }
  /**
   * note: a specific notice (such as a provider without credit); null keeps the generic failure text.
   * code: the error code that goes to the audit event of the failure (never the conversation's content).
   */
  async fail(actor:Pick<Actor,'id'|'authId'>,input:Pick<RunInput,'conversationId'|'requestId'>&Partial<RunInput>,note:string|null=null,code:string|null=null,attempt:string|null=null){
    await this.rpc('fail_run',[actor.authId,actor.id,input.conversationId,input.requestId,note,code&&/^[a-z_]{3,60}$/.test(code)?code:null,attempt]);
  }
  /** The persistent mark before the first model call of a request (fase 3); refused when this attempt no longer owns it. */
  async markModelStarted(actor:Pick<Actor,'id'|'authId'>,input:Pick<RunInput,'conversationId'|'requestId'>,attempt:string){
    await this.rpc('mark_model_started',[actor.authId,actor.id,input.conversationId,input.requestId,attempt]);
  }
  /** The one new attempt of a request: only without a reply, without a model call started and without an earlier one. */
  async claimRetry(actor:Pick<Actor,'id'|'authId'>,input:Pick<RunInput,'conversationId'|'requestId'>){
    return this.rpc<boolean>('claim_retry',[actor.authId,actor.id,input.conversationId,input.requestId]);
  }
  /** Requests past their deadline without a reply: claimed for a new attempt or failed, never twice by two sweeps. */
  async sweepExpired(limit:number){
    return (await this.database.query<{conversation_id:string;request_id:string;actor_id:string;auth_id:string;action:'retry'|'failed'}>('SELECT * FROM sophia.sweep_expired_runs($1)',[limit])).rows;
  }
  /**
   * Cancels a request of the conversation still without a reply, at the person's request: its reply becomes the notice
   * and its execution stops at the next check. False when it had already ended.
   */
  async cancel(actor:Actor,conversationId:string,requestId:string){
    return this.rpc<boolean>('cancel_run',[actor.authId,actor.id,conversationId,requestId]);
  }
  /** Whether the request still has no reply (not finished, failed or cancelled). */
  /** A run that became long (a treatment confirmed without attachments) keeps its place for as long as it may take. */
  async extend(actor:Actor,conversationId:string,requestId:string,ms:number){
    await this.database.query(`UPDATE sophia.messages m SET run_until=clock_timestamp()+($4+30000)*interval '1 millisecond' FROM sophia.conversations c
      WHERE m.conversation_id=$1 AND c.id=m.conversation_id AND c.owner_id=$2 AND m.request_id=$3 AND m.role='user' AND m.status='active'`,[conversationId,actor.id,requestId,ms]);
  }
  async running(actor:Actor,conversationId:string,requestId:string){
    const {rows}=await this.database.query(`SELECT NOT EXISTS(SELECT 1 FROM sophia.messages a JOIN sophia.conversations c ON c.id=a.conversation_id
      WHERE c.id=$1 AND c.owner_id=$2 AND a.request_id=$3 AND a.role='assistant') AS running`,[conversationId,actor.id,requestId]);
    return rows[0]?.running===true;
  }
  /** Waits for another request of the conversation to end and returns its reply text (or null if it failed). */
  async waitFor(actor:Actor,conversationId:string,requestId:string,signal:AbortSignal){
    for(;;){
      signal.throwIfAborted();
      const stored=await this.storedResult(actor,conversationId,requestId);
      if(stored.result)return stored.result.reply?.kind==='error'?null:stored.result.text;
      await new Promise<void>((resolve,reject)=>{const timer=setTimeout(resolve,2000);signal.addEventListener('abort',()=>{clearTimeout(timer);reject(signal.reason);},{once:true});});
    }
  }
  async storedResult(actor:Actor,id:string,requestId:string){
    return publicResult(await this.rpc<StoredRun>('get_run_result',[actor.authId,actor.id,id,requestId]));
  }
  // Kept for installed bridge compatibility; these operations now delete physically.
  async inactivate(actor:Actor,id:string) {return this.inactivateMany(actor,[id]);}
  async inactivateMany(actor:Actor,ids:readonly string[]) {
    if(!ids.length||ids.length>1000||new Set(ids).size!==ids.length)throw new ServiceError('invalid_request',400);
    await this.database.query('SELECT sophia.delete_conversations($1,$2,$3::uuid[])',[actor.authId,actor.id,ids]);
  }

  async sourceMessages(actor:Actor,conversationId:string,ids:readonly string[]) {
    const unique=[...new Set(ids)];
    const {rows}=await this.database.query<{id:string;text:string}>(`
      SELECT m.id,m.content AS text FROM sophia.messages m JOIN sophia.conversations c ON c.id=m.conversation_id
      WHERE c.id=$1 AND c.owner_id=$2 AND c.status='active' AND m.status='active' AND m.id=ANY($3::uuid[])
      ORDER BY m.turn_index,(m.role='assistant')`,[conversationId,actor.id,unique]);
    if(rows.length!==unique.length)throw new ServiceError('invalid_model_reference',502);
    return rows;
  }

  async search(actor:Actor,id:string,query:string) {
    await this.owned(this.database,actor,id);
    const escaped=query.trim().slice(0,200).replace(/[\\%_]/g,'\\$&');
    if(!escaped)return [];
    const result=await this.database.query(`SELECT id,role,content,turn_index FROM sophia.messages
      WHERE conversation_id=$1 AND status='active' AND content ILIKE $2
      ORDER BY turn_index DESC LIMIT 20`,[id,'%'+escaped+'%']);
    return result.rows.map(row=>{
      const position=row.content.toLocaleLowerCase('pt-BR').indexOf(query.trim().slice(0,200).toLocaleLowerCase('pt-BR'));
      const start=Math.max(0,position-150),text=row.content.slice(start,start+600);
      return {id:row.id,role:row.role,text,turn:row.turn_index,excerpt:start>0||text.length<row.content.length};
    });
  }
}
