import {viewQuery,optionsQuery,where,searchable,personSearch} from './view-query.js';
import {TABLE_BATCH_SIZE,FILTER_BATCH_SIZE} from './pagination.js';
import {isInstant,isPeriodKey,wherePeriod} from './period.js';
import type {ProfileReference} from './profile.js';
import type {TableWrite} from './table-write.js';

/**
 * Processos (matters.cases), implementação de teste: one process goes through administrative and judicial stages;
 * the current activity advances in order and the situation tells how the process is.
 */
export type CaseTrack='administrative'|'judicial';
export type RecordStatus='active'|'inactive';
export interface CaseStage {id:string;name:string;track:CaseTrack}
export interface CaseSituation {id:string;name:string;closes_case:boolean}
export interface CaseClient {id:string;name:string;document:string}
export interface Case {
 id:string;status:RecordStatus;created_at:string;updated_at:string;protocol_number:string|null;lawsuit_number:string|null;
 client:CaseClient;practice_area:ProfileReference;matter_type:ProfileReference;secondary_matter_types:ProfileReference[];
 responsible:ProfileReference;stage:CaseStage;activity:ProfileReference;situation:CaseSituation;
}
export interface CaseFields {
 client_id:string;practice_area_id:string;matter_type_id:string;secondary_matter_type_ids:string[];
 responsible_user_id:string;protocol_number:string|null;lawsuit_number:string|null;
}
export interface CaseProgress {
 id:string;kind:'started'|'activity_completed'|'situation_changed';created_at:string;
 stage:CaseStage;activity:ProfileReference|null;situation:ProfileReference|null;author:ProfileReference|null;
}
export type CaseFilterKey='search'|'client'|'practice_area'|'matter_type'|'responsible'|'stage'|'situation'|'status';
export type CaseFilters=Partial<Record<CaseFilterKey|'from'|'to',string|null>>;
export type CaseOptionField='client'|'practice_area'|'matter_type'|'responsible'|'stage'|'situation';
export type CaseOperation='list'|'options'|'progress'|'save'|'advance'|'setSituation'|'setStatus'|'remove';
export type CaseFailure='denied'|'validation'|'not_found'|'conflict'|'stale'|'closed'|'finished'|'has_documents'|'in_use'|'unavailable'|'failed';
export type CaseResult<T>={ok:true;data:T}|{ok:false;code:CaseFailure};
export interface CasePage {rows:Case[];nextCursor:string|null}
export interface CaseOptionPage {options:{value:string;label:string}[];nextOffset:number|null}

export interface CasesBridge {
 list(input:{after?:string|null;filters?:CaseFilters}):Promise<CaseResult<CasePage>>;
 options(input:{field:CaseOptionField;search?:string;offset?:number;parent?:string}):Promise<CaseResult<CaseOptionPage>>;
 progress(input:{id:string}):Promise<CaseResult<CaseProgress[]>>;
 save(input:{id:string|null;fields:CaseFields;startTrack?:CaseTrack}):Promise<CaseResult<Case>>;
 /** Completes the current activity; `activityId` must still be the current one. */
 advance(input:{id:string;activityId:string}):Promise<CaseResult<Case>>;
 setSituation(input:{id:string;situationId:string}):Promise<CaseResult<Case>>;
 setStatus(input:{id:string;status:RecordStatus}):Promise<CaseResult<Case|null>>;
 /** Hard delete; refused while the process folder keeps files. */
 remove(input:{id:string}):Promise<CaseResult<null>>;
}

const object=(value:unknown):value is Record<string,unknown>=>!!value&&typeof value==='object'&&!Array.isArray(value);
const uuid=(value:unknown):value is string=>typeof value==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
const text=(value:unknown,max=4096):value is string=>typeof value==='string'&&value.length<=max;
const statuses=['active','inactive'],tracks=['administrative','judicial'];
const optionFields:CaseOptionField[]=['client','practice_area','matter_type','responsible','stage','situation'];
const offsetValid=(value:unknown)=>value===undefined||Number.isSafeInteger(value)&&(value as number)>=0&&(value as number)<=2147483627;
const select='id,status,created_at,updated_at,protocol_number,lawsuit_number,client,practice_area,matter_type,secondary_matter_types,responsible,stage,activity,situation';

