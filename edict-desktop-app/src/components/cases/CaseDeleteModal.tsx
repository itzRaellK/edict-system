import {caseLabel,type Case} from '../../../shared/cases';
import {Modal} from '../Modal';

/** Exclusão de um processo, com o andamento e as referências a documentos. */
export function CaseDeleteModal({row,busy,onConfirm,onClose}:{row:Case|null;busy:boolean;onConfirm():void;onClose():void}){
  return <Modal size="confirm" open={!!row} title="Excluir processo?" busy={busy} onConfirm={onConfirm} onClose={onClose}
  >
    <p className="confirm-subject">{row&&caseLabel(row)}</p>
    <p className="confirm-consequence">O processo, o andamento e as referências a documentos serão excluídos permanentemente.</p>
  </Modal>;
}
