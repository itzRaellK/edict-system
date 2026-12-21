import {viewQuery,optionsQuery,where,searchable,personSearch} from './view-query.js';
import {TABLE_BATCH_SIZE,FILTER_BATCH_SIZE} from './pagination.js';
import {isInstant,isPeriodKey,wherePeriod} from './period.js';
import type {ProfileReference} from './profile.js';
import {rowQuery,saveWrite,type TableWrite} from './table-write.js';
const clientSelect='id,person_type,name,document,neighborhood,city,origin,lead_id,status,created_at,updated_at',originSelect='id,name,description,user,status,updated_at';

export type PersonType='individual'|'company';
export const clientTextFields=['name','document','identity_number','phone','postal_code','address','neighborhood','city_name','notes'] as const;
export const clientReferenceFields=['city_id','state_id','unit_id','origin_id','lead_id'] as const;
const limits:Record<typeof clientTextFields[number],number>={name:160,document:14,identity_number:20,phone:13,postal_code:8,address:200,neighborhood:120,city_name:120,notes:3000};
export type ClientFields={person_type:PersonType;name:string}&Record<Exclude<typeof clientTextFields[number],'name'>,string|null>&Record<typeof clientReferenceFields[number],string|null>;
export type RecordStatus='active'|'inactive';
export interface Client {
 id:string;person_type:PersonType;name:string;document:string;neighborhood:string|null;city:string|null;
 origin:ProfileReference|null;lead_id:string|null;status:RecordStatus;created_at:string;updated_at:string;
}
export interface ClientLabels {city:string|null;state:string|null;unit:string;origin:string|null}
export interface ClientDetail {row:Client;fields:ClientFields;labels:ClientLabels}
export type ClientFilterKey='search'|'neighborhood'|'city'|'origin'|'status';
export type ClientFilters=Partial<Record<'from'|'to'|ClientFilterKey,string|null>>;
export type ClientFormOption='unit'|'origin'|'state'|'city';
export type ClientFilterOption='neighborhood'|'city'|'origin';
export type ClientOptionsInput={field:ClientFormOption;purpose?:'form';search?:string;offset?:number;parent?:string}|{field:ClientFilterOption;purpose:'filter';search?:string;offset?:number};
export type ClientOperation='list'|'get'|'options'|'save'|'setStatus'|'remove';
export type ClientFailure='denied'|'validation'|'not_found'|'conflict'|'document_exists'|'in_use'|'unavailable'|'failed';
export type ClientResult<T>={ok:true;data:T}|{ok:false;code:ClientFailure};
export interface ClientPage {rows:Client[];nextCursor:string|null}
export interface OptionPage {options:{value:string;label:string}[];nextOffset:number|null}

export interface Origin {id:string;name:string;description:string|null;user:ProfileReference|null;status:RecordStatus;updated_at:string}
export interface OriginFields {name:string;user_id:string|null;description:string|null}
export type OriginOperation='list'|'options'|'save'|'setStatus'|'remove';
export interface OriginPage {rows:Origin[];nextCursor:string|null}

export interface ClientsBridge {
 list(input:{after?:string|null;filters?:ClientFilters}):Promise<ClientResult<ClientPage>>;
 get(input:{id:string}):Promise<ClientResult<ClientDetail>>;
 options(input:ClientOptionsInput):Promise<ClientResult<OptionPage>>;
 save(input:{id:string|null;fields:ClientFields}):Promise<ClientResult<Client>>;
 /** null: the row is no longer visible to this session (only admin sees inactive rows). */
 setStatus(input:{id:string;status:RecordStatus}):Promise<ClientResult<Client|null>>;
 /** Deletes the client for good with everything that is only theirs (documents and files, processes, own context). */
 remove(input:{id:string}):Promise<ClientResult<null>>;
 /** What goes with the client if deleted for good. */
 removal(input:{id:string}):Promise<ClientResult<{documents:number}>>;
 lookupPostalCode(input:{postalCode:string}):Promise<import('./postal-code.js').PostalResult>;
}
export interface OriginsBridge {
 list(input:{after?:string|null;filters?:{origin?:string;status?:RecordStatus}}):Promise<ClientResult<OriginPage>>;
 options(input:{field:'origin'|'user';search?:string;offset?:number}):Promise<ClientResult<OptionPage>>;
 save(input:{id:string|null;fields:OriginFields}):Promise<ClientResult<Origin>>;
 setStatus(input:{id:string;status:RecordStatus}):Promise<ClientResult<Origin|null>>;
 remove(input:{id:string}):Promise<ClientResult<null>>;
}