export const trackLabels:Record<CaseTrack,string>={administrative:'Administrativa',judicial:'Judicial'};
/** CNJ number: 20 digits stored, NNNNNNN-DD.AAAA.J.TR.OOOO on screen. */
export function lawsuitDigits(value:string|null|undefined){return (value??'').replace(/\D/g,'').slice(0,20);}
export function formatLawsuit(value:string|null|undefined){
 const d=lawsuitDigits(value),parts:[number,string][]=[[7,''],[2,'-'],[4,'.'],[1,'.'],[2,'.'],[4,'.']];
 let result='',index=0;
 for(const [size,separator] of parts){if(index>=d.length)break;result+=(index?separator:'')+d.slice(index,index+size);index+=size;}
 return result;
}
/** How a process is named on screen: its CNJ number, else its protocol, else its main action type. */
export function caseLabel(row:Pick<Case,'lawsuit_number'|'protocol_number'|'matter_type'>){return row.lawsuit_number?formatLawsuit(row.lawsuit_number):row.protocol_number??row.matter_type.name;}
export function emptyCaseFields(responsible:string):CaseFields{
 return {client_id:'',practice_area_id:'',matter_type_id:'',secondary_matter_type_ids:[],responsible_user_id:responsible,protocol_number:null,lawsuit_number:null};
}
/** Fields written to matters.cases (and the secondary links); the database repeats every check. */
export function caseFields(value:unknown):CaseFields|null {
 const keys=['client_id','practice_area_id','matter_type_id','secondary_matter_type_ids','responsible_user_id','protocol_number','lawsuit_number'];
 if(!object(value)||Object.keys(value).some(key=>!keys.includes(key)))return null;
 const protocol=typeof value.protocol_number==='string'?value.protocol_number.trim():'';
 const lawsuit=lawsuitDigits(typeof value.lawsuit_number==='string'?value.lawsuit_number:'');
 const secondary=value.secondary_matter_type_ids;
 if(!uuid(value.client_id)||!uuid(value.practice_area_id)||!uuid(value.matter_type_id)||!uuid(value.responsible_user_id)
  ||value.protocol_number!==null&&!text(value.protocol_number,80)||protocol.length>40||value.lawsuit_number!==null&&!text(value.lawsuit_number,40)||lawsuit&&lawsuit.length!==20
  ||!Array.isArray(secondary)||secondary.length>20||!secondary.every(uuid)||new Set(secondary).size!==secondary.length||secondary.includes(value.matter_type_id))return null;
 return {client_id:value.client_id,practice_area_id:value.practice_area_id,matter_type_id:value.matter_type_id,secondary_matter_type_ids:[...secondary],
  responsible_user_id:value.responsible_user_id,protocol_number:protocol||null,lawsuit_number:lawsuit||null};
}
/** Number (CNJ or protocol), client, CPF/CNPJ or main action type in one typed field. */
export const caseSearch=(value:string)=>personSearch(value,'search',['search']);

