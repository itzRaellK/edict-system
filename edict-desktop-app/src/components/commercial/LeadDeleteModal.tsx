import type {Lead} from '../../../shared/leads';
import {ConfirmModal} from '../ConfirmModal';

/** Exclusão de um lead. */
export function LeadDeleteModal({row,busy,onConfirm,onClose}:{row:Lead|null;busy:boolean;onConfirm():void;onClose():void}){
  return <ConfirmModal open={!!row} title="Excluir lead?" busy={busy} onConfirm={onConfirm} onClose={onClose}
    subject={row?.name} consequence="O lead será excluído permanentemente."/>;
}
