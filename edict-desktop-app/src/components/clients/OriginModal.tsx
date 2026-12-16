import type {OriginFields} from '../../../shared/clients';
import type {ProfileReference} from '../../../shared/profile';
import {FormInput,FormTextarea} from '../../design-system/primitives';
import {Modal} from '../Modal';
import {SearchableSelect,type OptionPage} from '../data/SearchableSelect';

export interface OriginEditor {id:string|null;fields:OriginFields;user:ProfileReference|null}

/** Cadastro e edição de uma origem (Configurações → Origens). */
export function OriginModal({editor,busy,loadUsers,onChange,onSubmit,onClose}:{editor:OriginEditor|null;busy:boolean;
  loadUsers(search:string,offset:number):Promise<OptionPage>;onChange(editor:OriginEditor):void;onSubmit():void;onClose():void}){
  return <Modal open={!!editor} title="Origem" formLabel={editor?.id?'Editar origem':'Nova origem'} size="fields-select" busy={busy} onSubmit={onSubmit} onClose={onClose}>
    {editor&&<>
      <FormInput label="Nome" required maxLength={120} autoFocus data-modal-autofocus="" autoComplete="off" disabled={busy} value={editor.fields.name}
        onChange={event=>onChange({...editor,fields:{...editor.fields,name:event.target.value}})}/>
      <SearchableSelect label="Usuário vinculado" disabled={busy} selected={editor.user?{value:editor.user.id,label:editor.user.name}:undefined} loadOptions={loadUsers}
        onChange={option=>onChange({...editor,fields:{...editor.fields,user_id:option?.value??null},user:option?.value?{id:option.value,name:option.label}:null})}/>
      <FormTextarea label="Descrição" rows={4} maxLength={3000} autoComplete="off" disabled={busy} value={editor.fields.description??''}
        onChange={event=>onChange({...editor,fields:{...editor.fields,description:event.target.value||null}})}/>
    </>}
  </Modal>;
}
