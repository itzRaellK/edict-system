import type pg from 'pg';
import type { Actor, RunInput, RunResult } from './contracts.js';
import type { ConversationContext, StoredMessage, SourceReference } from './agents/nav-contract.js';
import { ServiceError } from './errors.js';
import { executionSettings } from './settings.js';

export interface ConversationSummary {id:string;title:string;updatedAt:string}
const message = (row:Record<string,any>):StoredMessage => ({
  id:row.id,requestId:row.request_id,turn:row.turn_index,role:row.role,text:row.content,
  createdAt:new Date(row.created_at).toISOString(),reply:row.response?.reply??null,
});
export class Conversations {
  constructor(private readonly database:pg.Pool) {}
  private async transaction<T>(actor:Actor,work:(client:pg.PoolClient)=>Promise<T>) {
    const client=await this.database.connect();
    try{
      await client.query('BEGIN');
      await client.query("SELECT set_config('request.jwt.claim.sub',$1,true)",[actor.authId]);
      const value=await work(client);await client.query('COMMIT');return value;
    }catch(error){await client.query('ROLLBACK');throw error;}
    finally{client.release();}
  }
  private async owned(client:Pick<pg.Pool,'query'>,actor:Actor,id:string,lock=false) {
    const result=await client.query(`SELECT * FROM nav.conversations WHERE id=$1 AND owner_id=$2 AND status='active'${lock?' FOR UPDATE':''}`,[id,actor.id]);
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
      `SELECT id,title,updated_at,updated_at::text AS cursor_time FROM nav.conversations WHERE owner_id=$1 AND status='active'
       AND ($2::timestamptz IS NULL OR (updated_at,id)<($2::timestamptz,$3::uuid))
       ORDER BY updated_at DESC,id DESC LIMIT 101`,[actor.id,cursor?.updatedAt??null,cursor?.id??null]);
    const rows=result.rows.slice(0,100),last=rows.at(-1);
    return {items:rows.map(row=>({id:row.id,title:row.title,updatedAt:new Date(row.updated_at).toISOString()})),
      nextCursor:result.rows.length>100&&last?Buffer.from(JSON.stringify({updatedAt:last.cursor_time,id:last.id})).toString('base64url'):null};
  }
  async get(actor:Actor,id:string,before?:number) {
    const conversation=await this.owned(this.database,actor,id);
    const result=await this.database.query(
      `SELECT * FROM nav.messages WHERE conversation_id=$1 AND status='active'
       AND ($2::integer IS NULL OR turn_index<$2) ORDER BY turn_index DESC,(role='assistant') DESC LIMIT 101`,[id,before??null]);
    const rows=result.rows.slice(0,100);
    if(result.rows.length>100&&rows.at(-1)?.role==='assistant')rows.pop();
    rows.reverse();
    return {id,title:conversation.title,updatedAt:new Date(conversation.updated_at).toISOString(),
      activeRequestId:conversation.active_request_id as string|null,
      messages:rows.map(message),beforeTurn:result.rows.length>rows.length?rows[0].turn_index:null};
  }
  async register(actor:Actor,input:RunInput) {
    return this.transaction(actor,async client=>{
      await client.query(`INSERT INTO nav.conversations(id,owner_id,title) VALUES($1,$2,$3) ON CONFLICT(id) DO NOTHING`,
        [input.conversationId,actor.id,input.message.replace(/\s+/g,' ').slice(0,120)]);
      const conversation=await this.owned(client,actor,input.conversationId,true);
      const previous=await client.query(`SELECT content FROM nav.messages WHERE conversation_id=$1 AND request_id=$2 AND role='user'`,[input.conversationId,input.requestId]);
      if(previous.rows.length){
        if(previous.rows[0].content!==input.message)throw new ServiceError('request_conflict',409);
        return false;
      }
      if(conversation.active_request_id){
        if(conversation.active_request_until&&new Date(conversation.active_request_until).getTime()<Date.now())
          await this.failInTransaction(client,actor,input.conversationId,conversation.active_request_id);
        else throw new ServiceError('conversation_busy',409);
      }
      const position=await client.query('SELECT coalesce(max(turn_index),0)+1 AS next FROM nav.messages WHERE conversation_id=$1',[input.conversationId]);
      await client.query(`INSERT INTO nav.messages(conversation_id,request_id,turn_index,role,content) VALUES($1,$2,$3,'user',$4)`,
        [input.conversationId,input.requestId,position.rows[0].next,input.message]);
      await client.query('UPDATE nav.conversations SET active_request_id=$2,active_request_until=NULL WHERE id=$1',[input.conversationId,input.requestId]);
      return true;
    });
  }
  async begin(actor:Actor,input:RunInput):Promise<ConversationContext> {
    return this.transaction(actor,async client=>{
      const row=await this.owned(client,actor,input.conversationId,true);
      if(row.active_request_id!==input.requestId)throw new ServiceError('run_not_pending',409);
      if(row.active_request_until)throw new ServiceError('run_already_started',409);
      await client.query("UPDATE nav.conversations SET active_request_until=clock_timestamp()+($2::integer*interval '1 millisecond') WHERE id=$1",
        [input.conversationId,executionSettings.workers.runTimeoutMs+30000]);
      const turn=await client.query("SELECT turn_index FROM nav.messages WHERE conversation_id=$1 AND request_id=$2 AND role='user'",[input.conversationId,input.requestId]);
      if(!turn.rows[0])throw new ServiceError('run_not_found',404);
      const records=await client.query(`SELECT * FROM nav.messages WHERE conversation_id=$1 AND status='active'
        AND turn_index>$2 AND turn_index<=$3 ORDER BY turn_index,(role='assistant') LIMIT 201`,
        [input.conversationId,row.summarized_through_turn,turn.rows[0].turn_index]);
      if(records.rows.length>200)throw new ServiceError('context_too_large',413);
      return {summary:row.summary,summarizedThroughTurn:row.summarized_through_turn,messages:records.rows.map(message)};
    });
  }
  async saveSummary(actor:Actor,id:string,text:string,through:number,previous:number) {
    await this.transaction(actor,async client=>{
      await this.owned(client,actor,id,true);
      const changed=await client.query('UPDATE nav.conversations SET summary=$3,summarized_through_turn=$4 WHERE id=$1 AND owner_id=$2 AND summarized_through_turn=$5',
        [id,actor.id,text,through,previous]);
      if(changed.rowCount!==1)throw new ServiceError('context_conflict',409);
    });
  }
  async finish(actor:Actor,input:RunInput,result:RunResult) {
    return this.transaction(actor,async client=>{
      const row=await this.owned(client,actor,input.conversationId,true);
      if(row.active_request_id!==input.requestId)throw new ServiceError('run_not_pending',409);
      await client.query(`INSERT INTO nav.messages(conversation_id,request_id,turn_index,role,content,response)
        SELECT conversation_id,request_id,turn_index,'assistant',$3,$4::jsonb FROM nav.messages
        WHERE conversation_id=$1 AND request_id=$2 AND role='user'
        ON CONFLICT(conversation_id,request_id,role) DO NOTHING`,[input.conversationId,input.requestId,result.text,JSON.stringify(result)]);
      await client.query('UPDATE nav.conversations SET active_request_id=NULL,active_request_until=NULL WHERE id=$1',[input.conversationId]);
      return result;
    });
  }
  private async failInTransaction(client:pg.PoolClient,actor:Actor,id:string,requestId:string) {
    const text='Não consegui concluir esta resposta. Você pode tentar novamente.';
    const result:RunResult={text,model:'',inputTokens:0,outputTokens:0,
      reply:{version:1,conversationId:id,requestId,kind:'error',text,sources:[],handoff:null}};
    await client.query(`INSERT INTO nav.messages(conversation_id,request_id,turn_index,role,content,response)
      SELECT conversation_id,request_id,turn_index,'assistant',$3,$4::jsonb FROM nav.messages
      WHERE conversation_id=$1 AND request_id=$2 AND role='user'
      ON CONFLICT(conversation_id,request_id,role) DO NOTHING`,[id,requestId,text,JSON.stringify(result)]);
    await client.query('UPDATE nav.conversations SET active_request_id=NULL,active_request_until=NULL WHERE id=$1 AND owner_id=$2 AND active_request_id=$3',[id,actor.id,requestId]);
  }
  async fail(actor:Actor,input:RunInput) {
    await this.transaction(actor,async client=>{
      const row=await this.owned(client,actor,input.conversationId,true);
      if(row.active_request_id===input.requestId)await this.failInTransaction(client,actor,input.conversationId,input.requestId);
    });
  }
  async storedResult(actor:Actor,id:string,requestId:string) {
    const row=await this.owned(this.database,actor,id);
    const result=await this.database.query(`SELECT response FROM nav.messages WHERE conversation_id=$1 AND request_id=$2 AND role='assistant' AND status='active'`,[id,requestId]);
    return {result:(result.rows[0]?.response??null) as RunResult|null,
      activeUntil:row.active_request_until?new Date(row.active_request_until).getTime():null};
  }
  async inactivate(actor:Actor,id:string) {
    await this.transaction(actor,async client=>{
      const row=await this.owned(client,actor,id,true);
      if(row.active_request_id)throw new ServiceError('conversation_busy',409);
      await client.query("UPDATE nav.conversations SET status='inactive' WHERE id=$1 AND owner_id=$2",[id,actor.id]);
    });
  }
  async search(actor:Actor,id:string,query:string) {
    await this.owned(this.database,actor,id);
    const escaped=query.trim().slice(0,200).replace(/[\\%_]/g,'\\$&');
    if(!escaped)return [];
    const result=await this.database.query(`SELECT id,role,content,turn_index FROM nav.messages
      WHERE conversation_id=$1 AND status='active' AND content ILIKE $2
      ORDER BY turn_index DESC LIMIT 20`,[id,'%'+escaped+'%']);
    return result.rows.map(row=>{
      const position=row.content.toLocaleLowerCase('pt-BR').indexOf(query.trim().slice(0,200).toLocaleLowerCase('pt-BR'));
      const start=Math.max(0,position-150),text=row.content.slice(start,start+600);
      return {id:row.id,role:row.role,text,turn:row.turn_index,excerpt:start>0||text.length<row.content.length};
    });
  }
}
