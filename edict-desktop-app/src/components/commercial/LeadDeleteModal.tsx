import type {Lead} from '../../../shared/leads';
import {Modal} from '../Modal';

/** Exclusão de um lead. */
export function LeadDeleteModal({row,busy,onConfirm,onClose}:{row:Lead|null;busy:boolean;onConfirm():void;onClose():void}){
  return <Modal size="confirm" open={!!row} title="Excluir lead?" busy={busy} onConfirm={onConfirm} onClose={onClose}
  >
    <p className="confirm-subject">{row?.name}</p>
    <p className="confirm-consequence">O lead será excluído permanentemente.</p>
  </Modal>;
}
