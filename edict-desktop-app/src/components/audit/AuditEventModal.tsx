import {useEffect,useState} from 'react';
import {actionLabels,displayAuditAction,sourceLabel,type AuditAction,type AuditEvent,type AuditSnapshot} from '../../../shared/audit';
import {Skeleton} from '../Skeleton';
import {Button} from '../../design-system/primitives';
import {Modal} from '../Modal';
import {formatUpdatedAt} from '../data/TableStructure';
import {toast} from '../toast';

/** What the person did, as a verb: "criou", "excluiu"... (for a Sophia request, what happened to it). */
const verbs:Record<AuditAction,string>={created:'criou um registro em',updated:'alterou um registro em',deleted:'excluiu um registro de',inactivated:'inativou um registro de',
 reactivated:'reativou um registro de',started:'iniciou um pedido em',completed:'concluiu um pedido em',
 pod_start:'ligou um pod em',pod_stop:'desligou um pod em',failed:'teve uma falha em',other:'movimentou'};
/** Notes that only repeat the movement ("insert", "delete") say nothing new. */
const plainNotes=new Set(['insert','update','delete','created','updated','deleted','inactivated','reactivated','started','completed','failed']);

/** One audit event, read: a sentence of what happened, the record and, apart, the technical details. */
export function AuditEventModal({event,onClose}:{event:AuditEvent|null;onClose():void}){
 // The record as it was at the event (kept 90 days), read when the modal opens.
 const [snapshot,setSnapshot]=useState<AuditSnapshot|null|'loading'|'failed'>('loading');
 useEffect(()=>{
  if(!event)return;
  let current=true;setSnapshot('loading');
  const failed=()=>{
   if(!current)return;
   setSnapshot('failed');
   toast.error('Não consegui carregar os dados deste registro.');
  };
  void Promise.resolve(window.edict?.audit.snapshot({eventId:event.id})).then(result=>{
   if(!current)return;
   if(result?.ok)setSnapshot(result.data);else failed();
  },failed);
  return()=>{current=false;};
 },[event?.id]);
 async function copy(value:string){
  const clipboard=window.edict?.clipboard;
  if(!clipboard){toast.error('Não consegui copiar o ID do registro.');return;}
  try{
   await clipboard.writeText(value);
   toast.success('ID do registro copiado.');
  }catch{toast.error('Não consegui copiar o ID do registro.');}
 }
 const notes=event&&!plainNotes.has(event.notes.trim().toLowerCase())?event.notes.trim():'';
 const action=event?displayAuditAction(event):'other';
 return <Modal open={!!event} size="form" title="Evento de auditoria" onClose={onClose}>
  {event&&<div className="audit-event">
   <div className="audit-event-head">
    <span className={`audit-chip audit-chip-${action}`}>{actionLabels[action]}</span>
    <time dateTime={event.occurred_at}>{formatUpdatedAt(event.occurred_at)}</time>
   </div>
   <p className="audit-event-summary"><strong>{event.actor?.name??'Edict'}</strong> {verbs[action]} <strong>{sourceLabel(event.source)}</strong>.</p>
   <section className="audit-event-record" aria-label="Registro">
    <span>Registro</span>
    <div>
     {event.record_label&&<strong>{event.record_label}</strong>}
     <code>{event.record_id}</code>
    </div>
    <Button iconOnly size="xs" label="Copiar ID do registro" icon="copy" variant="blue-hover" onClick={()=>void copy(event.record_id)}/>
   </section>
   {notes&&<p className="audit-event-notes">{notes}</p>}
   {snapshot!=='failed'&&<section className="audit-event-data" aria-label="Dados do registro">
    <span>Dados do registro</span>
    {snapshot==='loading'?<div className="audit-event-data-loading"><Skeleton width="70%"/><Skeleton width="55%"/><Skeleton width="62%"/></div>
     :snapshot?<pre>{snapshot.content}</pre>
     :<p className="audit-event-data-empty">Sem cópia dos dados deste evento. A cópia é guardada por 90 dias, desde 11/12/2026; conversas da Sophia, documentos e secrets não guardam cópia.</p>}
   </section>}
   <dl className="audit-event-tech">
    <dt>Tipo gravado</dt><dd><code>{event.event_type}</code></dd>
    <dt>Origem técnica</dt><dd><code>{event.source}</code></dd>
    <dt>ID do evento</dt><dd><code>{event.id}</code></dd>
   </dl>
  </div>}
 </Modal>;
}
