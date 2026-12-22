import {aiMessages,type AiFilters,type AiOptionField} from '../../../../shared/ai';
import {currentPeriod,monthNames} from '../../../../shared/period';
import type {FilterDefinition,FilterValues} from '../../data/TableFilters';
import {currentMonthOption,currentYearOption,loadMonths,loadYears} from '../../data/period-filter';

/** The filters applied, over the defaults: current month and year. "Todos os meses" is the year. */
export function readAiFilters(values:FilterValues,now=new Date()):AiFilters {
 const current=currentPeriod(now);
 const month=values.month?Number(values.month.value):current.month;
 return {
  period:month===0?'year':'month',
  year:values.year?Number(values.year.value):current.year,
  month:month||1,
  ...(values.model?.value?{model:values.model.value}:{}),
  ...(values.agent?.value?{agent:values.agent.value}:{}),
  ...(values.feature?.value?{feature:values.feature.value}:{}),
 };
}

const loader=(field:AiOptionField)=>async(search:string,offset:number)=>{
 const result=await window.edict?.ai.options({field,search,offset});
 if(!result?.ok)throw new Error(aiMessages[result?.code??'unavailable']);
 return result.data;
};

/** In the order of the columns, then Mês and Ano (current ones by default). */
export function aiFilterDefinitions(values:FilterValues):FilterDefinition[] {
 return [
  {key:'model',label:'Modelo',selected:values.model,loadOptions:loader('model'),emptyOption:false},
  {key:'agent',label:'Agente',selected:values.agent,loadOptions:loader('agent'),emptyOption:false},
  {key:'feature',label:'Funcionalidade',selected:values.feature,loadOptions:loader('feature'),emptyOption:false},
  {key:'month',label:'Mês',selected:values.month,loadOptions:loadMonths,emptyOption:false,fallback:currentMonthOption()},
  {key:'year',label:'Ano',selected:values.year,loadOptions:loadYears,emptyOption:false,fallback:currentYearOption()},
 ];
}

/** "Dezembro de 2026" or "2026". */
export function aiPeriodTitle(filters:AiFilters){return filters.period==='year'?String(filters.year):`${monthNames[filters.month-1]} de ${filters.year}`;}
