import {useEffect,useId,useRef,useState} from 'react';
import {formatBytes} from '../../../shared/client-documents';
import {elapsedTime} from '../../../shared/sophia-workspace';
import type {SophiaDocumentTask,SophiaProgress} from '../../../shared/sophia';
import {Button} from '../../design-system/primitives';
import {Icon} from '../Icon';
import {uploads,useUploads,type UploadItem} from './upload-queue';
import './upload-panel.css';

/** Rows are rendered in batches of five as the list scrolls; the scroll itself is free. */
const BATCH=5;
const COMPLETED_MS=5000;
const EXIT_MS=260;
const messages={denied:'Sem permissão',validation:'Arquivo inválido',not_found:'Cliente não encontrado',conflict:'Nome em conflito',in_use:'Em uso',too_large:'Maior que 2 GB',unsupported:'Tipo não aceito',unavailable:'Falha de conexão',failed:'Falhou'} as const;

const stages:Record<SophiaProgress['stage'],string>={retrying:'Tentando de novo',preparing:'Preparando',opening_document:'Abrindo documentos',reading_document:'Lendo páginas',
 checking_document:'Conferindo a qualidade',consolidating:'Organizando o resultado',saving_documents:'Salvando documentos',consulting:'Consultando informações',
 responding:'Preparando a resposta',finishing:'Finalizando'};
const isActive=(item:UploadItem)=>item.state==='queued'||item.state==='sending'||item.state==='finishing';
const completionTime=(item:UploadItem)=>item.state==='done'?Date.parse(item.finishedAt??''):NaN;

function useDocumentTasks(){
 const [tasks,setTasks]=useState<SophiaDocumentTask[]>([]);
 useEffect(()=>{
  const fetchTasks=window.edict?.sophia?.documentTasks;
  if(!fetchTasks)return;
  let live=true,busy=false,refreshPending=false,timer:ReturnType<typeof setTimeout>;
  const refresh=async()=>{
   clearTimeout(timer);
   if(busy){refreshPending=true;return;}
   busy=true;
   const result=await fetchTasks().catch(()=>null);
   busy=false;
   if(!live)return;
   if(result?.ok)setTasks(result.data.items);
   if(refreshPending){refreshPending=false;void refresh();return;}
   const running=result?.ok&&result.data.items.some(task=>task.status==='waiting'||task.status==='active');
   timer=setTimeout(()=>void refresh(),running?2500:12000);
  };
  const onChange=()=>void refresh();
  window.addEventListener('edict:document-tasks-changed',onChange);
  void refresh();
  return()=>{live=false;clearTimeout(timer);window.removeEventListener('edict:document-tasks-changed',onChange);};
 },[]);
 return tasks;
}

function processingRow(task:SophiaDocumentTask):UploadItem {
 const state={waiting:'queued',active:'sending',completed:'done',failed:'failed'} as const;
 const name=task.fileCount===1&&task.name?task.name:task.fileCount>1?`${task.fileCount} documentos`:'Documentos';
 return {token:task.requestId,kind:'processing',name,size:0,sent:0,state:state[task.status],clientId:'',clientName:'',folderLabel:'Tratamento de documentos',
  category:'personal',caseId:null,title:name,startedAt:task.createdAt,finishedAt:task.finishedAt??undefined,progress:task.progress};
}

function movementStatus(item:UploadItem){
 if(item.kind==='processing'){
  if(item.state==='queued')return 'Tratamento · Na fila';
  if(item.state==='failed')return 'Tratamento · Não concluído';
  if(item.state==='done')return 'Tratamento concluído';
  const progress=item.progress;
  const stage=progress?stages[progress.stage]:'Em processamento';
  if(progress?.pages)return `${stage} · ${progress.pages.completed} de ${progress.pages.total} páginas`;
  if(progress?.files)return `${stage} · ${progress.files.completed} de ${progress.files.total} arquivos`;
  return stage;
 }
 if(item.state==='failed')return item.kind==='download'?'Download não concluído':messages[item.error??'failed'];
 if(item.state==='queued')return 'Na fila';
 if(item.kind==='delete')return `${item.state==='done'?'Excluído':'Excluindo…'} · ${item.clientName}`;
 if(item.kind==='download')return item.state==='done'?'Download concluído':'Baixando…';
 if(item.state==='finishing')return 'Finalizando…';
 return item.kind==='attachment'||item.kind==='task'?item.folderLabel:`${item.folderLabel} · ${item.clientName}`;
}

/** Gray ring that turns green as the real percentage grows. */
function ProgressRing({item}:{item:UploadItem}){
 // A deletion has no byte progress: it shows an ellipsis while it runs and the check when it ends.
 const count=item.progress?.pages??item.progress?.files;
 const percent=item.state==='done'?100:item.kind==='processing'?count?Math.floor(count.completed/count.total*100):undefined
  :item.kind==='delete'||item.kind==='task'||item.kind==='download'||!item.size?undefined:Math.min(100,Math.floor(item.sent/item.size*100));
 const radius=15,circumference=2*Math.PI*radius;
 return <div className="upload-ring" data-state={item.state} role="progressbar" aria-label={`Progresso de ${item.name}`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent} aria-valuetext={item.kind==='processing'?movementStatus(item):undefined}>
  <svg viewBox="0 0 36 36" aria-hidden="true">
   <circle className="upload-ring-track" cx="18" cy="18" r={radius}/>
   <circle className="upload-ring-value" cx="18" cy="18" r={radius} strokeDasharray={circumference} strokeDashoffset={circumference*(1-(percent??0)/100)}/>
  </svg>
  <span>{item.state==='done'?<Icon name="check"/>:item.state==='failed'?<Icon name="close"/>:percent===undefined?'…':`${percent}%`}</span>
 </div>;
}

