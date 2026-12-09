import {useCallback,useEffect,useRef,useState} from 'react';
import {clientsTableColumns} from './table-layouts';
import type {UserProfile} from '../../../shared/profile';
import {clientSearch,emptyClientFields,formatDocument,type Client,type ClientFailure,type ClientFilterOption,type ClientFilters} from '../../../shared/clients';
import {Button,IconButton} from '../../design-system/primitives';
import {useExperience} from '../../feedback/ExperienceProvider';
import {Modal} from '../Modal';
import {DataTable,TableRowActions,type TableColumn} from '../data/DataTable';
import {TableFilters,includesText,type FilterDefinition} from '../data/TableFilters';
import type {SelectedOption} from '../data/SearchableSelect';
import {useInfiniteData} from '../data/useInfiniteData';
import {toast} from '../toast';
import {ClientModal,clientMessages,editorFromClient,ownOrigin,type ClientEditor} from './ClientFields';

const statusOptions=[{value:'active',label:'Ativo'},{value:'inactive',label:'Inativo'}];
function readFilters(selected:Record<string,SelectedOption|undefined>):ClientFilters {
 return Object.fromEntries(Object.entries(selected).filter(([,option])=>option!==undefined).map(([key,option])=>[key,option!.value]));
}
function searchMatches(row:Client,text:string){
 const [term,[column]]=clientSearch(text);
 return column==='document'?row.document.includes(term):includesText(row.name,term);
}
function matches(row:Client,selected:Record<string,SelectedOption|undefined>){
 return Object.entries(selected).every(([key,option])=>option===undefined||(key==='search'?searchMatches(row,option.value??''):(key==='origin'?row.origin?.id??null:key==='status'?row.status:row[key as 'neighborhood'|'city'])===option.value));
}

