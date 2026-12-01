import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { MAX_SECRET_BATCH } from '../../../shared/integrations';
import { Button, IconButton } from '../../design-system/primitives';
import { Icon } from '../Icon';

export interface DraftSecret { key:string; name:string; value:string }
export interface DraftSecretBatch { integrationName:string; secrets:DraftSecret[] }
const emptySecret=():DraftSecret=>({key:crypto.randomUUID(),name:'',value:''});
export function newSecretBatch():DraftSecretBatch {
  return {integrationName:'',secrets:[emptySecret()]};
}
export function filledSecrets(draft:DraftSecretBatch) {
  return draft.secrets.filter(item=>item.name.trim()!==''||item.value!=='');
}
export function SecretBatchFields({draft,onChange,busy}:{draft:DraftSecretBatch;onChange(value:DraftSecretBatch):void;busy:boolean}) {
  const [activeKey,setActiveKey]=useState(draft.secrets[0].key);
  const [editing,setEditing]=useState(false);
  const [error,setError]=useState('');
  const nameField=useRef<HTMLInputElement>(null),valueField=useRef<HTMLInputElement>(null);
  const focusNext=useRef(false);
  const active=draft.secrets.find(item=>item.key===activeKey) ?? draft.secrets[0];
  const list=draft.secrets.filter(item=>item.key!==active.key&&(item.name.trim()!==''||item.value!==''));
  const hasInput=active.name.trim()!==''||active.value!=='';
  const full=filledSecrets(draft).length>=MAX_SECRET_BATCH&&!hasInput;
  const required=hasInput||list.length===0;
  useEffect(()=>{
    if(focusNext.current){nameField.current?.focus();focusNext.current=false;}
  },[activeKey]);
  function update(field:'name'|'value',value:string) {
    setError('');
    onChange({...draft,secrets:draft.secrets.map(item=>item.key===active.key?{...item,[field]:value}:item)});
  }
  function valid() {
    if(!active.name.trim()){setError('Informe o nome da secret.');nameField.current?.focus();return false;}
    if(!active.value){setError('Informe o valor da secret.');valueField.current?.focus();return false;}
    if(list.some(item=>item.name.trim()===active.name.trim())){setError('Use um nome diferente para cada secret deste conjunto.');nameField.current?.focus();return false;}
    return true;
  }
  function prepare() {
    if(busy||!valid())return;
    const next=emptySecret();
    onChange({...draft,secrets:[...draft.secrets.filter(item=>item.key===active.key||item.name.trim()!==''||item.value!==''),next]});
    setActiveKey(next.key);setEditing(false);setError('');focusNext.current=true;
  }
  function edit(item:DraftSecret) {
    if(hasInput&&!valid())return;
    onChange({...draft,secrets:draft.secrets.filter(entry=>entry.key!==active.key||hasInput)});
    setActiveKey(item.key);setEditing(true);setError('');focusNext.current=true;
  }
  function key(event:KeyboardEvent<HTMLFieldSetElement>) {
    if(event.key!=='Enter'||event.nativeEvent.isComposing||!(event.target instanceof HTMLInputElement))return;
    event.preventDefault();
    if(event.target===nameField.current&&!active.value)valueField.current?.focus();
    else prepare();
  }
  return <div className="secret-batch-fields">
    <label className="secret-integration-field">Integração<input data-modal-autofocus="" aria-label="Nome da integração" required maxLength={120} autoComplete="off" placeholder="Ex.: Backblaze" value={draft.integrationName} disabled={busy} onChange={event=>onChange({...draft,integrationName:event.target.value})} /></label>
    <fieldset className="secret-entry" aria-label="Preencher secret" onKeyDown={key}>
      <div className="secret-entry-heading"><span>{editing?'Editar rascunho':'Nova secret'}</span>{hasInput&&<IconButton size="xs" label="Limpar preenchimento" icon="close" disabled={busy} onClick={()=>{
        onChange({...draft,secrets:draft.secrets.map(item=>item.key===active.key?{...item,name:'',value:''}:item)});
        setEditing(false);setError('');nameField.current?.focus();
      }} />}</div>
      <label>Nome<input ref={nameField} aria-label="Nome da secret" required={required} maxLength={120} autoComplete="off" placeholder="Ex.: key_id" value={active.name} disabled={busy||full} onChange={event=>update('name',event.target.value)} /></label>
      <label>Valor<input ref={valueField} aria-label="Valor da secret" type="password" required={required} maxLength={65536} autoComplete="new-password" spellCheck={false} value={active.value} disabled={busy||full} onChange={event=>update('value',event.target.value)} /></label>
      {error&&<p className="settings-error" role="alert">{error}</p>}
      <Button type="button" className="secret-add-entry" variant="text" disabled={busy||full} onClick={prepare}><Icon name={editing?'check':'plus'} />{editing?'Atualizar na lista':'Adicionar à lista'}</Button>
    </fieldset>
    <section className="secret-draft-list" aria-label="Secrets em rascunho">
      <div className="secret-list-heading"><span>Rascunhos</span><span>{list.length}</span></div>
      <ul tabIndex={0} aria-label="Lista de secrets em rascunho">
        {list.map(item=><li key={item.key}><span title={item.name}>{item.name}</span><div>
          <IconButton size="xs" label={`Editar rascunho ${item.name}`} icon="edit" disabled={busy} onClick={()=>edit(item)} />
          <IconButton size="xs" variant="danger-hover" label={`Remover rascunho ${item.name}`} icon="trash" disabled={busy} onClick={()=>onChange({...draft,secrets:draft.secrets.filter(entry=>entry.key!==item.key)})} />
        </div></li>)}
        {!list.length&&<li className="secret-draft-empty">As secrets adicionadas aparecem aqui.</li>}
      </ul>
    </section>
  </div>;
}
