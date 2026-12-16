import type {ReactNode} from 'react';
import {Button} from '../design-system/primitives';
import {Modal} from './Modal';

/**
 * Confirmação genérica sobre o Modal global: título em pergunta, o item afetado, a consequência e o par Cancelar/confirmar.
 * Exclusões usam o tom danger (vermelho). Erros não aparecem aqui: quem confirma avisa pelo toaster.
 * Cada confirmação específica fica em arquivo próprio, na pasta da sua rota, montada sobre este componente.
 */
export function ConfirmModal({open,title,subject,consequence,confirmLabel='Excluir definitivamente',tone='danger',busy=false,disabled=false,
  size='confirm',width,returnFocus,onConfirm,onClose}:{
  open:boolean;title:string;subject?:ReactNode;consequence?:ReactNode;confirmLabel?:string;tone?:'danger'|'primary';
  busy?:boolean;disabled?:boolean;size?:'confirm'|'short';width?:'default'|'narrow';returnFocus?:()=>HTMLElement|null;
  onConfirm():void;onClose():void;
}){
  return <Modal open={open} title={title} size={size} width={width} busy={busy} returnFocus={returnFocus} onClose={onClose} footer={<>
    <Button variant="text" disabled={busy} onClick={onClose}>Cancelar</Button>
    <Button variant={tone==='danger'?'danger':'primary'} disabled={busy||disabled} onClick={onConfirm}>{confirmLabel}</Button>
  </>}>
    {subject&&<p className="confirm-subject">{subject}</p>}
    {consequence&&<p className="confirm-consequence">{consequence}</p>}
  </Modal>;
}
