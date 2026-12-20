import {viewQuery,optionsQuery,where,searchable} from './view-query.js';
import {TABLE_BATCH_SIZE,FILTER_BATCH_SIZE} from './pagination.js';

/**
 * Auditoria: the immutable events of the audit schema, read through audit.events_overview (100 per page, newest
 * first), filter options through audit.event_filter_options (20 per page) and the chart through audit.event_counts.
 * Every reading is bound to a month or a year, in Brasília time.
 */
export type AuditAction='created'|'updated'|'deleted'|'inactivated'|'reactivated'|'started'|'completed'|'pod_start'|'pod_stop'|'failed'|'other';
export interface AuditEvent {
 id:string;occurred_at:string;event_type:string;action:AuditAction;source:string;record_id:string;notes:string;
 actor:{id:string;name:string}|null;record_label:string|null;
}
export type AuditPeriod='month'|'year';
/** Filters of the chart and of the table (each keeps its own). */
export interface AuditFilters {period:AuditPeriod;year:number;month:number;action?:AuditAction;source?:string;actor?:string;search?:string}
export type AuditOptionField='action'|'source'|'actor';
export type AuditOperation='list'|'options'|'counts'|'snapshot';
export type AuditFailure='denied'|'validation'|'unavailable'|'failed';
export type AuditResult<T>={ok:true;data:T}|{ok:false;code:AuditFailure};
export interface AuditPage {rows:AuditEvent[];nextCursor:string|null}
export interface AuditOptionPage {options:{value:string;label:string}[];nextOffset:number|null}
/** One point per day (month period) or per month (year period), zeros included: every movement and, apart, the failures. */
export interface AuditCounts {bucket:'day'|'month';points:{date:string;total:number;failed:number}[]}
/** The record in plain text at the moment of the event (kept 90 days); null when there is no copy. */
export interface AuditSnapshot {content:string;created_at:string}
export interface AuditBridge {
 snapshot(input:{eventId:string}):Promise<AuditResult<AuditSnapshot|null>>;
 list(input:{after?:string|null;filters:AuditFilters}):Promise<AuditResult<AuditPage>>;
 options(input:{field:AuditOptionField;search?:string;offset?:number}):Promise<AuditResult<AuditOptionPage>>;
 counts(input:{filters:AuditFilters}):Promise<AuditResult<AuditCounts>>;
}

export const actionLabels:Record<AuditAction,string>={created:'Criado',updated:'Alterado',deleted:'Excluído',inactivated:'Inativado',reactivated:'Reativado',
 started:'Pedido iniciado',completed:'Pedido concluído',pod_start:'Pod ligado',pod_stop:'Pod desligado',failed:'Falha',other:'Outro'};

/** Recognize pod actions in events returned by the previous database classification. */
export function displayAuditAction(event:Pick<AuditEvent,'action'|'event_type'>):AuditAction {
 if(event.action!=='other')return event.action;
 if(event.event_type==='runpod.pod_start')return 'pod_start';
 if(event.event_type==='runpod.pod_stop')return 'pod_stop';
 return event.action;
}
/** Readable names of the most common origins; others show as schema · table. */
const sourceLabels:Record<string,string>={
 'customers.clients':'Clientes','customers.leads':'Leads','customers.origins':'Origens','matters.cases':'Processos','matters.case_progress':'Andamento de processos',
 'pleadings.pleadings':'Peças','pleadings.generations':'Escrita de peças','pleadings.drafts':'Rascunhos de peças','pleadings.pending_items':'Conferência de peças','pleadings.generation_trainings':'Orientações usadas em peças',
 'pleadings.generation_sources':'Fontes de peças','pleadings.pleading_types':'Tipos de peça','pleadings.pleading_bases':'Documentos base de peças','pleadings.signatures':'Assinaturas de peças','backend.pleadings':'Uso do modelo em peças',
 'matters.practice_areas':'Áreas','matters.matter_types':'Tipos de ação','documents.documents':'Documentos','documents.sections':'Trechos de documentos',
 'documents.message_documents':'Anexos do chat','documents.case_documents':'Documentos de processos','sophia.messages':'Mensagens da Sophia',
 'sophia.conversations':'Conversas da Sophia','sophia.memories':'Memórias','sophia.trainings':'Treinamentos','sophia.skills':'Skills','sophia.folders':'Pastas da Sophia',
 'agents.agents':'Agentes','agents.tools':'Ferramentas dos agentes','agents.agent_tools':'Ferramentas de cada agente','agents.tool_resources':'Acessos das ferramentas',
 'backend.sophia_runs':'Pedidos da Sophia','backend.document_uploads':'Envios de documentos','users.users':'Usuários','users.sectors':'Setores','users.units':'Unidades',
 'users.job_positions':'Cargos','users.contract_types':'Tipos de contrato','users.roles':'Papéis','integrations.integrations':'Integrações','integrations.secrets':'Secrets',
 'context.demands':'Demandas','context.interactions':'Movimentações do cliente','runpod.pods':'Pods de GPU','backend.requests':'Falhas do backend','backend.jobs':'Falhas do worker','backend.desktop':'Falhas do desktop','runpod.balances':'Saldo do RunPod','runpod.charges':'Gastos do RunPod',
};
export function sourceLabel(source:string){return sourceLabels[source]??source.replace('.',' · ');}
export const monthNames=['Janeiro','Fevereiro','Março','Abril','Maio','Junho','Julho','Agosto','Setembro','Outubro','Novembro','Dezembro'];
/** First year with events (the audit started in 2026). */
export const FIRST_AUDIT_YEAR=2026;