export interface CaseSave {save:true;id:string|null;fields:CaseFields;startTrack?:CaseTrack}
const caseWrite=(id:string,values:Record<string,unknown>):TableWrite=>({write:'update',schema:'matters',table:'cases',id,values});
/** Columns of matters.cases written on create (plus the first stage of the chosen track) and on edit. */
export function caseValues(fields:CaseFields,stageId?:string){
 const {secondary_matter_type_ids:_secondary,client_id,...editable}=fields;
 return stageId?{...editable,client_id,stage_id:stageId}:editable;
}
/** The row of a process as the screens read it, after a write. */
export function caseRowQuery(id:string){const query=viewQuery('matters','cases_overview',select,1);where(query,'id',id);query.single=true;return query;}
/** First stages of a track, to start a process on the first one that has an active activity. */
export function firstStageQuery(track:CaseTrack){const query=viewQuery('matters','case_flow','id,activities,status',20);where(query,'track',track);where(query,'status','active');query.order=['sort_order'];return query;}
export function firstStage(value:unknown):string|null {
 if(!Array.isArray(value))return null;
 const stage=value.find(item=>object(item)&&uuid(item.id)&&Array.isArray(item.activities)&&item.activities.some(activity=>object(activity)&&activity.status==='active'));
 return stage?stage.id as string:null;
}
/** Secondary links to change so the active ones become exactly `wanted`. */
export function secondaryDelta(links:{id:string;matter_type_id:string;status:string}[],wanted:string[]){
 return {
  inactivate:links.filter(link=>link.status==='active'&&!wanted.includes(link.matter_type_id)).map(link=>link.id),
  reactivate:links.filter(link=>link.status!=='active'&&wanted.includes(link.matter_type_id)).map(link=>link.id),
  insert:wanted.filter(type=>!links.some(link=>link.matter_type_id===type)),
 };
}

export function caseRequest(operation:CaseOperation,input:unknown={}){
 if(!object(input))return null;
 if(operation==='list'){
  if(input.after!==undefined&&input.after!==null&&!uuid(input.after))return null;
  const selected=input.filters??{};if(!object(selected))return null;
  const query=viewQuery('matters','cases_overview',select);
  if(input.after)where(query,'id',input.after as string,'gt');
  for(const [key,value] of Object.entries(selected)){
   if(isPeriodKey(key)){if(!wherePeriod(query,'created_at',key,value))return null;continue;}
   if(key==='search'){if(!text(value,160)||!value.trim())return null;searchable(query,...caseSearch(value));continue;}
   if(key==='status'){if(!statuses.includes(value as string))return null;where(query,'status',value as string);continue;}
   if(!['client','practice_area','matter_type','responsible','stage','situation'].includes(key)||!uuid(value))return null;
   where(query,key+'->>id',value);
  }
  return query;
 }
 if(operation==='options'){
  if(!optionFields.includes(input.field as CaseOptionField)||input.search!==undefined&&!text(input.search,120)||!offsetValid(input.offset)||input.parent!==undefined&&!uuid(input.parent))return null;
  const query=optionsQuery('matters','case_options',Number(input.offset??0));where(query,'field',input.field as string);
  if(input.parent)where(query,'parent',input.parent as string);
  return searchable(query,String(input.search??''),['search']);
 }
 if(operation==='save'){
  if(input.id!==null&&!uuid(input.id))return null;
  const fields=caseFields(input.fields);if(!fields)return null;
  if(input.id===null&&!tracks.includes(input.startTrack as string)||input.id!==null&&input.startTrack!==undefined)return null;
  const save:CaseSave={save:true,id:input.id as string|null,fields,startTrack:input.startTrack as CaseTrack|undefined};return save;
 }
 if(!uuid(input.id))return null;
 if(operation==='progress'){
  const query=viewQuery('matters','case_progress_overview','id,kind,created_at,stage,activity,situation,author',200);
  where(query,'case_id',input.id);query.order=['created_at','id'];return query;
 }
 if(operation==='advance'&&uuid(input.activityId))return {rpc:'advance_case',args:{p_id:input.id,p_activity_id:input.activityId}};
 if(operation==='setSituation'&&uuid(input.situationId))return caseWrite(input.id,{situation_id:input.situationId});
 if(operation==='setStatus'&&statuses.includes(input.status as string))return caseWrite(input.id,{status:input.status});
 if(operation==='remove'){const remove:TableWrite={write:'delete',schema:'matters',table:'cases',id:input.id};return remove;}
 return null;
}

