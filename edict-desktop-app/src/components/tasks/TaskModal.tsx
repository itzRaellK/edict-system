import {useCallback,useEffect,useRef,useState} from 'react';
import {dateFromBrazilian,dateToBrazilian,formatBrazilianDateInput} from '../../../shared/dates';
import {today,type Task,type TaskFailure} from '../../../shared/tasks';
import {FormInput,FormTextarea} from '../../design-system/primitives';
import {useExperience} from '../../feedback/ExperienceProvider';
import {Modal} from '../Modal';
import {SelectionChip} from '../SelectionChip';
import {loadProcesses,processDetail} from '../cases/case-option';
import {SearchableSelect,type SelectedOption} from '../data/SearchableSelect';
import type {BeginRowUpdate} from '../data/useRowUpdates';
import {toast} from '../toast';
import './tasks.css';

export const taskMessages:Record<TaskFailure,string>={
 denied:'Sua sessão não permite esta ação nas tarefas.',validation:'Confira os campos da tarefa.',not_found:'Esta tarefa não existe mais. Atualize a lista.',
 unavailable:'Não consegui acessar as tarefas. Tente novamente.',failed:'Não consegui ler as tarefas.',
};
export async function loadTypes(search:string,offset:number){
 const result=await window.edict?.tasks.types({search,offset});
 if(!result?.ok)throw new Error('Não consegui carregar os tipos de tarefa.');
 return result.data;
}
export async function loadPeople(search:string,offset:number){
 const result=await window.edict?.cases.options({field:'responsible',search,offset});
 if(!result?.ok)throw new Error('Não consegui carregar as pessoas.');
 return result.data;
}
const loadAnyProcess=(search:string,offset:number)=>loadProcesses(search,offset);
export interface TaskEditor {id:string|null;type?:SelectedOption;process?:SelectedOption;description:string;responsible?:SelectedOption;followers:{value:string;label:string}[];starts:string;due:string}
export const newTask=():TaskEditor=>({id:null,description:'',followers:[],starts:dateToBrazilian(today()),due:''});
export function editorFromTask(row:Task):TaskEditor{
 const detail=processDetail({clientName:row.client.name,clientDocument:row.client.document,matterType:row.process.matter_type,lawsuitNumber:row.process.lawsuit_number,protocolNumber:row.process.protocol_number});
 return {id:row.id,process:{value:row.case_id,label:`${row.client.name} · ${detail}`},type:{value:row.type.id,label:row.type.name},description:row.description??'',responsible:{value:row.responsible.id,label:row.responsible.name},
  followers:row.followers.map(item=>({value:item.id,label:item.name})),starts:dateToBrazilian(row.starts_on),due:dateToBrazilian(row.due_on)};
}

/** Create and edit a task. The type and the process are chosen only on creation; the author is whoever saves it first. */
export function TaskModal({initial,onClose,onSaved,beginRowUpdate}:{initial:TaskEditor|null;onClose():void;onSaved(row:Task):void;beginRowUpdate:BeginRowUpdate}){
 const [draft,setDraft]=useState<TaskEditor>(newTask),[busy,setBusy]=useState(false),alive=useRef(false),{play}=useExperience();
 useEffect(()=>{alive.current=true;return()=>{alive.current=false;};},[]);
 useEffect(()=>{if(initial)setDraft(initial);},[initial]);
 const set=(next:Partial<TaskEditor>)=>setDraft(current=>({...current,...next}));
 const toggle=(item?:SelectedOption)=>{
  if(!item?.value)return;
  set({followers:draft.followers.some(person=>person.value===item.value)?draft.followers.filter(person=>person.value!==item.value):[...draft.followers,{value:item.value,label:item.label}]});
 };
 const responsible=draft.responsible?.value;
 const loadFollowers=useCallback(async(search:string,offset:number)=>{
  const page=await loadPeople(search,offset);
  return {...page,options:page.options.filter(item=>item.value!==responsible)};
 },[responsible]);
 function refuse(message:string){toast.error(message);play('error');}
 async function save(){
  if(busy)return;
  const starts=dateFromBrazilian(draft.starts),due=dateFromBrazilian(draft.due);
  if(!draft.type?.value)return refuse('Escolha a tarefa.');
  if(!draft.process?.value)return refuse('Escolha o processo.');
  if(!responsible)return refuse('Escolha o responsável.');
  if(!starts||!due)return refuse('Informe o início e o prazo, no formato DD/MM/AAAA.');
  if(due<starts)return refuse('O prazo não pode ser antes do início.');
  const finishUpdate=beginRowUpdate(draft.id);setBusy(true);play('submit');
  try{
   const result=await window.edict?.tasks.save({id:draft.id,fields:{case_id:draft.process.value,task_type_id:draft.type.value,description:draft.description.trim()||null,responsible_user_id:responsible,
    follower_ids:draft.followers.map(item=>item.value).filter(id=>id!==responsible),starts_on:starts,due_on:due}});
   if(!alive.current)return;
   if(result?.ok){onSaved(result.data);play('success');}else refuse(taskMessages[result?.code??'unavailable']);
  }catch{if(alive.current)refuse(taskMessages.unavailable);}
  finally{finishUpdate();if(alive.current)setBusy(false);}
 }
 return <Modal open={!!initial} title="Tarefa" size="form" busy={busy} onClose={onClose} onSubmit={()=>void save()} formLabel={draft.id?'Editar tarefa':'Nova tarefa'} formClassName="modal-form user-form">
  <SearchableSelect label="Tarefa" emptyOption={false} selected={draft.type} disabled={busy||!!draft.id} loadOptions={loadTypes} onChange={item=>set({type:item})}/>
  <SearchableSelect label="Processo: nome, CPF ou número" detailed emptyOption={false} selected={draft.process} disabled={busy||!!draft.id} loadOptions={loadAnyProcess}
   onChange={item=>set({process:item&&{value:item.value,label:`${item.label} · ${item.detail}`}})}/>
  <FormTextarea label="Anotação (opcional)" maxLength={4000} disabled={busy} value={draft.description} onChange={event=>set({description:event.target.value})}/>
  <SearchableSelect label="Responsável" emptyOption={false} selected={draft.responsible} disabled={busy} loadOptions={loadPeople}
   onChange={item=>set({responsible:item,followers:draft.followers.filter(person=>person.value!==item?.value)})}/>
  <SearchableSelect label="Acompanhantes" multiple emptyOption={false} checked={draft.followers.map(item=>item.value)} disabled={busy} loadOptions={loadFollowers} onChange={toggle}/>
  {draft.followers.length>0&&<div className="task-followers" aria-label="Acompanhantes">
   {draft.followers.map(item=><SelectionChip key={item.value} compact label={item.label} disabled={busy} removeLabel={`Remover ${item.label}`} onRemove={()=>toggle(item)}/>)}
  </div>}
  <div className="task-dates">
   {(['starts','due'] as const).map(field=><FormInput key={field} label={field==='starts'?'Início':'Prazo'} inputMode="numeric" maxLength={10} autoComplete="off" disabled={busy} value={draft[field]}
    onChange={event=>set({[field]:formatBrazilianDateInput(event.target.value)})}/>)}
  </div>
 </Modal>;
}
