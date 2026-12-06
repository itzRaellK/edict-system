import {toast} from '../toast';
import {useCallback,useEffect,useId,useRef,useState,type FormEvent} from 'react';
import type {CatalogKey,CatalogRow,CatalogFields,CatalogFailure,CatalogFilters} from '../../../shared/catalogs';
import {Button,FormInput,FormTextarea,IconButton} from '../../design-system/primitives';
import {Modal} from '../Modal';
import {StatusChip} from '../StatusChip';
import {useExperience} from '../../feedback/ExperienceProvider';
import {DataTable,TableRowActions,type TableColumn} from '../data/DataTable';
import {formatUpdatedAt} from '../data/TableStructure';
import {TableFilters,includesText,type FilterValues} from '../data/TableFilters';
import {useInfiniteData} from '../data/useInfiniteData';
import {catalogTableColumns,rolesTableColumns} from './table-layouts';
const labels:Record<CatalogKey,{plural:string;singular:string;add:string}>={
 sectors:{plural:'Setores',singular:'Setor',add:'Novo setor'},units:{plural:'Unidades',singular:'Unidade',add:'Nova unidade'},
 job_positions:{plural:'Cargos',singular:'Cargo',add:'Novo cargo'},contract_types:{plural:'Tipos de contratos',singular:'Tipo de contrato',add:'Novo tipo de contrato'},roles:{plural:'Papéis',singular:'Papel',add:'Novo papel'},
};
const messages:Record<CatalogFailure,string>={denied:'Seu papel não permite administrar estes cadastros.',validation:'Confira os campos preenchidos e as permissões selecionadas.',not_found:'Registro não encontrado.',conflict:'Já existe um registro com esse identificador.',in_use:'Este registro possui vínculos. Inative-o para preservar esses dados.',unavailable:'Não foi possível acessar os dados. Tente novamente.',failed:'Não foi possível concluir a operação.'};
const matches=(row:CatalogRow,filters:FilterValues)=>Object.entries(filters).every(([key,option])=>option===undefined||(key==='name'?includesText(row.name,option.value):row.status===option.value));
function useOptions(catalog:CatalogKey,field:'name'|'status'){
 return useCallback(async(search:string,offset:number)=>{const result=await window.edict?.catalogs.options({catalog,field,search,offset});if(!result?.ok)throw new Error(messages[result?.code??'unavailable']);return result.data;},[catalog,field]);
}
interface Editor {id:string|null;fields:CatalogFields}
export default function CatalogPage({catalog}:{catalog:CatalogKey}){
 const label=labels[catalog],formId=useId(),alive=useRef(false),{play}=useExperience();
 const [filters,setFilters]=useState<FilterValues>({}),[editor,setEditor]=useState<Editor|null>(null),[deleting,setDeleting]=useState<CatalogRow|null>(null);
 const [busy,setBusy]=useState(false),[error,setError]=useState('');
 // Confirmations and page errors go to the global toaster; errors inside an open modal stay in its form.
 const setNotice=(text:string)=>{if(text)toast.success(text);};
 useEffect(()=>{if(error&&!editor&&!deleting)toast.error(error);},[error]); // Only when the error changes: an error shown in a modal does not reappear when it closes.
 useEffect(()=>{alive.current=true;return()=>{alive.current=false;};},[]);
 const loader=useCallback(async(after:string|null)=>{
  const selected=Object.fromEntries(Object.entries(filters).flatMap(([key,option])=>option===undefined?[]:[[key,option.value]])) as CatalogFilters;
  const result=await window.edict?.catalogs.list({catalog,after,filters:selected});if(!result?.ok)throw new Error(messages[result?.code??'unavailable']);return result.data;
 },[catalog,filters]);
 const data=useInfiniteData(loader,true,row=>matches(row,filters));
 const loadStatus=useOptions(catalog,'status');
 function fail(code:CatalogFailure){setError(messages[code]);play('error');}
 function edit(row?:CatalogRow){setError('');setNotice('');setEditor({id:row?.id??null,fields:{name:row?.name??'',description:row?.description??null}});play('tap');}
 async function save(event:FormEvent){
  event.preventDefault();if(!editor||busy)return;setBusy(true);setError('');setNotice('');play('submit');
  try{
   const result=await window.edict?.catalogs.save({catalog,id:editor.id,fields:editor.fields});
   if(!alive.current)return;if(result?.ok){data.upsert([result.data]);setEditor(null);setNotice('Registro salvo.');play('success');}else fail(result?.code??'unavailable');
  }catch{if(alive.current)fail('unavailable');}finally{if(alive.current)setBusy(false);}
 }
 async function setStatus(row:CatalogRow){
  if(busy)return;setBusy(true);setError('');setNotice('');
  try{const result=await window.edict?.catalogs.setStatus({catalog,id:row.id,status:row.status==='active'?'inactive':'active'});if(!alive.current)return;if(result?.ok){if(result.data)data.upsert([result.data]);else data.remove(row.id);setNotice('Status atualizado.');play('success');}else fail(result?.code??'unavailable');}catch{if(alive.current)fail('unavailable');}finally{if(alive.current)setBusy(false);}
 }
 async function remove(){
  if(!deleting||busy)return;setBusy(true);setError('');setNotice('');
  try{const result=await window.edict?.catalogs.remove({catalog,id:deleting.id});if(!alive.current)return;if(result?.ok){data.remove(deleting.id);setDeleting(null);setNotice('Registro excluído.');play('success');}else fail(result?.code??'unavailable');}catch{if(alive.current)fail('unavailable');}finally{if(alive.current)setBusy(false);}
 }
 const renderers:Record<typeof catalogTableColumns[number]['key']|typeof rolesTableColumns[number]['key'],TableColumn<CatalogRow>['render']>={name:row=>row.name,description:row=>row.description??'—',status:row=><StatusChip status={row.status}/>,updated_at:row=>formatUpdatedAt(row.updated_at),actions:row=>{
  return <TableRowActions><IconButton size="sm" icon="edit" variant="blue-hover" label={`Editar ${row.name}`} disabled={busy} onClick={()=>edit(row)}/><IconButton size="sm" icon={row.status==='active'?'pause':'play'} variant={row.status==='active'?'danger-hover':'blue-hover'} label={`${row.status==='active'?'Inativar':'Ativar'} ${row.name}`} disabled={busy} onClick={()=>void setStatus(row)}/><IconButton size="sm" icon="trash" variant="danger-hover" label={`Excluir ${row.name}`} disabled={busy} onClick={()=>{setError('');setNotice('');setDeleting(row);}}/></TableRowActions>;
 }};
 const columns=(catalog==='roles'?rolesTableColumns:catalogTableColumns).map(column=>({...column,render:renderers[column.key]}));
 return <>
  <DataTable label={label.plural} columns={columns} rows={data.rows} rowKey={row=>row.id} loading={data.loading} hasMore={data.hasMore} error={data.error} onLoadMore={()=>void data.loadMore()} emptyMessage={Object.values(filters).some(option=>option!==undefined)?'Nenhum registro encontrado para estes filtros.':'Nenhum registro cadastrado.'} actions={<><TableFilters filters={[{key:'name',kind:'text',label:'Nome',selected:filters.name},{key:'status',label:'Status',selected:filters.status,loadOptions:loadStatus}]} disabled={busy} onApply={setFilters} onClear={()=>setFilters({})}/><IconButton label={label.add} icon="plus" className="settings-add" disabled={busy} onClick={()=>edit()}/></>}/>
 <Modal open={!!editor} size="fields" title={label.singular} busy={busy} onClose={()=>{setEditor(null);setError('');}} footer={<><Button variant="text" disabled={busy} onClick={()=>{setEditor(null);setError('');}}>Cancelar</Button><Button type="submit" form={formId} disabled={busy}>{busy?'Salvando…':'Salvar'}</Button></>}>
 {editor&&<form id={formId} className="modal-form" aria-label={editor.id?`Editar ${label.singular}`:label.add} onSubmit={save}>
  <FormInput label="Nome" data-modal-autofocus="" required maxLength={120} autoComplete="off" value={editor.fields.name} disabled={busy} onChange={event=>setEditor({...editor,fields:{...editor.fields,name:event.target.value}})}/>

  <FormTextarea label="Descrição" rows={4} maxLength={4096} autoComplete="off" value={editor.fields.description??''} disabled={busy} onChange={event=>setEditor({...editor,fields:{...editor.fields,description:event.target.value||null}})}/>
  {error&&<p className="settings-error" role="alert">{error}</p>}
 </form>}
 </Modal>
 <Modal open={!!deleting} size="confirm" title={`Excluir ${label.singular.toLocaleLowerCase('pt-BR')}?`} busy={busy} onClose={()=>{setDeleting(null);setError('');}} footer={<><Button variant="text" disabled={busy} onClick={()=>{setDeleting(null);setError('');}}>Cancelar</Button><Button variant="danger" disabled={busy} onClick={()=>void remove()}>Excluir definitivamente</Button></>}><p>{deleting?.name}</p>{error&&<p className="settings-error" role="alert">{error}</p>}</Modal>
 </>;
}
