import {useLayoutEffect,useRef} from 'react';
import {createPortal} from 'react-dom';
import {Button,IconButton} from '../design-system/primitives';
import {useMovementsOffset} from './clients/useMovementsOffset';
import {toast,useToastDialog,useToasts} from './toast';
import './toaster.css';

/**
 * Floating messages in the lower right corner, above the movements panel when it is open and above the voice cube
 * while a voice conversation goes on (`--voice-orb-space`).
 */
export function Toaster(){
 const items=useToasts(),offset=useMovementsOffset();
 const dialog=useToastDialog(),container=useRef<HTMLDivElement>(null);
 const visible=items.length>0;
 useLayoutEffect(()=>{
  if(dialog&&visible)container.current?.showPopover();
 },[dialog,visible]);
 if(!visible)return null;
 const content=<div ref={container} popover={dialog?'manual':undefined} className="toaster"
  style={{bottom:`calc(${offset?offset+12:20}px + var(--voice-orb-space, 0px))`}}>
  {items.map(item=><div key={item.id} className="toast" data-tone={item.tone} role={item.tone==='error'?'alert':'status'}>
   <span className="toast-text">{item.text}</span>
   {item.action&&<Button variant="text" className="toast-action" onClick={()=>{toast.dismiss(item.id);item.action!.run();}}>{item.action.label}</Button>}
   <IconButton size="xxs" icon="close" label="Fechar aviso" onClick={()=>toast.dismiss(item.id)}/>
  </div>)}
 </div>;
 return dialog?createPortal(content,dialog):content;
}
