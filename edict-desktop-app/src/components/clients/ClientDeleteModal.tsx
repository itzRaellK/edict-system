import type {Client} from '../../../shared/clients';
import {ConfirmModal} from '../ConfirmModal';

/** Exclusão de um cliente; documents é quantos arquivos da pasta vão junto, quando já se sabe. */
export function ClientDeleteModal({row,documents,busy,onConfirm,onClose}:{row:Client|null;documents:number|null;busy:boolean;onConfirm():void;onClose():void}){
  const files=documents?`${documents} ${documents===1?'documento da pasta será apagado':'documentos da pasta serão apagados'}, junto com os processos e o contexto do cliente.`
    :'Documentos, processos e contexto do cliente, se houver, também serão apagados.';
  return <ConfirmModal open={!!row} title="Excluir cliente?" size="short" busy={busy} onConfirm={onConfirm} onClose={onClose}
    subject={row?.name} consequence={`Esta ação é irreversível. ${files} O lead, se houver, continua.`}/>;
}