function reference(value:unknown):ProfileReference|null {
 return object(value)&&uuid(value.id)&&text(value.name)&&!!value.name.trim()?{id:value.id,name:value.name}:null;
}
function stage(value:unknown):CaseStage|null {
 const ref=reference(value);return ref&&object(value)&&tracks.includes(value.track as string)?{...ref,track:value.track as CaseTrack}:null;
}
export function caseRow(value:unknown):Case|null {
 if(!object(value)||!uuid(value.id)||!statuses.includes(value.status as string)||!isInstant(value.created_at)||!text(value.updated_at,64)||Number.isNaN(Date.parse(value.updated_at))
  ||value.protocol_number!==null&&!text(value.protocol_number,40)||value.lawsuit_number!==null&&!(text(value.lawsuit_number,20)&&/^\d{20}$/.test(value.lawsuit_number))
  ||!object(value.client)||!Array.isArray(value.secondary_matter_types)||!object(value.situation)||typeof value.situation.closes_case!=='boolean')return null;
 const client=reference(value.client),area=reference(value.practice_area),type=reference(value.matter_type),responsible=reference(value.responsible);
 const current=stage(value.stage),activity=reference(value.activity),situation=reference(value.situation);
 const secondary=value.secondary_matter_types.map(reference);
 if(!client||!text(value.client.document,14)||!/^\d{11}(\d{3})?$/.test(value.client.document)||!area||!type||!responsible||!current||!activity||!situation||!secondary.every(Boolean))return null;
 return {id:value.id,status:value.status as RecordStatus,created_at:value.created_at,updated_at:value.updated_at,protocol_number:value.protocol_number as string|null,lawsuit_number:value.lawsuit_number as string|null,
  client:{...client,document:value.client.document},practice_area:area,matter_type:type,secondary_matter_types:secondary as ProfileReference[],
  responsible,stage:current,activity,situation:{...situation,closes_case:value.situation.closes_case}};
}
function progress(value:unknown):CaseProgress|null {
 if(!object(value)||!uuid(value.id)||!['started','activity_completed','situation_changed'].includes(value.kind as string)||!text(value.created_at,64)||Number.isNaN(Date.parse(value.created_at)))return null;
 const current=stage(value.stage);if(!current)return null;
 const optional=(item:unknown)=>item===null?null:reference(item)??undefined;
 const activity=optional(value.activity),situation=optional(value.situation),author=optional(value.author);
 if(activity===undefined||situation===undefined||author===undefined)return null;
 return {id:value.id,kind:value.kind as CaseProgress['kind'],created_at:value.created_at,stage:current,activity,situation,author};
}
export function caseResponse(operation:CaseOperation,value:unknown,input:unknown):CasePage|CaseOptionPage|CaseProgress[]|Case|null {
 if(operation==='options'){
  if(!Array.isArray(value)||value.length>FILTER_BATCH_SIZE)return null;
  const list=value.map(item=>object(item)&&uuid(item.value)&&text(item.label)?{value:item.value,label:item.label}:null);
  if(!list.every(Boolean))return null;
  const offset=(input as {offset?:number}).offset??0;
  return {options:list as {value:string;label:string}[],nextOffset:list.length===FILTER_BATCH_SIZE?offset+FILTER_BATCH_SIZE:null};
 }
 if(operation==='progress'){if(!Array.isArray(value))return null;const rows=value.map(progress);return rows.every(Boolean)?rows as CaseProgress[]:null;}
 if(operation==='list'){
  if(!Array.isArray(value)||value.length>TABLE_BATCH_SIZE)return null;
  const rows=value.map(caseRow);
  if(!rows.every((row):row is Case=>!!row)||new Set(rows.map(row=>row.id)).size!==rows.length)return null;
  return {rows,nextCursor:rows.length===TABLE_BATCH_SIZE?rows.at(-1)!.id:null};
 }
 return caseRow(value);
}
