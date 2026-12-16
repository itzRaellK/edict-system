import {FormInput} from '../../design-system/primitives';
import {Modal} from '../Modal';

export function FolderCreateModal({open,name,busy,onChange,onSubmit,onClose}:{
  open:boolean;name:string;busy:boolean;onChange(name:string):void;onSubmit():void;onClose():void;
}){
  return <Modal open={open} title="Pasta" size="confirm" width="narrow" busy={busy} onClose={onClose}
    onSubmit={onSubmit} submitAriaLabel="Salvar pasta" canSubmit={!!name.trim()}>
    <FormInput label="Nome da pasta" data-modal-autofocus="" maxLength={60} value={name} disabled={busy}
      onChange={event=>onChange(event.target.value)}/>
  </Modal>;
}
