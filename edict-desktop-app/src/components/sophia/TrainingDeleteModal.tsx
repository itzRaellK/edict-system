import {Modal} from '../Modal';

/** Exclusão de um treinamento da Sophia. */
export function TrainingDeleteModal({row,onConfirm,onClose}:{row:{preview:string}|null;onConfirm():void;onClose():void}){
  return <Modal size="confirm" open={!!row} title="Excluir treinamento?" width="narrow" confirmLabel="Excluir"
    onConfirm={onConfirm} onClose={onClose}><p className="confirm-subject">{row?.preview}</p>
  </Modal>;
}
