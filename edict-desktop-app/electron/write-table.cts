import type {SupabaseClient} from '@supabase/supabase-js';
import type {TableWrite} from '../shared/table-write.js';
import {readView} from './read-view.cjs';
/** Executes one direct write and returns the affected id; data is null when no row matched (not found). */
export async function writeTable(client:SupabaseClient,request:TableWrite){
 const table=client.schema(request.schema).from(request.table);
 if(request.write==='insert')return await table.insert(request.values).select('id').single();
 if(request.write==='update'){
  let update=table.update(request.values).eq('id',request.id);
  if(request.expectedUpdatedAt!==undefined)update=update.eq('updated_at',request.expectedUpdatedAt);
  return await update.select('id').maybeSingle();
 }
 return await table.delete().eq('id',request.id).select('id').maybeSingle();
}
/** `writtenId` distinguishes a committed write from its subsequent view read. */
export async function applyWrite(client:SupabaseClient,request:TableWrite):Promise<{data:unknown;error:{code:string;message:string}|null;writtenId?:string}>{
 const written=await writeTable(client,request);
 if(written.error)return {data:null,error:written.error};
 if(!written.data)return {data:null,error:{code:'P0002',message:'not_found'}};
 const writtenId=written.data.id as string;
 if(request.write==='delete'||!request.row)return {data:null,error:null,writtenId};
 const row=request.row;
 try {
  const result=await readView(client,{...row,filters:[...row.filters,{column:'id',operator:'eq',value:writtenId}]});
  return {...result,writtenId};
 } catch {
  return {data:null,error:{code:'row_read_failed',message:'row_read_failed'},writtenId};
 }
}
