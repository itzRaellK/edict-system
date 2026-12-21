import {viewQuery,where} from './view-query.js';
import {TABLE_BATCH_SIZE,FILTER_BATCH_SIZE} from './pagination.js';
import {isInstant,wherePeriod,type PeriodFilter} from './period.js';
import type {TableWrite} from './table-write.js';

/**
 * Auditoria → Falhas: the issues of the schema failures (the same failure grouped, with count and state) and their
 * occurrences, read through failures.issues_overview / occurrences_overview, numbers by failures.summary, and the state of
 * an issue written straight to failures.issues (column grant, audit by trigger). Skill docs/skills/edict-observability.
 */
export type IssueState='open'|'resolved'|'ignored';
export type IssueOrigin='request'|'tool'|'record'|'job'|'task'|'process'|'client';
export interface FailureIssue {
 id:string;origin:IssueOrigin;client:string|null;place:string;code:string;state:IssueState;occurrences:number;
 first_seen_at:string;last_seen_at:string;resolved_at:string|null;resolved_by:{id:string;name:string}|null;updated_at:string;
}
export interface FailureOccurrence {
 id:string;occurred_at:string;actor:{id:string;name:string}|null;correlation_id:string|null;exception_type:string|null;
 exception_message:string|null;exception_stacktrace:string|null;detail:string|null;app_version:string|null;
 /** The issue of the occurrence (where and code), to show the other failures of the same request. */
 place:string;code:string;origin:IssueOrigin;issue_id:string;
}
export interface FailureSummary {open_issues:number;occurrences:number;issues_in_period:number;people:number}
/** The period is the last time the failure happened. */
export interface IssueFilters extends PeriodFilter {state?:IssueState;origin?:IssueOrigin;search?:string}
export type FailureOperation='list'|'occurrences'|'related'|'summary'|'setState';
export type FailureFailure='denied'|'validation'|'not_found'|'unavailable'|'failed';
export type FailureResult<T>={ok:true;data:T}|{ok:false;code:FailureFailure};
export interface FailuresReadBridge {
 list(input:{after?:string|null;filters:IssueFilters}):Promise<FailureResult<{rows:FailureIssue[];nextCursor:string|null}>>;
 occurrences(input:{issueId:string}):Promise<FailureResult<FailureOccurrence[]>>;
 /** The other failures of the same request (same correlation id), from any part of the Edict. */
 related(input:{correlationId:string;issueId:string}):Promise<FailureResult<FailureOccurrence[]>>;
 summary(input:{from:string;to:string}):Promise<FailureResult<FailureSummary>>;
 setState(input:{id:string;state:IssueState}):Promise<FailureResult<FailureIssue>>;
}

export const stateLabels:Record<IssueState,string>={open:'Aberta',resolved:'Resolvida',ignored:'Ignorada'};
export const originLabels:Record<IssueOrigin,string>={request:'API',tool:'Ferramenta da Sophia',record:'Cadastro',job:'Worker',task:'Tarefa',process:'Processo',client:'Aplicativo'};
export const failureMessages:Record<FailureFailure,string>={denied:'Sua sessão não permite ver as falhas.',validation:'Confira os filtros das falhas.',
 not_found:'Não encontrei esta falha.',unavailable:'Não consegui carregar as falhas agora.',failed:'Não consegui ler as falhas.'};

const states=Object.keys(stateLabels) as IssueState[],origins=Object.keys(originLabels) as IssueOrigin[];
const object=(value:unknown):value is Record<string,unknown>=>!!value&&typeof value==='object'&&!Array.isArray(value);
export const uuid=(value:unknown):value is string=>typeof value==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
const text=(value:unknown,max=4000):value is string=>typeof value==='string'&&value.length<=max;
const date=(value:unknown):value is string=>text(value,64)&&!Number.isNaN(Date.parse(value));
const person=(value:unknown)=>value===null?null:object(value)&&uuid(value.id)&&text(value.name,400)?{id:value.id,name:value.name}:undefined;
const issueSelect='id,origin,client,place,code,state,occurrences,first_seen_at,last_seen_at,resolved_at,resolved_by,updated_at';
const occurrenceSelect='id,issue_id,occurred_at,actor,correlation_id,exception_type,exception_message,exception_stacktrace,detail,app_version,place,code,origin';

export function issueFilters(value:unknown):IssueFilters|null {
 if(value===undefined)return {};
 if(!object(value))return null;
 if(value.state!==undefined&&!states.includes(value.state as IssueState))return null;
 if(value.origin!==undefined&&!origins.includes(value.origin as IssueOrigin))return null;
 if(value.search!==undefined&&!(text(value.search,160)&&value.search.trim()))return null;
 if(value.from!==undefined&&!isInstant(value.from)||value.to!==undefined&&!isInstant(value.to))return null;
 return {...(value.from?{from:value.from as string}:{}),...(value.to?{to:value.to as string}:{}),...(value.state?{state:value.state as IssueState}:{}),...(value.origin?{origin:value.origin as IssueOrigin}:{}),...(value.search?{search:(value.search as string).trim()}:{})};
}
const cursor=(row:{last_seen_at:string;id:string})=>row.last_seen_at+'|'+row.id;
function readCursor(value:unknown){if(!text(value,80))return null;const [at,id]=value.split('|');return at&&!Number.isNaN(Date.parse(at))&&uuid(id)?{at,id}:null;}

