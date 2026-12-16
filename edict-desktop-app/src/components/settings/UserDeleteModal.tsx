import {Modal} from '../Modal';

/** Exclusão de um usuário. */
export function UserDeleteModal({row,busy,onConfirm,onClose}:{row:{name:string}|null;busy:boolean;onConfirm():void;onClose():void}){
  return <Modal size="confirm" open={!!row} title="Excluir usuário?" busy={busy} onConfirm={onConfirm} onClose={onClose}
  >
    <p className="confirm-subject">{row?.name}</p>
    <p className="confirm-consequence">O cadastro será excluído permanentemente.</p>
  </Modal>;
}
