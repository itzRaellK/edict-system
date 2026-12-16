import {Modal} from '../Modal';

/** Exclusão de um item dos catálogos de Configurações (setor, unidade, cargo, tipo de contrato, papel). */
export function CatalogDeleteModal({row,singular,busy,onConfirm,onClose}:{row:{name:string}|null;singular:string;busy:boolean;onConfirm():void;onClose():void}){
  return <Modal size="confirm" open={!!row} title={`Excluir ${singular.toLocaleLowerCase('pt-BR')}?`} busy={busy} onConfirm={onConfirm} onClose={onClose}
  >
    <p className="confirm-subject">{row?.name}</p>
    <p className="confirm-consequence">O cadastro será excluído permanentemente.</p>
  </Modal>;
}
