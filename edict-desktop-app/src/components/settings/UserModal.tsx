import {Modal} from '../Modal';
import {UserFields,UserFormSkeleton,type UserEditor} from './UserFields';

/** Cadastro e edição de um usuário (Configurações → Usuários), com skeleton enquanto o detalhe carrega. */
export function UserModal({editor,loading,busy,onChange,onSubmit,onClose}:{editor:UserEditor|null;loading:boolean;busy:boolean;
  onChange(editor:UserEditor):void;onSubmit():void;onClose():void}){
  return <Modal open={!!editor||loading} loading={loading} skeleton={<UserFormSkeleton/>} title="Usuário" formLabel={editor?.id?'Editar usuário':'Novo usuário'}
    size="user" formClassName="modal-form user-form" busy={busy} onSubmit={onSubmit} onClose={onClose}>
    {editor&&<UserFields editor={editor} busy={busy} onChange={onChange}/>}
  </Modal>;
}
