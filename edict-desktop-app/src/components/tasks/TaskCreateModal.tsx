import {useCallback,useEffect,useRef,useState} from 'react';
import type {Case} from '../../../shared/cases';
import {dateFromBrazilian,dateToBrazilian,formatBrazilianDateInput} from '../../../shared/dates';
import {today,type Task,type TaskFailure} from '../../../shared/tasks';
import {FormInput,FormTextarea} from '../../design-system/primitives';
import {useExperience} from '../../feedback/ExperienceProvider';
import {Modal} from '../Modal';
import {SelectionChip} from '../SelectionChip';
import {processNumber} from '../cases/case-option';
import {SearchableSelect,type SelectedOption} from '../data/SearchableSelect';
import {includesText} from '../data/TableFilters';
import {pleadingMessage} from '../pleadings/pleading-text';
import {toast} from '../toast';
import './tasks.css';

const messages:Record<TaskFailure,string>={
 denied:'Sua sessão não permite esta ação nas tarefas.',validation:'Confira os campos da tarefa.',not_found:'Esta tarefa não existe mais.',
 unavailable:'Não consegui salvar a tarefa. Tente novamente.',failed:'Não consegui ler a tarefa salva.',
};
async function loadTypes(search:string,offset:number){
 const result=await window.edict?.tasks.types({search,offset});
 if(!result?.ok)throw new Error('Não consegui carregar os tipos de tarefa.');
 return result.data;
}
async function loadPeople(search:string,offset:number){
 const result=await window.edict?.cases.options({field:'responsible',search,offset});
 if(!result?.ok)throw new Error('Não consegui carregar as pessoas.');
 return result.data;
}
/** Where the task was asked for: one process, or a client whose process is still to be chosen. */
export type TaskTarget={process:Case}|{client:{id:string;name:string}};
interface Draft {type?:SelectedOption;process?:SelectedOption;description:string;responsible?:SelectedOption;followers:{value:string;label:string}[];starts:string;due:string}
type Choice={value:string;label:string;detail:string};
const choice=(row:Case):Choice=>({value:row.id,label:row.matter_type.name,detail:processNumber({lawsuitNumber:row.lawsuit_number,protocolNumber:row.protocol_number})});
const chosen=(name:string,item:Choice):SelectedOption=>({value:item.value,label:`${name} · ${item.detail} · ${item.label}`});

/** New task of a process, opened from the actions of Clientes and Processos. The author is whoever saves it. */
export function TaskCreateModal({target,onClose}:{target:TaskTarget|null;onClose():void}){
 const [draft,setDraft]=useState<Draft|null>(null),[choices,setChoices]=useState<Choice[]>([]),[busy,setBusy]=useState(false);
 const alive=useRef(false),close=useRef(onClose),{play}=useExperience();close.current=onClose;
 useEffect(()=>{alive.current=true;return()=>{alive.current=false;};},[]);
 useEffect(()=>{
  setDraft(null);
  if(!target)return;
  const blank:Draft={description:'',followers:[],starts:dateToBrazilian(today()),due:''};
  if('process' in target){setDraft({...blank,process:chosen(target.process.client.name,choice(target.process))});return;}
  let active=true;const {id,name}=target.client;
  void window.edict?.cases.list({filters:{client:id,status:'active'}}).catch(()=>undefined).then(result=>{
   if(!active)return;
   const found=result?.ok?result.data.rows.map(choice):[];
   if(!found.length){toast.error(result?.ok?`${name} ainda não tem processo. Crie o processo antes da tarefa.`:'Não consegui carregar os processos.');play('error');close.current();return;}
   setChoices(found);setDraft({...blank,...(found.length===1?{process:chosen(name,found[0]!)}:{})});
  });
  return()=>{active=false;};
 },[target,play]);
 const set=(next:Partial<Draft>)=>setDraft(current=>current&&{...current,...next});
 const toggle=(item?:SelectedOption)=>{
  if(!item?.value||!draft)return;
  set({followers:draft.followers.some(person=>person.value===item.value)?draft.followers.filter(person=>person.value!==item.value):[...draft.followers,{value:item.value,label:item.label}]});
 };
 const responsible=draft?.responsible?.value;
 const loadFollowers=useCallback(async(search:string,offset:number)=>{
  const page=await loadPeople(search,offset);
  return {...page,options:page.options.filter(item=>item.value!==responsible)};
 },[responsible]);
 const loadProcesses=useCallback(async(search:string)=>({options:choices.filter(item=>includesText(`${item.label} ${item.detail}`,search)),nextOffset:null}),[choices]);
 function refuse(message:string){toast.error(message);play('error');}
 /** A task of a pleading puts it in the queue; the task stays saved even when the pleading cannot start. */
 async function start(task:Task){
  if(!task.type.pleading_action){toast.success('Tarefa criada.');return;}
  const result=await window.edict?.pleadings.fromTask({id:task.id}).catch(()=>undefined);
  if(result?.ok)toast.success('Tarefa criada. A peça entrou na fila de Peças.');
  else toast.error('A tarefa foi criada, mas a peça não entrou na fila. '+pleadingMessage(result?.code));
 }
 async function save(){
  if(busy||!draft)return;
  const starts=dateFromBrazilian(draft.starts),due=dateFromBrazilian(draft.due);
  if(!draft.type?.value)return refuse('Escolha a tarefa.');
  if(!draft.process?.value)return refuse('Escolha o processo.');
  if(!responsible)return refuse('Escolha o responsável.');
  if(!starts||!due)return refuse('Informe o início e o prazo, no formato DD/MM/AAAA.');
  if(due<starts)return refuse('O prazo não pode ser antes do início.');
  setBusy(true);play('submit');
  try{
   const result=await window.edict?.tasks.save({id:null,fields:{case_id:draft.process.value,task_type_id:draft.type.value,description:draft.description.trim()||null,responsible_user_id:responsible,
    follower_ids:draft.followers.map(item=>item.value).filter(id=>id!==responsible),starts_on:starts,due_on:due}});
   if(result?.ok){void start(result.data);if(alive.current){play('success');onClose();}}
   else if(alive.current)refuse(messages[result?.code??'unavailable']);
  }catch{if(alive.current)refuse(messages.unavailable);}
  finally{if(alive.current)setBusy(false);}
 }
 return <Modal open={!!target&&!!draft} title="Nova tarefa" size="form" busy={busy} onClose={onClose} onSubmit={()=>void save()} formClassName="modal-form user-form">
  {draft&&<>
   <SearchableSelect label="Tarefa" emptyOption={false} selected={draft.type} disabled={busy} loadOptions={loadTypes} onChange={item=>set({type:item})}/>
   <SearchableSelect label="Processo" detailed emptyOption={false} selected={draft.process} disabled={busy||!!target&&'process' in target} loadOptions={loadProcesses}
    onChange={item=>set({process:item&&target&&'client' in target?chosen(target.client.name,item as Choice):undefined})}/>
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
  </>}
 </Modal>;
}
