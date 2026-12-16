import {Modal} from '../Modal';

/** Esquecer uma memória da Sophia. */
export function MemoryForgetModal({open,onConfirm,onClose}:{open:boolean;onConfirm():void;onClose():void}){
  return <Modal size="confirm" open={open} title="Esquecer memória?" width="narrow" confirmLabel="Esquecer" onConfirm={onConfirm} onClose={onClose}
  >
    <p className="confirm-consequence">A Sophia deixará de usar esta memória nas próximas respostas.</p>
  </Modal>;
}
