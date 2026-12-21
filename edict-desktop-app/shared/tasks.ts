import {rowQuery,type TableWrite} from './table-write.js';
import {optionsQuery,viewQuery,where,searchable,personSearch,type ViewQuery} from './view-query.js';
import {FILTER_BATCH_SIZE,TABLE_BATCH_SIZE} from './pagination.js';
import {isPeriodKey,wherePeriod,type PeriodFilter} from './period.js';
import type {ProfileReference} from './profile.js';

/**
 * Tarefas (tasks.tasks): always of one process, with one responsible person and any number of followers. The author, the
 * moment of the conclusion and who concluded are set by the database.
 */
export interface Task {
 id:string;case_id:string;type:TaskType;description:string|null;pleading_id:string|null;starts_on:string;due_on:string;completed_at:string|null;created_at:string;updated_at:string;
 client:{id:string;name:string;document:string};process:{protocol_number:string|null;lawsuit_number:string|null;matter_type:string};
 responsible:ProfileReference;followers:ProfileReference[];author:ProfileReference|null;
}
/** A type with `pleading_action` puts a pleading in the queue when the task is created: to write or to correct. */
export interface TaskType {id:string;name:string;pleading_action:'creation'|'correction'|null}
/** Dates are ISO days; the process and the type are chosen only on creation. */
export interface TaskFields {case_id:string;task_type_id:string;description:string|null;responsible_user_id:string;follower_ids:string[];starts_on:string;due_on:string}
export type TaskState='open'|'done';
/** The period is the deadline. */
export interface TaskFilters extends PeriodFilter {search?:string;type?:string;responsible?:string;state?:TaskState}
export type TaskOperation='list'|'types'|'save'|'complete'|'remove';
export type TaskFailure='denied'|'validation'|'not_found'|'unavailable'|'failed';
export type TaskResult<T>={ok:true;data:T}|{ok:false;code:TaskFailure};
export interface TasksBridge {
 list(input:{after?:string|null;filters?:TaskFilters}):Promise<TaskResult<{rows:Task[];nextCursor:string|null}>>;
 types(input:{search:string;offset:number}):Promise<TaskResult<{options:{value:string;label:string}[];nextOffset:number|null}>>;
 save(input:{id:string|null;fields:TaskFields}):Promise<TaskResult<Task>>;
 /** false reopens the task. */
 complete(input:{id:string;completed:boolean}):Promise<TaskResult<Task>>;
 remove(input:{id:string}):Promise<TaskResult<null>>;
}

const object=(value:unknown):value is Record<string,unknown>=>!!value&&typeof value==='object'&&!Array.isArray(value);
const uuid=(value:unknown):value is string=>typeof value==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
const text=(value:unknown,max:number):value is string=>typeof value==='string'&&value.length<=max;
const day=(value:unknown):value is string=>typeof value==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(value)&&!Number.isNaN(Date.parse(value))&&new Date(value).toISOString().slice(0,10)===value;
const moment=(value:unknown):value is string=>text(value,64)&&!Number.isNaN(Date.parse(value));
const select='id,case_id,type,description,pleading_id,starts_on,due_on,completed_at,created_at,updated_at,client,process,responsible,followers,author';
export const taskSearch=(value:string)=>personSearch(value,'search',['search']);

/** Today in Brasília, as an ISO day. */
export const today=(now=new Date())=>new Date(now.getTime()-3*3600000).toISOString().slice(0,10);
export const isOverdue=(task:Pick<Task,'due_on'|'completed_at'>,now=new Date())=>!task.completed_at&&task.due_on<today(now);

