import {viewQuery,optionsQuery,where,searchable} from './view-query.js';
import {TABLE_BATCH_SIZE,FILTER_BATCH_SIZE} from './pagination.js';
export const catalogKeys=['sectors','units','job_positions','contract_types','roles'] as const;
export type CatalogKey=typeof catalogKeys[number];
export type CatalogStatus='active'|'inactive';
export interface CatalogFields {name:string;description:string|null}
export interface CatalogRow extends CatalogFields {code:string|null;id:string;status:CatalogStatus;updated_at:string}
export type CatalogFilters=Partial<Record<'name'|'status',string|null>>;
export interface PermissionChanges {add:string[];remove:string[]}
export type CatalogFailure='denied'|'validation'|'not_found'|'conflict'|'in_use'|'protected_admin_role'|'unavailable'|'failed';
export type CatalogResult<T>={ok:true;data:T}|{ok:false;code:CatalogFailure};
export interface CatalogPage {rows:CatalogRow[];nextCursor:string|null}
export interface CatalogOptions {options:{value:string;label:string}[];nextOffset:number|null}
export type CatalogOperation='list'|'options'|'permissions'|'save'|'setStatus'|'remove';
export interface CatalogBridge {
 list(input:{catalog:CatalogKey;after?:string|null;filters?:CatalogFilters}):Promise<CatalogResult<CatalogPage>>;
 options(input:{catalog:CatalogKey;field:'name'|'status';search?:string;offset?:number}):Promise<CatalogResult<CatalogOptions>>;
 permissions(input:{roleId:string|null;mode:'available'|'assigned';search?:string;offset?:number}):Promise<CatalogResult<CatalogOptions>>;
 save(input:{catalog:CatalogKey;id:string|null;fields:CatalogFields;permissions?:PermissionChanges}):Promise<CatalogResult<CatalogRow>>;
 /** null: the row is no longer visible to this session (only admin sees inactive rows). */
 setStatus(input:{catalog:CatalogKey;id:string;status:CatalogStatus}):Promise<CatalogResult<CatalogRow|null>>;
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
 if(operation==='permissions'){
  if(input.roleId!==null&&!uuid(input.roleId)||!['available','assigned'].includes(input.mode as string)||input.search!==undefined&&!text(input.search,120)||!offset(input.offset))return null;
  const query=optionsQuery('users',input.mode==='available'?'permissions_overview':'role_permissions_overview',Number(input.offset??0));
  if(input.mode==='assigned')where(query,'role_id',input.roleId as string|null);query.order=['label','code','value'];return searchable(query,String(input.search??''),['label','code']);
 }
 if(!catalogKeys.includes(input.catalog as CatalogKey))return null;
 const p_catalog=input.catalog as CatalogKey;
 if(operation==='list'){
  if(input.after!==undefined&&input.after!==null&&!uuid(input.after))return null;
  const filters=input.filters??{};if(!object(filters))return null;
  for(const [key,value] of Object.entries(filters))if(!filterFields.includes(key)||value!==null&&(!text(value,120)||key==='status'&&!statuses.includes(value)))return null;
  const query=viewQuery('users',p_catalog+'_overview',p_catalog==='roles'?'id,name,code,description,status,updated_at':'id,name,description,status,updated_at');
  if(input.after)where(query,'id',input.after as string,'gt');for(const [key,value]of Object.entries(filters))where(query,key,value as string|null);return query;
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
  const permissions=input.permissions??{};
  if(!object(permissions)||Object.keys(permissions).some(key=>!['add','remove'].includes(key))||p_catalog!=='roles'&&Object.keys(permissions).length)return null;
  for(const value of Object.values(permissions))if(!Array.isArray(value)||value.length>1000||!value.every(uuid)||new Set(value.map(id=>id.toLowerCase())).size!==value.length)return null;
  const additions=permissions.add,removals=permissions.remove;
  if(Array.isArray(additions)&&Array.isArray(removals)&&additions.some(id=>removals.map((id:string)=>id.toLowerCase()).includes(id.toLowerCase())))return null;
  return {rpc:'save_catalog',args:{p_catalog,p_id:input.id,p_data:{name:fields.name.trim(),description:fields.description?.trim()||null},p_permissions:permissions}};
 }
 if(!uuid(input.id))return null;
 if(operation==='remove')return {rpc:'delete_catalog',args:{p_catalog,p_id:input.id}};
 if(operation==='setStatus'&&statuses.includes(input.status as string))return {rpc:'set_catalog_status',args:{p_catalog,p_id:input.id,p_status:input.status}};
 return null;
}
export function catalogRow(value:unknown):CatalogRow|null{
 if(object(value)&&value.code===undefined)value={...value,code:null};
 if(!object(value)||!uuid(value.id)||!text(value.name,120)||!value.name.trim()||value.code!==null&&(!text(value.code,120)||!value.code.trim())||value.description!==null&&!text(value.description,4096)||!statuses.includes(value.status as string)||!text(value.updated_at,64)||Number.isNaN(Date.parse(value.updated_at)))return null;
 return {id:value.id,name:value.name,code:value.code as string|null,description:value.description as string|null,status:value.status as CatalogStatus,updated_at:value.updated_at};
}
export function catalogPage(operation:'list'|'options'|'permissions',value:unknown,input:unknown):CatalogPage|CatalogOptions|null{
 if(!Array.isArray(value)||value.length>(operation==='list'?TABLE_BATCH_SIZE:FILTER_BATCH_SIZE))return null;
 if(operation==='list'){
  const rows=value.map(catalogRow);if(!rows.every((row):row is CatalogRow=>!!row)||new Set(rows.map(row=>row.id)).size!==rows.length)return null;
  return {rows,nextCursor:rows.length===TABLE_BATCH_SIZE?rows.at(-1)!.id:null};
 }
 const options:{value:string;label:string}[]=[];
 for(const item of value){if(!object(item)||!text(item.value,120)||!text(item.label,4096)||operation==='permissions'&&!uuid(item.value))return null;options.push({value:item.value,label:item.label});}
 if(new Set(options.map(item=>item.value)).size!==options.length)return null;
 return {options,nextOffset:options.length===FILTER_BATCH_SIZE?((input as {offset?:number}).offset??0)+FILTER_BATCH_SIZE:null};
}
