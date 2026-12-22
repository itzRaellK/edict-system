import {useCallback} from 'react';
import {aiMessages,type AiUsage} from '../../../../shared/ai';
import {DataTable,type TableColumn} from '../../data/DataTable';
import {TableFilters,type FilterValues} from '../../data/TableFilters';
import {formatUpdatedAt} from '../../data/TableStructure';
import {useInfiniteData} from '../../data/useInfiniteData';
import {useViewState} from '../../data/session-cache';
import {aiFilterDefinitions,aiPeriodTitle,readAiFilters} from './ai-filters';
import {aiUsageColumns} from './table-layouts';

const numbers=new Intl.NumberFormat('pt-BR');
/** A single call costs fractions of a cent: four decimals. */
const callCost=(row:AiUsage)=>row.cost===null?'Sem preço':new Intl.NumberFormat('pt-BR',{style:'currency',currency:row.currency??'USD',minimumFractionDigits:4,maximumFractionDigits:4}).format(row.cost);
const tokens=(row:AiUsage)=>row.kind==='embedding'?`${numbers.format(row.input_tokens)} (embeddings)`:`${numbers.format(row.input_tokens)} / ${numbers.format(row.output_tokens)}`;

/** Every model call of the period, newest first, 100 at a time. */
export default function AiUsageList(){
 const [values,setValues]=useViewState<FilterValues>('ai:usage:filters',{});
 const filters=readAiFilters(values);
 const loader=useCallback(async(after:string|null)=>{
  const result=await window.edict?.ai.list({after,filters:readAiFilters(values)});
  if(!result?.ok)throw new Error(aiMessages[result?.code??'unavailable']);
  return result.data;
 },[values]);
 const data=useInfiniteData(loader,{key:['ai:usage',filters]});
 const renderers:Record<typeof aiUsageColumns[number]['key'],TableColumn<AiUsage>['render']>={
  occurred_at:row=>formatUpdatedAt(row.occurred_at),
  feature:row=>row.feature_name,
  agent:row=>row.agent_name??'—',
  model:row=>row.model,
  actor:row=>row.actor_name??'Edict',
  tokens,
  cost:callCost,
 };
 const columns=aiUsageColumns.map(column=>({...column,render:renderers[column.key]}));
 const filtered=['provider','model','feature','agent','actor'].some(key=>values[key]?.value);
 return <DataTable cacheKey={data.cacheKey} label={`Chamadas de ${aiPeriodTitle(filters)}`} columns={columns} rows={data.rows} rowKey={row=>row.id}
  loading={data.loading} hasMore={data.hasMore} error={data.error} onLoadMore={()=>void data.loadMore()}
  emptyMessage={filtered?'Nenhuma chamada encontrada para estes filtros.':`Nenhuma chamada de IA em ${aiPeriodTitle(filters)}.`}
  actions={<TableFilters filters={aiFilterDefinitions(values)} onApply={setValues} onClear={()=>setValues({})}/>}/>;
}