/** Current month and year in Brasília time. */
export function currentPeriod(now=new Date()):Pick<AuditFilters,'year'|'month'>{
 const local=new Date(now.getTime()-3*3600000);
 return {year:local.getUTCFullYear(),month:local.getUTCMonth()+1};
}
/** Start and end (exclusive) of the period, in Brasília time (UTC-3, no daylight saving since 2019). */
export function periodRange(filters:Pick<AuditFilters,'period'|'year'|'month'>):{from:string;to:string}{
 const iso=(year:number,month:number)=>`${year}-${String(month).padStart(2,'0')}-01T00:00:00-03:00`;
 if(filters.period==='year')return {from:iso(filters.year,1),to:iso(filters.year+1,1)};
 const next=filters.month===12?{year:filters.year+1,month:1}:{year:filters.year,month:filters.month+1};
 return {from:iso(filters.year,filters.month),to:iso(next.year,next.month)};
}

const object=(value:unknown):value is Record<string,unknown>=>!!value&&typeof value==='object'&&!Array.isArray(value);
const uuid=(value:unknown):value is string=>typeof value==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
const text=(value:unknown,max=4096):value is string=>typeof value==='string'&&value.length<=max;
const actions=Object.keys(actionLabels) as AuditAction[];
/**
 * Movimentações show the audit trail only: failures live in the schema failures (Auditoria → Falhas). The *.failed events
 * recorded in audit before 11/12/2026 stay there (immutable) and are left out here.
 */
export const movementActions=actions.filter(action=>action!=='failed');
const optionFields:AuditOptionField[]=['action','source','actor'];
const offsetValid=(value:unknown)=>value===undefined||Number.isSafeInteger(value)&&(value as number)>=0&&(value as number)<=2147483627;
const select='id,occurred_at,event_type,action,source,record_id,notes,actor,record_label';
const sourcePattern=/^[a-z_]{1,40}\.[a-z_]{1,60}$/;

export function auditFilters(value:unknown):AuditFilters|null {
 if(!object(value)||!['month','year'].includes(value.period as string))return null;
 const year=value.year,month=value.month;
 if(!Number.isInteger(year)||(year as number)<FIRST_AUDIT_YEAR||(year as number)>2100||!Number.isInteger(month)||(month as number)<1||(month as number)>12)return null;
 if(value.action!==undefined&&!actions.includes(value.action as AuditAction))return null;
 if(value.source!==undefined&&!(text(value.source,101)&&sourcePattern.test(value.source)))return null;
 if(value.actor!==undefined&&!uuid(value.actor))return null;
 if(value.search!==undefined&&!(text(value.search,160)&&value.search.trim()))return null;
 return {period:value.period as AuditPeriod,year:year as number,month:month as number,
  ...(value.action?{action:value.action as AuditAction}:{}),...(value.source?{source:value.source as string}:{}),
  ...(value.actor?{actor:value.actor as string}:{}),...(value.search?{search:(value.search as string).trim()}:{})};
}
/** Cursor of the newest-first list: the date and id of the last row read. */
const cursor=(row:{occurred_at:string;id:string})=>row.occurred_at+'|'+row.id;
function readCursor(value:unknown):{at:string;id:string}|null {
 if(!text(value,80))return null;
 const [at,id]=value.split('|');
 return at&&!Number.isNaN(Date.parse(at))&&uuid(id)?{at,id}:null;
}

