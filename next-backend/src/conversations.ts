import type pg from 'pg';
import type { Actor, RunInput, RunResult, RunTask } from './contracts.js';
import type { ConversationContext, StoredMessage, SourceReference } from './agents/nav-contract.js';
import {parseOrganization,type OrganizationContext} from './organization.js';
import { ServiceError,publicError } from './errors.js';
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
  private async rpc<T>(name:string,args:unknown[]):Promise<T>{
    const calls:Record<string,string>={register_run:'$1,$2,$3,$4,$5',prepare_run:'$1,$2,$3,$4,$5',
      finish_run:'$1,$2,$3,$4,$5',fail_run:'$1,$2,$3,$4',get_run_result:'$1,$2,$3,$4',save_run_summary:'$1,$2,$3,$4,$5,$6'};
    if(!Object.hasOwn(calls,name))throw new ServiceError('invalid_request',400);
    try{return (await this.database.query(`SELECT nav.${name}(${calls[name]}) AS data`,args)).rows[0].data as T;}
    catch(error){throw publicError(error);}
  }
  async register(actor:Actor,input:RunInput){
    return this.rpc<{created:boolean;result:RunResult|null;activeUntil:number|null}>('register_run',
      [actor.authId,actor.id,input.conversationId,input.requestId,input.message]);
  }
  async prepare(task:RunTask){
    const data=await this.rpc<{actor:Actor;context:ConversationContext;organization:OrganizationContext}>('prepare_run',
      [task.authId,task.actorId,task.input.conversationId,task.input.requestId,executionSettings.workers.runTimeoutMs]);
    if(data.actor.id!==task.actorId||data.actor.authId!==task.authId)throw new ServiceError('access_denied',403);
    return {...data,organization:parseOrganization(data.organization,data.actor.id)};
  }
  async saveSummary(actor:Actor,id:string,text:string,through:number,previous:number){
    await this.rpc('save_run_summary',[actor.authId,actor.id,id,text,through,previous]);
  }
  async finish(actor:Actor,input:RunInput,result:RunResult){
    await this.rpc('finish_run',[actor.authId,actor.id,input.conversationId,input.requestId,result]);return result;
  }
  async fail(actor:Pick<Actor,'id'|'authId'>,input:RunInput){
    await this.rpc('fail_run',[actor.authId,actor.id,input.conversationId,input.requestId]);
  }
  async storedResult(actor:Actor,id:string,requestId:string){
    return this.rpc<{result:RunResult|null;activeUntil:number|null}>('get_run_result',[actor.authId,actor.id,id,requestId]);
  }
  async inactivate(actor:Actor,id:string) {return this.inactivateMany(actor,[id]);}
  async inactivateMany(actor:Actor,ids:readonly string[]) {
    if(!ids.length||ids.length>1000||new Set(ids).size!==ids.length)throw new ServiceError('invalid_request',400);
    await this.transaction(actor,async client=>{
      const result=await client.query('SELECT id,status,active_request_id FROM nav.conversations WHERE id=ANY($1::uuid[]) AND owner_id=$2 ORDER BY id FOR UPDATE',[ids,actor.id]);
      if(result.rows.length!==ids.length)throw new ServiceError('conversation_not_found',404);
      if(result.rows.some(row=>row.status==='active'&&row.active_request_id))throw new ServiceError('conversation_busy',409);
      // Revalidate once after waiting on all locks, never once per record.
      await client.query('SELECT users.resolve_nav_actor($1,$2)',[actor.authId,actor.id]);
      await client.query("UPDATE nav.conversations SET status='inactive' WHERE id=ANY($1::uuid[]) AND owner_id=$2 AND status='active'",[ids,actor.id]);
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
