import type pg from 'pg';
import type {Actor} from './contracts.js';
import {ServiceError} from './errors.js';

export type MemoryScope='personal'|'organization';
export interface MemoryRecord {id:string;ownerId:string;scope:MemoryScope;content:string;truncated:boolean;sourceConversationId:string|null;confirmed:boolean;updatedAt:string;status:string}
const memory=(row:Record<string,any>):MemoryRecord=>({id:row.id,ownerId:row.owner_id,scope:row.scope??'personal',content:row.content,truncated:!!row.truncated,sourceConversationId:row.source_conversation_id,confirmed:!!row.confirmed_at,updatedAt:new Date(row.updated_at).toISOString(),status:row.status??'active'});
export class Workspace {
 constructor(private readonly database:pg.Pool){}
 private async transaction<T>(actor:Actor,work:(client:pg.PoolClient)=>Promise<T>){
  const client=await this.database.connect();try{
   await client.query('BEGIN');await client.query('SELECT users.resolve_sophia_actor($1,$2)',[actor.authId,actor.id]);
   await client.query("SELECT set_config('request.jwt.claim.sub',$1,true)",[actor.authId]);
   const result=await work(client);await client.query('COMMIT');return result;
  }catch(error){await client.query('ROLLBACK');throw error;}finally{client.release();}
 }
 private cursor(after?:string){if(!after)return null;try{const value=JSON.parse(Buffer.from(after,'base64url').toString());if(!/^[0-9a-f-]{36}$/i.test(value.id)||!Number.isFinite(Date.parse(value.updatedAt)))throw Error();return value as {id:string;updatedAt:string};}catch{throw new ServiceError('invalid_cursor',400);}}
 private page(rows:any[]){const items=rows.slice(0,100),last=items.at(-1);return {items,nextCursor:rows.length>100&&last?Buffer.from(JSON.stringify({id:last.id,updatedAt:last.cursor_time})).toString('base64url'):null};}
 async folders(actor:Actor,after?:string,search?:string,offset=0){
  if(search!==undefined){
   const escaped=search.trim().replace(/[\\%_]/g,'\\$&');
   const {rows}=await this.database.query(`SELECT id,name,updated_at FROM sophia.folders_overview WHERE owner_id=$1 AND name ILIKE $2 ORDER BY name,id LIMIT 21 OFFSET $3`,[actor.id,'%'+escaped+'%',offset]);
   return {items:rows.slice(0,20).map(row=>({id:row.id,name:row.name,updatedAt:new Date(row.updated_at).toISOString()})),nextCursor:null,nextOffset:rows.length>20?offset+20:null};
  }
  const c=this.cursor(after);const {rows}=await this.database.query(`SELECT *,updated_at::text AS cursor_time FROM sophia.folders_overview WHERE owner_id=$1 AND ($2::timestamptz IS NULL OR (updated_at,id)<($2::timestamptz,$3::uuid)) ORDER BY updated_at DESC,id DESC LIMIT 101`,[actor.id,c?.updatedAt??null,c?.id??null]);
  const page=this.page(rows);return {...page,items:page.items.map(row=>({id:row.id,name:row.name,updatedAt:new Date(row.updated_at).toISOString()}))};
 }
 async saveFolder(actor:Actor,id:string,name:string){return this.transaction(actor,async client=>{
  const current=await client.query('SELECT * FROM sophia.folders WHERE id=$1 FOR UPDATE',[id]);
  if(current.rows.length&&(current.rows[0].owner_id!==actor.id||current.rows[0].status!=='active'))throw new ServiceError('folder_not_found',404);
  if(current.rows[0]?.name===name.trim())return {id:current.rows[0].id,name:current.rows[0].name,updatedAt:new Date(current.rows[0].updated_at).toISOString()};
  const {rows}=await client.query(`INSERT INTO sophia.folders(id,owner_id,name) VALUES($1,$2,$3) ON CONFLICT(id) DO UPDATE SET name=EXCLUDED.name WHERE sophia.folders.owner_id=$2 AND sophia.folders.status='active' RETURNING id,name,updated_at`,[id,actor.id,name.trim()]);
  if(!rows[0])throw new ServiceError('folder_not_found',404);return {id:rows[0].id,name:rows[0].name,updatedAt:new Date(rows[0].updated_at).toISOString()};
 });}
 async deleteFolder(actor:Actor,id:string){
  await this.database.query('SELECT sophia.delete_folder($1,$2,$3)',[actor.authId,actor.id,id]);
 }
 async saveConversation(actor:Actor,id:string,input:{folderId?:string|null}){
  return (await this.database.query('SELECT sophia.save_workspace($1,$2,$3,$4::jsonb) AS data',[actor.authId,actor.id,id,input])).rows[0].data as {id:string;title:string;folderId:string|null;updatedAt:string};
 }
 async memories(actor:Actor,after?:string,search='',confirmedOnly=false,scope?:MemoryScope,state?:'confirmed'|'pending'){
  const c=this.cursor(after),escaped=search.trim().slice(0,200).replace(/[\\%_]/g,'\\$&');
  const {rows}=await this.database.query(`SELECT id,owner_id,scope,CASE WHEN $4='' THEN left(content,240) ELSE substring(content FROM greatest(1,strpos(lower(content),lower($8))-80) FOR 240) END AS content,length(content)>240 AS truncated,
    source_conversation_id,confirmed_at,updated_at,updated_at::text AS cursor_time
    FROM sophia.memories_overview WHERE
    (scope='organization' OR owner_id=$1)
    AND ($2::timestamptz IS NULL OR (updated_at,id)<($2::timestamptz,$3::uuid))
    AND ($4='' OR content ILIKE $4) AND (NOT $5::boolean OR confirmed_at IS NOT NULL)
    AND ($6::text IS NULL OR scope=$6) AND ($7::text IS NULL OR ($7='confirmed')=(confirmed_at IS NOT NULL))
    ORDER BY updated_at DESC,id DESC LIMIT 101`,[actor.id,c?.updatedAt??null,c?.id??null,escaped?'%'+escaped+'%':'',confirmedOnly,scope??(confirmedOnly?null:'personal'),state??null,search.trim().slice(0,200)]);
  const page=this.page(rows);return {...page,items:page.items.map(memory)};
 }
 async getMemory(actor:Actor,id:string,confirmedOnly=false,personalOnly=false){
  const {rows}=await this.database.query(`SELECT * FROM sophia.memories_overview WHERE id=$1
    AND (scope='organization' OR owner_id=$2)
    AND (NOT $3::boolean OR confirmed_at IS NOT NULL) AND (NOT $4::boolean OR scope='personal')`,[id,actor.id,confirmedOnly,personalOnly]);
  if(!rows[0])throw new ServiceError('memory_not_found',404);return memory(rows[0]);
 }
 async saveMemory(actor:Actor,input:{id:string;content:string;scope?:MemoryScope;sourceConversationId?:string|null;previousContent?:string},confirmed:boolean){
  const scope=input.scope??'personal';
  const {rows}=await this.database.query('SELECT sophia.save_memory($1,$2,$3,$4,$5,$6,$7,$8) AS data',
    [actor.authId,actor.id,input.id,input.content,scope,input.sourceConversationId??null,input.previousContent??null,confirmed]);
  return memory(rows[0].data);
 }
 async setMemory(actor:Actor,id:string,action:'confirm'|'forget'){
  const {rows}=await this.database.query('SELECT sophia.set_memory_state($1,$2,$3,$4) AS data',[actor.authId,actor.id,id,action]);return memory(rows[0].data);
 }
}

/** Confirmed memories of the office, newest first, for agents that run outside the chat. */
export async function officeMemories(db:{query(sql:string):Promise<{rows:any[]}>}):Promise<string[]>{
 const {rows}=await db.query("SELECT left(content,2000) AS content FROM sophia.memories_overview WHERE scope='organization' AND confirmed_at IS NOT NULL ORDER BY updated_at DESC,id DESC LIMIT 20");
 return rows.map(row=>row.content as string);
}
