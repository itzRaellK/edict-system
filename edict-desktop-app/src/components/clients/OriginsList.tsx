import {useCallback,useEffect,useRef,useState} from 'react';
import {originsTableColumns} from './table-layouts';
import type {UserProfile} from '../../../shared/profile';
import type {ClientFailure,Origin} from '../../../shared/clients';
import {Button} from '../../design-system/primitives';
import {useExperience} from '../../feedback/ExperienceProvider';
import {DataTable,TableRowActions,type TableColumn} from '../data/DataTable';
import {TableFilters,includesText,type FilterDefinition} from '../data/TableFilters';
import {type SelectedOption} from '../data/SearchableSelect';
import {useInfiniteData} from '../data/useInfiniteData';
import {useViewState} from '../data/session-cache';
import {OriginDeleteModal} from './OriginDeleteModal';
import {OriginModal,type OriginEditor} from './OriginModal';
import {toast} from '../toast';

const messages:Record<ClientFailure,string>={
 denied:'Seu papel não permite administrar origens.',validation:'Informe o nome da origem.',not_found:'Origem não encontrada. Atualize a lista.',
 conflict:'Já existe uma origem com esse nome.',document_exists:'Já existe uma origem com esse nome.',in_use:'Esta origem está vinculada a leads ou clientes. Inative-a para preservar esses vínculos.',
 unavailable:'Não foi possível acessar as origens. Tente novamente.',failed:'Não foi possível concluir a operação.',
};
const statusOptions=[{value:'active',label:'Ativo'},{value:'inactive',label:'Inativo'}];

export default function OriginsList({profile}:{profile:UserProfile}){
 const [filters,setFilters]=useViewState<Record<string,SelectedOption|undefined>>('origins:filters',{});
 const [editor,setEditor]=useState<OriginEditor|null>(null),[deleting,setDeleting]=useState<Origin|null>(null);
 const [busy,setBusy]=useState(false);
 const setNotice=(text:string)=>{if(text)toast.success(text);};
 const alive=useRef(false),{play}=useExperience();
 useEffect(()=>{alive.current=true;return()=>{alive.current=false;};},[]);
 const loader=useCallback(async(after:string|null)=>{
  const selected=Object.fromEntries(Object.entries(filters).flatMap(([key,option])=>option?[[key,option.value]]:[]));
  const result=await window.edict?.origins.list({after,filters:selected});
  if(!result?.ok)throw new Error(messages[result?.code??'unavailable']);
  return result.data;
 },[filters]);
 const data=useInfiniteData(loader,{key:['origins',filters],matches:row=>(!filters.search||includesText(row.name,filters.search.value))&&(!filters.user||(row.user?.id??null)===filters.user.value)&&(!filters.status||row.status===filters.status.value)});
 const options=(field:'origin'|'user')=>async(search:string,offset:number)=>{
  const result=await window.edict?.origins.options({field,search,offset});
  if(!result?.ok)throw new Error(messages[result?.code??'unavailable']);
  return result.data;
 };
 const loadUsers=useCallback(options('user'),[]);
 const loadStatus=useCallback(async()=>({options:statusOptions,nextOffset:null}),[]);
 const definitions:FilterDefinition[]=[
  {key:'search',kind:'text',label:'Nome',selected:filters.search},
  {key:'user',label:'Usuário vinculado',selected:filters.user,loadOptions:loadUsers},
  {key:'status',label:'Status',selected:filters.status,loadOptions:loadStatus},
 ];
 function fail(code:ClientFailure){toast.error(messages[code]);play('error');}
 async function save(){
  if(!editor||busy)return;
  if(!editor.fields.name.trim()){fail('validation');return;}
  const finishUpdate=data.beginRowUpdate(editor.id);
  setBusy(true);setNotice('');play('submit');
  try{
   const result=await window.edict?.origins.save({id:editor.id,fields:editor.fields});
   if(!alive.current)return;
   if(result?.ok){data.upsert([result.data]);setEditor(null);setNotice('Origem salva.');play('success');}else fail(result?.code??'unavailable');
  }catch{if(alive.current)fail('unavailable');}
  finally{finishUpdate();if(alive.current)setBusy(false);}
 }
 async function setStatus(row:Origin){
  if(busy)return;
  const finishUpdate=data.beginRowUpdate(row.id);
  setBusy(true);setNotice('');
  try{
   const result=await window.edict?.origins.setStatus({id:row.id,status:row.status==='active'?'inactive':'active'});
   if(!alive.current)return;
   if(result?.ok){if(result.data)data.upsert([result.data]);else data.remove(row.id);setNotice(result.data?.status==='active'?'Origem ativada.':'Origem inativada.');play('success');}
   else fail(result?.code??'unavailable');
  }catch{if(alive.current)fail('unavailable');}
  finally{finishUpdate();if(alive.current)setBusy(false);}
 }
 async function remove(){
  if(!deleting||busy)return;
  const finishUpdate=data.beginRowUpdate(deleting.id);
  setBusy(true);setNotice('');
  try{
   const result=await window.edict?.origins.remove({id:deleting.id});
   if(!alive.current)return;
   if(result?.ok){data.remove(deleting.id);setDeleting(null);setNotice('Origem excluída.');play('success');}else fail(result?.code??'unavailable');
  }catch{if(alive.current)fail('unavailable');}
  finally{finishUpdate();if(alive.current)setBusy(false);}
 }
 const renderers:Record<typeof originsTableColumns[number]['key'],TableColumn<Origin>['render']>={
  name:row=>row.name,user:row=>row.user?.name??'—',description:row=>row.description??'—',
  actions:row=><TableRowActions>
   <Button iconOnly size="sm" label={`Editar ${row.name}`} icon="edit" variant="blue-hover" disabled={busy} onClick={()=>{setEditor({id:row.id,fields:{name:row.name,user_id:row.user?.id??null,description:row.description},user:row.user});setNotice('');play('tap');}}/>
   <Button iconOnly size="sm" label={`${row.status==='active'?'Inativar':'Ativar'} ${row.name}`} icon={row.status==='active'?'pause':'play'} variant={row.status==='active'?'danger-hover':'blue-hover'} disabled={busy} onClick={()=>void setStatus(row)}/>
   {<Button iconOnly size="sm" label={`Excluir ${row.name}`} icon="trash" variant="danger-hover" disabled={busy} onClick={()=>{setDeleting(row);setNotice('');}}/>}
  </TableRowActions>,
 };
 const columns=originsTableColumns.map(column=>({...column,render:renderers[column.key]}));
 return <>
  <DataTable updatingRows={data.updatingRows} cacheKey={data.cacheKey} label="Origens" columns={columns} rows={data.rows} rowKey={row=>row.id} loading={data.loading} hasMore={data.hasMore} error={data.error} onLoadMore={()=>void data.loadMore()}
   emptyMessage={Object.values(filters).some(Boolean)?'Nenhuma origem encontrada para estes filtros.':'Nenhuma origem cadastrada.'}
   actions={<><TableFilters filters={definitions} disabled={busy} onApply={setFilters} onClear={()=>setFilters({})}/><Button iconOnly label="Nova origem" icon="plus" variant="primary" disabled={busy} onClick={()=>{setEditor({id:null,fields:{name:'',user_id:null,description:null},user:null});setNotice('');play('tap');}}/></>}/>
  <OriginModal editor={editor} busy={busy} loadUsers={loadUsers} onChange={setEditor} onSubmit={()=>void save()} onClose={()=>setEditor(null)}/>
  <OriginDeleteModal row={deleting} busy={busy} onConfirm={()=>void remove()} onClose={()=>setDeleting(null)}/>
 </>;
}
