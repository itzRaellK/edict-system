import type pg from 'pg';
import {guard,recordFailures} from './failures.js';
import {clientRemoval,deleteClient} from './client-removal.js';
import {z} from 'zod';
import type {Actor} from './contracts.js';
import {ServiceError,publicError} from './errors.js';

export const RecordOperationSchema=z.enum(['create','update','inactivate','reactivate','delete']);
export const RecordDecisionSchema=z.enum(['apply','discard']);
export const RECORD_BATCH_LIMIT=50;
const AttachmentBatchSchema=z.object({
  importId:z.uuid(),
  documentIds:z.array(z.uuid()).min(1),
  fingerprint:z.string().regex(/^[a-f0-9]{64}$/u),
  index:z.number().int().positive(),
  total:z.number().int().positive(),
}).strict();
const DetailsSchema=z.array(z.object({label:z.string(),value:z.string()}).strict()).max(20);
/** One record of a batch. blocked: never written (reason shown); notice: informative only; result: outcome after the decision. */
export const RecordItemSchema=z.object({
  key:z.string().min(1).max(8),
  title:z.string().min(1).max(200),
  details:DetailsSchema,
  blocked:z.string().max(300).nullable(),
  notice:z.string().max(300).nullable(),
  result:z.enum(['applied','failed','skipped']).nullable(),
  error:z.string().max(300).nullable(),
}).strict();
export const RecordChangeSchema=z.object({
  entity:z.string().min(1).max(40),
  operation:RecordOperationSchema,
  title:z.string().min(1).max(200),
  /** Name of the action when it is more than the operation (a lead converted into a client): card title and button. */
  action:z.string().min(1).max(60).optional(),
  details:DetailsSchema,
  items:z.array(RecordItemSchema).max(RECORD_BATCH_LIMIT).optional(),
  attachmentBatch:AttachmentBatchSchema.optional(),
  state:z.enum(['pending','applied','discarded']),
}).strict();
export const RecordSkipSchema=z.array(z.string().min(1).max(8)).max(RECORD_BATCH_LIMIT);
export type RecordChange=z.infer<typeof RecordChangeSchema>;
export type RecordAttachmentBatch=z.infer<typeof AttachmentBatchSchema>;
export type RecordAttachmentContinuation={change:RecordChange&{attachmentBatch:RecordAttachmentBatch};originalMessage:string};
export type RecordItem=z.infer<typeof RecordItemSchema>;
export type RecordItemOutcome={key:string;result:'applied'|'failed'|'skipped';error:string|null};
export type RecordProposal={change:RecordChange;data:Record<string,unknown>};
/** for: who can answer the clarification. person: missing or blocked data, a choice; the agent ends without another model call.
 * agent (default): the request came in the wrong shape and the agent may correct it in its next round. */
export type RecordPreparation=RecordProposal|{clarification:string;for?:'person'|'agent'};
/**
 * The session of a write: queries in one transaction, and tasks to run only after it commits (such as removing files
 * from storage, which a rollback could not bring back).
 */
export type RecordDatabase=Pick<pg.PoolClient,'query'>&{onCommit?(task:()=>Promise<void>):void};

/** The turn a proposal is prepared in: the conversation, the request and the files the person attached to it. */
export interface RecordTurn {conversationId?:string;requestId?:string;documentIds?:readonly string[]}
/** Who confirmed a proposal and where: what a confirmation that starts work elsewhere needs (a pleading in the queue). */
export interface RecordDecisionContext {actor:Actor;conversationId:string;requestId:string}

export interface RecordAdapter {
  entity:string;
  /** Singular and plural, and what the records are about: the records subagent describes itself from them. */
  noun?:[string,string];
  summary?:string;
  proposalDescription:string;
  requestSchema:z.ZodType;
  prepare(db:RecordDatabase,request:unknown,turn?:RecordTurn):Promise<RecordPreparation>;
  /** Batches return one outcome per item written or skipped; single records return nothing. */
  apply(db:RecordDatabase,operation:RecordChange['operation'],data:unknown,skip:readonly string[],context?:RecordDecisionContext):Promise<RecordItemOutcome[]|void>;
}

