import {useCallback,useState} from 'react';
import {actionLabels,sourceLabel,type AuditEvent} from '../../../shared/audit';
import {Button,IconButton} from '../../design-system/primitives';
import {useExperience} from '../../feedback/ExperienceProvider';
import {Modal} from '../Modal';
import {DataTable,TableRowActions,type TableColumn} from '../data/DataTable';
import {TableFilters,type FilterValues} from '../data/TableFilters';
import {formatUpdatedAt} from '../data/TableStructure';
import {useInfiniteData} from '../data/useInfiniteData';
import {auditFilterDefinitions,auditMessages,periodTitle,readFilters} from './audit-filters';
import {auditTableColumns} from './table-layouts';

/** What the event is about: the name of the client, lead or person when known, otherwise its id. */
const recordLabel=(row:AuditEvent)=>row.record_label??row.record_id;
const who=(row:AuditEvent)=>row.actor?.name??'Sistema';

/** Every event of the period (month or year), newest first, 100 at a time; its filters do not touch the chart. */
export default function AuditList(){
 const [values,setValues]=useState<FilterValues>({});
 const [open,setOpen]=useState<AuditEvent|null>(null);
 const {play}=useExperience();
 const filters=readFilters(values);
 const loader=useCallback(async(after:string|null)=>{
  const result=await window.edict?.audit.list({after,filters:readFilters(values)});
  if(!result?.ok)throw new Error(auditMessages[result?.code??'unavailable']);
  return result.data;
 },[values]);
 const data=useInfiniteData(loader);
 const renderers:Record<typeof auditTableColumns[number]['key'],TableColumn<AuditEvent>['render']>={
  occurred_at:row=>formatUpdatedAt(row.occurred_at),
  action:row=><span className={`audit-action audit-action-${row.action}`}>{actionLabels[row.action]}</span>,
  source:row=>sourceLabel(row.source),
  record:row=>recordLabel(row),
  actor:row=>who(row),
  actions:row=><TableRowActions><IconButton size="sm" label={`Ver evento de ${formatUpdatedAt(row.occurred_at)}`} icon="eye" variant="blue-hover" onClick={()=>{setOpen(row);play('tap');}}/></TableRowActions>,
 };
 const columns=auditTableColumns.map(column=>({...column,render:renderers[column.key]}));
 const filtered=Object.keys(values).some(key=>values[key]!==undefined);
 return <>
  <DataTable label={`Eventos de ${periodTitle(filters)}`} columns={columns} rows={data.rows} rowKey={row=>row.id} loading={data.loading} hasMore={data.hasMore} error={data.error} onLoadMore={()=>void data.loadMore()}
   emptyMessage={filtered?'Nenhum evento encontrado para estes filtros.':`Nenhum evento em ${periodTitle(filters)}.`}
   actions={<TableFilters filters={auditFilterDefinitions(values)} onApply={setValues} onClear={()=>setValues({})}/>}/>
  <Modal open={!!open} size="form" title="Evento de auditoria" onClose={()=>setOpen(null)} footer={<Button onClick={()=>setOpen(null)}>Fechar</Button>}>
   {open&&<dl className="audit-detail">
    <dt>Data e hora</dt><dd>{formatUpdatedAt(open.occurred_at)}</dd>
    <dt>Movimentação</dt><dd>{actionLabels[open.action]}</dd>
    <dt>Tipo gravado</dt><dd>{open.event_type}</dd>
    <dt>Origem</dt><dd>{sourceLabel(open.source)} <span className="audit-detail-muted">({open.source})</span></dd>
    <dt>Registro</dt><dd>{open.record_label?<>{open.record_label} <span className="audit-detail-muted">({open.record_id})</span></>:open.record_id}</dd>
    <dt>Pessoa</dt><dd>{who(open)}</dd>
    <dt>Notas</dt><dd className="audit-detail-notes">{open.notes||'Sem notas.'}</dd>
   </dl>}
  </Modal>
 </>;
}
