import {Modal} from '../Modal';

/** Exclusão de uma instrução dos agentes. */
export function InstructionDeleteModal({row,onConfirm,onClose}:{row:{preview:string}|null;onConfirm():void;onClose():void}){
  return <Modal size="confirm" open={!!row} title="Excluir instrução?" width="narrow" confirmLabel="Excluir"
    onConfirm={onConfirm} onClose={onClose}><p className="confirm-subject">{row?.preview}</p>
  </Modal>;
}
