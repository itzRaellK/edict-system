import {useCallback,useEffect,useRef,useState} from 'react';
import {caseLabel,caseSearch,caseTerms,formatLawsuit,type Case,type CaseFailure,type CaseFilters,type CaseOptionField} from '../../../shared/cases';
import type {ProfileReference,UserProfile} from '../../../shared/profile';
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
import {CaseModal,caseMessages,newCaseEditor,type CaseEditor,editorFromCase} from './CaseModal';
import {CaseDeleteModal} from './CaseDeleteModal';
import {TaskCreateModal,type TaskTarget} from '../tasks/TaskCreateModal';
import {casesTableColumns,clientCasesTableColumns} from './table-layouts';

const statusOptions=[{value:'active',label:'Ativo'},{value:'inactive',label:'Inativo'}];
type OptionFilter='practice_area'|'matter_type'|'responsible'|'phase'|'step';
function readFilters(selected:Record<string,SelectedOption|undefined>,client?:ProfileReference):CaseFilters {
 const filters:CaseFilters=Object.fromEntries(Object.entries(withoutPeriod(selected)).filter(([,option])=>option!==undefined).map(([key,option])=>[key,option!.value]));
 // The processes of one client are a short list: every month, until a period is chosen.
 return {...filters,...readPeriod(selected,!!client),...(client?{client:client.id}:{})};
}
function searchMatches(row:Case,value:string){
 const [term]=caseSearch(value);
 return [row.client.name,row.client.document,row.matter_type.name,row.protocol_number??'',(row.protocol_number??'').replace(/\D/g,''),row.lawsuit_number??''].some(item=>includesText(item,term));
}
/** Local check after create/edit, so a saved row that no longer matches the filters leaves the list. */
function matches(row:Case,selected:Record<string,SelectedOption|undefined>,client?:ProfileReference){
 return (!client||row.client.id===client.id)&&inPeriod(row.created_at,readPeriod(selected,!!client))&&Object.entries(withoutPeriod(selected)).every(([key,option])=>option===undefined||(key==='search'?searchMatches(row,option.value??'')
  :key==='status'?row.status===option.value:row[key as OptionFilter].id===option.value));
}
/** Both numbers of the process, one per line; the action type stands in while it has none. */
function CaseNumbers({row}:{row:Case}){
 if(!row.lawsuit_number&&!row.protocol_number)return <span className="case-number-empty">Sem número</span>;
 return <span className="case-numbers">
  {row.lawsuit_number&&<span>{formatLawsuit(row.lawsuit_number)}</span>}
  {row.protocol_number&&<span>{row.protocol_number}</span>}
 </span>;
}

