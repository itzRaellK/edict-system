import {currentPeriod,FIRST_YEAR,monthNames,periodRange,type PeriodFilter} from '../../../shared/period';
import type {SelectedOption} from './SearchableSelect';
import {includesText,type FilterDefinition,type FilterValues} from './TableFilters';

const fixed=(options:()=>{value:string;label:string}[])=>async(search:string)=>({options:options().filter(option=>includesText(option.label,search)),nextOffset:null});
export const loadMonths=fixed(()=>[{value:'0',label:'Todos os meses'},...monthNames.map((label,index)=>({value:String(index+1),label}))]);
export const loadYears=fixed(()=>{const last=currentPeriod().year;return Array.from({length:last-FIRST_YEAR+1},(_,index)=>String(last-index)).map(year=>({value:year,label:year}));});
export const currentMonthOption=():SelectedOption=>{const {month}=currentPeriod();return {value:String(month),label:monthNames[month-1]!};};
export const currentYearOption=():SelectedOption=>{const year=String(currentPeriod().year);return {value:year,label:year};};

/** A typed search, or a list already narrowed to one record (`open`), looks at every month until a period is chosen. */
const everyMonth=(values:FilterValues,open:boolean)=>open||!!values.search?.value;
/**
 * Mês and Ano, always the last two filters of the work pages, by the date each list registers its rows. Untouched, they
 * are the current month and year.
 */
export function periodDefinitions(values:FilterValues,open=false):FilterDefinition[]{
 return [
  {key:'month',label:'Mês',selected:values.month,loadOptions:loadMonths,emptyOption:false,
   fallback:draft=>everyMonth(draft,open)?{value:null,label:'Todos os meses'}:currentMonthOption()},
  {key:'year',label:'Ano',selected:values.year,loadOptions:loadYears,emptyOption:false,
   fallback:draft=>everyMonth(draft,open)&&!draft.month?{value:null,label:'Todos os anos'}:currentYearOption()},
 ];
}
export function readPeriod(values:FilterValues,open=false,now=new Date()):PeriodFilter{
 const every=everyMonth(values,open);
 if(every&&!values.month&&!values.year)return {};
 const current=currentPeriod(now),month=values.month?Number(values.month.value):every?0:current.month;
 return periodRange({period:month===0?'year':'month',year:values.year?Number(values.year.value):current.year,month:month||1});
}
/** The filters other than Mês and Ano, which travel as a period. */
export const withoutPeriod=({month:_month,year:_year,...values}:FilterValues):FilterValues=>values;
