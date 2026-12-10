import {useCallback,useEffect,useId,useRef,useState,type FormEvent} from 'react';
import {originsTableColumns} from './table-layouts';
import type {UserProfile,ProfileReference} from '../../../shared/profile';
import type {ClientFailure,Origin,OriginFields} from '../../../shared/clients';
import {Button,FormInput,FormTextarea,IconButton} from '../../design-system/primitives';
import {useExperience} from '../../feedback/ExperienceProvider';
import {Modal} from '../Modal';
import {DataTable,TableRowActions,type TableColumn} from '../data/DataTable';
import {TableFilters,includesText,type FilterDefinition} from '../data/TableFilters';
import {SearchableSelect,type SelectedOption} from '../data/SearchableSelect';
import {useInfiniteData} from '../data/useInfiniteData';
import {toast} from '../toast';

const messages:Record<ClientFailure,string>={
 denied:'Seu papel não permite administrar origens.',validation:'Informe o nome da origem.',not_found:'Origem não encontrada. Atualize a lista.',
 conflict:'Já existe uma origem com esse nome.',document_exists:'Já existe uma origem com esse nome.',in_use:'Esta origem está vinculada a leads ou clientes. Inative-a para preservar esses vínculos.',
 unavailable:'Não foi possível acessar as origens. Tente novamente.',failed:'Não foi possível concluir a operação.',
};
const statusOptions=[{value:'active',label:'Ativo'},{value:'inactive',label:'Inativo'}];
interface Editor {id:string|null;fields:OriginFields;user:ProfileReference|null}

