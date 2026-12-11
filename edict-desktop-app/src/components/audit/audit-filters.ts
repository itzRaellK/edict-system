import {actionLabels,currentPeriod,FIRST_AUDIT_YEAR,monthNames,sourceLabel,type AuditFilters,type AuditOptionField} from '../../../shared/audit';
import type {FilterDefinition,FilterValues} from '../data/TableFilters';

export const auditMessages={denied:'Sua sessão não permite ver a auditoria.',validation:'Confira os filtros da auditoria.',unavailable:'Não consegui carregar a auditoria agora.',failed:'Não consegui ler a auditoria.'} as const;

/** The filters applied, over the defaults: current month and year, every movement. "Todos os meses" is the year. */
export function readFilters(values:FilterValues,now=new Date()):AuditFilters {
 const current=currentPeriod(now);
 const month=values.month?Number(values.month.value):current.month;
 return {
  period:month===0?'year':'month',
  year:values.year?Number(values.year.value):current.year,
  month:month||1,
  ...(values.action?.value?{action:values.action.value as AuditFilters['action']}:{}),
  ...(values.source?.value?{source:values.source.value}:{}),
  ...(values.search?.value?{search:values.search.value}:{}),
 };
}

const fixed=(options:{value:string;label:string}[])=>async()=>({options,nextOffset:null});
const loadMonth=fixed([{value:'0',label:'Todos os meses'},...monthNames.map((label,index)=>({value:String(index+1),label}))]);
function loadYear(){
 const last=currentPeriod().year;
 return fixed(Array.from({length:last-FIRST_AUDIT_YEAR+1},(_,index)=>String(last-index)).map(year=>({value:year,label:year})))();
}
async function loadOptions(field:AuditOptionField,search:string,offset:number){
 const result=await window.edict?.audit.options({field,search,offset});
 if(!result?.ok)throw new Error(auditMessages[result?.code??'unavailable']);
 const label=field==='action'?(value:string,fallback:string)=>actionLabels[value as keyof typeof actionLabels]??fallback:field==='source'?sourceLabel:(_:string,fallback:string)=>fallback;
 return {...result.data,options:result.data.options.map(option=>({value:option.value,label:label(option.value,option.label)}))};
}
const loadActions=async(search:string,offset:number)=>{const page=await loadOptions('action',search,offset);return {...page,options:page.options.filter(option=>option.value!=='failed')};};
const loadSources=(search:string,offset:number)=>loadOptions('source',search,offset);

/** Same filters for the chart and for the table; each keeps its own values. Month and year show the current ones. */
export function auditFilterDefinitions(values:FilterValues):FilterDefinition[] {
 const current=currentPeriod();
 return [
  {key:'search',kind:'text',label:'Pessoas, tipos, notas',selected:values.search},
  {key:'action',label:'Movimentação',selected:values.action,loadOptions:loadActions,emptyOption:false},
  {key:'source',label:'Origem',selected:values.source,loadOptions:loadSources,emptyOption:false},
  {key:'month',label:'Mês',selected:values.month,loadOptions:loadMonth,emptyOption:false,fallback:{value:String(current.month),label:monthNames[current.month-1]!}},
  {key:'year',label:'Ano',selected:values.year,loadOptions:loadYear,emptyOption:false,fallback:{value:String(current.year),label:String(current.year)}},
 ];
}

/** "Dezembro de 2026" or "2026". */
export function periodTitle(filters:AuditFilters){return filters.period==='year'?String(filters.year):`${monthNames[filters.month-1]} de ${filters.year}`;}
