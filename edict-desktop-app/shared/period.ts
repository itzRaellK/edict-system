import {where,type ViewQuery} from './view-query.js';

/** Month and year of the filters, in Brasília time (UTC-3, no daylight saving since 2019). */
export const monthNames=['Janeiro','Fevereiro','Março','Abril','Maio','Junho','Julho','Agosto','Setembro','Outubro','Novembro','Dezembro'];
/** First year with records in the Edict. */
export const FIRST_YEAR=2026;
export interface Period {period:'month'|'year';year:number;month:number}
/** Start (inclusive) and end (exclusive) sent with the filters of a list; absent, the list has every month. */
export interface PeriodFilter {from?:string;to?:string}

export function currentPeriod(now=new Date()):Pick<Period,'year'|'month'>{
 const local=new Date(now.getTime()-3*3600000);
 return {year:local.getUTCFullYear(),month:local.getUTCMonth()+1};
}
export function periodRange(filters:Period):{from:string;to:string}{
 const iso=(year:number,month:number)=>`${year}-${String(month).padStart(2,'0')}-01T00:00:00-03:00`;
 if(filters.period==='year')return {from:iso(filters.year,1),to:iso(filters.year+1,1)};
 const next=filters.month===12?{year:filters.year+1,month:1}:{year:filters.year,month:filters.month+1};
 return {from:iso(filters.year,filters.month),to:iso(next.year,next.month)};
}
export const isInstant=(value:unknown):value is string=>typeof value==='string'&&value.length<=40&&!Number.isNaN(Date.parse(value));
export const inPeriod=(instant:string,{from,to}:PeriodFilter)=>(!from||Date.parse(instant)>=Date.parse(from))&&(!to||Date.parse(instant)<Date.parse(to));
export const isPeriodKey=(key:string):key is 'from'|'to'=>key==='from'||key==='to';
/** Adds one end of the period to the query; false when the value is not a date. */
export function wherePeriod(query:ViewQuery,column:string,key:'from'|'to',value:unknown){
 if(!isInstant(value))return false;
 where(query,column,value,key==='from'?'gte':'lt');return true;
}