function recordError(error:unknown){
  switch((error as {code?:string}|null)?.code){
    case '23503': return new ServiceError('record_in_use',409);
    case '22023': return new ServiceError('invalid_record_reference',409);
    case '23502': case '23514': case '22001': return new ServiceError('invalid_record_data',400);
    default: return publicError(error);
  }
}

const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/**
 * One transaction under the identity of the active session (RLS and views see the person, triggers record the author).
 * Shared by the proposals, their confirmation and the read-only searches. The database is far (each round trip costs
 * hundreds of ms), so opening the transaction, setting the session and checking the person go in a single round trip
 * (the ids are UUIDs, checked before they enter the text), and a read-only session does not wait for its COMMIT: the
 * connection runs it before anything the next user sends.
 */
export async function withSession<T>(database:Pick<pg.Pool,'connect'>,actor:Actor,work:(db:RecordDatabase)=>Promise<T>,options:{readOnly?:boolean}={}):Promise<T>{
    if(!UUID.test(actor.authId)||!UUID.test(actor.id))throw new ServiceError('access_denied',403);
    const db=await database.connect();
    try{
      const opened=await db.query(`BEGIN;SELECT set_config('request.jwt.claim.sub','${actor.authId}',true),set_config('request.jwt.claims','{"sub":"${actor.authId}"}',true);`
        +`SELECT users.current_actor_id()='${actor.id}'::uuid AS allowed`) as unknown as {rows:{allowed?:boolean}[]}|{rows:{allowed?:boolean}[]}[];
      const check=Array.isArray(opened)?opened.at(-1):opened;
      if(check?.rows[0]?.allowed!==true)throw new ServiceError('access_denied',403);
      const tasks:(()=>Promise<void>)[]=[];
      const result=await work({query:db.query.bind(db) as RecordDatabase['query'],onCommit:task=>{tasks.push(task);}});
      if(options.readOnly)void db.query('COMMIT').catch(()=>{});
      else await db.query('COMMIT');
      for(const task of tasks)guard(task(),'Cadastros · tarefa depois da confirmação',actor.id);
      return result;
    }catch(error){
      await db.query('ROLLBACK').catch(()=>{});
      throw recordError(error);
    }finally{db.release();}
}

export class RecordManagement {
  constructor(private readonly database:Pick<pg.Pool,'connect'>,private readonly adapters:readonly RecordAdapter[]=[],
    private readonly removeObjects?:(keys:string[])=>Promise<void>){}

  /** What goes with a client deleted for good, shown before the person confirms. */
  clientRemoval(actor:Actor,clientId:string){return this.transaction(actor,db=>clientRemoval(db,clientId));}
  /** Deletes a client for good, with everything that is only theirs (the same path as the Sophia's confirmation). */
  deleteClient(actor:Actor,clientId:string){return this.transaction(actor,db=>deleteClient(db,clientId,null,this.removeObjects));}

  private transaction<T>(actor:Actor,work:(db:RecordDatabase)=>Promise<T>):Promise<T>{
    return withSession(this.database,actor,work);
  }

  prepare(actor:Actor,adapter:RecordAdapter,request:unknown,turn?:RecordTurn){
    return this.transaction(actor,db=>adapter.prepare(db,request,turn));
  }

  async attachmentContinuation(actor:Actor,conversationId:string):Promise<RecordAttachmentContinuation|null>{
    return withSession(this.database,actor,async db=>{
      const {rows:[row]}=await db.query<{change:unknown;original_message:string}>(`
        WITH proposals AS (
          SELECT m.turn_index,m.response#>'{reply,recordChange}' AS change
          FROM sophia.messages m JOIN sophia.conversations c ON c.id=m.conversation_id
          WHERE m.conversation_id=$1 AND c.owner_id=$2 AND c.status='active' AND m.status='active' AND m.role='assistant'
            AND m.response#>'{reply,recordChange,attachmentBatch}' IS NOT NULL
        ), latest AS (
          SELECT change#>>'{attachmentBatch,importId}' AS import_id FROM proposals ORDER BY turn_index DESC LIMIT 1
        )
        SELECT p.change,original.content AS original_message
        FROM latest JOIN proposals p ON p.change#>>'{attachmentBatch,importId}'=latest.import_id
        JOIN sophia.messages original ON original.conversation_id=$1 AND original.role='user' AND original.status='active'
          AND original.request_id::text=latest.import_id
        ORDER BY (p.change#>>'{attachmentBatch,index}')::integer DESC,(p.change->>'state'='applied') DESC,p.turn_index DESC LIMIT 1`,[conversationId,actor.id]);
      const change=RecordChangeSchema.safeParse(row?.change);
      if(!row||!change.success||!change.data.attachmentBatch)return null;
      return {change:{...change.data,attachmentBatch:change.data.attachmentBatch},originalMessage:row.original_message};
    },{readOnly:true});
  }

