import {viewQuery,optionsQuery,where,searchable,personSearch} from './view-query.js';
import {TABLE_BATCH_SIZE,FILTER_BATCH_SIZE} from './pagination.js';
import type {PostalResult} from './postal-code.js';
import type {ProfileReference} from './profile.js';
import {rowQuery,saveWrite,type TableWrite} from './table-write.js';
const userSelect='id,name,corporate_email,cpf,status,updated_at,has_access,unit,sector,role,contract_type,job_position';

export const userTextFields=['name','cpf','corporate_email'] as const;
export const userReferenceFields=['unit_id','sector_id','job_position_id','contract_type_id','role_id'] as const;
export type UserFields={name:string;is_unit_manager:boolean;is_sector_leader:boolean}&Record<Exclude<typeof userTextFields[number],'name'>,string|null>&Record<typeof userReferenceFields[number],string|null>;
export type UserStatus='active'|'inactive';
export interface ManagedUser {
 id:string;name:string;corporate_email:string|null;cpf:string|null;status:UserStatus;updated_at:string;has_access:boolean;
 unit:ProfileReference|null;sector:ProfileReference|null;role:ProfileReference|null;
 contract_type:ProfileReference|null;job_position:ProfileReference|null;
}
export interface UserDetail {row:ManagedUser;fields:UserFields}
export type UserFilterKey='search'|'status'|'unit'|'sector'|'role';
export type UserFilters=Partial<Record<UserFilterKey,string|null>>;
export type UserOptionField=Exclude<UserFilterKey,'search'>|'contract_type'|'job_position'|'city'|'gender';
export type UserOperation='list'|'get'|'options'|'save'|'setStatus'|'remove';
export type UserFailure='denied'|'validation'|'not_found'|'conflict'|'stale_record'|'in_use'|'email_mismatch'|'last_settings_access'|'unavailable'|'failed';
export type UserResult<T>={ok:true;data:T}|{ok:false;code:UserFailure};
export type UserSaveInput={id:null;fields:UserFields}|{id:string;fields:Partial<UserFields>;expectedUpdatedAt:string};
export type UserWriteResult={ok:true;data:ManagedUser|null;id:string}|{ok:false;code:UserFailure};
export interface UserPage {rows:ManagedUser[];nextCursor:string|null}
export interface UserOptionPage {options:{value:string;label:string}[];nextOffset:number|null}
export interface UserOptionsInput {field:UserOptionField;search?:string;offset?:number;purpose?:'filter'|'form'}
export interface UsersBridge {
 lookupPostalCode(input:{postalCode:string}):Promise<PostalResult>;
 list(input?:{after?:string|null;filters?:UserFilters}):Promise<UserResult<UserPage>>;
 get(input:{id:string}):Promise<UserResult<UserDetail>>;
 options(input:UserOptionsInput):Promise<UserResult<UserOptionPage>>;
 save(input:UserSaveInput):Promise<UserWriteResult>;
 setStatus(input:{id:string;status:UserStatus;expectedUpdatedAt:string}):Promise<UserWriteResult>;
 remove(input:{id:string}):Promise<UserResult<null>>;
}
const object=(value:unknown):value is Record<string,unknown>=>!!value&&typeof value==='object'&&!Array.isArray(value);
const uuid=(value:unknown):value is string=>typeof value==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
const text=(value:unknown,max=4096):value is string=>typeof value==='string'&&value.length<=max;
const timestamp=(value:unknown):value is string=>text(value,64)&&!Number.isNaN(Date.parse(value));
const cpf=(value:unknown):value is string=>typeof value==='string'&&/^\d{11}$/.test(value);
const flags=['is_unit_manager','is_sector_leader'] as const;
const fieldNames=[...userTextFields,...userReferenceFields,...flags];
const optionFields=['name','status','unit','sector','role','contract_type','job_position','city','gender'];
const filterFields=['search','status','unit','sector','role'];
/** Users search the name or the corporate e-mail as text, and the CPF as digits. */
export const userSearch=(text:string)=>personSearch(text,'cpf',['name','corporate_email']);
export function emptyUserFields():UserFields {
 return Object.fromEntries([...userTextFields.map(key=>[key,key==='name'?'':null]),...userReferenceFields.map(key=>[key,null]),['is_unit_manager',false],['is_sector_leader',false]]) as UserFields;
}
function fields(value:unknown):UserFields|null;
function fields(value:unknown,partial:true):Partial<UserFields>|null;
function fields(value:unknown,partial=false):Partial<UserFields>|null {
 if(!object(value))return null;
 const keys=Object.keys(value);
 if(!keys.length||keys.some(key=>!fieldNames.includes(key as keyof UserFields))||!partial&&keys.length!==fieldNames.length)return null;
 const result:Partial<UserFields>={};
 for(const key of userTextFields){
  if(!Object.hasOwn(value,key))continue;
  const current=value[key];
  if(key==='name'){if(!text(current,120)||!current.trim())return null;result.name=current.trim();}
  else {
   if(current!==null&&!text(current,key.includes('email')?320:4096))return null;
   result[key]=typeof current==='string'?current.trim()||null:null;
  }
 }
 for(const key of userReferenceFields){
  if(!Object.hasOwn(value,key))continue;
  if(value[key]!==null&&!uuid(value[key]))return null;
  result[key]=value[key] as string|null;
 }
 for(const key of flags){
  if(!Object.hasOwn(value,key))continue;
  if(typeof value[key]!=='boolean')return null;
  result[key]=value[key];
 }
 if(result.cpf&&!cpf(result.cpf))return null;
 for(const key of ['corporate_email'] as const)if(result[key]&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(result[key]!))return null;
 if(!partial&&(result.is_unit_manager&&!result.unit_id||result.is_sector_leader&&(!result.unit_id||!result.sector_id)))return null;
 return result;
}
export function userRequest(operation:UserOperation,input:unknown={}) {
 if(!object(input))return null;
 if(operation==='list') {
  if(input.after!==undefined&&input.after!==null&&!uuid(input.after))return null;
  const selected=input.filters??{};if(!object(selected))return null;
  const filters:UserFilters={};
  for(const [key,value] of Object.entries(selected)){
   if(!filterFields.includes(key)||value!==null&&(!text(value,320)||key==='status'&&!['active','inactive'].includes(value)||!['search','status'].includes(key)&&!uuid(value))||key==='search'&&!value?.trim())return null;
   filters[key as UserFilterKey]=value as string|null;
  }
  const query=viewQuery('users','user_overview',userSelect);
  if(input.after)where(query,'id',input.after as string,'gt');
  // Name, CPF or e-mail is one typed search; the other filters are chosen options.
  for(const [key,value]of Object.entries(filters)){if(key==='search')searchable(query,...userSearch(value!));else where(query,['unit','sector','role'].includes(key)&&value!==null?key+'->>id':key,value!);}
  return query;
 }
 if(operation==='options') {
  if(!optionFields.includes(input.field as string)||input.search!==undefined&&!text(input.search,120)||input.offset!==undefined&&(!Number.isSafeInteger(input.offset)||(input.offset as number)<0||(input.offset as number)>2147483627)||input.purpose!==undefined&&!['filter','form'].includes(input.purpose as string))return null;
  if((input.purpose??'filter')==='filter'&&(!filterFields.includes(input.field as string)||input.field==='search')||input.purpose==='form'&&['name','status'].includes(input.field as string))return null;
  const catalog={unit:'units',sector:'sectors',role:'roles',contract_type:'contract_types',job_position:'job_positions'}[input.field as string];
  const form=input.purpose==='form'&&catalog;const query=optionsQuery('users',form?catalog+'_overview':'user_filter_options',Number(input.offset??0),form?'value:id,label:name':'value,label');
  if(form){query.order=['name','id'];where(query,'status','active');return searchable(query,String(input.search??''),['name']);}
  where(query,'field',input.field as string);where(query,'purpose',String(input.purpose??'filter'));return searchable(query,String(input.search??''));
 }
 if(operation==='save'){
  const row=rowQuery('users','user_overview',userSelect);
  if(input.id===null){const data=fields(input.fields);return data?saveWrite('users','users',null,data,row):null;}
  if(!uuid(input.id)||!timestamp(input.expectedUpdatedAt))return null;
  const values=fields(input.fields,true);
  return values?{write:'update',schema:'users',table:'users',id:input.id,values,row,expectedUpdatedAt:input.expectedUpdatedAt} satisfies TableWrite:null;
 }
 if(!uuid(input.id))return null;
 if(operation==='get'){const query=viewQuery('users','user_edit_details','row,fields',1);where(query,'id',input.id);query.single=true;return query;}
 if(operation==='remove'){const remove:TableWrite={write:'delete',schema:'users',table:'users',id:input.id};return remove;}
 if(operation==='setStatus'&&['active','inactive'].includes(input.status as string)&&timestamp(input.expectedUpdatedAt))
  return {write:'update',schema:'users',table:'users',id:input.id,values:{status:input.status},row:rowQuery('users','user_overview',userSelect),expectedUpdatedAt:input.expectedUpdatedAt} satisfies TableWrite;
 return null;
}
function reference(value:unknown):ProfileReference|null|undefined {
 if(value===null)return null;
 return object(value)&&uuid(value.id)&&text(value.name)&&!!value.name.trim()?{id:value.id,name:value.name}:undefined;
}
export function managedUser(value:unknown):ManagedUser|null {
 if(!object(value)||!uuid(value.id)||!text(value.name,120)||!value.name.trim()||value.corporate_email!==null&&!text(value.corporate_email,320)||value.cpf!==undefined&&value.cpf!==null&&!cpf(value.cpf)||!['active','inactive'].includes(value.status as string)||!timestamp(value.updated_at)||typeof value.has_access!=='boolean')return null;
 const unit=reference(value.unit),sector=reference(value.sector),role=reference(value.role),contract_type=reference(value.contract_type),job_position=reference(value.job_position);
 if([unit,sector,role,contract_type,job_position].includes(undefined))return null;
 return {id:value.id,name:value.name,corporate_email:value.corporate_email as string|null,cpf:(value.cpf as string|null|undefined)??null,status:value.status as UserStatus,updated_at:value.updated_at,has_access:value.has_access,unit:unit!,sector:sector!,role:role!,contract_type:contract_type!,job_position:job_position!};
}
export function userDetail(value:unknown):UserDetail|null {
 if(!object(value))return null;
 const row=managedUser(value.row),data=fields(value.fields);
 return row&&data&&row.name===data.name&&(row.unit?.id??null)===data.unit_id&&(row.sector?.id??null)===data.sector_id&&(row.role?.id??null)===data.role_id&&(row.job_position?.id??null)===data.job_position_id&&(row.contract_type?.id??null)===data.contract_type_id&&row.corporate_email===data.corporate_email?{row,fields:data}:null;
}
export function userPage(operation:'list'|'options',value:unknown,input:unknown):UserPage|UserOptionPage|null {
 if(!Array.isArray(value)||value.length>(operation==='list'?TABLE_BATCH_SIZE:FILTER_BATCH_SIZE))return null;
 if(operation==='list'){
  const rows=value.map(managedUser);
  if(!rows.every((row):row is ManagedUser=>!!row)||new Set(rows.map(row=>row.id)).size!==rows.length)return null;
  return {rows,nextCursor:rows.length===TABLE_BATCH_SIZE?rows.at(-1)!.id:null};
 }
 const field=(input as UserOptionsInput).field;
 const options:{value:string;label:string}[]=[];
 for(const item of value){
  if(!object(item)||!text(item.value,120)||!text(item.label)||!['name','status'].includes(field)&&!uuid(item.value)||field==='status'&&!['active','inactive'].includes(item.value as string))return null;
  options.push({value:item.value,label:item.label});
 }
 if(new Set(options.map(option=>option.value)).size!==options.length)return null;
 const offset=(input as UserOptionsInput).offset??0;
 return {options,nextOffset:options.length===FILTER_BATCH_SIZE?offset+FILTER_BATCH_SIZE:null};
}