const object=(value:unknown):value is Record<string,unknown>=>!!value&&typeof value==='object'&&!Array.isArray(value);
const uuid=(value:unknown):value is string=>typeof value==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
const text=(value:unknown,max=4096):value is string=>typeof value==='string'&&value.length<=max;
const statuses=['active','inactive'];
const offsetValid=(value:unknown)=>value===undefined||Number.isSafeInteger(value)&&(value as number)>=0&&(value as number)<=2147483627;

/** CPF (11) or CNPJ (14) digits, matching the person type. */
export function documentDigits(value:string|null|undefined,type:PersonType){return (value??'').replace(/\D/g,'').slice(0,type==='company'?14:11);}
export function formatDocument(value:string|null|undefined,type:PersonType){
 const d=documentDigits(value,type);
 if(type==='company')return d.slice(0,2)+(d.length>2?'.'+d.slice(2,5):'')+(d.length>5?'.'+d.slice(5,8):'')+(d.length>8?'/'+d.slice(8,12):'')+(d.length>12?'-'+d.slice(12):'');
 return d.slice(0,3)+(d.length>3?'.'+d.slice(3,6):'')+(d.length>6?'.'+d.slice(6,9):'')+(d.length>9?'-'+d.slice(9):'');
}
export function postalCodeDigits(value:string|null|undefined){return (value??'').replace(/\D/g,'').slice(0,8);}
export function formatPostalCode(value:string|null|undefined){const d=postalCodeDigits(value);return d.length>5?d.slice(0,5)+'-'+d.slice(5):d;}

