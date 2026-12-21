import {useCallback,useEffect,useRef,useState} from 'react';
import {dateToBrazilian} from '../../../shared/dates';
import {isOverdue,taskSearch,type Task,type TaskFilters} from '../../../shared/tasks';
import {Button} from '../../design-system/primitives';
import {useExperience} from '../../feedback/ExperienceProvider';
import {processNumber} from '../cases/case-option';
import {DataTable,TableRowActions,type TableColumn} from '../data/DataTable';
import {TableFilters,includesText,type FilterDefinition,type FilterValues} from '../data/TableFilters';
import {periodDefinitions,readPeriod} from '../data/period-filter';
import {useInfiniteData} from '../data/useInfiniteData';
import {useViewState} from '../data/session-cache';
import {toast} from '../toast';
import {TaskDeleteModal} from './TaskDeleteModal';
import {pleadingMessage} from '../pleadings/pleading-text';
import {TaskModal,editorFromTask,loadPeople,loadTypes,newTask,taskMessages,type TaskEditor} from './TaskModal';
import {tasksTableColumns} from './table-layouts';

const stateOptions=[{value:'open',label:'Abertas'},{value:'done',label:'Concluídas'},{value:'all',label:'Todas'}];
const loadStates=async(search:string)=>({options:stateOptions.filter(item=>includesText(item.label,search)),nextOffset:null});
/** Open tasks by default. With the period untouched, the late ones of earlier months stay in the list. */
function readFilters(values:FilterValues):TaskFilters{
 const state=values.state?.value??'open',{from,to}=readPeriod(values),late=state==='open'&&!values.month&&!values.year;
 return {...(from&&!late?{from}:{}),...(to?{to}:{}),...(state==='all'?{}:{state:state as TaskFilters['state']}),
  ...(values.search?.value?{search:values.search.value}:{}),...(values.type?.value?{type:values.type.value}:{}),...(values.responsible?.value?{responsible:values.responsible.value}:{})};
}
function matches(row:Task,{from,to,state,search,type,responsible}:TaskFilters){
 const term=search?taskSearch(search)[0]:'';
 return (!from||row.due_on>=from.slice(0,10))&&(!to||row.due_on<to.slice(0,10))&&(!state||(state==='done')===!!row.completed_at)&&(!type||row.type.id===type)&&(!responsible||row.responsible.id===responsible)
  &&(!term||[row.client.name,row.client.document,row.process.protocol_number,row.process.protocol_number?.replace(/\D/g,''),row.process.lawsuit_number].some(item=>includesText(item,term)));
}

