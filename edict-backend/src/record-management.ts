import type pg from 'pg';
import {z} from 'zod';
import type {Actor} from './contracts.js';
import {ServiceError,publicError} from './errors.js';

export const RecordOperationSchema=z.enum(['create','update','inactivate','delete']);
export const RecordDecisionSchema=z.enum(['apply','discard']);
export const RecordChangeSchema=z.object({
  entity:z.string().min(1).max(40),
  operation:RecordOperationSchema,
  title:z.string().min(1).max(200),
  details:z.array(z.object({label:z.string(),value:z.string()}).strict()).max(20),
  state:z.enum(['pending','applied','discarded']),
}).strict();
export type RecordChange=z.infer<typeof RecordChangeSchema>;
export type RecordProposal={change:RecordChange;data:Record<string,unknown>};
export type RecordPreparation=RecordProposal|{clarification:string};
export type RecordDatabase=Pick<pg.PoolClient,'query'>;

export interface RecordAdapter {
  entity:string;
  proposalDescription:string;
  requestSchema:z.ZodType;
  prepare(db:RecordDatabase,request:unknown):Promise<RecordPreparation>;
  apply(db:RecordDatabase,operation:RecordChange['operation'],data:unknown):Promise<void>;
}

function recordError(error:unknown){
  switch((error as {code?:string}|null)?.code){
    case '23503': return new ServiceError('record_in_use',409);
    case '22023': return new ServiceError('invalid_record_reference',409);
    case '23502': case '23514': case '22001': return new ServiceError('invalid_record_data',400);
    default: return publicError(error);
  }
}

export class RecordManagement {
  constructor(private readonly database:Pick<pg.Pool,'connect'>,private readonly adapters:readonly RecordAdapter[]=[]){}

  private async transaction<T>(actor:Actor,work:(db:RecordDatabase)=>Promise<T>):Promise<T>{
    const db=await this.database.connect();
    try{
      await db.query('BEGIN');
      await db.query("SELECT set_config('request.jwt.claim.sub',$1,true),set_config('request.jwt.claims',$2,true)",
        [actor.authId,JSON.stringify({sub:actor.authId})]);
      const {rows}=await db.query<{allowed:boolean}>('SELECT users.current_actor_id()=$1::uuid AS allowed',[actor.id]);
      if(rows[0]?.allowed!==true)throw new ServiceError('access_denied',403);
      const result=await work(db);
      await db.query('COMMIT');
      return result;
    }catch(error){
      await db.query('ROLLBACK').catch(()=>{});
      throw recordError(error);
    }finally{db.release();}
  }

  prepare(actor:Actor,adapter:RecordAdapter,request:unknown){
    return this.transaction(actor,db=>adapter.prepare(db,request));
  }

  async decide(actor:Actor,conversationId:string,requestId:string,decision:z.infer<typeof RecordDecisionSchema>){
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
      if(decision==='apply'){
        const adapter=this.adapters.find(item=>item.entity===change.entity);
        if(!adapter||!row.data)throw new ServiceError('record_proposal_not_found',404);
        try{await adapter.apply(db,change.operation,row.data);}
        catch(error){
          if(change.operation!=='delete'&&(error as {code?:string}|null)?.code==='23503')throw new ServiceError('invalid_record_reference',409);
          throw error;
        }
      }
      const state=decision==='apply'?'applied':'discarded';
      await db.query(`UPDATE sophia.messages SET response=jsonb_set(response-'recordCommand','{reply,recordChange,state}',to_jsonb($2::text)) WHERE id=$1`,[row.id,state]);
      return {change:{...change,state} satisfies RecordChange};
    });
  }
}
