import {useTimedNotice} from '../useTimedNotice';
import {integrationsTableColumns} from './table-layouts';
import { useCallback, useEffect, useId, useRef, useState, type FormEvent } from 'react';
import {canManageSettings,type UserProfile} from '../../../shared/profile';
import type { IntegrationFailure, SecretFilters, SecretSummary } from '../../../shared/integrations';
import { Button, IconButton, FormInput } from '../../design-system/primitives';
import { useExperience } from '../../feedback/ExperienceProvider';
import { Modal } from '../Modal';
import { StatusChip } from '../StatusChip';
import { SecretBatchFields,newSecretBatch,filledSecrets,type DraftSecretBatch } from './SecretBatchFields';
import { DataTable, TableRowActions, type TableColumn } from '../data/DataTable';
import { TableFilters, type FilterDefinition } from '../data/TableFilters';
import type { SelectedOption } from '../data/SearchableSelect';
import { useInfiniteData } from '../data/useInfiniteData';

type SecretEditor = {mode:'create';batch:DraftSecretBatch} | {mode:'edit';id:string;name:string;value:string;integrationName?:string};

const errors: Record<IntegrationFailure,string> = {
  denied:'Seu papel não permite administrar integrações.',validation:'Confira o nome e o valor informado.',
  not_found:'Essa secret não foi encontrada. Atualize a lista.',unavailable:'Não foi possível acessar as integrações. Tente novamente.',failed:'Não foi possível concluir a operação.',
};
export default function IntegrationsPage({profile}:{profile:UserProfile}) {
 const allowed=canManageSettings(profile);
  const [filters,setFilters]=useState<Record<string,SelectedOption|undefined>>({});
  const [busy,setBusy]=useState(false), [error,setError]=useState('');
  const [notice,setNotice]=useTimedNotice();
  const [editor,setEditor]=useState<SecretEditor|null>(null);
  const [deleting,setDeleting]=useState<SecretSummary|null>(null);
  const formId=useId();
  const alive=useRef(false);
  const {play}=useExperience();
  useEffect(()=>{alive.current=true;return()=>{alive.current=false;};},[]);
  const loader=useCallback(async (after:string|null)=>{
    const selected:SecretFilters={};
    if(filters.integration!==undefined)selected.integration=filters.integration.value;
    if(filters.name!==undefined) selected.name=filters.name.value;
    if(filters.status!==undefined) selected.status=filters.status.value;
    const result=await window.edict?.integrations.list({after,filters:selected});
    if(!result?.ok) throw new Error(errors[result?.code ?? 'unavailable']);
    return result.data;
  },[filters]);
  // Inactive records are visible and filterable only by admin.
  const data=useInfiniteData(loader,allowed,row=>(profile.isAdmin||row.status==='active')&&
    (filters.integration===undefined||(row.integration?.id??null)===filters.integration.value)&&(filters.name===undefined||row.name===filters.name.value)&&(filters.status===undefined||row.status===filters.status.value));
  const loadIntegrations=useCallback(async(search:string,offset:number)=>{
    const result=await window.edict?.integrations.options({field:'integration',search,offset});
    if(!result?.ok)throw new Error(errors[result?.code??'unavailable']);
    return result.data;
  },[]);
  const loadNames=useCallback(async (search:string,offset:number)=>{
    const result=await window.edict?.integrations.options({field:'name',search,offset});
    if(!result?.ok) throw new Error(errors[result?.code ?? 'unavailable']);
    return result.data;
  },[]);
  const loadStatuses=useCallback(async (search:string,offset:number)=>{
    const result=await window.edict?.integrations.options({field:'status',search,offset});
    if(!result?.ok) throw new Error(errors[result?.code ?? 'unavailable']);
    return result.data;
  },[]);
  const definitions:FilterDefinition[]=[
    {key:'integration',label:'Integração',selected:filters.integration,loadOptions:loadIntegrations},
    {key:'name',label:'Nome',selected:filters.name,loadOptions:loadNames},
    ...(profile.isAdmin?[{key:'status',label:'Status',selected:filters.status,loadOptions:loadStatuses}]:[]),
  ];
  useEffect(()=>{if(!allowed) {setEditor(null);setDeleting(null);setError('');setNotice('');}},[allowed]);
  const editing=editor?.mode==='edit';
  function fail(code:IntegrationFailure) {setError(errors[code]);play('error');}
  async function save(event:FormEvent) {
    event.preventDefault();if(!editor||busy) return;
    const entries=editor.mode==='create'?filledSecrets(editor.batch):[];
    if(editor.mode==='edit') {if(!editor.name.trim()){fail('validation');return;}}
    else {
      if(!editor.batch.integrationName.trim()||!entries.length||entries.some(item=>!item.name.trim()||!item.value)){fail('validation');return;}
      if(new Set(entries.map(item=>item.name.trim())).size!==entries.length){setError('Use um nome diferente para cada secret deste conjunto.');play('error');return;}
    }
    setBusy(true);setError('');setNotice('');play('submit');
    try {
      const bridge=window.edict?.integrations;
      const result=editor.mode==='edit'?await bridge?.update({id:editor.id,name:editor.name,...(editor.value?{value:editor.value}:{})}):await bridge?.createBatch({name:editor.batch.integrationName,secrets:entries.map(({name,value})=>({name,value}))});
      if(!alive.current) return;
      if(result?.ok) {data.upsert('secrets' in result.data?result.data.secrets:[result.data]);setEditor(null);setNotice(editor.mode==='create'&&entries.length>1?'Secrets salvas.':'Secret salva.');play('success');}
      else fail(result?.code ?? 'unavailable');
    } catch {if(alive.current) fail('unavailable');}
    finally {if(alive.current) setBusy(false);}
  }
  async function changeStatus(row:SecretSummary) {
    if(busy) return;setBusy(true);setError('');setNotice('');
    try {
      const result=await window.edict?.integrations.setStatus({id:row.id,status:row.status==='active'?'inactive':'active'});
      if(!alive.current) return;
      if(result?.ok) {data.upsert([result.data]);setNotice(result.data.status==='active'?'Secret ativada.':'Secret inativada.');play('success');}
      else fail(result?.code ?? 'unavailable');
    } catch {if(alive.current) fail('unavailable');}
    finally {if(alive.current) setBusy(false);}
  }
  async function remove() {
    if(!deleting||busy) return;setBusy(true);setError('');setNotice('');
    try {
      const result=await window.edict?.integrations.remove({id:deleting.id});
      if(!alive.current) return;
      setDeleting(null);
      if(result?.ok) {data.remove(deleting.id);setNotice('Secret excluída.');play('success');}
      else fail(result?.code ?? 'unavailable');
    } catch {if(alive.current) {setDeleting(null);fail('unavailable');}}
    finally {if(alive.current) setBusy(false);}
  }
 const renderers:Record<typeof integrationsTableColumns[number]['key'],TableColumn<SecretSummary>['render']>={
  integration:row=>row.integration?.name??'\u2014',name:row=>row.name,status:row=><StatusChip status={row.status} activeLabel="Ativa" inactiveLabel="Inativa"/>,updated_at:row=>new Date(row.updated_at).toLocaleString('pt-BR'),
  actions:row=><TableRowActions>
      <IconButton size="sm" label={`Editar ${row.name}`} icon="edit" variant="blue-hover" disabled={busy} onClick={()=>{setEditor({mode:'edit',id:row.id,name:row.name,value:'',integrationName:row.integration?.name});setError('');setNotice('');}} />
      <IconButton size="sm" label={`${row.status==='active'?'Inativar':'Ativar'} ${row.name}`} icon={row.status==='active'?'pause':'play'} variant={row.status==='active'?'danger-hover':'blue-hover'} disabled={busy} onClick={()=>void changeStatus(row)} />
      {profile.isAdmin&&<IconButton size="sm" label={`Excluir ${row.name}`} icon="trash" variant="danger-hover" disabled={busy} onClick={()=>setDeleting(row)} />}
    </TableRowActions>
 };
 const columns=integrationsTableColumns.map(column=>({...column,render:renderers[column.key]}));
  return <>
    {!allowed?<p className="settings-access" role="status">Seu papel não permite administrar integrações.</p>:<>
      {error && !editor && <p className="settings-error settings-feedback" role="alert">{error}</p>}
      {notice && <p className="settings-notice settings-feedback" role="status">{notice}</p>}
      <Modal open={!!editor} size={editing?'short':'default'} className={editing?'':'secret-batch-modal'} title="Secrets" busy={busy} onClose={()=>setEditor(null)} footer={<><Button type="button" variant="text" disabled={busy} onClick={()=>setEditor(null)}>Cancelar</Button><Button type="submit" form={formId} disabled={busy}>{busy?'Salvando…':'Salvar'}</Button></>}>
      {editor&&<form id={formId} className="modal-form" onSubmit={save} aria-label={editing?'Editar secret':'Nova secret'}>
        {editor.mode==='create'?<SecretBatchFields draft={editor.batch} busy={busy} onChange={batch=>setEditor({mode:'create',batch})} />:<>
          {editor.integrationName&&<p>{editor.integrationName}</p>}
          <FormInput label="Nome da secret" data-modal-autofocus="" value={editor.name} maxLength={120} required disabled={busy} autoComplete="off" onChange={event=>setEditor({...editor,name:event.target.value})} />
          <FormInput label="Novo valor (opcional)" aria-label="Valor da secret" type="password" value={editor.value} maxLength={65536} disabled={busy} autoComplete="new-password" spellCheck={false} onChange={event=>setEditor({...editor,value:event.target.value})} />
          <p>Vazio mantém a chave atual.</p>
        </>}
        {error&&<p className="settings-error" role="alert">{error}</p>}
      </form>}
      </Modal>
      <DataTable label="Integrações" columns={columns} rows={data.rows} rowKey={row=>row.id} loading={data.loading} hasMore={data.hasMore} error={data.error} onLoadMore={()=>void data.loadMore()} emptyMessage={Object.values(filters).some(value=>value!==undefined)?'Nenhuma integração encontrada para estes filtros.':'Você ainda não cadastrou secrets.'}
        actions={<><TableFilters filters={definitions} disabled={busy} onApply={setFilters} onClear={()=>setFilters({})} /><IconButton label="Nova secret" icon="plus" className="settings-add" disabled={busy} onClick={()=>{setEditor({mode:'create',batch:newSecretBatch()});setError('');setNotice('');}} /></>} />
    </>}
    <Modal open={!!deleting} size="confirm" title="Excluir secret?" busy={busy} onClose={()=>setDeleting(null)} footer={<><Button type="button" variant="text" disabled={busy} onClick={()=>setDeleting(null)}>Cancelar</Button><Button variant="danger" disabled={busy} onClick={()=>void remove()}>Excluir definitivamente</Button></>}><p>{deleting?.name}</p><p>O valor salvo será removido definitivamente.</p></Modal>
  </>;
}
