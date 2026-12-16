import {useId,type ComponentProps,type ReactNode} from 'react';
import {Button} from '../design-system/primitives';
import {Modal} from './Modal';

type ModalProps=ComponentProps<typeof Modal>;

/**
 * Formulário genérico sobre o Modal global: corpo em <form>, rodapé Cancelar/Salvar ("Salvando…" durante o envio) e
 * skeleton enquanto o registro carrega. Não mostra erro: quem salva avisa pelo toaster (validação inclusive).
 * Cada formulário específico fica em arquivo próprio, na pasta da sua rota, montado sobre este componente.
 */
export function FormModal({open,title,label,size='form',width,className,busy=false,loading=false,skeleton,canSave=true,
  saveLabel='Salvar',savingLabel='Salvando…',cancelLabel='Cancelar',extraActions,actions,returnFocus,formClassName='modal-form',onSubmit,onClose,children}:{
  open:boolean;title:string;
  /** Nome acessível do formulário (ex.: "Novo cliente", "Editar cliente"). */
  label:string;
  size?:ModalProps['size'];width?:ModalProps['width'];className?:string;
  busy?:boolean;loading?:boolean;skeleton?:ReactNode;canSave?:boolean;
  saveLabel?:string;savingLabel?:string;cancelLabel?:string;
  /** Ações à esquerda do Cancelar no rodapé (ex.: excluir de dentro do formulário). */
  extraActions?:ReactNode;
  /** Ações no cabeçalho, ao lado do fechar. */
  actions?:ReactNode;
  returnFocus?:()=>HTMLElement|null;formClassName?:string;
  onSubmit():void;onClose():void;children:ReactNode;
}){
  const formId=useId();
  return <Modal open={open||loading} title={title} size={size} width={width} className={className} busy={busy} loading={loading}
    actions={actions} returnFocus={returnFocus} onClose={onClose} footer={<>
      {extraActions}
      <Button variant="text" disabled={busy} onClick={onClose}>{cancelLabel}</Button>
      <Button type="submit" form={formId} disabled={busy||loading||!canSave}>{busy?savingLabel:saveLabel}</Button>
    </>}>
    {loading&&skeleton}
    {open&&!loading&&<form id={formId} className={formClassName} aria-label={label} onSubmit={event=>{event.preventDefault();if(!busy)onSubmit();}}>
      {children}
    </form>}
  </Modal>;
}
