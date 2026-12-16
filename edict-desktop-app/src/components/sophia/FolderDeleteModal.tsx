import {ConfirmModal} from '../ConfirmModal';

/**
 * Exclusão de uma pasta da Sophia com os chats dela (as memórias ficam). Com resposta em andamento numa conversa da pasta,
 * a exclusão espera: o botão fica desligado e a consequência explica por quê.
 */
export function FolderDeleteModal({folder,pending,busy,returnFocus,onConfirm,onClose}:{folder:{name:string}|null;pending:boolean;busy:boolean;
  returnFocus?:()=>HTMLElement|null;onConfirm():void;onClose():void}){
  return <ConfirmModal open={!!folder} title="Excluir pasta?" width="narrow" confirmLabel="Excluir pasta" busy={busy} disabled={pending}
    returnFocus={returnFocus} onConfirm={onConfirm} onClose={onClose} subject={folder?.name}
    consequence={pending?'Aguarde as respostas em andamento para excluir a pasta.':'Exclui os chats definitivamente. Memórias preservadas.'}/>;
}
