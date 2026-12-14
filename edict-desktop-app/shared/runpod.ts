import {viewQuery,where} from './view-query.js';
import {rowQuery,type TableWrite} from './table-write.js';

/**
 * Configurações → RunPod: the GPU pods of runpod.pods. The configuration (automatic control, working hours in Brasília
 * time, weekdays and idle minutes) is read from runpod.pods_overview and written straight to runpod.pods; the state of
 * the pod and its start and stop go through the backend, which keeps the RunPod key.
 */
export interface RunPodPod {
 id:string;pod_id:string;name:string;automatic:boolean;start_time:string;stop_time:string;weekdays:number[];idle_minutes:number;
 status:'active'|'inactive';updated_at:string;
}
export type RunPodStatus='PROVISIONING'|'STARTING'|'RUNNING'|'EXITED'|'ERROR'|'TERMINATED';
export interface RunPodState {id:string;name:string;status:RunPodStatus;gpu:string|null;gpuCount:number|null;costPerHour:number|null;startedAt:string|null;stopAt:string|null}
export interface RunPodInventory {pods:RunPodState[];nextCursor:string|null}
export interface RunPodOffer {gpuId:string;gpuName:string;vramGb:number;dataCenterId:string;stock:'HIGH'|'MEDIUM'|'LOW';pricePerHour:number}
export interface RunPodCreation {requestId:string;gpuId:string;dataCenterId:string;maxPricePerHour:number}
export interface RunPodSchedule {automatic:boolean;start_time:string;stop_time:string;weekdays:number[];idle_minutes:number}
/** Balance and spend of the RunPod account (USD), read from RunPod when asked: today and this month in Brasília time. */
export interface RunPodBilling {balance:number|null;billingMode:string|null;currency:'USD';today:number;month:number;monthGpu:number;monthDisk:number;from:string}
export type RunPodOperation='list'|'inventory'|'save'|'state'|'start'|'stop'|'billing'|'catalog'|'create';
export type RunPodFailure='denied'|'validation'|'not_found'|'unavailable'|'not_configured'|'gpu_unavailable'|'price_changed'|'price_stop_failed'|'register_pending'|'failed';
export type RunPodResult<T>={ok:true;data:T}|{ok:false;code:RunPodFailure};
export interface RunPodBridge {
 list():Promise<RunPodResult<RunPodPod[]>>;
 inventory(input:{cursor?:string}):Promise<RunPodResult<RunPodInventory>>;
 catalog():Promise<RunPodResult<RunPodOffer[]>>;
 create(input:RunPodCreation):Promise<RunPodResult<RunPodPod>>;
 save(input:{id:string;values:RunPodSchedule}):Promise<RunPodResult<RunPodPod>>;
 state(input:{id:string}):Promise<RunPodResult<RunPodState>>;
 start(input:{id:string}):Promise<RunPodResult<RunPodState>>;
 stop(input:{id:string}):Promise<RunPodResult<RunPodState>>;
 billing():Promise<RunPodResult<RunPodBilling>>;
}

export const weekdayLabels:[number,string,string][]=[[1,'Seg','Segunda'],[2,'Ter','Terça'],[3,'Qua','Quarta'],[4,'Qui','Quinta'],[5,'Sex','Sexta'],[6,'Sáb','Sábado'],[7,'Dom','Domingo']];
export const runPodMessages:Record<RunPodFailure,string>={
 denied:'Sua sessão não permite esta ação.',validation:'Confira o horário: a hora de desligar vem depois da de ligar, e ao menos um dia.',
 not_found:'Não encontrei este pod.',unavailable:'Não consegui falar com o RunPod. Tente de novo.',
 not_configured:'A chave do RunPod não está configurada em Integrações.',gpu_unavailable:'O RunPod está sem GPU livre para este pod agora. Tente de novo em alguns minutos.',
 price_changed:'O preço subiu. Atualize as opções e confira o valor antes de criar.',
 price_stop_failed:'O preço cobrado ultrapassou o valor aprovado e a parada falhou. Confira o pod no RunPod.',
 register_pending:'O pod foi criado. Tente novamente nesta janela para concluir o vínculo com o Edict.',
 failed:'Não consegui concluir a ação no pod.',
};

const select='id,pod_id,name,automatic,start_time,stop_time,weekdays,idle_minutes,status,updated_at';
const object=(value:unknown):value is Record<string,unknown>=>!!value&&typeof value==='object'&&!Array.isArray(value);
export const uuid=(value:unknown):value is string=>typeof value==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
const time=(value:unknown):value is string=>typeof value==='string'&&/^([01]\d|2[0-3]):[0-5]\d(:00)?$/.test(value);
/** Hour and minute ("07:00") of a time column ("07:00:00"). */
export const shortTime=(value:string)=>value.slice(0,5);