export function emptyClientFields(unitId:string|null=null):ClientFields {
 return {person_type:'individual',...Object.fromEntries([...clientTextFields.map(key=>[key,key==='name'?'':null]),...clientReferenceFields.map(key=>[key,key==='unit_id'?unitId:null])])} as ClientFields;
}
/** Fields written to customers.clients; the database repeats every check. */
export function clientFields(value:unknown):ClientFields|null {
 if(!object(value)||Object.keys(value).some(key=>!['person_type',...clientTextFields,...clientReferenceFields].includes(key)))return null;
 if(value.person_type!=='individual'&&value.person_type!=='company')return null;
 const result=emptyClientFields();result.person_type=value.person_type;
 for(const key of clientTextFields){
  const current=value[key]??null;
  if(current!==null&&!text(current,limits[key]+64))return null;
  const trimmed=typeof current==='string'?current.trim():'';
  if(trimmed.length>limits[key])return null;
  if(key==='name'){if(!trimmed)return null;result.name=trimmed;}else result[key]=trimmed||null;
 }
 for(const key of clientReferenceFields){const current=value[key]??null;if(current!==null&&!uuid(current))return null;result[key]=current as string|null;}
 if(!result.document||!new RegExp(result.person_type==='company'?'^\\d{14}$':'^\\d{11}$').test(result.document))return null;
 if(result.person_type==='company')result.identity_number=null;
 if(result.phone&&!/^\d{10,13}$/.test(result.phone)||result.postal_code&&!/^\d{8}$/.test(result.postal_code))return null;
 if(result.city_id&&(result.city_name||result.state_id)||!result.unit_id)return null;
 return result;
}
/** Clients search the name or the CPF/CNPJ (`document`). */
export const clientSearch=(text:string)=>personSearch(text,'document');
export function clientRequest(operation:ClientOperation,input:unknown={}) {
 if(!object(input))return null;
 if(operation==='list'){
  if(input.after!==undefined&&input.after!==null&&!uuid(input.after))return null;
  const selected=input.filters??{};if(!object(selected))return null;
  const query=viewQuery('customers','clients_overview',clientSelect);
  if(input.after)where(query,'id',input.after as string,'gt');
  for(const [key,value] of Object.entries(selected)){
   if(isPeriodKey(key)){if(!wherePeriod(query,'created_at',key,value))return null;continue;}
   if(value===null||key==='status'&&!statuses.includes(value as string)||key==='origin'&&!uuid(value)||(key==='neighborhood'||key==='city')&&!text(value,200)||key==='search'&&(!text(value,160)||!value.trim())||!['search','neighborhood','city','origin','status'].includes(key))return null;
   if(key==='search'){searchable(query,...clientSearch(value as string));continue;}
   where(query,key==='origin'?'origin->>id':key,value as string);
  }
  return query;
 }
 if(operation==='options'){
  if(input.search!==undefined&&!text(input.search,120)||!offsetValid(input.offset))return null;
  if(input.purpose==='filter'){
   if(!['neighborhood','city','origin'].includes(input.field as string))return null;
   const query=optionsQuery('customers','client_filter_options',Number(input.offset??0));where(query,'field',input.field as string);
   return searchable(query,String(input.search??''),['search']);
  }
  if(input.purpose!==undefined&&input.purpose!=='form'||!['unit','origin','state','city'].includes(input.field as string)||input.parent!==undefined&&!uuid(input.parent))return null;
  const query=optionsQuery('customers','client_options',Number(input.offset??0));where(query,'field',input.field as string);
  if(input.parent)where(query,'parent',input.parent as string);
  return searchable(query,String(input.search??''),['label']);
 }
 if(operation==='save'){
  if(input.id!==null&&!uuid(input.id))return null;
  const data=clientFields(input.fields);if(!data)return null;
  // The source lead is set only on creation (conversion); the database refuses changing it.
  const {lead_id,...editable}=data;
  return saveWrite('customers','clients',input.id as string|null,input.id===null?{...editable,lead_id}:editable,rowQuery('customers','clients_overview',clientSelect));
 }
 if(!uuid(input.id))return null;
 if(operation==='get'){const query=viewQuery('customers','client_edit_details','row,fields,labels',1);where(query,'id',input.id);query.single=true;return query;}
 if(operation==='remove'){const remove:TableWrite={write:'delete',schema:'customers',table:'clients',id:input.id};return remove;}
 if(operation==='setStatus'&&statuses.includes(input.status as string))return saveWrite('customers','clients',input.id,{status:input.status},rowQuery('customers','clients_overview',clientSelect));
 return null;
}
function reference(value:unknown):ProfileReference|undefined {
 return object(value)&&uuid(value.id)&&text(value.name)&&!!value.name.trim()?{id:value.id,name:value.name}:undefined;
}
export function client(value:unknown):Client|null {
 if(!object(value)||!uuid(value.id)||!['individual','company'].includes(value.person_type as string)||!text(value.name,160)||!value.name.trim()
  ||!text(value.document,14)||!/^\d{11}(\d{3})?$/.test(value.document)||value.neighborhood!==null&&!text(value.neighborhood,120)||value.city!==null&&!text(value.city,200)
  ||value.lead_id!==null&&!uuid(value.lead_id)||!statuses.includes(value.status as string)||!isInstant(value.created_at)||!text(value.updated_at,64)||Number.isNaN(Date.parse(value.updated_at)))return null;
 const origin=value.origin===null?null:reference(value.origin);if(origin===undefined)return null;
 return {id:value.id,person_type:value.person_type as PersonType,name:value.name,document:value.document,neighborhood:value.neighborhood as string|null,city:value.city as string|null,
  origin,lead_id:value.lead_id as string|null,status:value.status as RecordStatus,created_at:value.created_at,updated_at:value.updated_at};
}
export function clientDetail(value:unknown):ClientDetail|null {
 if(!object(value)||!object(value.labels))return null;
 const row=client(value.row),fields=clientFields({...(object(value.fields)?value.fields:{}),lead_id:null}),labels=value.labels;
 if(!row||!fields||!text(labels.unit)||[labels.city,labels.state,labels.origin].some(item=>item!==null&&!text(item)))return null;
 if(row.document!==fields.document||(row.origin?.id??null)!==fields.origin_id)return null;
 return {row,fields,labels:labels as unknown as ClientLabels};
}
function options(value:unknown,offset:number,ids:boolean):OptionPage|null {
 if(!Array.isArray(value)||value.length>FILTER_BATCH_SIZE)return null;
 const list:{value:string;label:string}[]=[];
 for(const item of value){if(!object(item)||!(ids?uuid(item.value):text(item.value,200)&&!!item.value)||!text(item.label))return null;list.push({value:item.value as string,label:item.label});}
 if(new Set(list.map(item=>item.value)).size!==list.length)return null;
 return {options:list,nextOffset:list.length===FILTER_BATCH_SIZE?offset+FILTER_BATCH_SIZE:null};
}
export function clientPage(operation:'list'|'options',value:unknown,input:unknown):ClientPage|OptionPage|null {
 if(operation==='options'){const request=input as {field:string;offset?:number};return options(value,request.offset??0,!['neighborhood','city'].includes(request.field)||(input as {purpose?:string}).purpose!=='filter');}
 if(!Array.isArray(value)||value.length>TABLE_BATCH_SIZE)return null;
 const rows=value.map(client);
 if(!rows.every((row):row is Client=>!!row)||new Set(rows.map(row=>row.id)).size!==rows.length)return null;
 return {rows,nextCursor:rows.length===TABLE_BATCH_SIZE?rows.at(-1)!.id:null};
}

