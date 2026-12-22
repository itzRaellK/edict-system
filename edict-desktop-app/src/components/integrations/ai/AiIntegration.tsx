import {lazy,Suspense,useEffect,useState} from 'react';
import {aiMessages,type AiTotals} from '../../../../shared/ai';
import {currentPeriod,periodRange} from '../../../../shared/period';
import {PageSkeleton} from '../../data/DataSkeleton';
import {SummaryCards} from '../../data/SummaryCards';
import {toast} from '../../toast';
import {aiPriceColumns,aiUsageColumns} from './table-layouts';

const AiUsageList=lazy(()=>import('./AiUsageList'));
const AiPriceList=lazy(()=>import('./AiPriceList'));
const numbers=new Intl.NumberFormat('pt-BR');
const compact=new Intl.NumberFormat('pt-BR',{notation:'compact',maximumFractionDigits:1});
const money=(totals:AiTotals|null)=>{
 if(!totals)return '—';
 const first=totals.costs[0];
 return new Intl.NumberFormat('pt-BR',{style:'currency',currency:first?.currency??'USD'}).format(first?.cost??0);
};
/** Start of today and of tomorrow, in Brasília time. */
function todayRange(now=new Date()){
 const local=new Date(now.getTime()-3*3600000).toISOString().slice(0,10);
 const from=new Date(`${local}T00:00:00-03:00`);
 return {from:from.toISOString(),to:new Date(from.getTime()+86400000).toISOString()};
}

/**
 * Integrações → IA (schema ai): what the models cost, by month and today, every call with its feature, agent, model and
 * person, and the price list that costs them.
 */
export default function AiIntegration(){
 const [month,setMonth]=useState<AiTotals|null|undefined>(undefined),[today,setToday]=useState<AiTotals|null|undefined>(undefined);
 useEffect(()=>{
  let cancelled=false;
  const read=async(range:{from:string;to:string},set:(value:AiTotals|null)=>void)=>{
   try{
    const result=await window.edict?.ai.totals(range);
    if(cancelled)return;
    set(result?.ok?result.data:null);
    if(!result?.ok)toast.error(aiMessages[result?.code??'unavailable']);
   }catch{if(!cancelled){set(null);toast.error(aiMessages.unavailable);}}
  };
  void read(periodRange({period:'month',...currentPeriod()}),setMonth);
  void read(todayRange(),setToday);
  return()=>{cancelled=true;};
 },[]);
 const monthName=new Intl.DateTimeFormat('pt-BR',{month:'long',timeZone:'America/Sao_Paulo'}).format(new Date());
 const unpriced=month?.unpriced??0;
 return <>
  <SummaryCards label="Resumo do uso de IA" loading={month===undefined||today===undefined} items={[
   {label:'Gasto no mês',lead:true,value:money(month??null),detail:month===null?'Não consegui ler o gasto':unpriced?`${numbers.format(unpriced)} ${unpriced===1?'chamada sem preço':'chamadas sem preço'}`:monthName},
   {label:'Gasto hoje',value:money(today??null),detail:today?`${numbers.format(today.calls)} ${today.calls===1?'chamada':'chamadas'}`:undefined},
   {label:'Chamadas no mês',value:month?numbers.format(month.calls):'—'},
   {label:'Tokens no mês',value:month?compact.format(month.input_tokens+month.output_tokens):'—',detail:month?`entrada ${compact.format(month.input_tokens)} · saída ${compact.format(month.output_tokens)}`:undefined},
  ]}/>
  <Suspense fallback={<PageSkeleton label="Carregando chamadas" columns={aiUsageColumns}/>}><AiUsageList/></Suspense>
  <Suspense fallback={<PageSkeleton label="Carregando preços" columns={aiPriceColumns}/>}><AiPriceList/></Suspense>
 </>;
}