export default function OriginsList({profile}:{profile:UserProfile}){
 const [filters,setFilters]=useState<Record<string,SelectedOption|undefined>>({});
 const [editor,setEditor]=useState<Editor|null>(null),[deleting,setDeleting]=useState<Origin|null>(null);
 const [busy,setBusy]=useState(false),[error,setError]=useState('');
 // Confirmations and page errors go to the global toaster; errors inside an open modal stay in its form.
 const setNotice=(text:string)=>{if(text)toast.success(text);};
 useEffect(()=>{if(error&&!editor&&!deleting)toast.error(error);},[error]); // Only when the error changes: an error shown in a modal does not reappear when it closes.
 const alive=useRef(false),formId=useId(),{play}=useExperience();
 useEffect(()=>{alive.current=true;return()=>{alive.current=false;};},[]);
 const loader=useCallback(async(after:string|null)=>{
  const selected=Object.fromEntries(Object.entries(filters).flatMap(([key,option])=>option?[[key,option.value]]:[]));
  const result=await window.edict?.origins.list({after,filters:selected});
  if(!result?.ok)throw new Error(messages[result?.code??'unavailable']);
  return result.data;
 },[filters]);
 const data=useInfiniteData(loader,true,row=>(!filters.search||includesText(row.name,filters.search.value))&&(!filters.user||(row.user?.id??null)===filters.user.value)&&(!filters.status||row.status===filters.status.value));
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
 function fail(code:ClientFailure){setError(messages[code]);play('error');}
 async function save(event:FormEvent){
  event.preventDefault();if(!editor||busy)return;
  if(!editor.fields.name.trim()){fail('validation');return;}
  setBusy(true);setError('');setNotice('');play('submit');
  try{
   const result=await window.edict?.origins.save({id:editor.id,fields:editor.fields});
   if(!alive.current)return;
   if(result?.ok){data.upsert([result.data]);setEditor(null);setNotice('Origem salva.');play('success');}else fail(result?.code??'unavailable');
  }catch{if(alive.current)fail('unavailable');}
  finally{if(alive.current)setBusy(false);}
 }
 async function setStatus(row:Origin){
  if(busy)return;setBusy(true);setError('');setNotice('');
  try{
   const result=await window.edict?.origins.setStatus({id:row.id,status:row.status==='active'?'inactive':'active'});
   if(!alive.current)return;
   if(result?.ok){if(result.data)data.upsert([result.data]);else data.remove(row.id);setNotice(result.data?.status==='active'?'Origem ativada.':'Origem inativada.');play('success');}
   else fail(result?.code??'unavailable');
  }catch{if(alive.current)fail('unavailable');}
  finally{if(alive.current)setBusy(false);}
 }
 async function remove(){
  if(!deleting||busy)return;setBusy(true);setError('');setNotice('');
  try{
   const result=await window.edict?.origins.remove({id:deleting.id});
   if(!alive.current)return;
   if(result?.ok){data.remove(deleting.id);setDeleting(null);setNotice('Origem excluída.');play('success');}else fail(result?.code??'unavailable');
  }catch{if(alive.current)fail('unavailable');}
  finally{if(alive.current)setBusy(false);}
 }
 const renderers:Record<typeof originsTableColumns[number]['key'],TableColumn<Origin>['render']>={
  name:row=>row.name,user:row=>row.user?.name??'—',description:row=>row.description??'—',
  actions:row=><TableRowActions>
   <IconButton size="sm" label={`Editar ${row.name}`} icon="edit" variant="blue-hover" disabled={busy} onClick={()=>{setEditor({id:row.id,fields:{name:row.name,user_id:row.user?.id??null,description:row.description},user:row.user});setError('');setNotice('');play('tap');}}/>
   <IconButton size="sm" label={`${row.status==='active'?'Inativar':'Ativar'} ${row.name}`} icon={row.status==='active'?'pause':'play'} variant={row.status==='active'?'danger-hover':'blue-hover'} disabled={busy} onClick={()=>void setStatus(row)}/>
   {<IconButton size="sm" label={`Excluir ${row.name}`} icon="trash" variant="danger-hover" disabled={busy} onClick={()=>{setDeleting(row);setError('');setNotice('');}}/>}
  </TableRowActions>,
 };
 const columns=originsTableColumns.map(column=>({...column,render:renderers[column.key]}));
 return <>
  <DataTable label="Origens" columns={columns} rows={data.rows} rowKey={row=>row.id} loading={data.loading} hasMore={data.hasMore} error={data.error} onLoadMore={()=>void data.loadMore()}
   emptyMessage={Object.values(filters).some(Boolean)?'Nenhuma origem encontrada para estes filtros.':'Nenhuma origem cadastrada.'}
   actions={<><TableFilters filters={definitions} disabled={busy} onApply={setFilters} onClear={()=>setFilters({})}/><IconButton label="Nova origem" icon="plus" className="settings-add" disabled={busy} onClick={()=>{setEditor({id:null,fields:{name:'',user_id:null,description:null},user:null});setError('');setNotice('');play('tap');}}/></>}/>
  <Modal open={!!editor} title="Origem" size="fields-select" busy={busy} onClose={()=>setEditor(null)} footer={<><Button variant="text" disabled={busy} onClick={()=>setEditor(null)}>Cancelar</Button><Button type="submit" form={formId} disabled={busy}>{busy?'Salvando…':'Salvar'}</Button></>}>
   {editor&&<form id={formId} className="modal-form" aria-label={editor.id?'Editar origem':'Nova origem'} onSubmit={save}>
    <FormInput label="Nome" required maxLength={120} autoFocus data-modal-autofocus="" autoComplete="off" disabled={busy} value={editor.fields.name} onChange={event=>setEditor({...editor,fields:{...editor.fields,name:event.target.value}})}/>
    <SearchableSelect label="Usuário vinculado" disabled={busy} selected={editor.user?{value:editor.user.id,label:editor.user.name}:undefined} loadOptions={loadUsers}
     onChange={option=>setEditor({...editor,fields:{...editor.fields,user_id:option?.value??null},user:option?.value?{id:option.value,name:option.label}:null})}/>
    <FormTextarea label="Descrição" rows={4} maxLength={3000} autoComplete="off" disabled={busy} value={editor.fields.description??''} onChange={event=>setEditor({...editor,fields:{...editor.fields,description:event.target.value||null}})}/>
    {error&&<p className="settings-error" role="alert">{error}</p>}
   </form>}
  </Modal>
  <Modal open={!!deleting} size="confirm" title="Excluir origem?" busy={busy} onClose={()=>setDeleting(null)} footer={<><Button variant="text" disabled={busy} onClick={()=>setDeleting(null)}>Cancelar</Button><Button variant="danger" disabled={busy} onClick={()=>void remove()}>Excluir definitivamente</Button></>}>
   <p>{deleting?.name}</p><p>A origem será excluída permanentemente.</p>{error&&<p className="settings-error" role="alert">{error}</p>}
  </Modal>
 </>;
}
