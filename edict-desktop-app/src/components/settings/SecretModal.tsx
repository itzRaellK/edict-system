import {FormInput} from '../../design-system/primitives';
import {Modal} from '../Modal';
import {SecretBatchFields,type DraftSecretBatch} from './SecretBatchFields';

export type SecretEditor={mode:'create';batch:DraftSecretBatch}|{mode:'edit';id:string;name:string;value:string;integrationName?:string};

/** Secrets do Vault: cadastro em conjunto (vários de uma vez) ou edição de uma secret, sem nunca mostrar o valor salvo. */
export function SecretModal({editor,busy,onChange,onSubmit,onClose}:{editor:SecretEditor|null;busy:boolean;
  onChange(editor:SecretEditor):void;onSubmit():void;onClose():void}){
  const editing=editor?.mode==='edit';
  return <Modal open={!!editor} title="Secrets" formLabel={editing?'Editar secret':'Nova secret'} size={editing?'short':'default'}
    className={editing?'':'secret-batch-modal'} busy={busy} onSubmit={onSubmit} onClose={onClose}>
    {editor&&(editor.mode==='create'?<SecretBatchFields draft={editor.batch} busy={busy} onChange={batch=>onChange({mode:'create',batch})}/>:<>
      {editor.integrationName&&<p>{editor.integrationName}</p>}
      <FormInput label="Nome da secret" data-modal-autofocus="" value={editor.name} maxLength={120} required disabled={busy} autoComplete="off"
        onChange={event=>onChange({...editor,name:event.target.value})}/>
      <FormInput label="Novo valor (opcional)" aria-label="Valor da secret" type="password" value={editor.value} maxLength={65536} disabled={busy}
        autoComplete="new-password" spellCheck={false} onChange={event=>onChange({...editor,value:event.target.value})}/>
      <p>Vazio mantém a chave atual.</p>
    </>)}
  </Modal>;
}