export function originRequest(operation:OriginOperation,input:unknown={}) {
 if(!object(input))return null;
 if(operation==='list'){
  if(input.after!==undefined&&input.after!==null&&!uuid(input.after))return null;
  const selected=input.filters??{};if(!object(selected))return null;
  const query=viewQuery('customers','origins_overview',originSelect);
  if(input.after)where(query,'id',input.after as string,'gt');
  for(const [key,value] of Object.entries(selected)){
   // Name is a typed search; the linked user is a chosen option (Vazio = no user); Status is a chosen option.
   if(key==='search'&&text(value,120)&&value.trim())searchable(query,value.trim(),['name']);
   else if(key==='user'&&(value===null||uuid(value)))where(query,'user->>id',value as string|null);
   else if(key==='status'&&statuses.includes(value as string))where(query,'status',value as string);else return null;
  }
  return query;
 }
 if(operation==='options'){
  if(!['origin','user'].includes(input.field as string)||input.search!==undefined&&!text(input.search,120)||!offsetValid(input.offset))return null;
  const query=input.field==='user'?optionsQuery('customers','origin_user_options',Number(input.offset??0)):optionsQuery('customers','origins_overview',Number(input.offset??0),'value:id,label:name');
  if(input.field==='origin')query.order=['name','id'];
  return searchable(query,String(input.search??''),[input.field==='origin'?'name':'label']);
 }
 if(operation==='save'){
  if(input.id!==null&&!uuid(input.id)||!object(input.fields))return null;
  const fields=input.fields;
  if(Object.keys(fields).some(key=>!['name','user_id','description'].includes(key))||!text(fields.name,120)||!fields.name.trim()
   ||fields.user_id!==null&&!uuid(fields.user_id)||fields.description!==null&&!text(fields.description,3000))return null;
  return saveWrite('customers','origins',input.id as string|null,{name:fields.name.trim(),user_id:fields.user_id,description:typeof fields.description==='string'&&fields.description.trim()||null},rowQuery('customers','origins_overview',originSelect));
 }
 if(!uuid(input.id))return null;
 if(operation==='remove'){const remove:TableWrite={write:'delete',schema:'customers',table:'origins',id:input.id};return remove;}
 if(operation==='setStatus'&&statuses.includes(input.status as string))return saveWrite('customers','origins',input.id,{status:input.status},rowQuery('customers','origins_overview',originSelect));
 return null;
}
export function origin(value:unknown):Origin|null {
 if(!object(value)||!uuid(value.id)||!text(value.name,120)||!value.name.trim()||value.description!==null&&!text(value.description,3000)
  ||!statuses.includes(value.status as string)||!text(value.updated_at,64)||Number.isNaN(Date.parse(value.updated_at)))return null;
 const user=value.user===null?null:reference(value.user);if(user===undefined)return null;
 return {id:value.id,name:value.name,description:value.description as string|null,user,status:value.status as RecordStatus,updated_at:value.updated_at};
}
export function originPage(operation:'list'|'options',value:unknown,input:unknown):OriginPage|OptionPage|null {
 if(operation==='options')return options(value,(input as {offset?:number}).offset??0,true);
 if(!Array.isArray(value)||value.length>TABLE_BATCH_SIZE)return null;
 const rows=value.map(origin);
 if(!rows.every((row):row is Origin=>!!row)||new Set(rows.map(row=>row.id)).size!==rows.length)return null;
 return {rows,nextCursor:rows.length===TABLE_BATCH_SIZE?rows.at(-1)!.id:null};
}
