import {viewQuery,optionsQuery,where,searchable} from './view-query.js';
import {TABLE_BATCH_SIZE,FILTER_BATCH_SIZE} from './pagination.js';
import {rowQuery,saveWrite,type TableWrite} from './table-write.js';
const catalogSelect='id,name,description,status,updated_at';
export const catalogKeys=['sectors','units','job_positions','contract_types','roles'] as const;
export type CatalogKey=typeof catalogKeys[number];
export type CatalogStatus='active'|'inactive';
export interface CatalogFields {name:string;description:string|null}
export interface CatalogRow extends CatalogFields {id:string;status:CatalogStatus;updated_at:string}
export type CatalogFilters=Partial<Record<'name'|'status',string|null>>;
export type CatalogFailure='denied'|'validation'|'not_found'|'conflict'|'in_use'|'last_settings_access'|'unavailable'|'failed';
export type CatalogResult<T>={ok:true;data:T}|{ok:false;code:CatalogFailure};
export type CatalogWriteResult={ok:true;data:CatalogRow|null;id:string}|{ok:false;code:CatalogFailure};
export interface CatalogPage {rows:CatalogRow[];nextCursor:string|null}
export interface CatalogOptions {options:{value:string;label:string}[];nextOffset:number|null}
export type CatalogOperation='list'|'get'|'options'|'save'|'setStatus'|'remove';
export interface CatalogBridge {
 list(input:{catalog:CatalogKey;after?:string|null;filters?:CatalogFilters}):Promise<CatalogResult<CatalogPage>>;
 get(input:{catalog:CatalogKey;id:string}):Promise<CatalogResult<CatalogRow>>;
 options(input:{catalog:CatalogKey;field:'name'|'status';search?:string;offset?:number}):Promise<CatalogResult<CatalogOptions>>;
 save(input:{catalog:CatalogKey;id:string|null;fields:CatalogFields}):Promise<CatalogWriteResult>;
 setStatus(input:{catalog:CatalogKey;id:string;status:CatalogStatus}):Promise<CatalogWriteResult>;
 remove(input:{catalog:CatalogKey;id:string}):Promise<CatalogResult<null>>;
}
const object=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==='object'&&!Array.isArray(v);
const text=(v:unknown,max:number):v is string=>typeof v==='string'&&v.length<=max;
const uuid=(v:unknown):v is string=>typeof v==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
const statuses=['active','inactive'];
const filterFields=['name','status'];
const offset=(v:unknown)=>v===undefined||Number.isSafeInteger(v)&&(v as number)>=0&&(v as number)<=2147483627;
export function catalogRequest(operation:CatalogOperation,input:unknown){
 if(!object(input))return null;
 if(!catalogKeys.includes(input.catalog as CatalogKey))return null;
 const p_catalog=input.catalog as CatalogKey;
 if(operation==='list'){
  if(input.after!==undefined&&input.after!==null&&!uuid(input.after))return null;
  const filters=input.filters??{};if(!object(filters))return null;
  for(const [key,value] of Object.entries(filters))if(!filterFields.includes(key)||value!==null&&(!text(value,120)||key==='status'&&!statuses.includes(value)))return null;
  const query=viewQuery('users',p_catalog+'_overview',catalogSelect);
  if(input.after)where(query,'id',input.after as string,'gt');
  // Name is a typed search; Status is a chosen option.
  for(const [key,value]of Object.entries(filters)){if(key==='name'){if(!(value as string|null)?.trim())return null;searchable(query,(value as string).trim(),['name']);}else where(query,key,value as string|null);}
  return query;
 }
 if(operation==='options'){
  if(!filterFields.includes(input.field as string)||input.search!==undefined&&!text(input.search,120)||!offset(input.offset))return null;
  const query=optionsQuery('users','catalog_filter_options',Number(input.offset??0));where(query,'catalog',p_catalog);where(query,'field',input.field as string);return searchable(query,String(input.search??''));
 }
 if(operation==='save'){
  if(input.id!==null&&!uuid(input.id)||!object(input.fields))return null;
  const fields=input.fields;
  const allowed=['name','description'];
  if(Object.keys(fields).length!==allowed.length||Object.keys(fields).some(key=>!allowed.includes(key))||!text(fields.name,120)||!fields.name.trim()||fields.description!==null&&!text(fields.description,4096))return null;
  return saveWrite('users',p_catalog,input.id as string|null,{name:fields.name.trim(),description:fields.description?.trim()||null},rowQuery('users',p_catalog+'_overview',catalogSelect));
 }
 if(!uuid(input.id))return null;
 if(operation==='get'){
  const query=rowQuery('users',p_catalog+'_overview',catalogSelect);
  where(query,'id',input.id);
  return query;
 }
 if(operation==='remove'){const remove:TableWrite={write:'delete',schema:'users',table:p_catalog,id:input.id};return remove;}
 if(operation==='setStatus'&&statuses.includes(input.status as string))return saveWrite('users',p_catalog,input.id,{status:input.status},rowQuery('users',p_catalog+'_overview',catalogSelect));
 return null;
}
export function catalogRow(value:unknown):CatalogRow|null{
 if(!object(value)||!uuid(value.id)||!text(value.name,120)||!value.name.trim()||value.description!==null&&!text(value.description,4096)||!statuses.includes(value.status as string)||!text(value.updated_at,64)||Number.isNaN(Date.parse(value.updated_at)))return null;
 return {id:value.id,name:value.name,description:value.description as string|null,status:value.status as CatalogStatus,updated_at:value.updated_at};
}
export function catalogPage(operation:'list'|'options',value:unknown,input:unknown):CatalogPage|CatalogOptions|null{
 if(!Array.isArray(value)||value.length>(operation==='list'?TABLE_BATCH_SIZE:FILTER_BATCH_SIZE))return null;
 if(operation==='list'){
  const rows=value.map(catalogRow);if(!rows.every((row):row is CatalogRow=>!!row)||new Set(rows.map(row=>row.id)).size!==rows.length)return null;
  return {rows,nextCursor:rows.length===TABLE_BATCH_SIZE?rows.at(-1)!.id:null};
 }
 const options:{value:string;label:string}[]=[];
 for(const item of value){if(!object(item)||!text(item.value,120)||!text(item.label,4096))return null;options.push({value:item.value,label:item.label});}
 if(new Set(options.map(item=>item.value)).size!==options.length)return null;
 return {options,nextOffset:options.length===FILTER_BATCH_SIZE?((input as {offset?:number}).offset??0)+FILTER_BATCH_SIZE:null};
}
