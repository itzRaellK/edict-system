import {viewQuery,where} from './view-query.js';

/** Context of a person (schema context): movements, demands and folder documents, newest first. */
export const TIMELINE_LIMIT=200;
export type TimelineKind='interaction'|'demand'|'document';
export interface TimelineDemand {id:string;matter_type:string}
export interface TimelineEvent {
 id:string;event:TimelineKind;occurred_at:string;title:string;body:string|null;pending:string|null;author:string|null;
 /** Demands the event belongs to; empty = general to the person. */
 demands:TimelineDemand[];
 details:{unit?:string;area?:string;case?:{protocol_number:string|null;lawsuit_number:string|null;phase:string|null;step:string|null}|null;
  category?:string|null;kind?:string|null;points?:string[]|null;uncertainties?:string[]|null;reading?:string};
}
export type ContextFailure='denied'|'validation'|'unavailable'|'failed';
export type ContextResult<T>={ok:true;data:T}|{ok:false;code:ContextFailure};
export interface ContextBridge {timeline(input:{document:string}):Promise<ContextResult<TimelineEvent[]>>}

const object=(value:unknown):value is Record<string,unknown>=>!!value&&typeof value==='object'&&!Array.isArray(value);
const text=(value:unknown,max?:number):value is string=>typeof value==='string'&&(max===undefined||value.length<=max);
const uuid=(value:unknown):value is string=>typeof value==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
const strings=(value:unknown)=>value===null||value===undefined?null:Array.isArray(value)&&value.every(item=>text(item))?value as string[]:undefined;

/** The person is identified by the CPF (11 digits) or CNPJ (14 digits). */
export function timelineRequest(input:unknown){
 if(!object(input)||Object.keys(input).some(key=>key!=='document')||!text(input.document,14)||!/^(\d{11}|\d{14})$/.test(input.document))return null;
 const query=viewQuery('context','timeline','id,event,occurred_at,title,body,pending,author,demands,details',TIMELINE_LIMIT);
 where(query,'person_document',input.document);where(query,'status','active');
 query.order=['-occurred_at','id'];
 return query;
}

export function timelineEvent(value:unknown):TimelineEvent|null {
 if(!object(value)||!text(value.id,200)||!['interaction','demand','document'].includes(value.event as string)||!text(value.occurred_at,64)||Number.isNaN(Date.parse(value.occurred_at))
  ||!text(value.title,1000)||value.body!==null&&!text(value.body)||value.pending!==null&&!text(value.pending,10000)||value.author!==null&&!text(value.author,300)
  ||!Array.isArray(value.demands)||!object(value.details))return null;
 const demands=value.demands.filter((item):item is TimelineDemand=>object(item)&&uuid(item.id)&&text(item.matter_type,300));
 if(demands.length!==value.demands.length)return null;
 const details=value.details,points=strings(details.points),uncertainties=strings(details.uncertainties);
 if(points===undefined||uncertainties===undefined)return null;
 const caseInfo=object(details.case)?{protocol_number:text(details.case.protocol_number,100)?details.case.protocol_number:null,
  lawsuit_number:text(details.case.lawsuit_number,100)?details.case.lawsuit_number:null,phase:text(details.case.phase,200)?details.case.phase:null,step:text(details.case.step,200)?details.case.step:null}:null;
 return {id:value.id,event:value.event as TimelineKind,occurred_at:value.occurred_at,title:value.title,body:value.body as string|null,pending:value.pending as string|null,
  author:value.author as string|null,demands,details:{
   unit:text(details.unit,200)?details.unit:undefined,area:text(details.area,200)?details.area:undefined,case:caseInfo,
   category:text(details.category,100)?details.category:null,kind:text(details.kind)?details.kind:null,points,uncertainties,
   reading:text(details.reading,40)?details.reading:undefined}};
}
export function timelinePage(value:unknown):TimelineEvent[]|null {
 if(!Array.isArray(value)||value.length>TIMELINE_LIMIT)return null;
 const events=value.map(timelineEvent);
 return events.every((item):item is TimelineEvent=>!!item)?events:null;
}
