import {useEffect,useId,useRef,useState} from 'react';
import {formatBytes} from '../../../shared/client-documents';
import {elapsedTime} from '../../../shared/sophia-workspace';
import {IconButton} from '../../design-system/primitives';
import {Icon} from '../Icon';
import {uploads,useUploads,type UploadItem} from './upload-queue';
import './upload-panel.css';

/** Rows are rendered in batches of five as the list scrolls; the scroll itself is free. */
const BATCH=5;
const COMPLETION_PAUSE_MS=650;
const messages={denied:'Sem permissão',validation:'Arquivo inválido',not_found:'Cliente não encontrado',conflict:'Nome em conflito',too_large:'Maior que 2 GB',unsupported:'Tipo não aceito',unavailable:'Falha de conexão',failed:'Falhou'} as const;

/** Gray ring that turns green as the real percentage grows. */
function ProgressRing({item}:{item:UploadItem}){
 // A deletion has no byte progress: it shows an ellipsis while it runs and the check when it ends.
 const percent=item.state==='done'?100:item.kind==='delete'||item.kind==='task'||!item.size?0:Math.min(100,Math.floor(item.sent/item.size*100));
 const radius=15,circumference=2*Math.PI*radius;
 return <div className="upload-ring" data-state={item.state} role="progressbar" aria-label={`Progresso de ${item.name}`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent}>
  <svg viewBox="0 0 36 36" aria-hidden="true">
   <circle className="upload-ring-track" cx="18" cy="18" r={radius}/>
   <circle className="upload-ring-value" cx="18" cy="18" r={radius} strokeDasharray={circumference} strokeDashoffset={circumference*(1-percent/100)}/>
  </svg>
  <span>{item.state==='done'?<Icon name="check"/>:item.state==='failed'?<Icon name="close"/>:item.kind==='delete'||item.kind==='task'?'…':`${percent}%`}</span>
 </div>;
}

export function UploadPanel(){
 const list=useUploads();
 const [open,setOpen]=useState(true),[visible,setVisible]=useState(BATCH);
 const listId=useId(),newestToken=list[0]?.token;
 const collapseTimer=useRef<ReturnType<typeof setTimeout>>(undefined);
 const running=list.filter(item=>item.state==='queued'||item.state==='sending'||item.state==='finishing');
 const active=running.length,failed=list.filter(item=>item.state==='failed').length,done=list.length-active-failed;
 useEffect(()=>{if(newestToken)setOpen(true);},[newestToken]);
 useEffect(()=>{
  if(active||failed||!done)return;
  const timer=setTimeout(()=>setOpen(false),COMPLETION_PAUSE_MS);
  collapseTimer.current=timer;
  return()=>clearTimeout(timer);
 },[active,failed,done,newestToken]);
 if(!list.length)return null;
 const deleting=running.filter(item=>item.kind==='delete').length,sending=running.length-deleting;
 const items=(count:number)=>count+' '+(count===1?'item':'itens');
 const title=active?(deleting&&sending?`Processando ${items(active)}`:deleting?`Excluindo ${items(deleting)}`:`Enviando ${items(sending)}`)
  :failed?`${done} ${done===1?'concluído':'concluídos'}, ${failed} com falha`:`${done} ${done===1?'movimentação concluída':'movimentações concluídas'}`;
 return <section className="upload-panel" data-open={open} aria-label="Movimentações de documentos">
  <header className="upload-panel-header">
   <strong role="status">{title}</strong>
   <IconButton size="xs" label={open?'Recolher movimentações':'Mostrar movimentações'} icon="chevron-down" className="upload-panel-toggle" aria-expanded={open} aria-controls={listId}
    onClick={()=>{clearTimeout(collapseTimer.current);setOpen(current=>!current);}}/>
   <IconButton size="xs" label="Fechar movimentações" icon="close" variant="danger-hover" disabled={!!active} onClick={()=>{uploads.clear();setVisible(BATCH);}}/>
  </header>
  <div className="upload-panel-collapse" inert={!open} aria-hidden={!open}>
   <div className="upload-panel-clip">
    <div className="upload-panel-body" id={listId} role="list"
     onScroll={event=>{const element=event.currentTarget;if(element.scrollHeight-element.scrollTop-element.clientHeight<40&&visible<list.length)setVisible(current=>current+BATCH);}}>
     {list.slice(0,visible).map(item=><div key={item.token} className="upload-row" role="listitem" data-state={item.state}>
      <ProgressRing item={item}/>
      <div className="upload-row-text">
       <span className="upload-row-name" title={item.name}>{item.name}</span>
       <span className="upload-row-meta">{item.state==='failed'?messages[item.error??'failed']:item.state==='queued'?'Na fila'
        :item.kind==='delete'?(item.state==='done'?`Excluído · ${item.clientName}`:`Excluindo… · ${item.clientName}`)
        :item.state==='finishing'?'Finalizando…':item.kind==='attachment'||item.kind==='task'?item.folderLabel:`${item.folderLabel} · ${item.clientName}`}{item.kind==='task'?'':' · '+formatBytes(item.size)}{(item.state==='done'||item.state==='failed')&&elapsedTime(item.startedAt,item.finishedAt)?' · '+elapsedTime(item.startedAt,item.finishedAt):''}</span>
      </div>
      {item.state==='failed'&&item.kind!=='attachment'&&item.kind!=='task'&&<IconButton size="xs" label={item.kind==='delete'?`Tentar excluir ${item.name} novamente`:`Tentar enviar ${item.name} novamente`} icon="refresh" variant="blue-hover" onClick={()=>uploads.retry(item.token)}/>}
     </div>)}
    </div>
   </div>
  </div>
 </section>;
}
