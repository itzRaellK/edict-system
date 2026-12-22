import type pg from 'pg';
import type {Actor} from './contracts.js';
import {ServiceError,publicError} from './errors.js';
import {withSession} from './record-management.js';

/**
 * Instructions for the agents (sophia.instructions, docs/application/20-memorias-e-treinamentos.md): only the text, with
 * no title and no link to an agent; the files go through knowledge-files.ts. Reads are of the backend role; writes are
 * direct in the table, in the session of the person (RLS, metadata and audit by trigger). Delete inactivates.
 */
export interface InstructionRow {id:string;notes:string|null;files:number;updatedAt:string}
export interface InstructionDetail {id:string;notes:string|null;revision:string}

const PAGE=100;
export class Instructions {
 constructor(private readonly database:pg.Pool){}
 async list(_actor:Actor,offset=0,search=''){
  const term=search.trim();
  const {rows}=await this.database.query(`SELECT i.id,left(i.notes,240) AS notes,i.updated_at,
     (SELECT count(*)::int FROM documents.knowledge_documents kd WHERE kd.instruction_id=i.id AND kd.status='active') AS files
    FROM sophia.instructions i WHERE i.status='active' AND ($1='' OR strpos(lower(coalesce(i.notes,'')),lower($1))>0)
    ORDER BY i.updated_at DESC,i.id DESC LIMIT ${PAGE+1} OFFSET $2`,[term,offset]);
  return {items:rows.slice(0,PAGE).map(row=>({id:row.id,notes:row.notes,files:row.files,updatedAt:new Date(row.updated_at).toISOString()}) satisfies InstructionRow),
   nextOffset:rows.length>PAGE?offset+PAGE:null};
 }
 async get(_actor:Actor,id:string):Promise<InstructionDetail>{
  const {rows:[row]}=await this.database.query(`SELECT id,notes,to_jsonb(updated_at)#>>'{}' AS revision FROM sophia.instructions WHERE id=$1 AND status='active'`,[id]);
  if(!row)throw new ServiceError('instruction_not_found',404);
  return {id:row.id,notes:row.notes,revision:row.revision};
 }
 async create(actor:Actor,input:{id:string;notes:string|null}){
  return withSession(this.database,actor,async db=>{
   const {rows:[row]}=await db.query<{updated_at:Date}>('INSERT INTO sophia.instructions(id,notes) VALUES($1,$2) ON CONFLICT(id) DO NOTHING RETURNING updated_at',[input.id,input.notes]);
   if(!row)throw new ServiceError('instruction_conflict',409);
   return {id:input.id,updatedAt:row.updated_at.toISOString()};
  }).catch(error=>{throw publicError(error);});
 }
 /** Changes the text only if nobody changed it since it was opened (revision = updated_at). */
 async edit(actor:Actor,id:string,input:{notes:string|null;revision:string}){
  return withSession(this.database,actor,async db=>{
   const {rows:[row]}=await db.query<{updated_at:Date}>(`UPDATE sophia.instructions SET notes=$2 WHERE id=$1 AND status='active' AND updated_at=$3::timestamptz RETURNING updated_at`,[id,input.notes,input.revision]);
   if(!row){
    const {rows}=await db.query('SELECT 1 FROM sophia.instructions WHERE id=$1 AND status=$2',[id,'active']);
    throw new ServiceError(rows.length?'instruction_conflict':'instruction_not_found',rows.length?409:404);
   }
   return {updatedAt:row.updated_at.toISOString()};
  }).catch(error=>{throw publicError(error);});
 }
 async remove(actor:Actor,id:string){
  await withSession(this.database,actor,async db=>{
   const {rowCount}=await db.query(`UPDATE sophia.instructions SET status='inactive' WHERE id=$1 AND status='active'`,[id]);
   if(!rowCount)throw new ServiceError('instruction_not_found',404);
  }).catch(error=>{throw publicError(error);});
 }
}
