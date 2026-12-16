import {ConfirmModal} from '../ConfirmModal';

/** Exclusão de uma secret do Vault. */
export function SecretDeleteModal({row,busy,onConfirm,onClose}:{row:{name:string}|null;busy:boolean;onConfirm():void;onClose():void}){
  return <ConfirmModal open={!!row} title="Excluir secret?" busy={busy} onConfirm={onConfirm} onClose={onClose}
    subject={row?.name} consequence="O valor salvo será removido definitivamente."/>;
}
