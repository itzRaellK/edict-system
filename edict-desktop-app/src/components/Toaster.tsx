import {useEffect,useState} from 'react';
import {Button,IconButton} from '../design-system/primitives';
import {useUploads} from './clients/upload-queue';
import {toast,useToasts} from './toast';
import './toaster.css';

/** Floating messages in the lower right corner, above the movements panel when it is open. */
export function Toaster(){
 const items=useToasts(),movements=useUploads();
 const [offset,setOffset]=useState(0);
 useEffect(()=>{
  const panel=document.querySelector<HTMLElement>('.upload-panel');
  if(!panel){setOffset(0);return;}
  const measure=()=>setOffset(panel.offsetHeight);
  measure();const observer=new ResizeObserver(measure);observer.observe(panel);
  return()=>observer.disconnect();
 },[movements.length>0]);
 if(!items.length)return null;
 return <div className="toaster" style={{bottom:offset?offset+12:20}}>
  {items.map(item=><div key={item.id} className="toast" data-tone={item.tone} role={item.tone==='error'?'alert':'status'}>
   <span className="toast-text">{item.text}</span>
   {item.action&&<Button variant="text" className="toast-action" onClick={()=>{toast.dismiss(item.id);item.action!.run();}}>{item.action.label}</Button>}
   <IconButton size="xxs" icon="close" label="Fechar aviso" onClick={()=>toast.dismiss(item.id)}/>
  </div>)}
 </div>;
}