/** Every process, or only the processes of one client when `client` is given (Clientes → Processos). */
export default function CasesList({profile,client}:{profile:UserProfile;client?:ProfileReference}){
 const [filters,setFilters]=useViewState<Record<string,SelectedOption|undefined>>(`cases:${client?.id??'all'}:filters`,{});
 const [editor,setEditor]=useState<CaseEditor|null>(null),[deleting,setDeleting]=useState<Case|null>(null);
 const [busy,setBusy]=useState(false),[task,setTask]=useState<TaskTarget|null>(null);
 const setNotice=(text:string)=>{if(text)toast.success(text);};
 const alive=useRef(false),{play}=useExperience();
 useEffect(()=>{alive.current=true;return()=>{alive.current=false;};},[]);
 const loader=useCallback(async(after:string|null)=>{
  const result=await window.edict?.cases.list({after,filters:readFilters(filters,client)});
  if(!result?.ok)throw new Error(caseMessages[result?.code??'unavailable']);
  return result.data;
 },[filters,client?.id]);
 const data=useInfiniteData(loader,{key:['cases',client?.id,readFilters(filters,client)],matches:row=>matches(row,filters,client)});
 const options=(field:CaseOptionField)=>async(search:string,offset:number)=>{
  const result=await window.edict?.cases.options({field,search,offset});
  if(!result?.ok)throw new Error(caseMessages[result?.code??'unavailable']);
  return result.data;
 };
 const loadAreas=useCallback(options('practice_area'),[]),loadTypes=useCallback(options('matter_type'),[]),loadResponsible=useCallback(options('responsible'),[]);
 const loadPhases=useCallback(options('phase'),[]),loadSteps=useCallback(options('phase_step'),[]);
 const loadStatus=useCallback(async()=>({options:statusOptions,nextOffset:null}),[]);
 const definitions:FilterDefinition[]=[
  {key:'search',kind:'text',label:client?'Número do processo ou protocolo':'Nome, CPF/CNPJ ou número do processo',selected:filters.search},
  {key:'practice_area',label:'Área',selected:filters.practice_area,loadOptions:loadAreas},
  {key:'matter_type',label:'Tipo de ação principal',selected:filters.matter_type,loadOptions:loadTypes},
  {key:'responsible',label:'Responsável',selected:filters.responsible,loadOptions:loadResponsible},
  {key:'phase',label:caseTerms.phase,emptyOption:false,selected:filters.phase,loadOptions:loadPhases},
  {key:'step',label:caseTerms.step,emptyOption:false,selected:filters.step,loadOptions:loadSteps},
  {key:'status',label:'Status',selected:filters.status,loadOptions:loadStatus},
  ...periodDefinitions(filters,!!client),
 ];
 function fail(code:CaseFailure){toast.error(caseMessages[code]);play('error');}
 function create(){
  const base=newCaseEditor({id:profile.id,name:profile.name});
  setEditor(client?{...base,clientFixed:true,fields:{...base.fields,client_id:client.id},refs:{...base.refs,client}}:base);
  setNotice('');play('tap');
 }
 async function setStatus(row:Case){
  if(busy)return;
  const finishUpdate=data.beginRowUpdate(row.id);
  setBusy(true);setNotice('');
  try{
   const result=await window.edict?.cases.setStatus({id:row.id,status:row.status==='active'?'inactive':'active'});
   if(!alive.current)return;
   if(result?.ok){if(result.data)data.upsert([result.data]);else data.remove(row.id);setNotice(result.data?.status==='active'?'Processo ativado.':'Processo inativado.');play('success');}
   else fail(result?.code??'unavailable');
  }catch{if(alive.current)fail('unavailable');}
  finally{finishUpdate();if(alive.current)setBusy(false);}
 }
 async function remove(){
  if(!deleting||busy)return;
  const finishUpdate=data.beginRowUpdate(deleting.id);
  setBusy(true);setNotice('');
  try{
   const result=await window.edict?.cases.remove({id:deleting.id});
   if(!alive.current)return;
   if(result?.ok){data.remove(deleting.id);setDeleting(null);setNotice('Processo excluído.');play('success');}
   else fail(result?.code??'unavailable');
  }catch{if(alive.current)fail('unavailable');}
  finally{finishUpdate();if(alive.current)setBusy(false);}
 }
 const renderers:Record<typeof casesTableColumns[number]['key'],TableColumn<Case>['render']>={
  client:row=>row.client.name,number:row=><CaseNumbers row={row}/>,
  matter_type:row=>row.matter_type.name+(row.secondary_matter_types.length?` +${row.secondary_matter_types.length}`:''),
  responsible:row=>row.responsible.name,phase:row=>row.phase.name,step:row=>row.step.name,
  actions:row=>{const label=caseLabel(row);return <TableRowActions>
   <Button iconOnly size="sm" label={`Nova tarefa em ${label}`} icon="tasks" variant="blue-hover" disabled={busy||row.status!=='active'} onClick={()=>{setTask({process:row});play('tap');}}/>
   <Button iconOnly size="sm" label={`Editar ${label}`} icon="edit" variant="blue-hover" disabled={busy} onClick={()=>{setEditor({...editorFromCase(row),clientFixed:!!client});setNotice('');play('tap');}}/>
   <Button iconOnly size="sm" label={`${row.status==='active'?'Inativar':'Ativar'} ${label}`} icon={row.status==='active'?'pause':'play'} variant={row.status==='active'?'danger-hover':'blue-hover'} disabled={busy} onClick={()=>void setStatus(row)}/>
   <Button iconOnly size="sm" label={`Excluir ${label}`} icon="trash" variant="danger-hover" disabled={busy} onClick={()=>{setDeleting(row);setNotice('');}}/>
  </TableRowActions>;},
 };
 const columns=(client?clientCasesTableColumns:casesTableColumns).map(column=>({...column,render:renderers[column.key]}));
 return <>
  <DataTable updatingRows={data.updatingRows} cacheKey={data.cacheKey} label={client?`Processos de ${client.name}`:'Processos'} columns={columns} rows={data.rows} rowKey={row=>row.id} loading={data.loading} hasMore={data.hasMore} error={data.error} onLoadMore={()=>void data.loadMore()}
   emptyMessage={Object.values(filters).some(Boolean)?'Nenhum processo encontrado para estes filtros.':client?'Nenhum processo deste cliente.':'Nenhum processo cadastrado neste mês.'}
   actions={<><TableFilters filters={definitions} disabled={busy} onApply={setFilters} onClear={()=>setFilters({})}/>
    <Button iconOnly label="Novo processo" icon="plus" variant="primary" disabled={busy} onClick={create}/></>}/>
  <CaseModal beginRowUpdate={data.beginRowUpdate} editor={editor} onChange={next=>setEditor(current=>current&&current.id===next.id?next:current)} onClose={()=>setEditor(null)}
   onSaved={saved=>{data.upsert([saved]);setEditor(null);setNotice('Processo salvo.');}}/>
  <TaskCreateModal target={task} onClose={()=>setTask(null)}/>
  <CaseDeleteModal row={deleting} busy={busy} onConfirm={()=>void remove()} onClose={()=>setDeleting(null)}/>
 </>;
}
