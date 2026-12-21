import {viewQuery,optionsQuery,where,searchable,personSearch} from './view-query.js';
import {TABLE_BATCH_SIZE,FILTER_BATCH_SIZE} from './pagination.js';
import {isInstant,isPeriodKey,wherePeriod} from './period.js';
import type {ProfileReference,CommercialChannel} from './profile.js';
import {rowQuery,saveWrite,type TableWrite} from './table-write.js';
const leadSelect='id,channel,name,cpf,phone,status,created_at,updated_at,city,unit,matter_type,guide,situation,client_id,same_cpf_count';

export const leadTextFields=['name','cpf','phone','address','neighborhood','city_name','notes'] as const;
export const leadReferenceFields=['city_id','unit_id','matter_type_id','guide_id','situation_id','origin_id'] as const;
const limits:Record<typeof leadTextFields[number],number>={name:120,cpf:11,phone:13,address:200,neighborhood:120,city_name:120,notes:3000};
export type LeadFields={name:string}&Record<Exclude<typeof leadTextFields[number],'name'>,string|null>&Record<typeof leadReferenceFields[number],string|null>;
export type LeadStatus='active'|'inactive';
export interface Lead {
 id:string;channel:CommercialChannel;name:string;cpf:string;phone:string|null;status:LeadStatus;created_at:string;updated_at:string;city:string|null;
 unit:ProfileReference;matter_type:ProfileReference&{area:ProfileReference};guide:ProfileReference|null;situation:ProfileReference&{sort_order:number};
 /** Client created from this lead, if it was already converted. */
 client_id:string|null;
 /** Other leads with the same CPF, in any channel and status (computed by the view; leads may repeat a CPF). */
 same_cpf_count:number;
}
export interface LeadLabels {practice_area_id:string;practice_area:string;matter_type:string;unit:string;guide:string|null;situation:string;city:string|null;origin:string|null}
export interface LeadDetail {row:Lead;fields:LeadFields;labels:LeadLabels}
export type LeadFilterKey='search'|'matter_type'|'city'|'unit'|'guide'|'situation'|'status';
export type LeadFilters=Partial<Record<LeadFilterKey|'from'|'to',string|null>>;
export type LeadOptionField='situation'|'guide'|'unit'|'practice_area'|'matter_type'|'city'|'origin';
export type LeadFilterOptionField='cpf'|'name'|'city';
export type LeadOperation='list'|'get'|'options'|'save'|'setStatus'|'remove';
export type LeadFailure='denied'|'validation'|'not_found'|'conflict'|'client_exists'|'in_use'|'unavailable'|'failed';
export type LeadResult<T>={ok:true;data:T}|{ok:false;code:LeadFailure};
export interface LeadPage {rows:Lead[];nextCursor:string|null}
export interface LeadOptionPage {options:{value:string;label:string}[];nextOffset:number|null}
/** Form options come from catalogs; filter options (purpose filter) come from the leads of one page. */
export type LeadOptionsInput={field:LeadOptionField;search?:string;offset?:number;parent?:string;purpose?:'form'}|{field:LeadFilterOptionField;purpose:'filter';channel:CommercialChannel;search?:string;offset?:number};
export interface LeadsBridge {
 list(input:{channel:CommercialChannel;after?:string|null;filters?:LeadFilters}):Promise<LeadResult<LeadPage>>;
 get(input:{id:string}):Promise<LeadResult<LeadDetail>>;
 options(input:LeadOptionsInput):Promise<LeadResult<LeadOptionPage>>;
 save(input:{id:string|null;channel:CommercialChannel;fields:LeadFields}):Promise<LeadResult<Lead>>;
 /** null: the row is no longer visible to this session (only admin sees inactive rows). */
 setStatus(input:{id:string;status:LeadStatus}):Promise<LeadResult<Lead|null>>;
 remove(input:{id:string}):Promise<LeadResult<null>>;
}

const object=(value:unknown):value is Record<string,unknown>=>!!value&&typeof value==='object'&&!Array.isArray(value);
const uuid=(value:unknown):value is string=>typeof value==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
const text=(value:unknown,max=4096):value is string=>typeof value==='string'&&value.length<=max;
const channels=['external','online'];
const filterFields:LeadFilterKey[]=['search','matter_type','city','unit','guide','situation','status'];
const textFilters=['search','city'];
/** Leads search the name or the CPF, in one field as in Clientes. */
export const leadSearch=(text:string)=>personSearch(text,'cpf');
const optionFields:LeadOptionField[]=['origin','situation','guide','unit','practice_area','matter_type','city'];
const ordered:LeadOptionField[]=['situation','practice_area','matter_type'];

