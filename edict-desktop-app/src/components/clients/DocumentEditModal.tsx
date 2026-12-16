import type {ClientDocument} from '../../../shared/client-documents';
import {FormInput} from '../../design-system/primitives';
import {Modal} from '../Modal';
import {SearchableSelect} from '../data/SearchableSelect';

export interface DocumentEditing {item:ClientDocument;title:string;target:string}

/** Título e pasta de um documento do cliente (renomear e mover pela cópia no armazenamento). */
export function DocumentEditModal({editing,folders,busy,onChange,onSubmit,onClose}:{editing:DocumentEditing|null;folders:{value:string;label:string}[];busy:boolean;
  onChange(editing:DocumentEditing):void;onSubmit():void;onClose():void}){
  return <Modal open={!!editing} title="Editar documento" size="fields" busy={busy} onClose={onClose} onSubmit={onSubmit}
    canSubmit={!!editing?.title.trim()&&!!editing.target}>
    {editing&&<>
      <FormInput label="Título do documento" autoFocus data-modal-autofocus="" maxLength={120} value={editing.title} disabled={busy} autoComplete="off"
        onChange={event=>onChange({...editing,title:event.target.value})}/>
      <SearchableSelect label="Pasta do documento" disabled={busy} selected={folders.find(option=>option.value===editing.target)}
        loadOptions={async search=>({options:folders.filter(option=>option.label.toLowerCase().includes(search.trim().toLowerCase())),nextOffset:null})}
        onChange={option=>{if(option?.value)onChange({...editing,target:option.value});}}/>
    </>}
  </Modal>;
}