  async decide(actor:Actor,conversationId:string,requestId:string,decision:z.infer<typeof RecordDecisionSchema>,skip:readonly string[]=[]){
    return this.transaction(actor,async db=>{
      // Lock in the same order as conversation deletion, then serialize every decision on the proposal.
      const conversation=await db.query(`SELECT id FROM sophia.conversations
        WHERE id=$1 AND owner_id=$2 AND status='active' FOR UPDATE`,[conversationId,actor.id]);
      if(!conversation.rowCount)throw new ServiceError('record_proposal_not_found',404);
      const {rows}=await db.query<{id:string;change:unknown;data:unknown}>(`SELECT id,response#>'{reply,recordChange}' AS change,response->'recordCommand' AS data
        FROM sophia.messages WHERE conversation_id=$1 AND request_id=$2 AND role='assistant' AND status='active' FOR UPDATE`,[conversationId,requestId]);
      const row=rows[0],parsed=RecordChangeSchema.safeParse(row?.change);
      if(!row||!parsed.success)throw new ServiceError('record_proposal_not_found',404);
      const change=parsed.data;
      if(change.state!=='pending')return {change};
      if(skip.some(key=>!change.items?.some(item=>item.key===key)))throw new ServiceError('invalid_request',400);
      let items=change.items;
      const batch=change.attachmentBatch;
      const duplicate=decision==='apply'&&batch&&(await db.query(`
        SELECT 1 FROM sophia.messages m WHERE m.conversation_id=$1 AND m.id<>$2 AND m.role='assistant'
          AND m.response#>>'{reply,recordChange,state}'='applied'
          AND m.response#>>'{reply,recordChange,attachmentBatch,importId}'=$3
          AND m.response#>>'{reply,recordChange,attachmentBatch,index}'=$4 LIMIT 1`,
      [conversationId,row.id,batch.importId,String(batch.index)])).rows.length>0;
      if(duplicate)items=items?.map(item=>({...item,result:'skipped',error:'Este lote já foi confirmado nesta conversa.'}));
      if(decision==='apply'&&!duplicate){
        const adapter=this.adapters.find(item=>item.entity===change.entity);
        if(!adapter||!row.data)throw new ServiceError('record_proposal_not_found',404);
        let outcomes:RecordItemOutcome[]|void;
        try{outcomes=await adapter.apply(db,change.operation,row.data,skip,{actor,conversationId,requestId});}
        catch(error){
          if(change.operation!=='delete'&&(error as {code?:string}|null)?.code==='23503')throw new ServiceError('invalid_record_reference',409);
          throw error;
        }
        if(items&&outcomes)items=items.map(item=>{
          const outcome=outcomes.find(entry=>entry.key===item.key);
          return outcome?{...item,result:outcome.result,error:outcome.error}:item;
        });
        // An item refused on confirmation (a lead that could not be converted, for example) goes to audit with its reason,
        // in the same transaction; long numbers (documents, phones) are left out.
        const refused=(outcomes||[]).filter(outcome=>outcome.result==='failed');
        await recordFailures(db,refused.map(outcome=>({origin:'record' as const,where:`Cadastro ${change.entity} · ${change.operation} · item ${outcome.key}`,
          code:'record_refused',detail:outcome.error,actorId:actor.id,correlationId:requestId})));
      }
      const result={...change,...(items?{items}:{}),state:decision==='apply'&&!duplicate?'applied':'discarded'} satisfies RecordChange;
      await db.query(`UPDATE sophia.messages SET response=jsonb_set(response-'recordCommand','{reply,recordChange}',$2::jsonb) WHERE id=$1`,[row.id,JSON.stringify(result)]);
      return {change:result};
    });
  }
}
