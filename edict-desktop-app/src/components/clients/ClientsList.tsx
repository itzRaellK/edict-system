import {useCallback,useEffect,useRef,useState} from 'react';
import {clientsTableColumns} from './table-layouts';
import type {UserProfile} from '../../../shared/profile';
import {clientSearch,emptyClientFields,formatDocument,type Client,type ClientFailure,type ClientFilterOption,type ClientFilters} from '../../../shared/clients';
import {Button} from '../../design-system/primitives';
import {useExperience} from '../../feedback/ExperienceProvider';
import {DataTable,TableRowActions,type TableColumn} from '../data/DataTable';
import {TableFilters,includesText,type FilterDefinition} from '../data/TableFilters';
import {periodDefinitions,readPeriod,withoutPeriod} from '../data/period-filter';
import {inPeriod} from '../../../shared/period';
import type {SelectedOption} from '../data/SearchableSelect';
import {useInfiniteData} from '../data/useInfiniteData';
import {useViewState} from '../data/session-cache';
import {toast} from '../toast';
import {ClientDeleteModal} from './ClientDeleteModal';
import {clientMessages,editorFromClient,ownOrigin,type ClientEditor} from './ClientFields';
import {ClientModal} from './ClientModal';
import {TaskCreateModal,type TaskTarget} from '../tasks/TaskCreateModal';

const statusOptions=[{value:'active',label:'Ativo'},{value:'inactive',label:'Inativo'}];
function readFilters(selected:Record<string,SelectedOption|undefined>):ClientFilters {
 return {...Object.fromEntries(Object.entries(withoutPeriod(selected)).filter(([,option])=>option!==undefined).map(([key,option])=>[key,option!.value])),...readPeriod(selected)};
}
function searchMatches(row:Client,text:string){
 const [term,[column]]=clientSearch(text);
 return column==='document'?row.document.includes(term):includesText(row.name,term);
}
function matches(row:Client,selected:Record<string,SelectedOption|undefined>){
 return inPeriod(row.created_at,readPeriod(selected))&&Object.entries(withoutPeriod(selected)).every(([key,option])=>option===undefined||(key==='search'?searchMatches(row,option.value??''):(key==='origin'?row.origin?.id??null:key==='status'?row.status:row[key as 'neighborhood'|'city'])===option.value));
}

