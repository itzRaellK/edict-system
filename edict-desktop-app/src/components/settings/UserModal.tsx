import {Modal} from '../Modal';
import {UserFields,UserFormSkeleton,type UserEditor} from './UserFields';
import {useRecordPresence} from '../presence/useRecordPresence';
import {PresencePeople} from '../presence/PresencePeople';
import {Button} from '../../design-system/primitives';

/** User creation and editing, including the loading state for existing records. */
export function UserModal({editor,loading,busy,onReload,onChange,onSubmit,onClose}:{editor:UserEditor|null;loading:boolean;busy:boolean;onReload?:()=>void;
  onChange(editor:UserEditor):void;onSubmit():void;onClose():void}){
  const presence=useRecordPresence('user',editor?.id??null,!onReload);
  const canEdit=!presence.editor||presence.editing;
  return <Modal open={!!editor||loading} loading={loading} skeleton={<UserFormSkeleton/>} title="Usuário" formLabel={editor?.id?'Editar usuário':'Novo usuário'}
    size="user" className="user-modal" formClassName="modal-form user-form" busy={busy} canSubmit={canEdit&&!onReload} onSubmit={onSubmit} onClose={onClose}
    titleExtra={<PresencePeople presence={presence} editable/>}
    extraActions={onReload&&<Button type="button" variant="text" disabled={busy} onClick={onReload}>Recarregar cadastro</Button>}>
    {editor&&<UserFields editor={editor} busy={busy||!canEdit||!!onReload} onChange={onChange}/>}
  </Modal>;
}
