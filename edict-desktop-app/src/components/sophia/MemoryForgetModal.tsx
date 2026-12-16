import {ConfirmModal} from '../ConfirmModal';

/** Esquecer uma memória da Sophia. */
export function MemoryForgetModal({open,onConfirm,onClose}:{open:boolean;onConfirm():void;onClose():void}){
  return <ConfirmModal open={open} title="Esquecer memória?" width="narrow" confirmLabel="Esquecer" onConfirm={onConfirm} onClose={onClose}
    consequence="A Sophia deixará de usar esta memória nas próximas respostas."/>;
}
