import {ConfirmModal} from '../ConfirmModal';

/** Exclusão de um usuário. */
export function UserDeleteModal({row,busy,onConfirm,onClose}:{row:{name:string}|null;busy:boolean;onConfirm():void;onClose():void}){
  return <ConfirmModal open={!!row} title="Excluir usuário?" busy={busy} onConfirm={onConfirm} onClose={onClose}
    subject={row?.name} consequence="O cadastro será excluído permanentemente."/>;
}
