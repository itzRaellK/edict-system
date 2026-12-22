import {isInstant,type PeriodFilter} from './period.js';

/** Peças (schema pleadings): the records and the agents live in the backend; the page never sees storage keys. */
export const pleadingSituations=['new','generating','reviewing','failed','concluded'] as const;
export type PleadingSituation=typeof pleadingSituations[number];
export interface Pleading {
  id:string;caseId:string;clientId:string;clientName:string;clientDocument:string;area:string;matterTypeId:string;matterType:string;lawsuitNumber:string|null;protocolNumber:string|null;
  typeId:string;type:string;responsibleId:string|null;responsible:string|null;situation:PleadingSituation;errorCode:string|null;draftId:string|null;draftNumber:number|null;
  pendingCount:number;status:'active'|'inactive';createdAt:string;updatedAt:string;
}
export interface PleadingPending {id:string;origin:'text'|'note'|'unsupported';description:string;resolved:boolean;resolvedBy:string|null}
export interface PleadingDraft {id:string;number:number;origin:'generated'|'edited'|'uploaded';author:string|null;createdAt:string}
export interface PleadingDetail {
  pleading:Pleading&{instructions:string|null;concludedAt:string|null};
  pending:PleadingPending[];knowledge:{title:string;instruction:boolean}[];drafts:PleadingDraft[];
}
export interface PleadingCase {id:string;clientName:string;clientDocument:string;matterType:string;lawsuitNumber:string|null;protocolNumber:string|null}
/** Filters of the list: the search takes the client (name or CPF/CNPJ) or the number of the process. */
export interface PleadingFilters extends PeriodFilter {area?:string;search?:string;matterTypeId?:string;typeId?:string;responsibleId?:string;situation?:PleadingSituation}
export interface PleadingCreate {id:string;caseId:string;typeId:string;responsibleId:string|null;instructions:string|null}
export type PleadingResult<T>={ok:true;data:T}|{ok:false;code:string};
export interface PleadingsBridge {
  list(input:PleadingFilters&{after?:string;caseId?:string}):Promise<PleadingResult<{rows:Pleading[];nextCursor:string|null}>>;
  options(input:{search:string;offset:number}):Promise<PleadingResult<{options:{value:string;label:string}[];nextOffset:number|null}>>;
  cases(input:{search:string;offset:number;area?:string}):Promise<PleadingResult<{options:PleadingCase[];nextOffset:number|null}>>;
  get(input:{id:string}):Promise<PleadingResult<PleadingDetail>>;
  create(input:PleadingCreate):Promise<PleadingResult<PleadingDetail>>;
  /** Puts the pleading a task asks for in the queue; `id` is the task and the answer has the pleading. */
  fromTask(input:{id:string}):Promise<PleadingResult<{id:string}>>;
  generate(input:{id:string}):Promise<PleadingResult<null>>;
  conclude(input:{id:string}):Promise<PleadingResult<null>>;
  remove(input:{id:string}):Promise<PleadingResult<null>>;
  resolve(input:{id:string;resolved:boolean}):Promise<PleadingResult<null>>;
  /** The Word editor: `session` is the one of the presence in the pleading, which says whether this screen edits or only looks. */
  open(input:{id:string;session:string;theme:'dark'|'light'}):Promise<PleadingResult<{key:string;editing:boolean;config:Record<string,unknown>}>>;
  /** Turns what is open in the editor into a draft now, before a download. */
  keep(input:{id:string}):Promise<PleadingResult<null>>;
  /** Native dialogs: the page receives only whether something was saved or sent. */
  save(input:{draftId:string}):Promise<PleadingResult<{done:boolean}>>;
  upload(input:{id:string;after:number}):Promise<PleadingResult<{done:boolean}>>;
}
export const pleadingOperations=['list','options','cases','get','create','fromTask','generate','conclude','remove','resolve','open','keep'] as const;
export type PleadingOperation=typeof pleadingOperations[number];
/** The list and the open pleading are read again while an agent is working. */
export const pleadingRefreshMs=6_000;

export const pleadingUuid=(value:unknown):value is string=>typeof value==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
export function pleadingRequest(operation:PleadingOperation,input:unknown):{path:string;method:'GET'|'POST';body?:string}|null{
  const base='/v1/pleadings';
  if(!input||typeof input!=='object'||Array.isArray(input))return null;
  const value=input as Record<string,unknown>,only=(...keys:string[])=>Object.keys(value).every(key=>keys.includes(key));
  if(operation==='list'){
    const typed=(key:string,limit:number)=>value[key]===undefined||typeof value[key]==='string'&&!!(value[key] as string).trim()&&(value[key] as string).length<=limit;
    if(!only('after','caseId','area','search','from','to','matterTypeId','typeId','responsibleId','situation')||!typed('area',80)||!typed('search',160)||['from','to'].some(key=>value[key]!==undefined&&!isInstant(value[key]))
      ||['matterTypeId','typeId','responsibleId'].some(key=>value[key]!==undefined&&!pleadingUuid(value[key]))||value.situation!==undefined&&!pleadingSituations.includes(value.situation as PleadingSituation)
      ||value.after!==undefined&&!(typeof value.after==='string'&&/^[A-Za-z0-9_-]{1,200}$/.test(value.after))||value.caseId!==undefined&&!pleadingUuid(value.caseId))return null;
    const query=new URLSearchParams(Object.entries(value).filter(([,item])=>item!==undefined) as [string,string][]);
    return {path:base+(query.size?'?'+query:''),method:'GET'};
  }
  if(operation==='cases'||operation==='options'){
    if(!only('search','offset',...(operation==='cases'?['area']:[]))||value.area!==undefined&&(typeof value.area!=='string'||!value.area||value.area.length>80)||typeof value.search!=='string'||value.search.length>120||!Number.isSafeInteger(value.offset)||(value.offset as number)<0)return null;
    return {path:`${base}/${operation}?`+new URLSearchParams({search:value.search,offset:String(value.offset),...(value.area?{area:value.area as string}:{})}),method:'GET'};
  }
  if(!pleadingUuid(value.id))return null;
  if(operation==='create'){
    if(!only('id','caseId','typeId','responsibleId','instructions')||!pleadingUuid(value.caseId)||!pleadingUuid(value.typeId)||value.responsibleId!==null&&!pleadingUuid(value.responsibleId)
      ||value.instructions!==null&&(typeof value.instructions!=='string'||value.instructions.length>4000))return null;
    return {path:base,method:'POST',body:JSON.stringify(value)};
  }
  if(operation==='resolve')return only('id','resolved')&&typeof value.resolved==='boolean'?{path:base+'/pending/'+value.id,method:'POST',body:JSON.stringify({resolved:value.resolved})}:null;
  if(operation==='open')return only('id','session','theme')&&pleadingUuid(value.session)&&(value.theme==='dark'||value.theme==='light')
    ?{path:`${base}/${value.id}/editor`,method:'POST',body:JSON.stringify({session:value.session,theme:value.theme})}:null;
  if(!only('id'))return null;
  if(operation==='keep')return {path:`${base}/${value.id}/editor/save`,method:'POST'};
  if(operation==='fromTask')return {path:`${base}/tasks/${value.id}`,method:'POST'};
  return operation==='get'?{path:`${base}/${value.id}`,method:'GET'}:{path:`${base}/${value.id}/${operation==='remove'?'delete':operation}`,method:'POST'};
}