export default function ClientsList({profile,onOpenFolder,onOpenCases,onOpenContext}:{profile:UserProfile;onOpenFolder(client:Client):void;onOpenCases(client:Client):void;onOpenContext(client:Client):void}){
 const [filters,setFilters]=useState<Record<string,SelectedOption|undefined>>({});
 const [editor,setEditor]=useState<ClientEditor|null>(null),[editorLoading,setEditorLoading]=useState<Client|null>(null),[deleting,setDeleting]=useState<Client|null>(null);
 const [busy,setBusy]=useState(false),[error,setError]=useState('');
 // Confirmations and page errors go to the global toaster; errors inside an open modal stay in its form.
 const setNotice=(text:string)=>{if(text)toast.success(text);};
 useEffect(()=>{if(error&&!deleting)toast.error(error);},[error]); // Only when the error changes: an error shown in a modal does not reappear when it closes.
 const alive=useRef(false),editorRequest=useRef(0),{play}=useExperience();
 useEffect(()=>{alive.current=true;return()=>{alive.current=false;};},[]);
 const loader=useCallback(async(after:string|null)=>{
  const result=await window.edict?.clients.list({after,filters:readFilters(filters)});
  if(!result?.ok)throw new Error(clientMessages[result?.code??'unavailable']);
  return result.data;
 },[filters]);
 const data=useInfiniteData(loader,true,row=>matches(row,filters));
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
 ];
 function fail(code:ClientFailure){setError(clientMessages[code]);play('error');}
 async function create(){
  const request=++editorRequest.current;setError('');setNotice('');play('tap');
  setEditor({id:null,fields:emptyClientFields(profile.unit.id),refs:{unit_id:profile.unit}});
  const origin=await ownOrigin(profile.id);
  if(alive.current&&request===editorRequest.current&&origin)setEditor(current=>current&&!current.id&&!current.fields.origin_id?{...current,fields:{...current.fields,origin_id:origin.id},refs:{...current.refs,origin_id:origin}}:current);
 }
 async function edit(row:Client){
  if(busy||editorLoading)return;
  const request=++editorRequest.current;setEditor(null);setEditorLoading(row);setError('');setNotice('');play('tap');
  try{
   const result=await window.edict?.clients.get({id:row.id});
   if(!alive.current||request!==editorRequest.current)return;
   if(result?.ok)setEditor(editorFromClient(result.data));else fail(result?.code??'unavailable');
  }catch{if(alive.current&&request===editorRequest.current)fail('unavailable');}
  finally{if(alive.current&&request===editorRequest.current)setEditorLoading(null);}
 }
 function close(){editorRequest.current++;setEditor(null);setEditorLoading(null);}
 async function setStatus(row:Client){
  if(busy)return;setBusy(true);setError('');setNotice('');
  try{
   const result=await window.edict?.clients.setStatus({id:row.id,status:row.status==='active'?'inactive':'active'});
   if(!alive.current)return;
   // An empty result means the client is no longer visible to this session.
   if(result?.ok){if(result.data)data.upsert([result.data]);else data.remove(row.id);setNotice(result.data?.status==='active'?'Cliente ativado.':'Cliente inativado.');play('success');}
   else fail(result?.code??'unavailable');
  }catch{if(alive.current)fail('unavailable');}
  finally{if(alive.current)setBusy(false);}
 }
 const [removal,setRemoval]=useState<({id:string}&({documents:number;cases:number;interactions:number;demands:number}|{failed:true}))|null>(null);
 const removalSummary=removal&&removal.id===deleting?.id?('failed' in removal?'Não consegui conferir o que será apagado junto.':(()=>{
  const parts=([[removal.documents,'documento','documentos'],[removal.cases,'processo','processos'],[removal.interactions,'movimentação','movimentações'],[removal.demands,'demanda','demandas']] as const)
   .filter(([count])=>count>0).map(([count,one,many])=>count+' '+(count===1?one:many));
  return parts.length?'Apaga também: '+parts.join(', ')+'. O lead, se houver, continua.':'Só o cadastro será apagado.';
 })()):null;
 async function remove(){
  if(!deleting||busy)return;setBusy(true);setError('');setNotice('');
  try{
   const result=await window.edict?.clients.remove({id:deleting.id});
   if(!alive.current)return;
   if(result?.ok){data.remove(deleting.id);setDeleting(null);setNotice('Cliente excluído.');play('success');}
   else fail(result?.code??'unavailable');
  }catch{if(alive.current)fail('unavailable');}
  finally{if(alive.current)setBusy(false);}
 }
 const renderers:Record<typeof clientsTableColumns[number]['key'],TableColumn<Client>['render']>={
  name:row=>row.name,document:row=>formatDocument(row.document,row.person_type),neighborhood:row=>row.neighborhood??'—',
  city:row=>row.city??'—',origin:row=>row.origin?.name??'—',
  actions:row=><TableRowActions>
   <IconButton size="sm" label={`Documentos de ${row.name}`} icon="folder" variant="blue-hover" disabled={busy||!!editorLoading} onClick={()=>onOpenFolder(row)}/>
   <IconButton size="sm" label={`Processos de ${row.name}`} icon="scale" variant="blue-hover" disabled={busy||!!editorLoading} onClick={()=>onOpenCases(row)}/>
   <IconButton size="sm" label={`Contexto de ${row.name}`} icon="list" variant="blue-hover" disabled={busy||!!editorLoading} onClick={()=>onOpenContext(row)}/>
   <IconButton size="sm" label={`Editar ${row.name}`} icon="edit" variant="blue-hover" disabled={busy||!!editorLoading} onClick={()=>void edit(row)}/>
   <IconButton size="sm" label={`${row.status==='active'?'Inativar':'Ativar'} ${row.name}`} icon={row.status==='active'?'pause':'play'} variant={row.status==='active'?'danger-hover':'blue-hover'} disabled={busy||!!editorLoading} onClick={()=>void setStatus(row)}/>
   {<IconButton size="sm" label={`Excluir ${row.name}`} icon="trash" variant="danger-hover" disabled={busy||!!editorLoading} onClick={()=>{setDeleting(row);setRemoval(null);setError('');setNotice('');
    // What goes with the client is read now, to show before the person confirms.
    void window.edict?.clients.removal({id:row.id}).then(result=>{if(alive.current)setRemoval(result?.ok?{id:row.id,...result.data}:{id:row.id,failed:true});});}}/>}
  </TableRowActions>,
 };
 const columns=clientsTableColumns.map(column=>({...column,render:renderers[column.key]}));
 return <>
  <DataTable label="Clientes" columns={columns} rows={data.rows} rowKey={row=>row.id} loading={data.loading} hasMore={data.hasMore} error={data.error} onLoadMore={()=>void data.loadMore()}
   emptyMessage={Object.values(filters).some(Boolean)?'Nenhum cliente encontrado para estes filtros.':'Nenhum cliente cadastrado.'}
   actions={<><TableFilters filters={definitions} disabled={busy} onApply={setFilters} onClear={()=>setFilters({})}/><IconButton label="Novo cliente" icon="plus" className="settings-add" disabled={busy||!!editorLoading} onClick={()=>void create()}/></>}/>
  <ClientModal editor={editor} loading={!!editorLoading} onChange={next=>setEditor(current=>current&&current.id===next.id?next:current)} onClose={close}
   onSaved={saved=>{data.upsert([saved]);setEditor(null);setNotice('Cliente salvo.');}}/>
  <Modal open={!!deleting} size="short" title="Excluir cliente?" busy={busy} onClose={()=>setDeleting(null)} footer={<><Button variant="text" disabled={busy} onClick={()=>setDeleting(null)}>Cancelar</Button><Button variant="danger" disabled={busy||!removalSummary} onClick={()=>void remove()}>Excluir definitivamente</Button></>}>
   <p>{deleting?.name}</p><p>O cliente será excluído permanentemente.</p>
   {removalSummary?<p>{removalSummary}</p>:<p aria-live="polite">Conferindo o que será apagado junto…</p>}
   {error&&<p className="settings-error" role="alert">{error}</p>}
  </Modal>
 </>;
}
