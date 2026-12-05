import {viewQuery,optionsQuery,where,searchable,type ViewQuery} from './view-query.js';
import { TABLE_BATCH_SIZE, FILTER_BATCH_SIZE } from './pagination.js';
export { TABLE_BATCH_SIZE, FILTER_BATCH_SIZE } from './pagination.js';

export type SecretStatus = 'active' | 'inactive';
export interface SecretSummary { id: string; name: string; status: SecretStatus; updated_at: string; integration?: {id:string;name:string} }
export type IntegrationFailure = 'denied' | 'validation' | 'not_found' | 'unavailable' | 'failed';
export type IntegrationResult<T> = { ok: true; data: T } | { ok: false; code: IntegrationFailure };
export interface SecretFilters { integration?: string | null; name?: string | null; status?: string | null }
export interface SecretListInput { after?: string | null; filters?: SecretFilters }
export interface SecretPage { rows: SecretSummary[]; nextCursor: string | null }
export interface FilterOption { value: string; label: string }
export interface FilterOptionsInput { field: 'integration' | 'name' | 'status'; search?: string; offset?: number }
export interface FilterOptionsPage { options: FilterOption[]; nextOffset: number | null }
export const MAX_SECRET_BATCH=100;
export interface SecretBatchInput { name:string; secrets:{name:string;value:string}[] }
export interface SecretBatchSummary { id:string; name:string; secrets:SecretSummary[] }
export interface IntegrationsBridge {
  createBatch(input:SecretBatchInput):Promise<IntegrationResult<SecretBatchSummary>>;
  list(input?: SecretListInput): Promise<IntegrationResult<SecretPage>>;
  options(input: FilterOptionsInput): Promise<IntegrationResult<FilterOptionsPage>>;
  create(input: { name: string; value: string }): Promise<IntegrationResult<SecretSummary>>;
  update(input: { id: string; name: string; value?: string }): Promise<IntegrationResult<SecretSummary>>;
  setStatus(input: { id: string; status: SecretStatus }): Promise<IntegrationResult<SecretSummary>>;
  remove(input: { id: string }): Promise<IntegrationResult<null>>;
}
export type IntegrationAction = 'list' | 'options' | 'createBatch' | 'create' | 'update' | 'setStatus' | 'remove';
const uuid = (value: unknown): value is string => typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
export function secretSummary(value: unknown): SecretSummary | null {
  if (!value || typeof value !== 'object') return null;
  const row = value as Record<string, unknown>;
  if (typeof row.id !== 'string' || typeof row.name !== 'string' || !['active','inactive'].includes(String(row.status)) || typeof row.updated_at !== 'string') return null;
  let integration:SecretSummary['integration'];
  if(row.integration_id!=null) {
    if(!uuid(row.integration_id)||typeof row.integration_name!=='string'||!row.integration_name||row.integration_name.length>120)return null;
    integration={id:row.integration_id,name:row.integration_name};
  }
  return {id:row.id,name:row.name,status:row.status as SecretStatus,updated_at:row.updated_at,...(integration?{integration}:{})};
}
export function integrationRequest(action: IntegrationAction, value: unknown): { rpc: string; args: Record<string, unknown> } | ViewQuery | null {
  if (action === 'list') {
    const input = value === undefined ? {} : value;
    if (!input || typeof input !== 'object') return null;
    const { after, filters = {} } = input as SecretListInput;
    if ((after != null && !uuid(after)) || !filters || typeof filters !== 'object') return null;
    if(Object.keys(filters).some(key=>!['integration','name','status'].includes(key)))return null;
    if(filters.integration!==undefined&&filters.integration!==null&&!uuid(filters.integration))return null;
    if (filters.name !== undefined && filters.name !== null && (typeof filters.name !== 'string' || filters.name.length > 120)) return null;
    if (filters.status !== undefined && filters.status !== null && !['active','inactive'].includes(filters.status)) return null;
    const query=viewQuery('integrations','secrets_overview','id,name,status,updated_at,integration_id,integration_name');
    if(after)where(query,'id',after,'gt');
    // Name is a typed search; Integração and Status are chosen options.
    for(const [field,value]of Object.entries(filters)){if(value===undefined)continue;if(field==='name'){if(!value?.trim())return null;searchable(query,value.trim(),['name']);}else where(query,field==='integration'?'integration_id':field,value);}
    return query;
  }
  if (!value || typeof value !== 'object') return null;
  const input = value as Record<string, unknown>;
  if(action==='createBatch') {
    if(typeof input.name!=='string'||!input.name.trim()||input.name.trim().length>120||!Array.isArray(input.secrets)||input.secrets.length<1||input.secrets.length>MAX_SECRET_BATCH)return null;
    const secrets:{name:string;value:string}[]=[];
    for(const item of input.secrets) {
      if(!item||typeof item!=='object'||typeof item.name!=='string'||!item.name.trim()||item.name.trim().length>120||typeof item.value!=='string'||!item.value||item.value.length>65536)return null;
      secrets.push({name:item.name.trim(),value:item.value});
    }
    if(new Set(secrets.map(item=>item.name)).size!==secrets.length)return null;
    return {rpc:'create_secret_batch',args:{p_name:input.name.trim(),p_secrets:secrets}};
  }
  if (action === 'options') {
    if (!['integration','name','status'].includes(String(input.field)) || (input.search !== undefined && (typeof input.search !== 'string' || input.search.length > 120)) || (input.offset !== undefined && (!Number.isSafeInteger(input.offset) || Number(input.offset)<0 || Number(input.offset)>2147483627))) return null;
    const query=optionsQuery('integrations','secret_filter_options',Number(input.offset??0));where(query,'field',input.field as string);return searchable(query,String(input.search??''));
  }
  if (action !== 'create' && !uuid(input.id)) return null;
  if (action === 'remove') return { rpc: 'delete_secret', args: { p_id: input.id } };
  if (action === 'setStatus') return input.status === 'active' || input.status === 'inactive' ? { rpc: 'set_secret_status', args: { p_id: input.id, p_status: input.status } } : null;
  if (typeof input.name !== 'string' || !input.name.trim() || input.name.trim().length > 120) return null;
  if ((action === 'create' || input.value !== undefined) && (typeof input.value !== 'string' || input.value.length < 1 || input.value.length > 65536)) return null;
  return action === 'create'
    ? { rpc: 'create_secret', args: { p_name: input.name.trim(), p_value: input.value } }
    : { rpc: 'update_secret', args: { p_id: input.id, p_name: input.name.trim(), p_value: input.value ?? null } };
}
export function integrationPage(action: 'list' | 'options', data: unknown, input?: unknown): SecretPage | FilterOptionsPage | null {
  const limit=action==='list'?TABLE_BATCH_SIZE:FILTER_BATCH_SIZE;
  if (!Array.isArray(data) || data.length>limit) return null;
  if (action==='list') {
    const rows=data.map(secretSummary);
    if (!rows.every((row): row is SecretSummary => row!==null) || !rows.every(row=>uuid(row.id))) return null;
    return {rows,nextCursor:rows.length===limit?rows.at(-1)!.id:null};
  }
  const options: FilterOption[]=[];
  for (const item of data) {
    if (!item || typeof item.value!=='string' || typeof item.label!=='string') return null;
    options.push({value:item.value,label:item.label});
  }
  const offset=(input as FilterOptionsInput).offset ?? 0;
  return {options,nextOffset:options.length===limit?offset+limit:null};
}

export function secretBatchSummary(value:unknown):SecretBatchSummary|null {
  if(!value||typeof value!=='object')return null;
  const data=value as Record<string,unknown>;
  if(!uuid(data.id)||typeof data.name!=='string'||!data.name||data.name.length>120||!Array.isArray(data.secrets)||data.secrets.length<1||data.secrets.length>MAX_SECRET_BATCH)return null;
  const secrets=data.secrets.map(secretSummary);
  if(!secrets.every((item):item is SecretSummary=>!!item&&uuid(item.id)&&item.integration?.id===data.id&&item.integration?.name===data.name)||new Set(secrets.map(item=>item.id)).size!==secrets.length)return null;
  return {id:data.id,name:data.name,secrets};
}
