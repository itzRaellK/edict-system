import { useEffect, useRef } from 'react';
import { MAX_SECRET_BATCH } from '../../../shared/integrations';
import { Button, IconButton } from '../../design-system/primitives';
import { Icon } from '../Icon';

export interface DraftSecret { key:string; name:string; value:string }
export interface DraftSecretBatch { integrationName:string; secrets:DraftSecret[] }
export function newSecretBatch():DraftSecretBatch {
  return {integrationName:'',secrets:[{key:crypto.randomUUID(),name:'',value:''}]};
}
export function SecretBatchFields({draft,onChange,busy}:{draft:DraftSecretBatch;onChange(value:DraftSecretBatch):void;busy:boolean}) {
  const fields=useRef(new Map<string,HTMLInputElement>());
  const focusNext=useRef<string|null>(null);
  useEffect(()=>{
    if(focusNext.current) {fields.current.get(focusNext.current)?.focus();focusNext.current=null;}
  },[draft.secrets.length]);
  function update(key:string,field:'name'|'value',value:string) {
    onChange({...draft,secrets:draft.secrets.map(item=>item.key===key?{...item,[field]:value}:item)});
  }
  return <>
    <label>Integração<input data-modal-autofocus="" aria-label="Nome da integração" required maxLength={120} autoComplete="off" placeholder="Ex.: Backblaze" value={draft.integrationName} disabled={busy} onChange={event=>onChange({...draft,integrationName:event.target.value})} /></label>
    {draft.secrets.map((item,index)=><fieldset key={item.key} className="secret-entry" aria-label={`Secret ${index+1}`}>
      <div className="secret-entry-heading"><span>Secret {index+1}</span>{draft.secrets.length>1&&<IconButton size="xs" variant="danger-hover" label={`Remover secret ${index+1}`} icon="trash" disabled={busy} onClick={()=>{
        const remaining=draft.secrets.filter(secret=>secret.key!==item.key);
        focusNext.current=remaining[Math.min(index,remaining.length-1)]?.key ?? null;
        onChange({...draft,secrets:remaining});
      }} />}</div>
      <label>Nome<input ref={element=>{if(element)fields.current.set(item.key,element);else fields.current.delete(item.key);}} aria-label="Nome da secret" required maxLength={120} autoComplete="off" placeholder="Ex.: key_id" value={item.name} disabled={busy} onChange={event=>update(item.key,'name',event.target.value)} /></label>
      <label>Valor<input aria-label="Valor da secret" type="password" required maxLength={65536} autoComplete="new-password" spellCheck={false} value={item.value} disabled={busy} onChange={event=>update(item.key,'value',event.target.value)} /></label>
    </fieldset>)}
    <Button type="button" className="secret-add-entry" variant="text" disabled={busy||draft.secrets.length>=MAX_SECRET_BATCH} onClick={()=>{
      const next={key:crypto.randomUUID(),name:'',value:''};focusNext.current=next.key;
      onChange({...draft,secrets:[...draft.secrets,next]});
    }}><Icon name="plus" />Adicionar secret</Button>
  </>;
}
