import type {SupabaseClient} from '@supabase/supabase-js';
import type {ViewQuery} from '../shared/view-query.js';
/** Only request builders with fixed view/column names reach this executor. */
export async function readView(client:SupabaseClient,request:ViewQuery){
 // The shared table/select components own explicit retry and error feedback.
 let query=client.schema(request.schema).from(request.view).select(request.select).retry(false);
 for(const filter of request.filters){
  if(filter.operator==='or')query=query.or(filter.value!);
  else if(filter.operator==='is')query=query.is(filter.column,null);
  else if(filter.operator==='gte')query=query.gte(filter.column,filter.value!);
  else if(filter.operator==='lt')query=query.lt(filter.column,filter.value!);
  else query=query[filter.operator](filter.column,filter.value!);
 }
 // A leading '-' orders that column descending (newest first, for example).
 for(const column of request.order)query=column.startsWith('-')?query.order(column.slice(1),{ascending:false}):query.order(column,{ascending:true});
 query=request.offset===undefined?query.limit(request.limit):query.range(request.offset,request.offset+request.limit-1);
 return request.single?await query.maybeSingle():await query;
}
