import {viewQuery,where,searchable,type ViewQuery} from './view-query.js';
import {TABLE_BATCH_SIZE} from './pagination.js';
import {rowQuery,type TableWrite} from './table-write.js';

/**
 * Configurações → Tipos de documento (etapa 6 do pipeline documental): the office's document type catalog. Reads use the views
 * (documents.document_types_overview, documents.document_type_history); writes go straight to the tables (saving a type with its
 * settings is the one function, documents.save_document_type, so both are one transaction), checked by the database
 * (one name per active type, one marker per active type, the file name pattern) and audited by its trigger, with permanent history.
 */
export type DocumentFolder='personal'|'office'|'process'|'financial';
export type MarkerPlace='title'|'anywhere';
export type RecordStatus='active'|'inactive';
export interface DocumentTypeAlias {id:string;alias:string}
export interface DocumentTypeMarker {id:string;phrase:string;place:MarkerPlace}
export interface DocumentType {
  id:string;name:string;description:string|null;status:RecordStatus;updated_at:string;aliases:DocumentTypeAlias[];markers:DocumentTypeMarker[];
  settings_id:string|null;category:DocumentFolder|null;title_pattern:string|null;review_back_side:boolean|null;review_valid_days:number|null;
}
export interface DocumentTypeFields {name:string;description:string|null;category:DocumentFolder|null;title_pattern:string|null;review_back_side:boolean;review_valid_days:number|null}
export interface DocumentTypeHistoryItem {id:string;occurred_at:string;event_type:string;source_table:string;actor:string;content:string}
export interface DocumentTypePage {rows:DocumentType[];nextCursor:string|null}
export type DocumentTypeFailure='validation'|'name_conflict'|'marker_conflict'|'pattern_invalid'|'marker_short'|'denied'|'not_found'|'in_use'|'unavailable'|'failed';
export type DocumentTypeResult<T>={ok:true;data:T}|{ok:false;code:DocumentTypeFailure};
export type DocumentTypeOperation='list'|'save'|'setStatus'|'remove'|'addAlias'|'removeAlias'|'addMarker'|'removeMarker'|'history';
export interface DocumentTypesBridge {
  list(input:{after?:string|null;filters?:{search?:string;status?:RecordStatus}}):Promise<DocumentTypeResult<DocumentTypePage>>;
  save(input:{id:string|null;settingsId:string|null;fields:DocumentTypeFields}):Promise<DocumentTypeResult<DocumentType>>;
  setStatus(input:{id:string;status:RecordStatus}):Promise<DocumentTypeResult<DocumentType>>;
  remove(input:{id:string}):Promise<DocumentTypeResult<null>>;
  addAlias(input:{typeId:string;alias:string}):Promise<DocumentTypeResult<DocumentType>>;
  removeAlias(input:{typeId:string;id:string}):Promise<DocumentTypeResult<DocumentType>>;
  addMarker(input:{typeId:string;phrase:string;place:MarkerPlace}):Promise<DocumentTypeResult<DocumentType>>;
  removeMarker(input:{typeId:string;id:string}):Promise<DocumentTypeResult<DocumentType>>;
  history(input:{typeId:string}):Promise<DocumentTypeResult<DocumentTypeHistoryItem[]>>;
}

export const folderLabels:Record<DocumentFolder,string>={personal:'Pessoais',office:'Escritório',process:'Processo',financial:'Financeiro'};
export const placeLabels:Record<MarkerPlace,string>={title:'No título',anywhere:'Em qualquer linha'};
const select='id,name,description,status,updated_at,aliases,markers,settings_id,category,title_pattern,review_back_side,review_valid_days';
const statuses=['active','inactive'];
const object=(value:unknown):value is Record<string,unknown>=>!!value&&typeof value==='object'&&!Array.isArray(value);
const uuid=(value:unknown):value is string=>typeof value==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
const text=(value:unknown,max:number):value is string=>typeof value==='string'&&value.length<=max;
const filled=(value:unknown,max:number):value is string=>text(value,max)&&value.trim().length>0;

