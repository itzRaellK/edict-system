import type {ClientCase} from '../../../shared/client-documents';
import {FormInput} from '../../design-system/primitives';
import {Modal} from '../Modal';
import {SearchableSelect} from '../data/SearchableSelect';

/** id null: a new folder. A folder of a process takes its name from it, so only a named one is renamed. */
export interface FolderEditing {id:string|null;name:string;caseId:string|null}

/** Pasta do Financeiro: o nome digitado ou um dos processos do cliente. */
export function ClientFolderModal({editing,cases,busy,onChange,onSubmit,onClose}:{editing:FolderEditing|null;cases:readonly ClientCase[];busy:boolean;
  onChange(editing:FolderEditing):void;onSubmit():void;onClose():void}){
  const options=cases.filter(item=>item.status==='active').map(item=>({value:item.id,label:item.label,detail:item.matter_type?.name}));
  const chosen=options.find(option=>option.value===editing?.caseId);
  return <Modal open={!!editing} title={editing?.id?'Renomear pasta':'Nova pasta no Financeiro'} size="fields" busy={busy} onClose={onClose} onSubmit={onSubmit}
    submitLabel={editing?.id?'Salvar':'Criar'} canSubmit={!!editing&&(!!editing.caseId||!!editing.name.trim())}>
    {editing&&<>
      <FormInput label="Nome da pasta" autoFocus data-modal-autofocus="" maxLength={80} value={editing.name} disabled={busy||!!editing.caseId} autoComplete="off"
        onChange={event=>onChange({...editing,name:event.target.value})}/>
      {!editing.id&&<SearchableSelect detailed label="Ou a pasta de um processo" disabled={busy||!options.length} selected={chosen}
        loadOptions={async search=>{const term=search.trim().toLowerCase();return {options:options.filter(option=>`${option.label} ${option.detail??''}`.toLowerCase().includes(term)),nextOffset:null};}}
        onChange={option=>onChange({...editing,name:'',caseId:option?.value??null})}/>}
    </>}
  </Modal>;
}
