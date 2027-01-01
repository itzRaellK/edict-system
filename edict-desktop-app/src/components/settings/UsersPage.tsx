import {toast} from '../toast';
import {usersTableColumns} from './table-layouts';
import {useCallback,useEffect,useRef,useState} from 'react';
import {type UserProfile} from '../../../shared/profile';
import {emptyUserFields,userSearch,type ManagedUser,type UserFailure,type UserFields,type UserFilters,type UserOptionField,type UserWriteResult} from '../../../shared/users';
import {Button} from '../../design-system/primitives';
import {useExperience} from '../../feedback/ExperienceProvider';
import {StatusChip,statusLabels} from '../StatusChip';
import {formatUpdatedAt} from '../data/TableStructure';
import {DataTable,TableRowActions,type TableColumn} from '../data/DataTable';
import {TableFilters,includesText,type FilterDefinition} from '../data/TableFilters';
import type {SelectedOption} from '../data/SearchableSelect';
import {useInfiniteData} from '../data/useInfiniteData';
import {useViewState} from '../data/session-cache';
import {UserDeleteModal} from './UserDeleteModal';
import {UserModal} from './UserModal';
import {editorFromUser,type UserEditor} from './UserFields';

const messages:Record<UserFailure,string>={
  denied:'Sua sessão não permite esta operação. Entre novamente.',validation:'Confira os campos e selecione unidade, setor e papel para o usuário ativo.',
 not_found:'Usuário não encontrado. Atualize a lista.',conflict:'Já existe um usuário ativo com esse e-mail corporativo.',
 in_use:'Este usuário possui registros vinculados. Inative o cadastro para preservar esses vínculos.',
 last_settings_access:'Essa é a última pessoa com acesso a Configurações.',
  stale_record:'O cadastro foi alterado em outra sessão. Recarregue o cadastro para continuar.',
 email_mismatch:'O e-mail corporativo deve corresponder ao e-mail da conta de acesso vinculada.',
 unavailable:'Não foi possível acessar os usuários. Tente novamente.',failed:'Não foi possível concluir a operação.',
};
function readFilters(selected:Record<string,SelectedOption|undefined>):UserFilters {
 return Object.fromEntries(Object.entries(selected).filter(([,option])=>option!==undefined).map(([key,option])=>[key,option!.value]));
}
function searchMatches(row:ManagedUser,text:string){
 const [term,columns]=userSearch(text);
 return columns[0]==='cpf'?(row.cpf??'').includes(term):includesText(row.name,term)||includesText(row.corporate_email,term);
}
function matches(row:ManagedUser,selected:Record<string,SelectedOption|undefined>) {
 return Object.entries(selected).every(([key,option])=>option===undefined||(key==='search'?searchMatches(row,option.value??''):(key==='status'?row.status:(row[key as 'unit'|'sector'|'role']?.id??null))===option.value));
}
function useOptions(field:UserOptionField){
 return useCallback(async(search:string,offset:number)=>{
   const result=await window.edict?.users.options({field,search:field==='status'?'':search,offset});
  if(!result?.ok)throw new Error(messages[result?.code??'unavailable']);
   if(field==='status')return {options:result.data.options.map(option=>({...option,label:statusLabels[option.value as keyof typeof statusLabels]}))
    .filter(option=>includesText(option.label,search)),nextOffset:null};
  return result.data;
 },[field]);
}
export default function UsersPage({profile}:{profile:UserProfile}){
 const [filters,setFilters]=useViewState<Record<string,SelectedOption|undefined>>('users:filters',{});
 const [editorLoading,setEditorLoading]=useState<ManagedUser|null>(null);
 const editorRequest=useRef(0);
 const [editor,setEditor]=useState<UserEditor|null>(null),[deleting,setDeleting]=useState<ManagedUser|null>(null);
 const [stale,setStale]=useState(false);
 const [busy,setBusy]=useState(false);
 const setNotice=(text:string)=>{if(text)toast.success(text);};
 const alive=useRef(false),{play}=useExperience();
 useEffect(()=>{alive.current=true;return()=>{alive.current=false;};},[]);
 const loader=useCallback(async(after:string|null)=>{
  const result=await window.edict?.users.list({after,filters:readFilters(filters)});
  if(!result?.ok)throw new Error(messages[result?.code??'unavailable']);
  return result.data;
 },[filters]);
 const data=useInfiniteData(loader,{key:['users',filters],matches:row=>matches(row,filters)});
 const loadUnits=useOptions('unit'),loadSectors=useOptions('sector'),loadRoles=useOptions('role'),loadStatuses=useOptions('status');
 const definitions:FilterDefinition[]=[
  {key:'search',kind:'text',label:'Nome, CPF ou e-mail',maxLength:320,selected:filters.search},
  {key:'unit',label:'Unidade',selected:filters.unit,loadOptions:loadUnits},
  {key:'sector',label:'Setor',selected:filters.sector,loadOptions:loadSectors},
  {key:'role',label:'Papel',selected:filters.role,loadOptions:loadRoles},
  {key:'status',label:'Status',selected:filters.status,loadOptions:loadStatuses},
 ];
 function fail(code:UserFailure){toast.error(messages[code]);play('error');}
 function closeEditor(){editorRequest.current++;setEditor(null);setEditorLoading(null);setStale(false);}
 async function edit(row:ManagedUser){
  if(busy||editorLoading)return;
  const request=++editorRequest.current;
   setEditor(null);setStale(false);setEditorLoading(row);setNotice('');play('tap');
  try{
   const result=await window.edict?.users.get({id:row.id});
   if(!alive.current||request!==editorRequest.current)return;
   if(result?.ok)setEditor(editorFromUser(result.data));else fail(result?.code??'unavailable');
  }catch{if(alive.current&&request===editorRequest.current)fail('unavailable');}
  finally{if(alive.current&&request===editorRequest.current)setEditorLoading(null);}
 }
 async function refreshRow(id:string){
  const result=await window.edict?.users.get({id}).catch(()=>undefined);
  if(!alive.current)return;
  if(result?.ok)data.upsert([result.data.row]);
  else if(result?.code==='not_found')data.remove(id);
  else toast.error('Não foi possível atualizar a linha da lista.');
 }
 async function reconcile(result:Extract<UserWriteResult,{ok:true}>){
  if(result.data)data.upsert([result.data]);
  else await refreshRow(result.id);
 }
 async function save(){
   if(!editor||busy||stale)return;
  if(editor.active&&(!editor.fields.unit_id||!editor.fields.sector_id||!editor.fields.role_id)){fail('validation');return;}
   if(editor.fields.cpf&&!/^\d{11}$/.test(editor.fields.cpf)){toast.error('Informe os 11 dígitos do CPF.');return;}
   const original=editor.original;
   const fields=original?Object.fromEntries(Object.entries(editor.fields).filter(([key,value])=>value!==original.fields[key as keyof UserFields])):null;
   if(fields&&!Object.keys(fields).length){closeEditor();return;}
  const finishUpdate=data.beginRowUpdate(editor.id);
  setBusy(true);setNotice('');play('submit');
  try{
    const result=await window.edict?.users.save(original&&fields
      ?{id:original.row.id,expectedUpdatedAt:original.row.updated_at,fields}
      :{id:null,fields:editor.fields});
   if(!alive.current)return;
    if(result?.ok){closeEditor();setNotice('Usuário salvo.');play('success');await reconcile(result);}
    else {
     if(result?.code==='stale_record')setStale(true);
     fail(result?.code??'unavailable');
    }
  }catch{if(alive.current)fail('unavailable');}
  finally{finishUpdate();if(alive.current)setBusy(false);}
 }
 async function setStatus(row:ManagedUser){
  if(busy)return;
  const finishUpdate=data.beginRowUpdate(row.id);
  setBusy(true);setNotice('');
  try{
    const status=row.status==='active'?'inactive':'active';
    const result=await window.edict?.users.setStatus({id:row.id,status,expectedUpdatedAt:row.updated_at});
   if(!alive.current)return;
    if(result?.ok){setNotice(status==='active'?'Usuário ativado.':'Usuário inativado.');play('success');await reconcile(result);}
    else {
     fail(result?.code??'unavailable');
     if(result?.code==='stale_record')await refreshRow(row.id);
    }
  }catch{if(alive.current)fail('unavailable');}
  finally{finishUpdate();if(alive.current)setBusy(false);}
 }
 async function remove(){
  if(!deleting||busy)return;
  const finishUpdate=data.beginRowUpdate(deleting.id);
  setBusy(true);setNotice('');
  try{
   const result=await window.edict?.users.remove({id:deleting.id});
   if(!alive.current)return;
   if(result?.ok){data.remove(deleting.id);setDeleting(null);setNotice('Usuário excluído.');play('success');}
   else fail(result?.code??'unavailable');
  }catch{if(alive.current)fail('unavailable');}
  finally{finishUpdate();if(alive.current)setBusy(false);}
 }
 const renderers:Record<typeof usersTableColumns[number]['key'],TableColumn<ManagedUser>['render']>={
  name:row=>row.name,email:row=>row.corporate_email??'\u2014',sector:row=>row.sector?.name??'\u2014',unit:row=>row.unit?.name??'\u2014',role:row=>row.role?.name??'\u2014',status:row=><StatusChip status={row.status}/>,
   updated_at:row=>formatUpdatedAt(row.updated_at),
  actions:row=><TableRowActions>
   <Button iconOnly size="sm" label={`Editar ${row.name}`} icon="edit" variant="blue-hover" disabled={busy||!!editorLoading} onClick={()=>void edit(row)}/>
   <Button iconOnly size="sm" label={`${row.status==='active'?'Inativar':'Ativar'} ${row.name}`} icon={row.status==='active'?'pause':'play'} variant={row.status==='active'?'danger-hover':'blue-hover'} disabled={busy||!!editorLoading} onClick={()=>void setStatus(row)}/>
   {<Button iconOnly size="sm" label={`Excluir ${row.name}`} icon="trash" variant="danger-hover" disabled={busy||!!editorLoading} onClick={()=>{setDeleting(row);setNotice('');}}/>}
  </TableRowActions>
 };
 const columns=usersTableColumns.map(column=>({...column,render:renderers[column.key]}));
 return <>
   <DataTable updatingRows={data.updatingRows} cacheKey={data.cacheKey} label="Usuários" columns={columns} rows={data.rows} rowKey={row=>row.id} loading={data.loading} hasMore={data.hasMore} error={data.error} onLoadMore={()=>void data.loadMore()} emptyMessage={Object.values(filters).some(Boolean)?'Nenhum usuário encontrado para estes filtros.':'Nenhum usuário cadastrado.'}
    actions={<><TableFilters filters={definitions} disabled={busy} onApply={setFilters} onClear={()=>setFilters({})}/><Button iconOnly label="Novo usuário" icon="plus" variant="primary" disabled={busy||!!editorLoading} onClick={()=>{setEditor({id:null,active:true,fields:emptyUserFields(),refs:{}});setNotice('');play('tap');}}/></>}/>
   <UserModal editor={editor} loading={!!editorLoading} busy={busy} onSubmit={()=>void save()} onClose={closeEditor}
    onReload={stale&&editor?.original?()=>{if(editor.original)void edit(editor.original.row);}:undefined}
   onChange={next=>setEditor(current=>current&&current.id===next.id?next:current)}/>
  <UserDeleteModal row={deleting} busy={busy} onConfirm={()=>void remove()} onClose={()=>setDeleting(null)}/>
 </>;
}