export function runPodSchedule(value:unknown):RunPodSchedule|null {
 if(!object(value)||typeof value.automatic!=='boolean'||!time(value.start_time)||!time(value.stop_time))return null;
 if(shortTime(value.stop_time)<=shortTime(value.start_time))return null;
 const days=value.weekdays;
 if(!Array.isArray(days)||!days.length||days.length>7||new Set(days).size!==days.length||!days.every(day=>Number.isInteger(day)&&day>=1&&day<=7))return null;
 const idle=value.idle_minutes;
 if(!Number.isInteger(idle)||(idle as number)<5||(idle as number)>720)return null;
 return {automatic:value.automatic,start_time:shortTime(value.start_time),stop_time:shortTime(value.stop_time),weekdays:[...days].sort((a,b)=>a-b),idle_minutes:idle as number};
}
export function runPodRequest(operation:'list'|'save',input:unknown={}){
 if(operation==='list'){const query=viewQuery('runpod','pods_overview',select,20);where(query,'status','active');query.order=['name','id'];return query;}
 if(!object(input)||!uuid(input.id))return null;
 const values=runPodSchedule(input.values);
 if(!values)return null;
 const write:TableWrite={write:'update',schema:'runpod',table:'pods',id:input.id,values:{...values},row:rowQuery('runpod','pods_overview',select)};
 return write;
}
export function findRunPod(podId:string){const query=rowQuery('runpod','pods_overview',select);where(query,'pod_id',podId);return query;}
export function registerRunPod(podId:string,integrationId:string):TableWrite{
 return {write:'insert',schema:'runpod',table:'pods',values:{pod_id:podId,integration_id:integrationId,name:'Edict · Processamento de documentos'},row:rowQuery('runpod','pods_overview',select)};
}
export function runPodPod(value:unknown):RunPodPod|null {
 const row=Array.isArray(value)?value[0]:value;
 if(!object(row)||!uuid(row.id)||typeof row.pod_id!=='string'||typeof row.name!=='string'||typeof row.automatic!=='boolean'
  ||!time(row.start_time)||!time(row.stop_time)||!Array.isArray(row.weekdays)||!Number.isInteger(row.idle_minutes)
  ||(row.status!=='active'&&row.status!=='inactive')||typeof row.updated_at!=='string')return null;
 return {id:row.id,pod_id:row.pod_id,name:row.name,automatic:row.automatic,start_time:row.start_time,stop_time:row.stop_time,
  weekdays:row.weekdays.map(Number),idle_minutes:row.idle_minutes as number,status:row.status,updated_at:row.updated_at};
}
export function runPodPods(value:unknown):RunPodPod[]|null {
 if(!Array.isArray(value))return null;
 const rows=value.map(runPodPod);
 return rows.every(Boolean)?rows as RunPodPod[]:null;
}
const statuses:RunPodStatus[]=['PROVISIONING','STARTING','RUNNING','EXITED','ERROR','TERMINATED'];
const nullable=<T>(value:unknown,check:(item:unknown)=>item is T):T|null=>value===null||value===undefined?null:check(value)?value:null;
const isText=(value:unknown):value is string=>typeof value==='string'&&value.length<=200;
const isNumber=(value:unknown):value is number=>typeof value==='number'&&Number.isFinite(value);
export function runPodState(value:unknown,validId=uuid):RunPodState|null {
 if(!object(value)||!validId(value.id)||typeof value.name!=='string'||!statuses.includes(value.status as RunPodStatus))return null;
 return {id:value.id,name:value.name,status:value.status as RunPodStatus,gpu:nullable(value.gpu,isText),gpuCount:nullable(value.gpuCount,isNumber),
  costPerHour:nullable(value.costPerHour,isNumber),startedAt:nullable(value.startedAt,isText),stopAt:nullable(value.stopAt,isText)};
}
export const remoteId=(value:unknown):value is string=>typeof value==='string'&&/^[a-z0-9_-]{1,80}$/i.test(value);
export function runPodCatalog(value:unknown):RunPodOffer[]|null {
 if(!Array.isArray(value)||!value.every(item=>object(item)&&isText(item.gpuId)&&isText(item.gpuName)&&isText(item.dataCenterId)
  &&isNumber(item.vramGb)&&isNumber(item.pricePerHour)&&item.pricePerHour>0&&['HIGH','MEDIUM','LOW'].includes(String(item.stock))))return null;
 return value as RunPodOffer[];
}
export function runPodCreation(input:unknown):RunPodCreation|null {
 if(!object(input)||!uuid(input.requestId)||!isText(input.gpuId)||!input.gpuId||!isText(input.dataCenterId)||!/^[A-Z0-9-]{3,40}$/.test(input.dataCenterId)
  ||!isNumber(input.maxPricePerHour)||input.maxPricePerHour<=0)return null;
 return {requestId:input.requestId,gpuId:input.gpuId,dataCenterId:input.dataCenterId,maxPricePerHour:input.maxPricePerHour};
}
export function runPodInventory(value:unknown):RunPodInventory|null {
 if(!object(value)||!Array.isArray(value.pods)||value.pods.length>100)return null;
 if(value.nextCursor!==null&&(typeof value.nextCursor!=='string'||!value.nextCursor||value.nextCursor.length>2048))return null;
 const pods=value.pods.map(pod=>runPodState(pod,remoteId));
 if(!pods.every((pod):pod is RunPodState=>pod!==null))return null;
 return {pods,nextCursor:value.nextCursor};
}
export function runPodBilling(value:unknown):RunPodBilling|null {
 if(!object(value)||value.currency!=='USD'||typeof value.from!=='string')return null;
 const amounts=['today','month','monthGpu','monthDisk'] as const;
 if(!amounts.every(key=>isNumber(value[key])))return null;
 if(value.balance!==null&&!isNumber(value.balance))return null;
 return {balance:value.balance as number|null,billingMode:typeof value.billingMode==='string'?value.billingMode:null,currency:'USD',
  today:value.today as number,month:value.month as number,monthGpu:value.monthGpu as number,monthDisk:value.monthDisk as number,from:value.from};
}
/** Error code of the backend → failure shown in the tab. */
export function runPodBackendFailure(code:unknown):RunPodFailure {
 if(code==='pod_not_found')return 'not_found';
 if(code==='gpu_unavailable')return 'gpu_unavailable';
 if(code==='pod_price_changed')return 'price_changed';
 if(code==='pod_price_stop_failed')return 'price_stop_failed';
 if(code==='integration_not_configured'||code==='integration_unavailable')return 'not_configured';
 if(code==='invalid_request')return 'validation';
 if(code==='access_denied'||code==='unauthorized'||code==='session_required')return 'denied';
 return 'unavailable';
}
