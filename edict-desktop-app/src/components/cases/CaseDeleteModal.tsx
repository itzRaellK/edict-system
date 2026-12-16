import {caseLabel,type Case} from '../../../shared/cases';
import {ConfirmModal} from '../ConfirmModal';

/** Exclusão de um processo, com o andamento e as referências a documentos. */
export function CaseDeleteModal({row,busy,onConfirm,onClose}:{row:Case|null;busy:boolean;onConfirm():void;onClose():void}){
  return <ConfirmModal open={!!row} title="Excluir processo?" busy={busy} onConfirm={onConfirm} onClose={onClose}
    subject={row&&caseLabel(row)} consequence="O processo, o andamento e as referências a documentos serão excluídos permanentemente."/>;
}
