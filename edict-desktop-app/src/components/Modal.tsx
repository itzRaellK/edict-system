import {useLayoutEffect,useId,useRef,type ReactNode} from 'react';
import {createPortal} from 'react-dom';
import {Button} from '../design-system/primitives';
import {registerToastDialog,toast} from './toast';
import {usePresence} from './usePresence';
import './modal.css';

type Size='short'|'field'|'fields'|'fields-select'|'fields-selects'|'confirm'|'compact'|'form'|'user'|'text'|'split'|'viewer'|'default';

interface Props {
  open:boolean;
  title:string;
  children?:ReactNode;
  onClose():void;
  busy?:boolean;
  className?:string;
  size?:Size;
  width?:'default'|'narrow';
  returnFocus?:()=>HTMLElement|null;
  actions?:ReactNode;
  /** Something that belongs to the title (a control or a status), right after it on the left of the header. */
  titleExtra?:ReactNode;
  footer?:ReactNode;
  loading?:boolean;
  skeleton?:ReactNode;
  onSubmit?():void;
  formLabel?:string;
  formClassName?:string;
  submitLabel?:string;
  submitAriaLabel?:string;
  submittingLabel?:string;
  canSubmit?:boolean;
  onConfirm?():void;
  confirmLabel?:string;
  tone?:'danger'|'primary';
  canConfirm?:boolean;
  cancelLabel?:string;
  extraActions?:ReactNode;
}

export function Modal({
  open,title,children,onClose,busy=false,className='',size='compact',width='default',returnFocus,actions,titleExtra,footer,
  loading=false,skeleton,onSubmit,formLabel,formClassName='modal-form',submitLabel='Salvar',submitAriaLabel,
  submittingLabel='Salvando…',canSubmit=true,onConfirm,confirmLabel='Excluir definitivamente',tone='danger',
  canConfirm=true,cancelLabel='Cancelar',extraActions,
}:Props) {
  const dialog=useRef<HTMLDialogElement>(null);
  const titleId=useId(),formId=useId();
  const focusTarget=useRef(returnFocus);
  focusTarget.current=returnFocus;
  const present=usePresence(open);
  const canSend=open&&!busy&&!loading&&canSubmit;

  const standardFooter=(onSubmit||onConfirm)&&<>
    {extraActions}
    <Button type="button" variant="text" disabled={busy} onClick={onClose}>{cancelLabel}</Button>
    {onSubmit
      ? <Button type="submit" form={formId} aria-label={busy?undefined:submitAriaLabel} disabled={!canSend}>
        {busy?submittingLabel:submitLabel}
      </Button>
      : <Button type="button" variant={tone} disabled={busy||loading||!canConfirm} onClick={onConfirm}>
        {confirmLabel}
      </Button>}
  </>;

  const body=loading&&skeleton?skeleton:onSubmit?<form id={formId} className={formClassName}
    aria-label={formLabel??title} aria-busy={busy} onInvalid={event=>{
      event.preventDefault();
      const field=event.currentTarget.querySelector<HTMLInputElement|HTMLSelectElement|HTMLTextAreaElement>(
        'input:invalid,select:invalid,textarea:invalid',
      );
      if(!canSend||field!==event.target)return;
      const label=field.getAttribute('aria-label')??field.labels?.[0]?.textContent?.trim();
      toast.error(label
        ? field.validity.valueMissing?`Preencha o campo “${label}”.`:`Confira o campo “${label}”.`
        : 'Confira os campos do formulário.');
      field.focus();
    }} onSubmit={event=>{
      event.preventDefault();
      if(canSend)onSubmit();
    }}>
    {children}
  </form>:children;
  const content={title,body,footer:footer??standardFooter,className,size,width,actions,titleExtra};

  // Preserve content and geometry until the closing animation finishes.
  const snapshot=useRef<typeof content|null>(null);
  useLayoutEffect(()=>{
    if(open)snapshot.current=content;
    else if(!present)snapshot.current=null;
  });
  useLayoutEffect(()=>{
    const element=dialog.current;
    if(!present||!element)return;
    const previous=document.activeElement;
    element.showModal();
    const unregister=registerToastDialog(element);
    element.querySelector<HTMLElement>('[data-modal-autofocus]')?.focus();
    return()=>{
      unregister();
      element.close();
      const target=focusTarget.current?.()??previous;
      if(target instanceof HTMLElement&&target.isConnected&&target.getClientRects().length){
        target.focus({preventScroll:true});
      }
    };
  },[present]);

  if(!present)return null;
  const shown=open?content:snapshot.current??content;
  return createPortal(
    <dialog ref={dialog} className={`app-modal open:flex open:flex-col overflow-hidden bg-canvas text-ink ${shown.className}`}
      data-size={shown.size} data-width={shown.width} data-state={open?'open':'closed'} inert={!open}
      aria-labelledby={titleId} aria-busy={busy||loading} onCancel={event=>{
        event.preventDefault();
        if(open&&!busy)onClose();
      }}>
      <header className="modal-header flex shrink-0 items-center justify-between gap-2.5">
        {shown.titleExtra?<div className="modal-header-title flex min-w-0 items-center gap-2.5"><h2 id={titleId}>{shown.title}</h2>{shown.titleExtra}</div>:<h2 id={titleId}>{shown.title}</h2>}
        <div className="modal-header-actions flex shrink-0 items-center gap-2">
          {shown.actions}
          <Button iconOnly size="xs" label="Fechar modal" icon="close" variant="danger-hover" disabled={busy||!open} onClick={onClose}/>
        </div>
      </header>
      <div className="modal-body min-h-0 flex-1 overflow-y-auto text-body">{shown.body}</div>
      {shown.footer&&<footer className="modal-footer flex shrink-0 items-center justify-end gap-2.5">{shown.footer}</footer>}
    </dialog>,document.body,
  );
}
