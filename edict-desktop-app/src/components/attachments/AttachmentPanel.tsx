import {useRef,useState,type DragEvent} from 'react';
import {Button} from '../../design-system/primitives';
import {Icon} from '../Icon';
import './attachments.css';

export interface AttachmentItem {id:string;name:string;state:'pending'|'sending'|'reading'|'ready'|'failed'}
const stateText:Record<AttachmentItem['state'],string>={pending:'Envia ao salvar',sending:'Enviando…',reading:'Lendo…',ready:'',failed:'Sem leitura'};

/**
 * Universal attachment area: a dashed area to drop or choose files, the count (3/10) and one low row per file, with
 * Replace and the red trash. It only shows and reports: the route decides when to send, replace or remove, and refusals
 * (type, size, the 11th file) go to the toaster through onAdd/onReplace.
 */
export function AttachmentPanel({items,max,accept,hint,disabled=false,onAdd,onReplace,onRemove}:{
 items:readonly AttachmentItem[];max:number;accept:string;hint:string;disabled?:boolean;
 onAdd(files:File[]):void;onReplace(id:string,file:File):void;onRemove(id:string):void;
}){
 const input=useRef<HTMLInputElement>(null),replaceInput=useRef<HTMLInputElement>(null),replacing=useRef<string|null>(null);
 const [over,setOver]=useState(false);
 const full=items.length>=max,blocked=disabled||full;
 const drop=(event:DragEvent)=>{event.preventDefault();setOver(false);if(blocked)return;const files=[...event.dataTransfer.files];if(files.length)onAdd(files);};
 return <section className="attachment-panel" aria-label="Anexos">
  <div className="attachment-panel-head"><span>Anexos</span><span className="attachment-count" aria-label={`${items.length} de ${max} arquivos`}>{items.length}/{max}</span></div>
  <Button variant="bare" className="attachment-drop" data-over={over||undefined} disabled={blocked}
   onClick={()=>input.current?.click()} onDragOver={event=>{event.preventDefault();if(!blocked)setOver(true);}} onDragLeave={()=>setOver(false)} onDrop={drop}>
   <Icon name="paperclip"/><span>{full?'Limite de arquivos atingido':'Anexar documentos'}</span>
  </Button>
  <p className="attachment-hint">{hint}</p>
  <input ref={input} type="file" multiple accept={accept} hidden onChange={event=>{const files=[...(event.target.files??[])];event.target.value='';if(files.length)onAdd(files);}}/>
  <input ref={replaceInput} type="file" accept={accept} hidden onChange={event=>{const file=event.target.files?.[0],id=replacing.current;event.target.value='';replacing.current=null;if(file&&id)onReplace(id,file);}}/>
  {!!items.length&&<ul className="attachment-list">{items.map(item=>{
   const busy=item.state==='sending';
   return <li key={item.id} className="attachment-row" data-state={item.state}>
    <Icon name="document"/>
    <span className="attachment-name"><span>{item.name}</span>{stateText[item.state]&&<small>{stateText[item.state]}</small>}</span>
    <Button iconOnly size="xxs" variant="blue-hover" icon="refresh" label={`Substituir ${item.name}`} disabled={disabled||busy}
     onClick={()=>{replacing.current=item.id;replaceInput.current?.click();}}/>
    <Button iconOnly size="xxs" variant="danger" icon="trash" label={`Remover ${item.name}`} disabled={disabled||busy} onClick={()=>onRemove(item.id)}/>
   </li>;})}</ul>}
 </section>;
}