export function failureRequest(operation:FailureOperation,input:unknown={}){
 if(!object(input))return null;
 if(operation==='summary'){
  if(!date(input.from)||!date(input.to))return null;
  return {rpc:'summary' as const,args:{p_from:input.from,p_to:input.to}};
 }
 if(operation==='occurrences'){
  if(!uuid(input.issueId))return null;
  const query=viewQuery('failures','occurrences_overview',occurrenceSelect,FILTER_BATCH_SIZE);query.order=['-occurred_at','-id'];where(query,'issue_id',input.issueId);return query;
 }
 if(operation==='related'){
  if(!uuid(input.issueId)||typeof input.correlationId!=='string'||!/^[\w.:-]{1,120}$/.test(input.correlationId))return null;
  const query=viewQuery('failures','occurrences_overview',occurrenceSelect,FILTER_BATCH_SIZE);query.order=['occurred_at','id'];
  where(query,'correlation_id',input.correlationId);where(query,'issue_id',input.issueId,'neq');return query;
 }
 if(operation==='setState'){
  if(!uuid(input.id)||!states.includes(input.state as IssueState))return null;
  const row=viewQuery('failures','issues_overview',issueSelect,1);row.single=true;
  const write:TableWrite={write:'update',schema:'failures',table:'issues',id:input.id,values:{state:input.state},row};
  return write;
 }
 const filters=issueFilters(input.filters);if(!filters)return null;
 const after=input.after===undefined||input.after===null?null:readCursor(input.after);
 if(input.after!==undefined&&input.after!==null&&!after)return null;
 const query=viewQuery('failures','issues_overview',issueSelect,TABLE_BATCH_SIZE);query.order=['-last_seen_at','-id'];
 if(after)query.filters.push({column:'',operator:'or',value:`last_seen_at.lt.${JSON.stringify(after.at)},and(last_seen_at.eq.${JSON.stringify(after.at)},id.lt.${after.id})`});
 if(filters.from)wherePeriod(query,'last_seen_at','from',filters.from);
 if(filters.to)wherePeriod(query,'last_seen_at','to',filters.to);
 if(filters.state)where(query,'state',filters.state);
 if(filters.origin)where(query,'origin',filters.origin);
 if(filters.search){const pattern=JSON.stringify(filters.search.replace(/[.*+?^${}()|[\]\\]/g,'\\$&'));query.filters.push({column:'',operator:'or',value:`place.imatch.${pattern},code.imatch.${pattern}`});}
 return query;
}

export function failureIssue(value:unknown):FailureIssue|null {
 const row=Array.isArray(value)?value[0]:value;
 if(!object(row)||!uuid(row.id)||!origins.includes(row.origin as IssueOrigin)||!states.includes(row.state as IssueState)||!text(row.place,300)||!text(row.code,60)
  ||!date(row.first_seen_at)||!date(row.last_seen_at)||!date(row.updated_at)||!Number.isSafeInteger(Number(row.occurrences)))return null;
 if(row.client!==null&&!text(row.client,20)||row.resolved_at!==null&&!date(row.resolved_at))return null;
 const resolvedBy=person(row.resolved_by??null);if(resolvedBy===undefined)return null;
 return {id:row.id,origin:row.origin as IssueOrigin,client:row.client as string|null,place:row.place,code:row.code,state:row.state as IssueState,
  occurrences:Number(row.occurrences),first_seen_at:row.first_seen_at,last_seen_at:row.last_seen_at,resolved_at:row.resolved_at as string|null,resolved_by:resolvedBy,updated_at:row.updated_at};
}
export function failureResponse(operation:FailureOperation,value:unknown):unknown {
 if(operation==='summary'){
  const row=Array.isArray(value)?value[0]:value;
  if(!object(row))return null;
  const count=(item:unknown)=>Number.isSafeInteger(Number(item))&&Number(item)>=0?Number(item):null;
  const summary={open_issues:count(row.open_issues),occurrences:count(row.occurrences),issues_in_period:count(row.issues_in_period),people:count(row.people)};
  return Object.values(summary).every(item=>item!==null)?summary as FailureSummary:null;
 }
 if(operation==='setState')return failureIssue(value);
 if(!Array.isArray(value))return null;
 if(operation==='occurrences'||operation==='related'){
  const rows=value.map(item=>{
   if(!object(item)||!uuid(item.id)||!uuid(item.issue_id)||!date(item.occurred_at)||!text(item.place,300)||!text(item.code,60)||!origins.includes(item.origin as IssueOrigin))return null;
   const actor=person(item.actor??null);if(actor===undefined)return null;
   const optional=(key:string,max:number)=>item[key]===null||text(item[key],max)?item[key] as string|null:undefined;
   const fields={correlation_id:optional('correlation_id',120),exception_type:optional('exception_type',80),exception_message:optional('exception_message',500),
    exception_stacktrace:optional('exception_stacktrace',2000),detail:optional('detail',1500),app_version:optional('app_version',40)};
   if(Object.values(fields).some(field=>field===undefined))return null;
   return {id:item.id,issue_id:item.issue_id,occurred_at:item.occurred_at,actor,place:item.place,code:item.code,origin:item.origin as IssueOrigin,...fields} as FailureOccurrence;
  });
  return rows.every(Boolean)?rows:null;
 }
 if(value.length>TABLE_BATCH_SIZE)return null;
 const rows=value.map(failureIssue);
 if(!rows.every(Boolean))return null;
 const list=rows as FailureIssue[];
 return {rows:list,nextCursor:list.length===TABLE_BATCH_SIZE?cursor(list.at(-1)!):null};
}
