import {useCallback,useState} from 'react';
import {actionLabels,displayAuditAction,sourceLabel,type AuditEvent} from '../../../shared/audit';
import {Button} from '../../design-system/primitives';
import {useExperience} from '../../feedback/ExperienceProvider';
import {DataTable,TableRowActions,type TableColumn} from '../data/DataTable';
import {TableFilters,type FilterValues} from '../data/TableFilters';
import {formatUpdatedAt} from '../data/TableStructure';
import {useInfiniteData} from '../data/useInfiniteData';
import {useViewState} from '../data/session-cache';
import {auditFilterDefinitions,auditMessages,periodTitle,readFilters} from './audit-filters';
import {auditTableColumns} from './table-layouts';
import {AuditEventModal} from './AuditEventModal';

/** What the event is about: the name of the client, lead or person when known, otherwise its id. */
const recordLabel=(row:AuditEvent)=>row.record_label??row.record_id;
/** Events without a person (automatic tasks, the API itself) are the Edict's own. */
const who=(row:AuditEvent)=>row.actor?.name??'Edict';

/** Every event of the period (month or year), newest first, 100 at a time; its filters do not touch the chart. */
export default function AuditList(){
 const [values,setValues]=useViewState<FilterValues>('audit:filters',{});
 const [open,setOpen]=useState<AuditEvent|null>(null);
 const {play}=useExperience();
 const filters=readFilters(values);
 const loader=useCallback(async(after:string|null)=>{
  const result=await window.edict?.audit.list({after,filters:readFilters(values)});
  if(!result?.ok)throw new Error(auditMessages[result?.code??'unavailable']);
  return result.data;
 },[values]);
 const data=useInfiniteData(loader,{key:['audit',filters]});
 const renderers:Record<typeof auditTableColumns[number]['key'],TableColumn<AuditEvent>['render']>={
  occurred_at:row=>formatUpdatedAt(row.occurred_at),
  action:row=>{
   const action=displayAuditAction(row);
   return <span className={`audit-action audit-action-${action}`}>{actionLabels[action]}</span>;
  },
  source:row=>sourceLabel(row.source),
  record:row=>recordLabel(row),
  actor:row=>who(row),
  actions:row=><TableRowActions><Button iconOnly size="sm" label={`Ver evento de ${formatUpdatedAt(row.occurred_at)}`} icon="eye" variant="blue-hover" onClick={()=>{setOpen(row);play('tap');}}/></TableRowActions>,
 };
 const columns=auditTableColumns.map(column=>({...column,render:renderers[column.key]}));
 const filtered=Object.keys(values).some(key=>values[key]!==undefined);
 return <>
  <DataTable cacheKey={data.cacheKey} label={`Eventos de ${periodTitle(filters)}`} columns={columns} rows={data.rows} rowKey={row=>row.id} loading={data.loading} hasMore={data.hasMore} error={data.error} onLoadMore={()=>void data.loadMore()}
   emptyMessage={filtered?'Nenhum evento encontrado para estes filtros.':`Nenhum evento em ${periodTitle(filters)}.`}
   actions={<TableFilters filters={auditFilterDefinitions(values)} onApply={setValues} onClear={()=>setValues({})}/>}/>
  <AuditEventModal event={open} onClose={()=>setOpen(null)}/>
 </>;
}
