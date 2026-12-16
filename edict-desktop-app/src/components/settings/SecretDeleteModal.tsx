import {Modal} from '../Modal';

/** Exclusão de uma secret do Vault. */
export function SecretDeleteModal({row,busy,onConfirm,onClose}:{row:{name:string}|null;busy:boolean;onConfirm():void;onClose():void}){
  return <Modal size="confirm" open={!!row} title="Excluir secret?" busy={busy} onConfirm={onConfirm} onClose={onClose}
  >
    <p className="confirm-subject">{row?.name}</p>
    <p className="confirm-consequence">O valor salvo será removido definitivamente.</p>
  </Modal>;
}
