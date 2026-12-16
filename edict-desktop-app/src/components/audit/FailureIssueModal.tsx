import {useEffect,useState} from 'react';
import {originLabels,stateLabels,type FailureIssue,type FailureOccurrence,type IssueState} from '../../../shared/failure-issues';
import {Button} from '../../design-system/primitives';
import {formatUpdatedAt} from '../data/TableStructure';
import {Modal} from '../Modal';
import {Skeleton} from '../Skeleton';
import {toast} from '../toast';

/** One failure: where and how often, its latest occurrences (up to 20) and the actions on its state. */
export function FailureIssueModal({issue,busy,onClose,onState}:{issue:FailureIssue|null;busy:boolean;onClose():void;onState(issue:FailureIssue,state:IssueState):void}){
 const [occurrences,setOccurrences]=useState<FailureOccurrence[]|'loading'|'failed'>('loading');
 const [related,setRelated]=useState<FailureOccurrence[]>([]);
 useEffect(()=>{
  if(!issue)return;
  let current=true;setOccurrences('loading');
  setRelated([]);
  const failed=()=>{
   if(!current)return;
   setOccurrences('failed');
   toast.error('Não consegui carregar as ocorrências desta falha.');
  };
  void Promise.resolve(window.edict?.failureIssues.occurrences({issueId:issue.id})).then(result=>{
   if(!current)return;
   if(!result?.ok){failed();return;}
   setOccurrences(result.data);
   // The same request elsewhere (the API side of a screen failure, the tool behind a failed reply...).
   const latest=result.data.find(item=>item.correlation_id);
   if(latest?.correlation_id)void window.edict?.failureIssues.related({correlationId:latest.correlation_id,issueId:issue.id}).then(answer=>{if(current&&answer?.ok)setRelated(answer.data);},()=>{});
  },failed);
  return()=>{current=false;};
 },[issue?.id]);
 const actions=issue?<>
  {issue.state!=='open'&&<Button type="button" variant="text" disabled={busy} onClick={()=>onState(issue,'open')}>Reabrir</Button>}
  {issue.state==='open'&&<Button type="button" variant="text" disabled={busy} onClick={()=>onState(issue,'ignored')}>Ignorar</Button>}
  {issue.state!=='resolved'&&<Button type="button" disabled={busy} onClick={()=>onState(issue,'resolved')}>Marcar como resolvida</Button>}
 </>:null;
 return <Modal open={!!issue} size="text" title="Falha" busy={busy} onClose={onClose} footer={actions}>
  {issue&&<div className="audit-event">
   <div className="audit-event-head"><span className={`audit-chip${issue.state==='open'?' audit-chip-failed':''}`}>{stateLabels[issue.state]}</span>
    <time>{issue.occurrences.toLocaleString('pt-BR')} {issue.occurrences===1?'vez':'vezes'} · desde {formatUpdatedAt(issue.first_seen_at)}</time></div>
   <p className="audit-event-summary"><strong>{issue.place}</strong> falhou com <strong>{issue.code}</strong>.</p>
   <dl className="audit-event-tech">
    <dt>Origem</dt><dd>{originLabels[issue.origin]}{issue.client?` · ${issue.client}`:''}</dd>
    <dt>Última vez</dt><dd>{formatUpdatedAt(issue.last_seen_at)}</dd>
    {issue.resolved_at&&<><dt>Resolvida</dt><dd>{formatUpdatedAt(issue.resolved_at)}{issue.resolved_by?` por ${issue.resolved_by.name}`:''}</dd></>}
   </dl>
   {related.length>0&&<div className="audit-event-data">
    <span>No mesmo pedido, também falhou</span>
    {related.map(item=><pre key={item.id}>{[`${formatUpdatedAt(item.occurred_at)} · ${originLabels[item.origin]} · ${item.place} → ${item.code}`,item.detail,
     item.exception_type||item.exception_message?`${item.exception_type??'Erro'}${item.exception_message?`: ${item.exception_message}`:''}`:null].filter(Boolean).join('\n')}</pre>)}
   </div>}
   {occurrences!=='failed'&&<div className="audit-event-data">
    <span>Ocorrências recentes</span>
    {occurrences==='loading'?<div className="audit-event-data-loading"><Skeleton width="70%"/><Skeleton width="55%"/><Skeleton width="62%"/></div>
     :!occurrences.length?<p className="audit-event-data-empty">As ocorrências desta falha passaram dos 90 dias guardados.</p>
     :occurrences.map(item=><pre key={item.id}>{[
       `${formatUpdatedAt(item.occurred_at)} · ${item.actor?.name??'Edict'}${item.app_version?` · versão ${item.app_version}`:''}`,
       item.exception_type||item.exception_message?`${item.exception_type??'Erro'}${item.exception_message?`: ${item.exception_message}`:''}`:null,
       item.detail,item.exception_stacktrace,item.correlation_id?`Pedido ${item.correlation_id}`:null,
      ].filter(Boolean).join('\n')}</pre>)}
   </div>}
  </div>}
 </Modal>;
}
