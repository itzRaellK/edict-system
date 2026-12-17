import type {SophiaConversation} from '../../../shared/sophia-workspace';
import {Button} from '../../design-system/primitives';
import {Modal} from '../Modal';
import {SearchableSelect} from '../data/SearchableSelect';

export interface ConversationAction {chat:SophiaConversation;mode:'organize'|'delete'}

export function ConversationActionModal({action,folderId,folderName,busy,returnFocus,loadFolders,onSelectFolder,onAskDelete,onDelete,onMove,onClose}:{
  action:ConversationAction|null;folderId:string|null;folderName?:string;busy:boolean;returnFocus():HTMLElement|null;
  loadFolders(search:string,offset:number):Promise<{options:{value:string;label:string}[];nextOffset:number|null}>;
  onSelectFolder(id:string|null):void;onAskDelete():void;onDelete():void;onMove():void;onClose():void;
}){
  const deleting=action?.mode==='delete';
  return <Modal open={!!action} title={deleting?'Excluir conversa?':'Conversa'} size="confirm" width="narrow"
    busy={busy} onClose={onClose} returnFocus={returnFocus}
    onConfirm={deleting?onDelete:undefined} confirmLabel="Excluir conversa" canConfirm={!action?.chat.pending}
    onSubmit={deleting?undefined:onMove} submitLabel="Mover" submittingLabel="Movendo…"
    canSubmit={!!action&&folderId!==action.chat.folderId}
    extraActions={!deleting&&<Button iconOnly className="sophia-dialog-delete" size="xs" variant="danger-hover"
      label="Excluir conversa" icon="trash" disabled={busy||!!action?.chat.pending} onClick={onAskDelete}/>}>
    {deleting?<div>
      <p>{action.chat.title}</p>
      <small className="sophia-folder-delete-hint">Exclusão definitiva. Memórias preservadas.</small>
    </div>:<SearchableSelect label="Pasta" disabled={busy} selected={{value:folderId,label:folderName??'Sem pasta'}}
      loadOptions={loadFolders} onChange={option=>onSelectFolder(option?.value??null)}/>}
  </Modal>;
}
