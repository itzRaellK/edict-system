import {useCallback,useEffect,useState} from 'react';
import {failureMessages,originLabels,stateLabels,type FailureIssue,type FailureSummary,type IssueFilters,type IssueOrigin,type IssueState} from '../../../shared/failure-issues';
import {currentPeriod,inPeriod,periodRange} from '../../../shared/period';
import {periodDefinitions,readPeriod} from '../data/period-filter';
import {Button} from '../../design-system/primitives';
import {DataTable,TableRowActions,type TableColumn} from '../data/DataTable';
import {SummaryCards} from '../data/SummaryCards';
import {TableFilters,type FilterValues} from '../data/TableFilters';
import {formatUpdatedAt} from '../data/TableStructure';
import {useInfiniteData} from '../data/useInfiniteData';
import {useSessionCache,useViewState} from '../data/session-cache';
import {StatusChip} from '../StatusChip';
import {toast} from '../toast';
import {FailureIssueModal} from './FailureIssueModal';
import {failureTableColumns} from './table-layouts';

const numbers=new Intl.NumberFormat('pt-BR');
const fixed=(options:{value:string;label:string}[])=>async()=>({options,nextOffset:null});
const loadStates=fixed((Object.keys(stateLabels) as IssueState[]).map(value=>({value,label:stateLabels[value]})));
const loadOrigins=fixed((Object.keys(originLabels) as IssueOrigin[]).map(value=>({value,label:originLabels[value]})));
const readFilters=(values:FilterValues):IssueFilters=>({...readPeriod(values),...(values.state?.value?{state:values.state.value as IssueState}:{}),
 ...(values.origin?.value?{origin:values.origin.value as IssueOrigin}:{}),...(values.search?.value?{search:values.search.value}:{})});

/**
 * Auditoria → Falhas: what broke in any part of the Edict, the same failure grouped with how many times and since when,
 * newest first, 100 at a time; open by default. Skill docs/skills/edict-observability.
 */
export default function FailuresList(){
 const cache=useSessionCache();
 const [values,setValues]=useViewState<FilterValues>('failures:filters',{state:{value:'open',label:stateLabels.open}});
 const [open,setOpen]=useState<FailureIssue|null>(null),[busy,setBusy]=useState(false);
 const {from,to}=periodRange({period:'month',...currentPeriod()});
 const summaryKey=JSON.stringify(['failures:summary',from,to]);
 const revision=cache?.revision;
 const [summaryResult,setSummaryResult]=useState<{key:string;value:FailureSummary|null|undefined}>(()=>({
  key:summaryKey,value:cache?.readQuery<FailureSummary>(summaryKey),
 }));
 const summary=summaryResult.key===summaryKey?summaryResult.value:undefined;
 useEffect(()=>{
  const saved=cache?.readQuery<FailureSummary>(summaryKey);
  if(saved){setSummaryResult({key:summaryKey,value:saved});return;}
  let active=true;
  const finish=(value:FailureSummary|null)=>{
   if(!active)return;
   if(value&&cache?.revision===revision)cache?.writeQuery(summaryKey,value);
   setSummaryResult({key:summaryKey,value});
  };
  void window.edict?.failureIssues.summary({from,to}).then(result=>finish(result.ok?result.data:null),()=>finish(null));
  return()=>{active=false;};
 },[cache,from,to,summaryKey,revision]);
 useEffect(()=>{if(summary===null)toast.error('Não consegui carregar o resumo das falhas.');},[summary]);
 const filters=readFilters(values),filterKey=JSON.stringify(filters);
 const loader=useCallback(async(after:string|null)=>{
  const result=await window.edict?.failureIssues.list({after,filters:JSON.parse(filterKey) as IssueFilters});
  if(!result?.ok)throw new Error(failureMessages[result?.code??'unavailable']);
  return result.data;
 },[filterKey]);
 const data=useInfiniteData(loader,{key:['failures',filters],matches:row=>inPeriod(row.last_seen_at,filters)&&(!filters.state||row.state===filters.state)&&(!filters.origin||row.origin===filters.origin)});
 const setState=async(issue:FailureIssue,state:IssueState)=>{
  const finishUpdate=data.beginRowUpdate(issue.id);
  setBusy(true);
  try{
   const result=await window.edict?.failureIssues.setState({id:issue.id,state});
   if(!result?.ok){toast.error(failureMessages[result?.code??'unavailable']);return;}
   data.upsert([result.data]);setOpen(current=>current?.id===issue.id?result.data:current);
   toast.success(state==='resolved'?'Falha marcada como resolvida.':state==='ignored'?'Falha ignorada.':'Falha reaberta.');
  }catch{toast.error(failureMessages.unavailable);}
  finally{finishUpdate();setBusy(false);}
 };
 const renderers:Record<typeof failureTableColumns[number]['key'],TableColumn<FailureIssue>['render']>={
  place:row=>row.place,
  code:row=><span className="audit-action-failed">{row.code}</span>,
  origin:row=>originLabels[row.origin]+(row.client?` · ${row.client}`:''),
  occurrences:row=>numbers.format(row.occurrences),
  last_seen_at:row=>formatUpdatedAt(row.last_seen_at),
  state:row=><StatusChip status={row.state==='open'?'active':'inactive'} activeLabel={stateLabels.open} inactiveLabel={stateLabels[row.state]}/>,
  actions:row=><TableRowActions>
   <Button iconOnly size="sm" label={`Ver falha ${row.code} em ${row.place}`} icon="eye" variant="blue-hover" onClick={()=>setOpen(row)}/>
   {row.state==='open'
    ?<Button iconOnly size="sm" label="Marcar como resolvida" icon="check" variant="blue-hover" disabled={busy} onClick={()=>void setState(row,'resolved')}/>
    :<Button iconOnly size="sm" label="Reabrir" icon="refresh" variant="blue-hover" disabled={busy} onClick={()=>void setState(row,'open')}/>}
  </TableRowActions>,
 };
 const columns=failureTableColumns.map(column=>({...column,render:renderers[column.key]}));
 return <>
  <SummaryCards label="Resumo das falhas" loading={summary===undefined} items={[
   {label:'Falhas abertas',lead:true,value:summary?numbers.format(summary.open_issues):'—',tone:summary?.open_issues?'danger':'default'},
   {label:'Ocorrências no mês',value:summary?numbers.format(summary.occurrences):'—'},
   {label:'Falhas diferentes no mês',value:summary?numbers.format(summary.issues_in_period):'—'},
   {label:'Pessoas afetadas no mês',value:summary?numbers.format(summary.people):'—'},
  ]}/>
  <DataTable updatingRows={data.updatingRows} cacheKey={data.cacheKey} label="Falhas" columns={columns} rows={data.rows} rowKey={row=>row.id} loading={data.loading} hasMore={data.hasMore} error={data.error} onLoadMore={()=>void data.loadMore()}
   emptyMessage={filters.state==='open'&&!filters.origin&&!filters.search?'Nenhuma falha aberta no período.':'Nenhuma falha encontrada para estes filtros.'}
   actions={<TableFilters filters={[
    {key:'search',kind:'text',label:'Onde ou código',selected:values.search},
    {key:'state',label:'Estado',selected:values.state,loadOptions:loadStates,emptyOption:false},
    {key:'origin',label:'Origem',selected:values.origin,loadOptions:loadOrigins,emptyOption:false},
    ...periodDefinitions(values),
   ]} onApply={setValues} onClear={()=>setValues({})}/>}/>
  <FailureIssueModal issue={open} busy={busy} onClose={()=>setOpen(null)} onState={(issue,state)=>void setState(issue,state)}/>
 </>;
}
