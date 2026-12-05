import {useEffect,useRef,useState} from 'react';
import {formatBytes} from '../../../shared/client-documents';
import {IconButton} from '../../design-system/primitives';
import {Icon} from '../Icon';
import {uploads,useUploads,type UploadItem} from './upload-queue';
import './upload-panel.css';

/** Rows are rendered in batches of five as the list scrolls; the scroll itself is free. */
const BATCH=5;
const messages={denied:'Sem permissão',validation:'Arquivo inválido',not_found:'Cliente não encontrado',conflict:'Nome em conflito',too_large:'Maior que 2 GB',unsupported:'Tipo não aceito',unavailable:'Falha de conexão',failed:'Falhou'} as const;

/** Gray ring that turns green as the real percentage grows. */
function ProgressRing({item}:{item:UploadItem}){
 const percent=item.state==='done'?100:item.size?Math.min(100,Math.floor(item.sent/item.size*100)):0;
 const radius=15,circumference=2*Math.PI*radius;
 return <div className="upload-ring" data-state={item.state} role="progressbar" aria-label={`Progresso de ${item.name}`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent}>
  <svg viewBox="0 0 36 36" aria-hidden="true">
   <circle className="upload-ring-track" cx="18" cy="18" r={radius}/>
   <circle className="upload-ring-value" cx="18" cy="18" r={radius} strokeDasharray={circumference} strokeDashoffset={circumference*(1-percent/100)}/>
  </svg>
  <span>{item.state==='done'?<Icon name="check"/>:item.state==='failed'?<Icon name="close"/>:`${percent}%`}</span>
 </div>;
}

export function UploadPanel(){
 const list=useUploads();
 const [open,setOpen]=useState(true),[visible,setVisible]=useState(BATCH);
 const body=useRef<HTMLDivElement>(null),previous=useRef(0);
 useEffect(()=>{if(list.length>previous.current)setOpen(true);previous.current=list.length;},[list.length]);
 if(!list.length)return null;
 const active=list.filter(item=>item.state==='queued'||item.state==='sending'||item.state==='finishing').length;
 const failed=list.filter(item=>item.state==='failed').length,done=list.filter(item=>item.state==='done').length;
 const title=active?`Enviando ${active} ${active===1?'item':'itens'}`:failed?`${done} enviados, ${failed} com falha`:`${done} ${done===1?'envio concluído':'envios concluídos'}`;
 return <section className="upload-panel" data-open={open} aria-label="Envios de documentos">
  <header className="upload-panel-header">
   <strong role="status">{title}</strong>
   <IconButton size="xs" label={open?'Recolher envios':'Mostrar envios'} icon="chevron-down" className="upload-panel-toggle" aria-expanded={open} onClick={()=>setOpen(current=>!current)}/>
   <IconButton size="xs" label="Fechar envios" icon="close" variant="danger-hover" disabled={!!active} onClick={()=>{uploads.clear();setVisible(BATCH);}}/>
  </header>
  {open&&<div className="upload-panel-body" ref={body} role="list"
   onScroll={event=>{const element=event.currentTarget;if(element.scrollHeight-element.scrollTop-element.clientHeight<40&&visible<list.length)setVisible(current=>current+BATCH);}}>
   {list.slice(0,visible).map(item=><div key={item.token} className="upload-row" role="listitem" data-state={item.state}>
    <ProgressRing item={item}/>
    <div className="upload-row-text">
     <span className="upload-row-name" title={item.name}>{item.name}</span>
     <span className="upload-row-meta">{item.state==='failed'?messages[item.error??'failed']:item.state==='queued'?'Na fila':item.state==='finishing'?'Finalizando…':`${item.folderLabel} · ${item.clientName}`} · {formatBytes(item.size)}</span>
    </div>
    {item.state==='failed'&&<IconButton size="xs" label={`Tentar enviar ${item.name} novamente`} icon="refresh" variant="blue-hover" onClick={()=>uploads.retry(item.token)}/>}
   </div>)}
  </div>}
 </section>;
}
