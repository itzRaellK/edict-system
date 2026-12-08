import {Button,IconButton} from '../design-system/primitives';
import {useMovementsOffset} from './clients/useMovementsOffset';
import {toast,useToasts} from './toast';
import './toaster.css';

/**
 * Floating messages in the lower right corner, above the movements panel when it is open and above the voice cube
 * while a voice conversation goes on (`--voice-cube-space`).
 */
export function Toaster(){
 const items=useToasts(),offset=useMovementsOffset();
 if(!items.length)return null;
 return <div className="toaster" style={{bottom:`calc(${offset?offset+12:20}px + var(--voice-cube-space, 0px))`}}>
  {items.map(item=><div key={item.id} className="toast" data-tone={item.tone} role={item.tone==='error'?'alert':'status'}>
   <span className="toast-text">{item.text}</span>
   {item.action&&<Button variant="text" className="toast-action" onClick={()=>{toast.dismiss(item.id);item.action!.run();}}>{item.action.label}</Button>}
   <IconButton size="xxs" icon="close" label="Fechar aviso" onClick={()=>toast.dismiss(item.id)}/>
  </div>)}
 </div>;
}
