import {toast} from '../toast';
import {integrationsTableColumns} from './table-layouts';
import {useCallback,useEffect,useRef,useState} from 'react';
import {type UserProfile} from '../../../shared/profile';
import type {IntegrationFailure,SecretFilters,SecretSummary} from '../../../shared/integrations';
import {Button} from '../../design-system/primitives';
import {useExperience} from '../../feedback/ExperienceProvider';
import {StatusChip} from '../StatusChip';
import {newSecretBatch,filledSecrets} from './SecretBatchFields';
import {DataTable,TableRowActions,type TableColumn} from '../data/DataTable';
import {formatUpdatedAt} from '../data/TableStructure';
import {TableFilters,includesText,type FilterDefinition} from '../data/TableFilters';
import type {SelectedOption} from '../data/SearchableSelect';
import {SecretDeleteModal} from './SecretDeleteModal';
import {SecretModal,type SecretEditor} from './SecretModal';
import {useInfiniteData} from '../data/useInfiniteData';
import {useViewState} from '../data/session-cache';


const errors: Record<IntegrationFailure,string> = {
  denied:'Seu papel não permite administrar integrações.',validation:'Confira o nome e o valor informado.',
  not_found:'Essa secret não foi encontrada. Atualize a lista.',unavailable:'Não foi possível acessar as integrações. Tente novamente.',failed:'Não foi possível concluir a operação.',
};
export default function IntegrationsPage({profile}:{profile:UserProfile}) {
  const [filters,setFilters]=useViewState<Record<string,SelectedOption|undefined>>('secrets:filters',{});
  const [busy,setBusy]=useState(false);
 const setNotice=(text:string)=>{if(text)toast.success(text);};
  const [editor,setEditor]=useState<SecretEditor|null>(null);
  const [deleting,setDeleting]=useState<SecretSummary|null>(null);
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
  const data=useInfiniteData(loader,{key:['secrets',filters],matches:row=>
    (filters.integration===undefined||(row.integration?.id??null)===filters.integration.value)&&(filters.name===undefined||includesText(row.name,filters.name.value))&&(filters.status===undefined||row.status===filters.status.value)});
  const loadIntegrations=useCallback(async(search:string,offset:number)=>{
    const result=await window.edict?.integrations.options({field:'integration',search,offset});
    if(!result?.ok)throw new Error(errors[result?.code??'unavailable']);
    return result.data;
  },[]);
  const loadStatuses=useCallback(async (search:string,offset:number)=>{
    const result=await window.edict?.integrations.options({field:'status',search,offset});
    if(!result?.ok) throw new Error(errors[result?.code ?? 'unavailable']);
    return result.data;
  },[]);
  const definitions:FilterDefinition[]=[
    {key:'name',kind:'text',label:'Nome',selected:filters.name},
    {key:'integration',label:'Integração',selected:filters.integration,loadOptions:loadIntegrations},
    {key:'status',label:'Status',selected:filters.status,loadOptions:loadStatuses},
  ];
  const editing=editor?.mode==='edit';
  function fail(code:IntegrationFailure) {toast.error(errors[code]);play('error');}
  async function save(){
    if(!editor||busy) return;
    const entries=editor.mode==='create'?filledSecrets(editor.batch):[];
    if(editor.mode==='edit') {if(!editor.name.trim()){fail('validation');return;}}
    else {
      if(!editor.batch.integrationName.trim()||!entries.length||entries.some(item=>!item.name.trim()||!item.value)){fail('validation');return;}
      if(new Set(entries.map(item=>item.name.trim())).size!==entries.length){toast.error('Use um nome diferente para cada secret deste conjunto.');play('error');return;}
    }
    const finishUpdate=data.beginRowUpdate(editor.mode==='edit'?editor.id:undefined);
    setBusy(true);setNotice('');play('submit');
    try {
      const bridge=window.edict?.integrations;
      const result=editor.mode==='edit'?await bridge?.update({id:editor.id,name:editor.name,...(editor.value?{value:editor.value}:{})}):await bridge?.createBatch({name:editor.batch.integrationName,secrets:entries.map(({name,value})=>({name,value}))});
      if(!alive.current) return;
      if(result?.ok) {data.upsert('secrets' in result.data?result.data.secrets:[result.data]);setEditor(null);setNotice(editor.mode==='create'&&entries.length>1?'Secrets salvas.':'Secret salva.');play('success');}
      else fail(result?.code ?? 'unavailable');
    } catch {if(alive.current) fail('unavailable');}
    finally {finishUpdate();if(alive.current) setBusy(false);}
  }
  async function changeStatus(row:SecretSummary) {
    if(busy) return;
    const finishUpdate=data.beginRowUpdate(row.id);
    setBusy(true);setNotice('');
    try {
      const result=await window.edict?.integrations.setStatus({id:row.id,status:row.status==='active'?'inactive':'active'});
      if(!alive.current) return;
      if(result?.ok) {data.upsert([result.data]);setNotice(result.data.status==='active'?'Secret ativada.':'Secret inativada.');play('success');}
      else fail(result?.code ?? 'unavailable');
    } catch {if(alive.current) fail('unavailable');}
    finally {finishUpdate();if(alive.current) setBusy(false);}
  }
  async function remove() {
    if(!deleting||busy) return;
    const finishUpdate=data.beginRowUpdate(deleting.id);
    setBusy(true);setNotice('');
    try {
      const result=await window.edict?.integrations.remove({id:deleting.id});
      if(!alive.current) return;
      setDeleting(null);
      if(result?.ok) {data.remove(deleting.id);setNotice('Secret excluída.');play('success');}
      else fail(result?.code ?? 'unavailable');
    } catch {if(alive.current) {setDeleting(null);fail('unavailable');}}
    finally {finishUpdate();if(alive.current) setBusy(false);}
  }
 const renderers:Record<typeof integrationsTableColumns[number]['key'],TableColumn<SecretSummary>['render']>={
  integration:row=>row.integration?.name??'\u2014',name:row=>row.name,status:row=><StatusChip status={row.status} activeLabel="Ativa" inactiveLabel="Inativa"/>,updated_at:row=>formatUpdatedAt(row.updated_at),
  actions:row=><TableRowActions>
      <Button iconOnly size="sm" label={`Editar ${row.name}`} icon="edit" variant="blue-hover" disabled={busy} onClick={()=>{setEditor({mode:'edit',id:row.id,name:row.name,value:'',integrationName:row.integration?.name});setNotice('');}} />
      <Button iconOnly size="sm" label={`${row.status==='active'?'Inativar':'Ativar'} ${row.name}`} icon={row.status==='active'?'pause':'play'} variant={row.status==='active'?'danger-hover':'blue-hover'} disabled={busy} onClick={()=>void changeStatus(row)} />
      {<Button iconOnly size="sm" label={`Excluir ${row.name}`} icon="trash" variant="danger-hover" disabled={busy} onClick={()=>setDeleting(row)} />}
    </TableRowActions>
 };
 const columns=integrationsTableColumns.map(column=>({...column,render:renderers[column.key]}));
  return <>
      <SecretModal editor={editor} busy={busy} onChange={setEditor} onSubmit={()=>void save()} onClose={()=>setEditor(null)}/>
      <DataTable updatingRows={data.updatingRows} cacheKey={data.cacheKey} label="Secrets" columns={columns} rows={data.rows} rowKey={row=>row.id} loading={data.loading} hasMore={data.hasMore} error={data.error} onLoadMore={()=>void data.loadMore()} emptyMessage={Object.values(filters).some(value=>value!==undefined)?'Nenhuma secret encontrada para estes filtros.':'Você ainda não cadastrou secrets.'}
        actions={<><TableFilters filters={definitions} disabled={busy} onApply={setFilters} onClear={()=>setFilters({})} /><Button iconOnly label="Nova secret" icon="plus" variant="primary" disabled={busy} onClick={()=>{setEditor({mode:'create',batch:newSecretBatch()});setNotice('');}} /></>} />
    <SecretDeleteModal row={deleting} busy={busy} onConfirm={()=>void remove()} onClose={()=>setDeleting(null)}/>
  </>;
}
