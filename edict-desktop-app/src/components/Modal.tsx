import { useLayoutEffect, useId, useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { IconButton } from '../design-system/primitives';
import { usePresence } from './usePresence';
import './modal.css';

interface Props { open:boolean; title:string; children:ReactNode; footer?:ReactNode; onClose():void; busy?:boolean; className?:string; size?:'short'|'fields'|'confirm'|'compact'|'form'|'user'|'text'|'default'; loading?:boolean; width?:'default'|'narrow'; returnFocus?:()=>HTMLElement|null }
export function Modal({open,title,children,footer,onClose,busy=false,className='',size='compact',loading=false,width='default',returnFocus}:Props) {
  const dialog=useRef<HTMLDialogElement>(null);
  const titleId=useId();
  const close=useRef(onClose);close.current=onClose;
  const focusTarget=useRef(returnFocus);focusTarget.current=returnFocus;
  const present=usePresence(open);
  // Retain the last committed content and geometry while the dialog fades out.
  const snapshot=useRef({title,children,footer,className,size,width});
  useLayoutEffect(()=>{if(open)snapshot.current={title,children,footer,className,size,width};else if(!present)snapshot.current={title,children:null,footer:null,className,size,width};},[open,present,title,children,footer,className,size,width]);
  useLayoutEffect(()=>{
    if(!present)return;
    const previous=document.activeElement as HTMLElement|null;
    const element=dialog.current;
    element?.showModal();
    element?.querySelector<HTMLElement>('[data-modal-autofocus]')?.focus();
    return()=>{element?.close();const target=focusTarget.current?.()??previous;if(target?.isConnected&&target.getClientRects().length)target.focus({preventScroll:true});};
  },[present]);
  const content=open?{title,children,footer,className,size,width}:snapshot.current;
  return present?createPortal(<dialog ref={dialog} className={`app-modal open:flex open:flex-col overflow-hidden bg-canvas text-ink ${content.className}`} data-size={content.size} data-width={content.width} data-state={open?'open':'closed'} inert={!open} aria-labelledby={titleId} aria-busy={busy||loading} onCancel={event=>{event.preventDefault();if(open&&!busy)close.current();}}>
    <header className="modal-header flex shrink-0 items-center justify-between gap-2.5"><h2 id={titleId}>{content.title}</h2><IconButton size="xs" label="Fechar modal" icon="close" disabled={busy||!open} onClick={onClose} /></header>
    <div className="modal-body min-h-0 flex-1 overflow-y-auto text-body">{content.children}</div>
    {content.footer&&<footer className="modal-footer flex shrink-0 items-center justify-end gap-2.5">{content.footer}</footer>}
  </dialog>,document.body):null;
}
