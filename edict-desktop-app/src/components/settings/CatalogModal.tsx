import type {CatalogFields} from '../../../shared/catalogs';
import {FormInput,FormTextarea} from '../../design-system/primitives';
import {Modal} from '../Modal';

export interface CatalogEditor {id:string|null;fields:CatalogFields}

/** Cadastro e edição de um item dos catálogos de Configurações (nome e descrição). */
export function CatalogModal({editor,singular,addLabel,busy,onChange,onSubmit,onClose}:{editor:CatalogEditor|null;singular:string;addLabel:string;busy:boolean;
  onChange(editor:CatalogEditor):void;onSubmit():void;onClose():void}){
  return <Modal open={!!editor} title={singular} formLabel={editor?.id?`Editar ${singular}`:addLabel} size="fields" busy={busy} onSubmit={onSubmit} onClose={onClose}>
    {editor&&<>
      <FormInput label="Nome" data-modal-autofocus="" required maxLength={120} autoComplete="off" value={editor.fields.name} disabled={busy}
        onChange={event=>onChange({...editor,fields:{...editor.fields,name:event.target.value}})}/>
      <FormTextarea label="Descrição" rows={4} maxLength={4096} autoComplete="off" value={editor.fields.description??''} disabled={busy}
        onChange={event=>onChange({...editor,fields:{...editor.fields,description:event.target.value||null}})}/>
    </>}
  </Modal>;
}
