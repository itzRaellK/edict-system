import {ConfirmModal} from '../ConfirmModal';

/** Exclusão de um treinamento ou de uma skill da Sophia. */
export function KnowledgeDeleteModal({row,label,onConfirm,onClose}:{row:{name:string}|null;label:string;onConfirm():void;onClose():void}){
  return <ConfirmModal open={!!row} title={`Excluir ${label.toLocaleLowerCase()}?`} width="narrow" confirmLabel="Excluir"
    onConfirm={onConfirm} onClose={onClose} subject={row?.name}/>;
}