export function UploadPanel(){
 const transfers=useUploads(),tasks=useDocumentTasks();
 const [dismissed,setDismissed]=useState<ReadonlySet<string>>(new Set());
 const [,refreshVisibility]=useState(0);
 const now=Date.now();
 const taskIds=new Set(tasks.map(task=>task.requestId));
 const list=[...tasks.map(processingRow),...transfers.filter(item=>!taskIds.has(item.token))]
  .filter(item=>!dismissed.has(item.token)&&!(completionTime(item)+COMPLETED_MS+EXIT_MS<=now))
  .sort((a,b)=>Number(isActive(b))-Number(isActive(a))||(b.startedAt??'').localeCompare(a.startedAt??''));
 const [open,setOpen]=useState(true),[visible,setVisible]=useState(BATCH);
 const listId=useId();
 const shown=useRef(new Set<string>());
 const running=list.filter(isActive);
 const active=running.length,failed=list.filter(item=>item.state==='failed').length,done=list.length-active-failed;
 const nextChange=Math.min(...list.flatMap(item=>{
  const startsExit=completionTime(item)+COMPLETED_MS;
  return Number.isFinite(startsExit)?[startsExit>now?startsExit:startsExit+EXIT_MS]:[];
 }));
 useEffect(()=>{
  if(list.some(item=>!shown.current.has(item.token)))setOpen(true);
  shown.current=new Set(list.map(item=>item.token));
 },[list]);
 useEffect(()=>{window.dispatchEvent(new Event('edict:movements-panel-changed'));},[list.length>0]);
 useEffect(()=>{
  uploads.pruneCompleted(Date.now()-COMPLETED_MS-EXIT_MS);
  if(!Number.isFinite(nextChange))return;
  const timer=setTimeout(()=>refreshVisibility(value=>value+1),Math.max(1,nextChange-Date.now()));
  return()=>clearTimeout(timer);
 },[nextChange,transfers]);
 if(!list.length)return null;
 const kinds=new Set(running.map(item=>item.kind==='attachment'?'upload':item.kind));
 const verbs={upload:'Enviando',delete:'Excluindo',download:'Baixando',processing:'Processando',task:'Processando'} as const;
 const items=(count:number)=>count+' '+(count===1?'item':'itens');
 const title=active?`${kinds.size===1?verbs[kinds.values().next().value!]:'Processando'} ${items(active)}`
  :failed?`${done} ${done===1?'concluído':'concluídos'}, ${failed} com falha`:`${done} ${done===1?'movimentação concluída':'movimentações concluídas'}`;
 return <section className="upload-panel" data-open={open} aria-label="Movimentações de documentos">
  <header className="upload-panel-header">
   <strong role="status">{title}</strong>
   <Button iconOnly size="xs" label={open?'Recolher movimentações':'Mostrar movimentações'} icon="chevron-down" className="upload-panel-toggle" aria-expanded={open} aria-controls={listId}
    onClick={()=>{
     if(open)setDismissed(current=>new Set([...current,...list.filter(item=>item.state==='done').map(item=>item.token)]));
     setOpen(!open);
    }}/>
   <Button iconOnly size="xs" label="Fechar movimentações" icon="close" variant="danger-hover" disabled={!!active} onClick={()=>{uploads.clear();setDismissed(current=>new Set([...current,...taskIds]));setVisible(BATCH);}}/>
  </header>
  <div className="upload-panel-collapse" inert={!open} aria-hidden={!open}>
   <div className="upload-panel-clip">
    <div className="upload-panel-body" id={listId} role="list"
     onScroll={event=>{const element=event.currentTarget;if(element.scrollHeight-element.scrollTop-element.clientHeight<40&&visible<list.length)setVisible(current=>current+BATCH);}}>
     {list.slice(0,visible).map(item=><div key={item.token} className="upload-row" role="listitem" data-state={item.state} data-kind={item.kind} data-exiting={completionTime(item)+COMPLETED_MS<=now||undefined}>
      <ProgressRing item={item}/>
      <div className="upload-row-text">
       <span className="upload-row-name" title={item.name}>{item.name}</span>
       <span className="upload-row-meta">{movementStatus(item)}{item.size>0?' · '+formatBytes(item.size):''}{(item.state==='done'||item.state==='failed')&&elapsedTime(item.startedAt,item.finishedAt)?' · '+elapsedTime(item.startedAt,item.finishedAt):''}</span>
      </div>
      {item.state==='failed'&&(item.kind==='upload'||item.kind==='delete')&&<Button iconOnly size="xs" label={item.kind==='delete'?`Tentar excluir ${item.name} novamente`:`Tentar enviar ${item.name} novamente`} icon="refresh" variant="blue-hover" onClick={()=>uploads.retry(item.token)}/>}
     </div>)}
    </div>
   </div>
  </div>
 </section>;
}
