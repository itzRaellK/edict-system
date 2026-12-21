import type {ClientFolderRow} from '../../../shared/client-documents';
import {Modal} from '../Modal';

/** Exclusão de uma pasta vazia do Financeiro. */
export function ClientFolderDeleteModal({folder,busy,onConfirm,onClose}:{folder:ClientFolderRow|null;busy:boolean;onConfirm():void;onClose():void}){
  return <Modal size="confirm" open={!!folder} title="Excluir pasta?" busy={busy} onConfirm={onConfirm} onClose={onClose}>
    <p className="confirm-subject">{folder?.label}</p>
    <p className="confirm-consequence">Só a pasta vazia é excluída. Mova ou exclua antes os documentos dela.</p>
  </Modal>;
}
