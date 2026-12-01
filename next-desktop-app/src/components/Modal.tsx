import { useEffect, useId, useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { IconButton } from '../design-system/primitives';
import './modal.css';

interface Props { open:boolean; title:string; children:ReactNode; footer?:ReactNode; onClose():void; busy?:boolean; className?:string; size?:'compact'|'default' }
export function Modal({open,title,children,footer,onClose,busy=false,className='',size='compact'}:Props) {
  const dialog=useRef<HTMLDialogElement>(null);
  const titleId=useId();
  const close=useRef(onClose);close.current=onClose;
  useEffect(()=>{
    if(!open) return;
    const previous=document.activeElement as HTMLElement|null;
    const element=dialog.current;
    element?.showModal();
    element?.querySelector<HTMLElement>('[data-modal-autofocus]')?.focus();
    return()=>{element?.close();if(previous?.isConnected)previous.focus({preventScroll:true});};
  },[open]);
  return open?createPortal(<dialog ref={dialog} className={`app-modal ${className}`} data-size={size} aria-labelledby={titleId} aria-busy={busy} onCancel={event=>{event.preventDefault();if(!busy)close.current();}}>
    <header className="modal-header"><h2 id={titleId}>{title}</h2><IconButton size="xs" label="Fechar modal" icon="close" disabled={busy} onClick={onClose} /></header>
    <div className="modal-body">{children}</div>
    {footer && <footer className="modal-footer">{footer}</footer>}
  </dialog>,document.body):null;
}
