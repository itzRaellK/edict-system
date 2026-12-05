import {useTimedNotice} from '../useTimedNotice';
import {useCallback,useEffect,useId,useRef,useState,type FormEvent} from 'react';
import {canManageSettings,type UserProfile} from '../../../shared/profile';
import type {CatalogKey,CatalogRow,CatalogFields,CatalogFailure,CatalogFilters} from '../../../shared/catalogs';
import {Button,FormInput,FormTextarea,IconButton} from '../../design-system/primitives';
import {Modal} from '../Modal';
import {StatusChip} from '../StatusChip';
import {useExperience} from '../../feedback/ExperienceProvider';
import {DataTable,TableRowActions,type TableColumn} from '../data/DataTable';
import {TableFilters,type FilterValues} from '../data/TableFilters';
import {useInfiniteData} from '../data/useInfiniteData';
import {catalogTableColumns,rolesTableColumns} from './table-layouts';
import {RolePermissions,type PermissionDraft} from './RolePermissions';
const labels:Record<CatalogKey,{plural:string;singular:string;add:string}>={
 sectors:{plural:'Setores',singular:'Setor',add:'Novo setor'},units:{plural:'Unidades',singular:'Unidade',add:'Nova unidade'},
 job_positions:{plural:'Cargos',singular:'Cargo',add:'Novo cargo'},contract_types:{plural:'Tipos de contratos',singular:'Tipo de contrato',add:'Novo tipo de contrato'},roles:{plural:'Papéis',singular:'Papel',add:'Novo papel'},
};
const messages:Record<CatalogFailure,string>={denied:'Seu papel não permite administrar estes cadastros.',validation:'Confira os campos preenchidos e as permissões selecionadas.',not_found:'Registro não encontrado.',conflict:'Já existe um registro com esse identificador.',in_use:'Este registro possui vínculos. Inative-o para preservar esses dados.',protected_admin_role:'O papel administrador deve manter seu código e permanecer ativo.',unavailable:'Não foi possível acessar os dados. Tente novamente.',failed:'Não foi possível concluir a operação.'};
const matches=(row:CatalogRow,filters:FilterValues)=>Object.entries(filters).every(([key,option])=>option===undefined||row[key as 'name'|'status']===option.value);
function useOptions(catalog:CatalogKey,field:'name'|'status'){
 return useCallback(async(search:string,offset:number)=>{const result=await window.edict?.catalogs.options({catalog,field,search,offset});if(!result?.ok)throw new Error(messages[result?.code??'unavailable']);return result.data;},[catalog,field]);
}
interface Editor {id:string|null;protected:boolean;fields:CatalogFields;permissions:PermissionDraft}
export default function CatalogPage({profile,catalog}:{profile:UserProfile;catalog:CatalogKey}){
 const allowed=canManageSettings(profile);
 const label=labels[catalog],formId=useId(),alive=useRef(false),{play}=useExperience();
 const [filters,setFilters]=useState<FilterValues>({}),[editor,setEditor]=useState<Editor|null>(null),[deleting,setDeleting]=useState<CatalogRow|null>(null);
 const [busy,setBusy]=useState(false),[error,setError]=useState('');
 const [notice,setNotice]=useTimedNotice();
 useEffect(()=>{alive.current=true;return()=>{alive.current=false;};},[]);
 useEffect(()=>{if(!allowed){setEditor(null);setDeleting(null);setNotice('');setError('');}},[allowed]);
 const loader=useCallback(async(after:string|null)=>{
  const selected=Object.fromEntries(Object.entries(filters).flatMap(([key,option])=>option===undefined?[]:[[key,option.value]])) as CatalogFilters;
  const result=await window.edict?.catalogs.list({catalog,after,filters:selected});if(!result?.ok)throw new Error(messages[result?.code??'unavailable']);return result.data;
 },[catalog,filters]);
 // Inactive records are visible and filterable only by admin.
 const data=useInfiniteData(loader,allowed,row=>(profile.isAdmin||row.status==='active')&&matches(row,filters));
 const loadName=useOptions(catalog,'name'),loadStatus=useOptions(catalog,'status');
 function fail(code:CatalogFailure){setError(messages[code]);play('error');}
 function edit(row?:CatalogRow){setError('');setNotice('');setEditor({id:row?.id??null,protected:catalog==='roles'&&row?.code==='admin',fields:{name:row?.name??'',description:row?.description??null},permissions:{}});play('tap');}
 async function save(event:FormEvent){
  event.preventDefault();if(!editor||busy)return;setBusy(true);setError('');setNotice('');play('submit');
  const changes=Object.entries(editor.permissions);
  try{
   const result=await window.edict?.catalogs.save({catalog,id:editor.id,fields:editor.fields,...(catalog==='roles'?{permissions:{add:changes.filter(([,item])=>item.enabled).map(([id])=>id),remove:changes.filter(([,item])=>!item.enabled).map(([id])=>id)}}:{})});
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
 const renderers:Record<typeof catalogTableColumns[number]['key']|typeof rolesTableColumns[number]['key'],TableColumn<CatalogRow>['render']>={name:row=>row.name,description:row=>row.description??'—',status:row=><StatusChip status={row.status}/>,updated_at:row=>new Date(row.updated_at).toLocaleString('pt-BR'),actions:row=>{
  const protectedRole=catalog==='roles'&&row.code==='admin';
  return <TableRowActions><IconButton size="sm" icon="edit" variant="blue-hover" label={`Editar ${row.name}`} disabled={busy||protectedRole&&!profile.isAdmin} onClick={()=>edit(row)}/><IconButton size="sm" icon={row.status==='active'?'pause':'play'} variant={row.status==='active'?'danger-hover':'blue-hover'} label={`${row.status==='active'?'Inativar':'Ativar'} ${row.name}`} title={protectedRole?'Papel administrador protegido':undefined} disabled={busy||protectedRole} onClick={()=>void setStatus(row)}/>{profile.isAdmin&&<IconButton size="sm" icon="trash" variant="danger-hover" label={`Excluir ${row.name}`} title={protectedRole?'Papel administrador protegido':undefined} disabled={busy||protectedRole} onClick={()=>{setError('');setNotice('');setDeleting(row);}}/>}</TableRowActions>;
 }};
 const columns=(catalog==='roles'?rolesTableColumns:catalogTableColumns).map(column=>({...column,render:renderers[column.key]}));
 return <>{!allowed?<p className="settings-access" role="status">{messages.denied}</p>:<>
  {error&&!editor&&!deleting&&<p className="settings-error settings-feedback" role="alert">{error}</p>}{notice&&<p className="settings-notice settings-feedback" role="status">{notice}</p>}
  <DataTable label={label.plural} columns={columns} rows={data.rows} rowKey={row=>row.id} loading={data.loading} hasMore={data.hasMore} error={data.error} onLoadMore={()=>void data.loadMore()} emptyMessage={Object.values(filters).some(option=>option!==undefined)?'Nenhum registro encontrado para estes filtros.':'Nenhum registro cadastrado.'} actions={<><TableFilters filters={[{key:'name',label:'Nome',selected:filters.name,loadOptions:loadName},...(profile.isAdmin?[{key:'status',label:'Status',selected:filters.status,loadOptions:loadStatus}]:[])]} disabled={busy} onApply={setFilters} onClear={()=>setFilters({})}/><IconButton label={label.add} icon="plus" className="settings-add" disabled={busy} onClick={()=>edit()}/></>}/>
 </>}
 <Modal open={!!editor} size={catalog==='roles'?'form':'fields'} title={label.singular} busy={busy} onClose={()=>{setEditor(null);setError('');}} footer={<><Button variant="text" disabled={busy} onClick={()=>{setEditor(null);setError('');}}>Cancelar</Button><Button type="submit" form={formId} disabled={busy}>{busy?'Salvando…':'Salvar'}</Button></>}>
 {editor&&<form id={formId} className="modal-form" aria-label={editor.id?`Editar ${label.singular}`:label.add} onSubmit={save}>
  <FormInput label="Nome" data-modal-autofocus="" required maxLength={120} autoComplete="off" value={editor.fields.name} disabled={busy} onChange={event=>setEditor({...editor,fields:{...editor.fields,name:event.target.value}})}/>

  <FormTextarea label="Descrição" rows={4} maxLength={4096} autoComplete="off" value={editor.fields.description??''} disabled={busy} onChange={event=>setEditor({...editor,fields:{...editor.fields,description:event.target.value||null}})}/>
  {catalog==='roles'&&<RolePermissions roleId={editor.id} allPermissions={editor.protected} disabled={busy} changes={editor.permissions} onChange={permissions=>setEditor({...editor,permissions})}/>}
  {error&&<p className="settings-error" role="alert">{error}</p>}
 </form>}
 </Modal>
 <Modal open={!!deleting} size="confirm" title={`Excluir ${label.singular.toLocaleLowerCase('pt-BR')}?`} busy={busy} onClose={()=>{setDeleting(null);setError('');}} footer={<><Button variant="text" disabled={busy} onClick={()=>{setDeleting(null);setError('');}}>Cancelar</Button><Button variant="danger" disabled={busy} onClick={()=>void remove()}>Excluir definitivamente</Button></>}><p>{deleting?.name}</p>{error&&<p className="settings-error" role="alert">{error}</p>}</Modal>
 </>;
}