export function auditRequest(operation:AuditOperation,input:unknown={}){
 if(!object(input))return null;
 if(operation==='snapshot'){
  if(!uuid(input.eventId))return null;
  // The view has no id column: the default order (id) would make every reading fail.
  const query=viewQuery('audit','event_snapshots_overview','event_id,content,created_at',1);query.order=['event_id'];where(query,'event_id',input.eventId);query.single=true;return query;
 }
 if(operation==='options'){
  if(!optionFields.includes(input.field as AuditOptionField)||input.search!==undefined&&!text(input.search,120)||!offsetValid(input.offset))return null;
  const query=optionsQuery('audit','event_filter_options',Number(input.offset??0));where(query,'field',input.field as string);
  return searchable(query,String(input.search??''),['label']);
 }
 const filters=auditFilters(input.filters);if(!filters)return null;
 const {from,to}=periodRange(filters);
 if(operation==='counts'){
  return {rpc:'event_counts' as const,args:{p_from:from,p_to:to,p_bucket:filters.period==='month'?'day':'month',
   p_actions:filters.action?[filters.action]:movementActions,p_sources:filters.source?[filters.source]:null,p_actor:filters.actor??null,p_search:filters.search??null}};
 }
 if(operation!=='list')return null;
 const after=input.after===undefined||input.after===null?null:readCursor(input.after);
 if(input.after!==undefined&&input.after!==null&&!after)return null;
 const query=viewQuery('audit','events_overview',select);
 query.order=['-occurred_at','-id'];
 where(query,'occurred_at',from,'gte');where(query,'occurred_at',to,'lt');
 if(after)query.filters.push({column:'',operator:'or',value:`occurred_at.lt.${JSON.stringify(after.at)},and(occurred_at.eq.${JSON.stringify(after.at)},id.lt.${after.id})`});
 where(query,'action',filters.action??'failed',filters.action?'eq':'neq');
 if(filters.source)where(query,'source',filters.source);
 if(filters.actor)where(query,'actor_id',filters.actor);
 if(filters.search)searchable(query,filters.search.toLocaleLowerCase('pt-BR'),['search']);
 return query;
}

function eventRow(value:unknown):AuditEvent|null {
 if(!object(value)||!uuid(value.id)||!text(value.occurred_at,64)||Number.isNaN(Date.parse(value.occurred_at))||!text(value.event_type,200)
  ||!actions.includes(value.action as AuditAction)||!text(value.source,200)||!text(value.record_id,200)||!text(value.notes,8000)
  ||value.record_label!==null&&!text(value.record_label,400))return null;
 const actor=value.actor===null?null:object(value.actor)&&uuid(value.actor.id)&&text(value.actor.name,400)?{id:value.actor.id,name:value.actor.name}:undefined;
 if(actor===undefined)return null;
 return {id:value.id,occurred_at:value.occurred_at,event_type:value.event_type,action:value.action as AuditAction,source:value.source,
  record_id:value.record_id,notes:value.notes,actor,record_label:value.record_label as string|null};
}
/** Every day of the month (or month of the year), with zero where nothing happened. */
function fillPoints(filters:AuditFilters,rows:{bucket:string;total:number;failed:number}[]):AuditCounts {
 const totals=new Map(rows.map(row=>[row.bucket.slice(0,10),row]));
 const at=(date:string)=>({date,total:totals.get(date)?.total??0,failed:totals.get(date)?.failed??0});
 const pad=(value:number)=>String(value).padStart(2,'0');
 if(filters.period==='year')return {bucket:'month',points:Array.from({length:12},(_,index)=>at(`${filters.year}-${pad(index+1)}-01`))};
 const days=new Date(Date.UTC(filters.year,filters.month,0)).getUTCDate();
 return {bucket:'day',points:Array.from({length:days},(_,index)=>at(`${filters.year}-${pad(filters.month)}-${pad(index+1)}`))};
}

export function auditResponse(operation:AuditOperation,value:unknown,input:unknown):AuditPage|AuditOptionPage|AuditCounts|AuditSnapshot|null {
 if(operation==='snapshot'){
  // No row (no copy) is told apart by the bridge, which reads the null before this check.
  return object(value)&&text(value.content,50000)&&text(value.created_at,64)&&!Number.isNaN(Date.parse(value.created_at))?{content:value.content,created_at:value.created_at}:null;
 }
 if(operation==='options'){
  if(!Array.isArray(value)||value.length>FILTER_BATCH_SIZE)return null;
  const list=value.map(item=>object(item)&&text(item.value,200)&&text(item.label,400)?{value:item.value,label:item.label}:null);
  if(!list.every(Boolean))return null;
  const offset=(input as {offset?:number}).offset??0;
  return {options:list as {value:string;label:string}[],nextOffset:list.length===FILTER_BATCH_SIZE?offset+FILTER_BATCH_SIZE:null};
 }
 if(operation==='counts'){
  if(!Array.isArray(value))return null;
  const count=(value:unknown)=>Number.isSafeInteger(Number(value))&&Number(value)>=0;
  const rows=value.map(item=>object(item)&&text(item.bucket,40)&&/^\d{4}-\d{2}-\d{2}/.test(item.bucket)&&count(item.total)&&count(item.failed)&&Number(item.failed)<=Number(item.total)
   ?{bucket:item.bucket,total:Number(item.total),failed:Number(item.failed)}:null);
  if(!rows.every(Boolean))return null;
  return fillPoints((input as {filters:AuditFilters}).filters,rows as {bucket:string;total:number;failed:number}[]);
 }
 if(!Array.isArray(value)||value.length>TABLE_BATCH_SIZE)return null;
 const rows=value.map(eventRow);
 if(!rows.every((row):row is AuditEvent=>!!row)||new Set(rows.map(row=>row.id)).size!==rows.length)return null;
 return {rows,nextCursor:rows.length===TABLE_BATCH_SIZE?cursor(rows.at(-1)!):null};
}
