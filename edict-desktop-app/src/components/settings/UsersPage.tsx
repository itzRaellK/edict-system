import {useTimedNotice} from '../useTimedNotice';
import {usersTableColumns} from './table-layouts';
import {useCallback,useEffect,useId,useRef,useState,type FormEvent} from 'react';
import {canManageSettings,type UserProfile} from '../../../shared/profile';
import {emptyUserFields,type ManagedUser,type UserFailure,type UserFilters,type UserOptionField} from '../../../shared/users';
import {Button,IconButton} from '../../design-system/primitives';
import {useExperience} from '../../feedback/ExperienceProvider';
import {Modal} from '../Modal';
import {StatusChip} from '../StatusChip';
import {DataTable,TableRowActions,type TableColumn} from '../data/DataTable';
import {TableFilters,type FilterDefinition} from '../data/TableFilters';
import type {SelectedOption} from '../data/SearchableSelect';
import {useInfiniteData} from '../data/useInfiniteData';
import {UserFields,UserFormSkeleton,editorFromUser,type UserEditor} from './UserFields';

const messages:Record<UserFailure,string>={
 denied:'Seu papel não permite administrar usuários.',validation:'Confira os campos e selecione unidade, setor e papel para o usuário ativo.',
 not_found:'Usuário não encontrado. Atualize a lista.',conflict:'Já existe um usuário ativo com esse e-mail corporativo.',
 in_use:'Este usuário possui registros vinculados. Inative o cadastro para preservar esses vínculos.',
 last_admin:'É necessário manter ao menos um administrador ativo com acesso.',
 email_mismatch:'O e-mail corporativo deve corresponder ao e-mail da conta de acesso vinculada.',
 unavailable:'Não foi possível acessar os usuários. Tente novamente.',failed:'Não foi possível concluir a operação.',
};
function readFilters(selected:Record<string,SelectedOption|undefined>):UserFilters {
 return Object.fromEntries(Object.entries(selected).filter(([,option])=>option!==undefined).map(([key,option])=>[key,option!.value]));
}
function matches(row:ManagedUser,selected:Record<string,SelectedOption|undefined>) {
 return Object.entries(selected).every(([key,option])=>option===undefined||(key==='name'?row.name:key==='status'?row.status:(row[key as 'unit'|'sector'|'role']?.id??null))===option.value);
}
function useOptions(field:UserOptionField){
 return useCallback(async(search:string,offset:number)=>{
  const result=await window.edict?.users.options({field,search,offset});
  if(!result?.ok)throw new Error(messages[result?.code??'unavailable']);
  return result.data;
 },[field]);
}
export default function UsersPage({profile}:{profile:UserProfile}){
 const allowed=canManageSettings(profile);
 const [filters,setFilters]=useState<Record<string,SelectedOption|undefined>>({});
 const [editorLoading,setEditorLoading]=useState<ManagedUser|null>(null);
 const editorRequest=useRef(0);
 const [editor,setEditor]=useState<UserEditor|null>(null),[deleting,setDeleting]=useState<ManagedUser|null>(null);
 const [busy,setBusy]=useState(false),[error,setError]=useState('');
 const [notice,setNotice]=useTimedNotice();
 const alive=useRef(false),formId=useId(),{play}=useExperience();
 useEffect(()=>{alive.current=true;return()=>{alive.current=false;};},[]);
 const loader=useCallback(async(after:string|null)=>{
  const result=await window.edict?.users.list({after,filters:readFilters(filters)});
  if(!result?.ok)throw new Error(messages[result?.code??'unavailable']);
  return result.data;
 },[filters]);
 // Inactive records are visible and filterable only by admin.
 const data=useInfiniteData(loader,allowed,row=>(profile.isAdmin||row.status==='active')&&matches(row,filters));
 const loadNames=useOptions('name'),loadUnits=useOptions('unit'),loadSectors=useOptions('sector'),loadRoles=useOptions('role'),loadStatuses=useOptions('status');
 const definitions:FilterDefinition[]=[
  {key:'name',label:'Nome',selected:filters.name,loadOptions:loadNames},
  {key:'unit',label:'Unidade',selected:filters.unit,loadOptions:loadUnits},
  {key:'sector',label:'Setor',selected:filters.sector,loadOptions:loadSectors},
  {key:'role',label:'Papel',selected:filters.role,loadOptions:loadRoles},
  ...(profile.isAdmin?[{key:'status',label:'Status',selected:filters.status,loadOptions:loadStatuses}]:[]),
 ];
 useEffect(()=>{if(!allowed){editorRequest.current++;setEditorLoading(null);setEditor(null);setDeleting(null);setError('');setNotice('');}},[allowed]);
 function fail(code:UserFailure){setError(messages[code]);play('error');}
 function closeEditor(){editorRequest.current++;setEditor(null);setEditorLoading(null);setError('');}
 async function edit(row:ManagedUser){
  if(busy||editorLoading)return;
  const request=++editorRequest.current;
  setEditor(null);setEditorLoading(row);setError('');setNotice('');play('tap');
  try{
   const result=await window.edict?.users.get({id:row.id});
   if(!alive.current||request!==editorRequest.current)return;
   if(result?.ok)setEditor(editorFromUser(result.data));else fail(result?.code??'unavailable');
  }catch{if(alive.current&&request===editorRequest.current)fail('unavailable');}
  finally{if(alive.current&&request===editorRequest.current)setEditorLoading(null);}
 }
 async function save(event:FormEvent){
  event.preventDefault();if(!editor||busy)return;
  if(editor.active&&(!editor.fields.unit_id||!editor.fields.sector_id||!editor.fields.role_id)){fail('validation');return;}
  setBusy(true);setError('');setNotice('');play('submit');
  try{
   const result=await window.edict?.users.save({id:editor.id,fields:editor.fields});
   if(!alive.current)return;
   if(result?.ok){data.upsert([result.data]);setEditor(null);setNotice('Usuário salvo.');play('success');}
   else fail(result?.code??'unavailable');
  }catch{if(alive.current)fail('unavailable');}
  finally{if(alive.current)setBusy(false);}
 }
 async function setStatus(row:ManagedUser){
  if(busy)return;setBusy(true);setError('');setNotice('');
  try{
   const result=await window.edict?.users.setStatus({id:row.id,status:row.status==='active'?'inactive':'active'});
   if(!alive.current)return;
   // An empty result means the user is no longer visible to this session: only admin sees inactive users.
   if(result?.ok){if(result.data)data.upsert([result.data]);else data.remove(row.id);setNotice(result.data?.status==='active'?'Usuário ativado.':'Usuário inativado.');play('success');}
   else fail(result?.code??'unavailable');
  }catch{if(alive.current)fail('unavailable');}
  finally{if(alive.current)setBusy(false);}
 }
 async function remove(){
  if(!deleting||busy)return;setBusy(true);setError('');setNotice('');
  try{
   const result=await window.edict?.users.remove({id:deleting.id});
   if(!alive.current)return;
   if(result?.ok){data.remove(deleting.id);setDeleting(null);setNotice('Usuário excluído.');play('success');}
   else fail(result?.code??'unavailable');
  }catch{if(alive.current)fail('unavailable');}
  finally{if(alive.current)setBusy(false);}
 }
 const renderers:Record<typeof usersTableColumns[number]['key'],TableColumn<ManagedUser>['render']>={
  name:row=>row.name,email:row=>row.corporate_email??'\u2014',sector:row=>row.sector?.name??'\u2014',unit:row=>row.unit?.name??'\u2014',role:row=>row.role?.name??'\u2014',status:row=><StatusChip status={row.status}/>,
  actions:row=><TableRowActions>
   <IconButton size="sm" label={`Editar ${row.name}`} icon="edit" variant="blue-hover" disabled={busy||!!editorLoading||row.role?.code==='admin'&&!profile.isAdmin} onClick={()=>void edit(row)}/>
   <IconButton size="sm" label={`${row.status==='active'?'Inativar':'Ativar'} ${row.name}`} icon={row.status==='active'?'pause':'play'} variant={row.status==='active'?'danger-hover':'blue-hover'} disabled={busy||!!editorLoading||row.role?.code==='admin'&&!profile.isAdmin} onClick={()=>void setStatus(row)}/>
   {profile.isAdmin&&<IconButton size="sm" label={`Excluir ${row.name}`} icon="trash" variant="danger-hover" disabled={busy||!!editorLoading} onClick={()=>{setDeleting(row);setError('');setNotice('');}}/>}
  </TableRowActions>
 };
 const columns=usersTableColumns.map(column=>({...column,render:renderers[column.key]}));
 return <>
  {!allowed?<p className="settings-access" role="status">{messages.denied}</p>:<>
   {error&&!editor&&!deleting&&<p className="settings-error settings-feedback" role="alert">{error}</p>}
   {notice&&<p className="settings-notice settings-feedback" role="status">{notice}</p>}
   <DataTable label="Usuários" columns={columns} rows={data.rows} rowKey={row=>row.id} loading={data.loading} hasMore={data.hasMore} error={data.error} onLoadMore={()=>void data.loadMore()} emptyMessage={Object.values(filters).some(Boolean)?'Nenhum usuário encontrado para estes filtros.':'Nenhum usuário cadastrado.'}
    actions={<><TableFilters filters={definitions} disabled={busy} onApply={setFilters} onClear={()=>setFilters({})}/><IconButton label="Novo usuário" icon="plus" className="settings-add" disabled={busy||!!editorLoading} onClick={()=>{setEditor({id:null,active:true,fields:emptyUserFields(),refs:{}});setError('');setNotice('');play('tap');}}/></>}/>
  </>}
  <Modal open={!!editor||!!editorLoading} title="Usuário" size="user" busy={busy} loading={!!editorLoading} onClose={closeEditor} footer={<><Button variant="text" disabled={busy} onClick={closeEditor}>Cancelar</Button><Button type="submit" form={formId} disabled={busy||!!editorLoading}>{busy?'Salvando…':'Salvar'}</Button></>}>
   {editorLoading&&<UserFormSkeleton/>}
   {editor&&<form id={formId} className="modal-form user-form" aria-label={editor.id?'Editar usuário':'Novo usuário'} onSubmit={save}>
    <UserFields editor={editor} busy={busy} onChange={next=>setEditor(current=>current&&current.id===next.id?next:current)}/>{error&&<p className="settings-error" role="alert">{error}</p>}
   </form>}
  </Modal>
  <Modal open={!!deleting} size="confirm" title="Excluir usuário?" busy={busy} onClose={()=>setDeleting(null)} footer={<><Button variant="text" disabled={busy} onClick={()=>setDeleting(null)}>Cancelar</Button><Button variant="danger" disabled={busy} onClick={()=>void remove()}>Excluir definitivamente</Button></>}>
   <p>{deleting?.name}</p><p>O cadastro será excluído permanentemente.</p>{error&&<p className="settings-error" role="alert">{error}</p>}
  </Modal>
 </>;
}