/** Same rule as documents.valid_title_pattern: {tipo} required; only {tipo}, {titular} and {data}; nothing a file name forbids. */
export function validTitlePattern(value:string){
  return value.trim()!==''&&value.includes('{tipo}')&&value.length<=200&&!/[{}<>:"/\\|?*\u0001-\u001f]/.test(value.replace(/\{(tipo|titular|data)\}/g,''));
}
export const MARKER_MIN_LENGTH=6;

export type DocumentTypeRequest=
  |{read:ViewQuery}
  |{save:{p_id:string|null;p_settings_id:string|null;p_type:Record<string,unknown>;p_settings:Record<string,unknown>|null}}
  |{write:TableWrite;typeId:string|null};

const row=()=>rowQuery('documents','document_types_overview',select);
export function documentTypeRequest(operation:DocumentTypeOperation,input:unknown={}):DocumentTypeRequest|null{
  if(!object(input))return null;
  if(operation==='list'){
    if(input.after!==undefined&&input.after!==null&&!uuid(input.after))return null;
    const filters=input.filters??{};if(!object(filters))return null;
    const query=viewQuery('documents','document_types_overview',select);
    if(input.after)where(query,'id',input.after as string,'gt');
    for(const [key,value] of Object.entries(filters)){
      if(key==='search'&&text(value,120)){if(value.trim())searchable(query,value.trim(),['name']);}
      else if(key==='status'&&statuses.includes(value as string))where(query,'status',value as string);
      else return null;
    }
    return {read:query};
  }
  if(operation==='history'){
    if(!uuid(input.typeId))return null;
    const query=viewQuery('documents','document_type_history','id,occurred_at,event_type,source_table,actor,content',TABLE_BATCH_SIZE);
    query.order=['-occurred_at','id'];
    return {read:where(query,'type_id',input.typeId)};
  }
  if(operation==='save'){
    if(input.id!==null&&!uuid(input.id)||input.settingsId!==null&&!uuid(input.settingsId)||!object(input.fields))return null;
    const fields=input.fields;
    if(Object.keys(fields).some(key=>!['name','description','category','title_pattern','review_back_side','review_valid_days'].includes(key)))return null;
    if(!filled(fields.name,120)||fields.description!==null&&!text(fields.description,3000)
      ||fields.category!==null&&!['personal','office','process','financial'].includes(fields.category as string)
      ||fields.title_pattern!==null&&!(text(fields.title_pattern,200)&&(!fields.title_pattern.trim()||validTitlePattern(fields.title_pattern)))
      ||typeof fields.review_back_side!=='boolean'
      ||fields.review_valid_days!==null&&!(Number.isInteger(fields.review_valid_days)&&(fields.review_valid_days as number)>=1&&(fields.review_valid_days as number)<=3650))return null;
    const type={name:fields.name.trim(),description:typeof fields.description==='string'&&fields.description.trim()||null};
    const values={category:fields.category,title_pattern:typeof fields.title_pattern==='string'&&fields.title_pattern.trim()||null,
      review_back_side:fields.review_back_side,review_valid_days:fields.review_valid_days};
    // No settings row while everything is the code's default: the catalog stays small and the default stays the code's.
    const empty=values.category===null&&values.title_pattern===null&&!values.review_back_side&&values.review_valid_days===null;
    return {save:{p_id:input.id as string|null,p_settings_id:input.settingsId as string|null,p_type:type,p_settings:empty&&!input.settingsId?null:values}};
  }
  if(operation==='addAlias'){
    if(!uuid(input.typeId)||!filled(input.alias,120))return null;
    return {write:{write:'insert',schema:'documents',table:'document_type_aliases',values:{type_id:input.typeId,alias:input.alias.trim()}},typeId:input.typeId};
  }
  if(operation==='addMarker'){
    if(!uuid(input.typeId)||!text(input.phrase,200)||input.phrase.trim().length<MARKER_MIN_LENGTH||!['title','anywhere'].includes(input.place as string))return null;
    return {write:{write:'insert',schema:'documents',table:'document_type_markers',values:{type_id:input.typeId,phrase:input.phrase.trim(),place:input.place}},typeId:input.typeId};
  }
  if(operation==='removeAlias'||operation==='removeMarker'){
    if(!uuid(input.typeId)||!uuid(input.id))return null;
    return {write:{write:'delete',schema:'documents',table:operation==='removeAlias'?'document_type_aliases':'document_type_markers',id:input.id},typeId:input.typeId};
  }
  if(!uuid(input.id))return null;
  if(operation==='remove')return {write:{write:'delete',schema:'documents',table:'document_types',id:input.id},typeId:null};
  if(operation==='setStatus'&&statuses.includes(input.status as string))
    return {write:{write:'update',schema:'documents',table:'document_types',id:input.id,values:{status:input.status},row:row()},typeId:input.id};
  return null;
}

/** The row of the view, checked: a malformed answer is a failure, never a half-shown type. */
export function documentType(value:unknown):DocumentType|null{
  if(!object(value)||!uuid(value.id)||!filled(value.name,120)||value.description!==null&&!text(value.description,3000)
    ||!statuses.includes(value.status as string)||!text(value.updated_at,64)||!Array.isArray(value.aliases)||!Array.isArray(value.markers))return null;
  const aliases=value.aliases.filter((item):item is DocumentTypeAlias=>object(item)&&uuid(item.id)&&text(item.alias,120));
  const markers=value.markers.filter((item):item is DocumentTypeMarker=>object(item)&&uuid(item.id)&&text(item.phrase,200)&&['title','anywhere'].includes(item.place as string));
  if(aliases.length!==value.aliases.length||markers.length!==value.markers.length)return null;
  return {id:value.id,name:value.name,description:value.description as string|null,status:value.status as RecordStatus,updated_at:value.updated_at,aliases,markers,
    settings_id:uuid(value.settings_id)?value.settings_id:null,category:['personal','office','process','financial'].includes(value.category as string)?value.category as DocumentFolder:null,
    title_pattern:typeof value.title_pattern==='string'?value.title_pattern:null,review_back_side:typeof value.review_back_side==='boolean'?value.review_back_side:null,
    review_valid_days:Number.isInteger(value.review_valid_days)?value.review_valid_days as number:null};
}
export function documentTypePage(value:unknown):DocumentTypePage|null{
  if(!Array.isArray(value)||value.length>TABLE_BATCH_SIZE)return null;
  const rows=value.map(documentType);
  if(!rows.every((item):item is DocumentType=>!!item))return null;
  return {rows,nextCursor:rows.length===TABLE_BATCH_SIZE?rows.at(-1)!.id:null};
}
export function documentTypeHistory(value:unknown):DocumentTypeHistoryItem[]|null{
  if(!Array.isArray(value))return null;
  const items=value.filter((item):item is DocumentTypeHistoryItem=>object(item)&&typeof item.id==='string'&&text(item.occurred_at,64)&&text(item.event_type,60)
    &&text(item.source_table,60)&&text(item.actor,200)&&typeof item.content==='string');
  return items.length===value.length?items:null;
}
/** The database's refusal, by its message: which rule the edit broke. */
export function documentTypeFailure(error:{code?:string;message?:string}):DocumentTypeFailure|null{
  const message=error.message??'';
  if(message.includes('document_type_name_ambiguous')||message.includes('document_types_name_key'))return 'name_conflict';
  if(message.includes('document_type_marker_ambiguous'))return 'marker_conflict';
  if(message.includes('title_pattern_check'))return 'pattern_invalid';
  if(message.includes('phrase_check'))return 'marker_short';
  return null;
}