export function taskFields(value:unknown):TaskFields|null {
 const keys=['case_id','task_type_id','description','responsible_user_id','follower_ids','starts_on','due_on'];
 if(!object(value)||Object.keys(value).some(key=>!keys.includes(key)))return null;
 const {case_id,task_type_id,description,responsible_user_id,follower_ids,starts_on,due_on}=value;
 if(!uuid(case_id)||!uuid(task_type_id)||description!==null&&!text(description,4000)||!uuid(responsible_user_id)||!day(starts_on)||!day(due_on)||due_on<starts_on
  ||!Array.isArray(follower_ids)||follower_ids.length>50||!follower_ids.every(uuid)||new Set(follower_ids).size!==follower_ids.length)return null;
 // Whoever does the task does not also follow it.
 return {case_id,task_type_id,description:description?.trim()||null,responsible_user_id,follower_ids:follower_ids.filter(id=>id!==responsible_user_id),starts_on,due_on};
}
export function taskValues({case_id,task_type_id,follower_ids:_followers,...editable}:TaskFields,creating:boolean){return creating?{...editable,case_id,task_type_id}:editable;}
export function taskRowQuery(id:string){return where(rowQuery('tasks','tasks_overview',select),'id',id);}
/** Links of the followers to change so the active ones become exactly `wanted`. */
export function followerDelta(links:{id:string;user_id:string;status:string}[],wanted:string[]){
 return {
  inactivate:links.filter(link=>link.status==='active'&&!wanted.includes(link.user_id)).map(link=>link.id),
  reactivate:links.filter(link=>link.status!=='active'&&wanted.includes(link.user_id)).map(link=>link.id),
  insert:wanted.filter(user=>!links.some(link=>link.user_id===user)),
 };
}
export interface TaskSave {save:true;id:string|null;fields:TaskFields}
export function taskRequest(operation:TaskOperation,input:unknown={}):ViewQuery|TableWrite|TaskSave|null{
 if(!object(input))return null;
 if(operation==='list'){
  const query=viewQuery('tasks','tasks_overview',select);query.order=['due_on','id'];
  if(input.after!==undefined&&input.after!==null){
   const [due,id]=text(input.after,60)?input.after.split('|'):[];
   if(!day(due)||!uuid(id))return null;
   query.filters.push({column:'',operator:'or',value:`due_on.gt.${due},and(due_on.eq.${due},id.gt.${id})`});
  }
  const selected=input.filters??{};if(!object(selected))return null;
  for(const [key,value] of Object.entries(selected)){
   if(isPeriodKey(key)){if(!wherePeriod(query,'due_on',key,value))return null;const filter=query.filters.at(-1)!;filter.value=filter.value!.slice(0,10);continue;}
   if(key==='search'){if(!text(value,160)||!value.trim())return null;searchable(query,...taskSearch(value));continue;}
   if(key==='state'){if(value!=='open'&&value!=='done')return null;where(query,'completed',value==='done'?'true':'false');continue;}
   if(key!=='responsible'&&key!=='type'||!uuid(value))return null;
   where(query,key+'->>id',value);
  }
  return query;
 }
 if(operation==='types'){
  if(!text(input.search,120)||!Number.isSafeInteger(input.offset)||(input.offset as number)<0)return null;
  const query=optionsQuery('tasks','task_type_options',input.offset as number);query.order=['sort_order','label','value'];return searchable(query,input.search,['label']);
 }
 if(operation==='save'){
  if(input.id!==null&&!uuid(input.id))return null;
  const fields=taskFields(input.fields);return fields?{save:true,id:input.id as string|null,fields}:null;
 }
 if(!uuid(input.id))return null;
 if(operation==='complete')return typeof input.completed==='boolean'?{write:'update',schema:'tasks',table:'tasks',id:input.id,
  values:{completed_at:input.completed?new Date().toISOString():null},row:rowQuery('tasks','tasks_overview',select)}:null;
 return operation==='remove'?{write:'delete',schema:'tasks',table:'tasks',id:input.id}:null;
}
const reference=(value:unknown):ProfileReference|null=>object(value)&&uuid(value.id)&&text(value.name,400)&&!!value.name?{id:value.id,name:value.name}:null;
export function taskRow(value:unknown):Task|null {
 if(!object(value)||!uuid(value.id)||!uuid(value.case_id)||!object(value.type)||value.description!==null&&!text(value.description,4000)||value.pleading_id!==null&&!uuid(value.pleading_id)||!day(value.starts_on)||!day(value.due_on)||value.completed_at!==null&&!moment(value.completed_at)
  ||!moment(value.created_at)||!moment(value.updated_at)||!object(value.client)||!object(value.process)||!Array.isArray(value.followers))return null;
 const action=value.type.pleading_action,type=reference(value.type);if(!type||action!==null&&action!=='creation'&&action!=='correction')return null;
 const client=reference(value.client),responsible=reference(value.responsible),followers=value.followers.map(reference),author=value.author===null?null:reference(value.author);
 const {protocol_number,lawsuit_number,matter_type}=value.process;
 if(!client||!text(value.client.document,14)||!responsible||!followers.every(Boolean)||value.author!==null&&!author||protocol_number!==null&&!text(protocol_number,40)
  ||lawsuit_number!==null&&!text(lawsuit_number,20)||!text(matter_type,200))return null;
 return {id:value.id,case_id:value.case_id,type:{...type,pleading_action:action},description:value.description,pleading_id:value.pleading_id,starts_on:value.starts_on,due_on:value.due_on,completed_at:value.completed_at,created_at:value.created_at,updated_at:value.updated_at,
  client:{...client,document:value.client.document},process:{protocol_number,lawsuit_number,matter_type},responsible,followers:followers as ProfileReference[],author};
}
export function taskResponse(operation:TaskOperation,value:unknown,input?:unknown){
 if(operation==='types'){
  if(!Array.isArray(value)||value.length>FILTER_BATCH_SIZE||!value.every(item=>object(item)&&uuid(item.value)&&text(item.label,120)))return null;
  const offset=(input as {offset:number}).offset;
  return {options:value.map(item=>({value:item.value as string,label:item.label as string})),nextOffset:value.length===FILTER_BATCH_SIZE?offset+FILTER_BATCH_SIZE:null};
 }
 if(operation!=='list')return taskRow(value);
 if(!Array.isArray(value)||value.length>TABLE_BATCH_SIZE)return null;
 const rows=value.map(taskRow);
 if(!rows.every((row):row is Task=>!!row)||new Set(rows.map(row=>row.id)).size!==rows.length)return null;
 const last=rows.at(-1);
 return {rows,nextCursor:rows.length===TABLE_BATCH_SIZE&&last?last.due_on+'|'+last.id:null};
}
