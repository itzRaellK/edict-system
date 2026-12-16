import {ConfirmModal} from '../ConfirmModal';

/** Exclusão de uma origem de clientes e leads. */
export function OriginDeleteModal({row,busy,onConfirm,onClose}:{row:{name:string}|null;busy:boolean;onConfirm():void;onClose():void}){
  return <ConfirmModal open={!!row} title="Excluir origem?" busy={busy} onConfirm={onConfirm} onClose={onClose}
    subject={row?.name} consequence="A origem será excluída permanentemente."/>;
}
