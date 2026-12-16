import {ConfirmModal} from '../ConfirmModal';

/** Exclusão de um item dos catálogos de Configurações (setor, unidade, cargo, tipo de contrato, papel). */
export function CatalogDeleteModal({row,singular,busy,onConfirm,onClose}:{row:{name:string}|null;singular:string;busy:boolean;onConfirm():void;onClose():void}){
  return <ConfirmModal open={!!row} title={`Excluir ${singular.toLocaleLowerCase('pt-BR')}?`} busy={busy} onConfirm={onConfirm} onClose={onClose}
    subject={row?.name} consequence="O cadastro será excluído permanentemente."/>;
}
