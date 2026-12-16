import {Modal} from '../Modal';

/** Exclusão de uma origem de clientes e leads. */
export function OriginDeleteModal({row,busy,onConfirm,onClose}:{row:{name:string}|null;busy:boolean;onConfirm():void;onClose():void}){
  return <Modal size="confirm" open={!!row} title="Excluir origem?" busy={busy} onConfirm={onConfirm} onClose={onClose}
  >
    <p className="confirm-subject">{row?.name}</p>
    <p className="confirm-consequence">A origem será excluída permanentemente.</p>
  </Modal>;
}