export function emptyLeadFields(unitId:string|null=null):LeadFields {
 return Object.fromEntries([...leadTextFields.map(key=>[key,key==='name'?'':null]),...leadReferenceFields.map(key=>[key,key==='unit_id'?unitId:null])]) as LeadFields;
}
/** Fields written to customers.leads: CPF and phone travel as digits only; city is IBGE id or free text, never both. */
export function leadFields(value:unknown):LeadFields|null {
 if(!object(value)||Object.keys(value).some(key=>![...leadTextFields,...leadReferenceFields].includes(key as never)))return null;
 const result=emptyLeadFields();
 for(const key of leadTextFields){
  const current=value[key];
  if(key==='name'){if(!text(current,limits.name)||!current.trim())return null;result.name=current.trim();continue;}
  if(current!==null&&current!==undefined&&!text(current,limits[key]+64))return null;
  const trimmed=typeof current==='string'?current.trim():'';
  if(trimmed.length>limits[key])return null;
  result[key]=trimmed||null;
 }
 for(const key of leadReferenceFields){const current=value[key]??null;if(current!==null&&!uuid(current))return null;result[key]=current as string|null;}
 if(!result.cpf||!/^\d{11}$/.test(result.cpf)||result.phone&&!/^\d{10,13}$/.test(result.phone))return null;
 if(result.city_id&&result.city_name||!result.unit_id||!result.matter_type_id||!result.situation_id)return null;
 return result;
}
export function leadRequest(operation:LeadOperation,input:unknown={}) {
 if(!object(input))return null;
 if(operation==='list'){
  if(!channels.includes(input.channel as string)||input.after!==undefined&&input.after!==null&&!uuid(input.after))return null;
  const selected=input.filters??{};if(!object(selected))return null;
  const query=viewQuery('customers','leads_overview',leadSelect);
  where(query,'channel',input.channel as string);
  if(input.after)where(query,'id',input.after as string,'gt');
  for(const [key,value] of Object.entries(selected)){
   if(isPeriodKey(key)){if(!wherePeriod(query,'created_at',key,value))return null;continue;}
   if(!filterFields.includes(key as LeadFilterKey)||value===null||(key==='status'?!['active','inactive'].includes(value as string):textFilters.includes(key)?!text(value,200)||!value.trim():!uuid(value)))return null;
   // Name or CPF is one typed search; the other filters are chosen options.
   if(key==='search'){searchable(query,...leadSearch(value as string));continue;}
   where(query,key==='status'||textFilters.includes(key)?key:key+'->>id',value as string);
  }
  return query;
 }
 if(operation==='options'&&input.purpose==='filter'){
  if(!['cpf','name','city'].includes(input.field as string)||!channels.includes(input.channel as string)||input.search!==undefined&&!text(input.search,120)
   ||input.offset!==undefined&&(!Number.isSafeInteger(input.offset)||(input.offset as number)<0||(input.offset as number)>2147483627))return null;
  const query=optionsQuery('customers','lead_filter_options',Number(input.offset??0));
  where(query,'channel',input.channel as string);where(query,'field',input.field as string);
  // CPF is compared by digits only; masks and spaces in the search are ignored.
  const search=input.field==='cpf'?String(input.search??'').replace(/\D/g,''):String(input.search??'');
  return searchable(query,search,[input.field==='cpf'?'value':'label']);
 }
 if(operation==='options'){
  if(input.purpose!==undefined&&input.purpose!=='form')return null;
  if(!optionFields.includes(input.field as LeadOptionField)||input.search!==undefined&&!text(input.search,120)||input.parent!==undefined&&!uuid(input.parent)
   ||input.offset!==undefined&&(!Number.isSafeInteger(input.offset)||(input.offset as number)<0||(input.offset as number)>2147483627))return null;
  const query=optionsQuery('customers','lead_options',Number(input.offset??0));
  if(ordered.includes(input.field as LeadOptionField))query.order=['sort_order','label','value'];
  where(query,'field',input.field as string);if(input.parent)where(query,'parent',input.parent as string);
  return searchable(query,String(input.search??''),['label']);
 }
 if(operation==='save'){
  if(input.id!==null&&!uuid(input.id)||!channels.includes(input.channel as string))return null;
  const data=leadFields(input.fields);if(!data)return null;
  // The channel (page) is fixed on creation; the database refuses changing it.
  return saveWrite('customers','leads',input.id as string|null,input.id===null?{...data,channel:input.channel}:data,rowQuery('customers','leads_overview',leadSelect));
 }
 if(!uuid(input.id))return null;
 if(operation==='get'){const query=viewQuery('customers','lead_edit_details','row,fields,labels',1);where(query,'id',input.id);query.single=true;return query;}
 if(operation==='remove'){const remove:TableWrite={write:'delete',schema:'customers',table:'leads',id:input.id};return remove;}
 if(operation==='setStatus'&&['active','inactive'].includes(input.status as string))return saveWrite('customers','leads',input.id,{status:input.status},rowQuery('customers','leads_overview',leadSelect));
 return null;
}
function reference(value:unknown):ProfileReference|undefined {
 return object(value)&&uuid(value.id)&&text(value.name)&&!!value.name.trim()?{id:value.id,name:value.name}:undefined;
}
export function lead(value:unknown):Lead|null {
 if(!object(value)||!uuid(value.id)||!channels.includes(value.channel as string)||!text(value.name,120)||!value.name.trim()||!text(value.cpf,11)||!/^\d{11}$/.test(value.cpf)
  ||value.phone!==null&&!(text(value.phone,13)&&/^\d{10,13}$/.test(value.phone))||!['active','inactive'].includes(value.status as string)
  ||!isInstant(value.created_at)||!text(value.updated_at,64)||Number.isNaN(Date.parse(value.updated_at))||value.city!==null&&!text(value.city,200)||value.client_id!==null&&!uuid(value.client_id)
  ||!Number.isSafeInteger(value.same_cpf_count)||(value.same_cpf_count as number)<0)return null;
 const unit=reference(value.unit),type=reference(value.matter_type),area=object(value.matter_type)?reference(value.matter_type.area):undefined;
 const guide=value.guide===null?null:reference(value.guide),situation=reference(value.situation);
 const order=object(value.situation)?value.situation.sort_order:undefined;
 if(!unit||!type||!area||guide===undefined||!situation||typeof order!=='number')return null;
 return {id:value.id,channel:value.channel as CommercialChannel,name:value.name,cpf:value.cpf,phone:value.phone as string|null,status:value.status as LeadStatus,
  created_at:value.created_at,updated_at:value.updated_at,city:value.city as string|null,unit,matter_type:{...type,area},guide,situation:{...situation,sort_order:order},client_id:value.client_id as string|null,
  same_cpf_count:value.same_cpf_count as number};
}
export function leadDetail(value:unknown):LeadDetail|null {
 if(!object(value)||!object(value.labels))return null;
 const row=lead(value.row),fields=leadFields(value.fields),labels=value.labels;
 if(!row||!fields||!uuid(labels.practice_area_id)||!text(labels.practice_area)||!text(labels.matter_type)||!text(labels.unit)||!text(labels.situation)
  ||labels.guide!==null&&!text(labels.guide)||labels.city!==null&&!text(labels.city)||labels.origin!==null&&!text(labels.origin))return null;
 if(row.unit.id!==fields.unit_id||row.matter_type.id!==fields.matter_type_id||row.situation.id!==fields.situation_id||(row.guide?.id??null)!==fields.guide_id)return null;
 return {row,fields,labels:labels as unknown as LeadLabels};
}
export function leadPage(operation:'list'|'options',value:unknown,input:unknown):LeadPage|LeadOptionPage|null {
 if(!Array.isArray(value)||value.length>(operation==='list'?TABLE_BATCH_SIZE:FILTER_BATCH_SIZE))return null;
 if(operation==='list'){
  const rows=value.map(lead);
  if(!rows.every((row):row is Lead=>!!row)||new Set(rows.map(row=>row.id)).size!==rows.length)return null;
  return {rows,nextCursor:rows.length===TABLE_BATCH_SIZE?rows.at(-1)!.id:null};
 }
 const options:{value:string;label:string}[]=[];
 const filter=(input as {purpose?:string}).purpose==='filter';
 for(const item of value){if(!object(item)||!(filter?text(item.value,200)&&!!item.value:uuid(item.value))||!text(item.label))return null;options.push({value:item.value as string,label:item.label});}
 if(new Set(options.map(option=>option.value)).size!==options.length)return null;
 const offset=(input as LeadOptionsInput).offset??0;
 return {options,nextOffset:options.length===FILTER_BATCH_SIZE?offset+FILTER_BATCH_SIZE:null};
}
