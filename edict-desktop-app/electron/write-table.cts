import type {SupabaseClient} from '@supabase/supabase-js';
import type {TableWrite} from '../shared/table-write.js';
import {readView} from './read-view.cjs';
/** Executes one direct write and returns the affected id; data is null when no row matched (not found). */
export async function writeTable(client:SupabaseClient,request:TableWrite){
 const table=client.schema(request.schema).from(request.table);
 if(request.write==='insert')return await table.insert(request.values).select('id').single();
 if(request.write==='update')return await table.update(request.values).eq('id',request.id).select('id').maybeSingle();
 return await table.delete().eq('id',request.id).select('id').maybeSingle();
}
/** Writes and, for inserts/updates with `row`, returns the view row like the old RPCs did; missing rows become P0002. */
export async function applyWrite(client:SupabaseClient,request:TableWrite):Promise<{data:unknown;error:{code:string;message:string}|null}>{
 const written=await writeTable(client,request);
 if(written.error)return {data:null,error:written.error};
 if(!written.data)return {data:null,error:{code:'P0002',message:'not_found'}};
 if(request.write==='delete'||!request.row)return {data:null,error:null};
 const row=request.row;
 return await readView(client,{...row,filters:[...row.filters,{column:'id',operator:'eq',value:written.data.id as string}]});
}
