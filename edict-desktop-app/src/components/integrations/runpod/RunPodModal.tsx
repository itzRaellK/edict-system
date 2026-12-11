import {useEffect,useId,useMemo,useState} from 'react';
import {runPodMessages,runPodSchedule,shortTime,weekdayLabels,type RunPodPod,type RunPodSchedule} from '../../../../shared/runpod';
import {Button} from '../../../design-system/primitives';
import {SearchableSelect,type OptionPage} from '../../data/SearchableSelect';
import {Modal} from '../../Modal';

type Option={value:string;label:string};
/** Fixed options, filtered and paged 20 at a time like any other selector. */
function fixedOptions(options:Option[]){
 return async(search:string,offset:number,limit:number):Promise<OptionPage>=>{
  const text=search.trim().toLowerCase(),found=text?options.filter(option=>option.label.toLowerCase().includes(text)):options;
  return {options:found.slice(offset,offset+limit),nextOffset:offset+limit<found.length?offset+limit:null};
 };
}
const halfHours=Array.from({length:48},(_,index)=>`${String(Math.floor(index/2)).padStart(2,'0')}:${index%2?'30':'00'}`);
const idleChoices=[5,10,15,20,30,45,60,90,120,180,240];
const scheduleOf=(pod:RunPodPod):RunPodSchedule=>({automatic:pod.automatic,start_time:shortTime(pod.start_time),stop_time:shortTime(pod.stop_time),weekdays:pod.weekdays,idle_minutes:pod.idle_minutes});
const startLabel=(time:string)=>`Liga às ${time}`,stopLabel=(time:string)=>`Desliga às ${time}`,idleLabel=(minutes:number)=>`Sem uso, desliga após ${minutes} min`;

/** Automatic control of a pod: one field per line, saved straight to runpod.pods (audit by trigger). */
export function RunPodModal({pod,onClose,onSaved}:{pod:RunPodPod|null;onClose():void;onSaved(pod:RunPodPod):void}){
 const formId=useId();
 const [draft,setDraft]=useState<RunPodSchedule|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState('');
 useEffect(()=>{if(pod){setDraft(scheduleOf(pod));setError('');}},[pod]);
 const loadStart=useMemo(()=>fixedOptions(halfHours.map(time=>({value:time,label:startLabel(time)}))),[]);
 const loadStop=useMemo(()=>fixedOptions(halfHours.map(time=>({value:time,label:stopLabel(time)}))),[]);
 const loadIdle=useMemo(()=>fixedOptions(idleChoices.map(minutes=>({value:String(minutes),label:idleLabel(minutes)}))),[]);
 const set=<K extends keyof RunPodSchedule>(key:K,value:RunPodSchedule[K])=>setDraft(current=>current&&{...current,[key]:value});
 const save=async()=>{
  if(!pod||!draft)return;
  const values=runPodSchedule(draft);
  if(!values){setError(runPodMessages.validation);return;}
  setBusy(true);setError('');
  try{
   const result=await window.edict?.runpod.save({id:pod.id,values});
   if(result?.ok)onSaved(result.data);
   else setError(runPodMessages[result?.code??'unavailable']);
  }catch{setError(runPodMessages.unavailable);}
  finally{setBusy(false);}
 };
 return <Modal open={!!pod} size="form" title={pod?.name??'Pod'} busy={busy} onClose={onClose}
  footer={<><Button type="button" variant="text" disabled={busy} onClick={onClose}>Cancelar</Button><Button type="submit" form={formId} disabled={busy}>{busy?'Salvando…':'Salvar'}</Button></>}>
  {draft&&<form id={formId} className="modal-form" onSubmit={event=>{event.preventDefault();void save();}}>
   <div className="integration-switch-row">
    <div>
     <span className="integration-switch-label" id={`${formId}-automatic`}>Automático</span>
     <p className="integration-note">Liga o pod alguns minutos antes do horário e quando uma leitura precisar dele; desliga no fim do horário ou depois do tempo sem uso. Horário de Brasília.</p>
    </div>
    <button type="button" role="switch" className="integration-switch" aria-labelledby={`${formId}-automatic`} aria-checked={draft.automatic} disabled={busy} onClick={()=>set('automatic',!draft.automatic)}><span/></button>
   </div>
   <SearchableSelect label="Hora de ligar" emptyOption={false} disabled={busy} selected={{value:draft.start_time,label:startLabel(draft.start_time)}} loadOptions={loadStart} onChange={option=>option?.value&&set('start_time',option.value)}/>
   <SearchableSelect label="Hora de desligar" emptyOption={false} disabled={busy} selected={{value:draft.stop_time,label:stopLabel(draft.stop_time)}} loadOptions={loadStop} onChange={option=>option?.value&&set('stop_time',option.value)}/>
   <SearchableSelect label="Minutos sem uso" emptyOption={false} disabled={busy} selected={{value:String(draft.idle_minutes),label:idleLabel(draft.idle_minutes)}} loadOptions={loadIdle} onChange={option=>option?.value&&set('idle_minutes',Number(option.value))}/>
   <div className="integration-days" role="group" aria-label="Dias da semana">
    {weekdayLabels.map(([day,short,name])=><button key={day} type="button" className="integration-day" aria-pressed={draft.weekdays.includes(day)} aria-label={name} disabled={busy}
     onClick={()=>set('weekdays',draft.weekdays.includes(day)?draft.weekdays.filter(item=>item!==day):[...draft.weekdays,day].sort((a,b)=>a-b))}>{short}</button>)}
   </div>
   {error&&<p className="integration-error" role="alert">{error}</p>}
  </form>}
 </Modal>;
}