/** The tasks of every process, the nearest deadline first. */
export default function TasksList(){
 const [selected,setSelected]=useViewState<FilterValues>('tasks:filters',{}),filters=readFilters(selected),filterKey=JSON.stringify(filters);
 const [editor,setEditor]=useState<TaskEditor|null>(null),[deleting,setDeleting]=useState<Task|null>(null),[busy,setBusy]=useState(false);
 const alive=useRef(false),{play}=useExperience();
 useEffect(()=>{alive.current=true;return()=>{alive.current=false;};},[]);
 const loader=useCallback(async(after:string|null)=>{
  const result=await window.edict?.tasks.list({after,filters:JSON.parse(filterKey) as TaskFilters});
  if(!result?.ok)throw new Error(taskMessages[result?.code??'unavailable']);
  return result.data;
 },[filterKey]);
 const data=useInfiniteData(loader,{key:['tasks',filterKey],matches:row=>matches(row,filters)});
 const definitions:FilterDefinition[]=[
  {key:'search',kind:'text',label:'Nome, CPF/CNPJ ou número do processo',selected:selected.search},
  {key:'type',label:'Tarefa',emptyOption:false,selected:selected.type,loadOptions:loadTypes},
  {key:'responsible',label:'Responsável',emptyOption:false,selected:selected.responsible,loadOptions:loadPeople},
  {key:'state',label:'Mostrar',emptyOption:false,selected:selected.state,loadOptions:loadStates,fallback:{value:'open',label:'Abertas'}},
  ...periodDefinitions(selected),
 ];
 async function change(row:Task,action:'complete'|'remove'){
  if(busy)return;
  const finishUpdate=data.beginRowUpdate(row.id);setBusy(true);
  try{
   const result=action==='remove'?await window.edict?.tasks.remove({id:row.id}):await window.edict?.tasks.complete({id:row.id,completed:!row.completed_at});
   if(!alive.current)return;
   if(!result?.ok){toast.error(taskMessages[result?.code??'unavailable']);play('error');return;}
   if(result.data)data.upsert([result.data]);else data.remove(row.id);
   setDeleting(null);play('success');toast.success(action==='remove'?'Tarefa excluída.':row.completed_at?'Tarefa reaberta.':'Tarefa concluída.');
  }catch{if(alive.current){toast.error(taskMessages.unavailable);play('error');}}
  finally{finishUpdate();if(alive.current)setBusy(false);}
 }
 /** A new task of a pleading puts it in the queue; the task stays saved even when the pleading cannot start. */
 async function saved(row:Task,created:boolean){
  data.upsert([row]);setEditor(null);
  if(!created||!row.type.pleading_action){toast.success('Tarefa salva.');return;}
  const result=await window.edict?.pleadings.fromTask({id:row.id}).catch(()=>undefined);
  if(result?.ok)toast.success('Tarefa salva. A peça entrou na fila de Peças.');
  else toast.error('A tarefa foi salva, mas a peça não entrou na fila. '+pleadingMessage(result?.code));
 }
 const renderers:Record<typeof tasksTableColumns[number]['key'],TableColumn<Task>['render']>={
  client:row=>row.client.name,
  process:row=><span className="task-lines"><span>{processNumber({lawsuitNumber:row.process.lawsuit_number,protocolNumber:row.process.protocol_number})}</span><small>{row.process.matter_type}</small></span>,
  task:row=><span className="task-lines"><span>{row.type.name}</span>{row.description&&<small className="task-description">{row.description}</small>}</span>,
  responsible:row=>row.responsible.name,starts:row=>dateToBrazilian(row.starts_on),
  due:row=><span className="task-lines"><span className={isOverdue(row)?'task-overdue':undefined}>{dateToBrazilian(row.due_on)}</span>
   {row.completed_at?<small>Concluída em {new Date(row.completed_at).toLocaleDateString('pt-BR',{timeZone:'America/Sao_Paulo'})}</small>:isOverdue(row)&&<small className="task-overdue">Atrasada</small>}</span>,
  actions:row=>{const label=`tarefa de ${row.client.name}`;return <TableRowActions>
   <Button iconOnly size="sm" label={`${row.completed_at?'Reabrir':'Concluir'} ${label}`} icon={row.completed_at?'refresh':'check'} variant="blue-hover" disabled={busy} onClick={()=>void change(row,'complete')}/>
   <Button iconOnly size="sm" label={`Editar ${label}`} icon="edit" variant="blue-hover" disabled={busy} onClick={()=>{setEditor(editorFromTask(row));play('tap');}}/>
   <Button iconOnly size="sm" label={`Excluir ${label}`} icon="trash" variant="danger-hover" disabled={busy} onClick={()=>setDeleting(row)}/>
  </TableRowActions>;},
 };
 return <>
  <DataTable updatingRows={data.updatingRows} cacheKey={data.cacheKey} label="Tarefas" columns={tasksTableColumns.map(column=>({...column,render:renderers[column.key]}))} rows={data.rows} rowKey={row=>row.id}
   loading={data.loading} hasMore={data.hasMore} error={data.error} onLoadMore={()=>void data.loadMore()}
   emptyMessage={Object.values(selected).some(Boolean)?'Nenhuma tarefa encontrada para estes filtros.':'Nenhuma tarefa aberta até o fim deste mês.'}
   actions={<><TableFilters filters={definitions} disabled={busy} onApply={setSelected} onClear={()=>setSelected({})}/>
    <Button iconOnly label="Nova tarefa" icon="plus" variant="primary" disabled={busy} onClick={()=>{setEditor(newTask());play('tap');}}/></>}/>
  <TaskModal initial={editor} beginRowUpdate={data.beginRowUpdate} onClose={()=>setEditor(null)} onSaved={row=>void saved(row,!editor?.id)}/>
  <TaskDeleteModal row={deleting} busy={busy} onConfirm={()=>{if(deleting)void change(deleting,'remove');}} onClose={()=>setDeleting(null)}/>
 </>;
}
