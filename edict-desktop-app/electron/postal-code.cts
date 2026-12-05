import type {SupabaseClient} from '@supabase/supabase-js';
import {postalDigits,parsePostalResponse,type PostalResult} from '../shared/postal-code.js';

/** The city resolver schema depends on the caller: users (settings managers) or customers (any active user). */
export async function lookupPostalAddress(client:SupabaseClient,input:unknown,fetcher:typeof fetch=fetch,schema:'users'|'customers'='users'):Promise<PostalResult>{
 const digits=postalDigits(input);if(!digits)return {ok:false,code:'validation'};
 try{
  const response=await fetcher('https://viacep.com.br/ws/'+digits+'/json/',{redirect:'error',signal:AbortSignal.timeout(8000)});
  if(!response.ok)return {ok:false,code:'unavailable'};
  const parsed=parsePostalResponse(await response.json(),digits);
  if(!parsed)return {ok:false,code:'unavailable'};
  if(parsed.notFound)return {ok:false,code:'not_found'};
  const result=await client.schema(schema).rpc('resolve_postal_city',{p_ibge_code:parsed.ibge,p_state:parsed.state});
  if(result.error)return {ok:false,code:result.error.code==='42501'?'denied':'unavailable'};
  const city=result.data as {id?:unknown;name?:unknown}|null;
  if(city&&(typeof city.id!=='string'||!/^([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i.test(city.id)||typeof city.name!=='string'||!city.name))return {ok:false,code:'unavailable'};
  return {ok:true,data:{postal_code:parsed.postal_code,address:parsed.address,neighborhood:parsed.neighborhood,city:city?{id:city.id as string,name:city.name as string}:null}};
 }catch{return {ok:false,code:'unavailable'};}
}