export default function ClientsList({profile,onOpenFolder,onOpenCases,onOpenContext}:{profile:UserProfile;onOpenFolder(client:Client):void;onOpenCases(client:Client):void;onOpenContext(client:Client):void}){
 const [filters,setFilters]=useViewState<Record<string,SelectedOption|undefined>>('clients:filters',{});
 const [editor,setEditor]=useState<ClientEditor|null>(null),[editorLoading,setEditorLoading]=useState<Client|null>(null),[deleting,setDeleting]=useState<Client|null>(null);
 const [busy,setBusy]=useState(false),[task,setTask]=useState<TaskTarget|null>(null);
 const setNotice=(text:string)=>{if(text)toast.success(text);};
 const alive=useRef(false),editorRequest=useRef(0),{play}=useExperience();
 useEffect(()=>{alive.current=true;return()=>{alive.current=false;};},[]);
 const loader=useCallback(async(after:string|null)=>{
  const result=await window.edict?.clients.list({after,filters:readFilters(filters)});
  if(!result?.ok)throw new Error(clientMessages[result?.code??'unavailable']);
  return result.data;
 },[filters]);
 const data=useInfiniteData(loader,{key:['clients',readFilters(filters)],matches:row=>matches(row,filters)});
 const filterOptions=(field:ClientFilterOption)=>async(search:string,offset:number)=>{
  const result=await window.edict?.clients.options({field,purpose:'filter',search,offset});
  if(!result?.ok)throw new Error(clientMessages[result?.code??'unavailable']);
  return result.data;
 };
 const loadNeighborhoods=useCallback(filterOptions('neighborhood'),[]);
 const loadCities=useCallback(filterOptions('city'),[]),loadOrigins=useCallback(filterOptions('origin'),[]);
 const loadStatus=useCallback(async()=>({options:statusOptions,nextOffset:null}),[]);
 const definitions:FilterDefinition[]=[
  {key:'search',kind:'text',label:'Nome ou CPF/CNPJ',selected:filters.search},
  {key:'neighborhood',label:'Bairro',selected:filters.neighborhood,loadOptions:loadNeighborhoods},
  {key:'city',label:'Cidade',selected:filters.city,loadOptions:loadCities},
  {key:'origin',label:'Origem',selected:filters.origin,loadOptions:loadOrigins},
  {key:'status',label:'Status',selected:filters.status,loadOptions:loadStatus},
  ...periodDefinitions(filters),
 ];
 function fail(code:ClientFailure){toast.error(clientMessages[code]);play('error');}
 async function create(){
  const request=++editorRequest.current;setNotice('');play('tap');
  setEditor({id:null,fields:emptyClientFields(profile.unit.id),refs:{unit_id:profile.unit}});
  const origin=await ownOrigin(profile.id);
  if(alive.current&&request===editorRequest.current&&origin)setEditor(current=>current&&!current.id&&!current.fields.origin_id?{...current,fields:{...current.fields,origin_id:origin.id},refs:{...current.refs,origin_id:origin}}:current);
 }
 async function edit(row:Client){
  if(busy||editorLoading)return;
  const request=++editorRequest.current;setEditor(null);setEditorLoading(row);setNotice('');play('tap');
  try{
   const result=await window.edict?.clients.get({id:row.id});
   if(!alive.current||request!==editorRequest.current)return;
   if(result?.ok)setEditor(editorFromClient(result.data));else fail(result?.code??'unavailable');
  }catch{if(alive.current&&request===editorRequest.current)fail('unavailable');}
  finally{if(alive.current&&request===editorRequest.current)setEditorLoading(null);}
 }
 function close(){editorRequest.current++;setEditor(null);setEditorLoading(null);}
 async function setStatus(row:Client){
  if(busy)return;
  const finishUpdate=data.beginRowUpdate(row.id);
  setBusy(true);setNotice('');
  try{
   const result=await window.edict?.clients.setStatus({id:row.id,status:row.status==='active'?'inactive':'active'});
   if(!alive.current)return;
   // An empty result means the client is no longer visible to this session.
   if(result?.ok){if(result.data)data.upsert([result.data]);else data.remove(row.id);setNotice(result.data?.status==='active'?'Cliente ativado.':'Cliente inativado.');play('success');}
   else fail(result?.code??'unavailable');
  }catch{if(alive.current)fail('unavailable');}
  finally{finishUpdate();if(alive.current)setBusy(false);}
 }
 const [removal,setRemoval]=useState<{id:string;documents:number|null}|null>(null);
 // The warning: irreversible, and the documents of the folder (when there are) go too, with the processes and context.
 const documentsGoing=removal&&removal.id===deleting?.id?removal.documents:null;
 async function remove(){
  if(!deleting||busy)return;
  const finishUpdate=data.beginRowUpdate(deleting.id);
  setBusy(true);setNotice('');
  try{
   const result=await window.edict?.clients.remove({id:deleting.id});
   if(!alive.current)return;
   if(result?.ok){data.remove(deleting.id);setDeleting(null);setNotice('Cliente excluído.');play('success');}
   else fail(result?.code??'unavailable');
  }catch{if(alive.current)fail('unavailable');}
  finally{finishUpdate();if(alive.current)setBusy(false);}
 }
 const renderers:Record<typeof clientsTableColumns[number]['key'],TableColumn<Client>['render']>={
  name:row=>row.name,document:row=>formatDocument(row.document,row.person_type),neighborhood:row=>row.neighborhood??'—',
  city:row=>row.city??'—',origin:row=>row.origin?.name??'—',
  actions:row=><TableRowActions>
   <Button iconOnly size="sm" label={`Documentos de ${row.name}`} icon="folder" variant="blue-hover" disabled={busy||!!editorLoading} onClick={()=>onOpenFolder(row)}/>
   <Button iconOnly size="sm" label={`Processos de ${row.name}`} icon="scale" variant="blue-hover" disabled={busy||!!editorLoading} onClick={()=>onOpenCases(row)}/>
   <Button iconOnly size="sm" label={`Nova tarefa para ${row.name}`} icon="tasks" variant="blue-hover" disabled={busy||!!editorLoading||row.status!=='active'} onClick={()=>{setTask({client:{id:row.id,name:row.name}});play('tap');}}/>
   <Button iconOnly size="sm" label={`Contexto de ${row.name}`} icon="list" variant="blue-hover" disabled={busy||!!editorLoading} onClick={()=>onOpenContext(row)}/>
   <Button iconOnly size="sm" label={`Editar ${row.name}`} icon="edit" variant="blue-hover" disabled={busy||!!editorLoading} onClick={()=>void edit(row)}/>
   <Button iconOnly size="sm" label={`${row.status==='active'?'Inativar':'Ativar'} ${row.name}`} icon={row.status==='active'?'pause':'play'} variant={row.status==='active'?'danger-hover':'blue-hover'} disabled={busy||!!editorLoading} onClick={()=>void setStatus(row)}/>
   {<Button iconOnly size="sm" label={`Excluir ${row.name}`} icon="trash" variant="danger-hover" disabled={busy||!!editorLoading} onClick={()=>{setDeleting(row);setRemoval(null);setNotice('');
    // What goes with the client is read now, to show before the person confirms.
    void window.edict?.clients.removal({id:row.id}).then(result=>{if(alive.current&&result?.ok)setRemoval({id:row.id,documents:result.data.documents});}).catch(()=>{});}}/>}
  </TableRowActions>,
 };
 const columns=clientsTableColumns.map(column=>({...column,render:renderers[column.key]}));
 return <>
  <DataTable updatingRows={data.updatingRows} cacheKey={data.cacheKey} label="Clientes" columns={columns} rows={data.rows} rowKey={row=>row.id} loading={data.loading} hasMore={data.hasMore} error={data.error} onLoadMore={()=>void data.loadMore()}
   emptyMessage={Object.values(filters).some(Boolean)?'Nenhum cliente encontrado para estes filtros.':'Nenhum cliente cadastrado neste mês.'}
   actions={<><TableFilters filters={definitions} disabled={busy} onApply={setFilters} onClear={()=>setFilters({})}/><Button iconOnly label="Novo cliente" icon="plus" variant="primary" disabled={busy||!!editorLoading} onClick={()=>void create()}/></>}/>
  <ClientModal beginRowUpdate={data.beginRowUpdate} editor={editor} loading={!!editorLoading} onChange={next=>setEditor(current=>current&&current.id===next.id?next:current)} onClose={close}
   onSaved={saved=>{data.upsert([saved]);setEditor(null);setNotice('Cliente salvo.');}}/>
  <TaskCreateModal target={task} onClose={()=>setTask(null)}/>
  <ClientDeleteModal row={deleting} documents={documentsGoing} busy={busy} onConfirm={()=>void remove()} onClose={()=>setDeleting(null)}/>
 </>;
}
