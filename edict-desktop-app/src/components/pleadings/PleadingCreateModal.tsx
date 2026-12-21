import {useCallback,useEffect,useRef,useState} from 'react';
import type {PleadingDetail} from '../../../shared/pleadings';
import type {UserProfile} from '../../../shared/profile';
import {FormTextarea} from '../../design-system/primitives';
import {useExperience} from '../../feedback/ExperienceProvider';
import {Modal} from '../Modal';
import {SearchableSelect,type SelectedOption} from '../data/SearchableSelect';
import {toast} from '../toast';
import {loadPleadingTypes,loadResponsibles} from './pleading-options';
import {loadProcesses} from '../cases/case-option';
import {pleadingMessage} from './pleading-text';

/** New pleading: case (of the open area), type, who signs as responsible and a note for this case. The agents choose the rest. */
export function PleadingCreateModal({open,area,profile,onClose,onCreated}:{open:boolean;area:string;profile:UserProfile;onClose():void;onCreated(detail:PleadingDetail):void}){
 const [kase,setCase]=useState<SelectedOption>(),[type,setType]=useState<SelectedOption>(),[responsible,setResponsible]=useState<SelectedOption>(),[instructions,setInstructions]=useState('');
 const [busy,setBusy]=useState(false),id=useRef(''),{play}=useExperience();
 useEffect(()=>{
  if(!open)return;
  id.current=crypto.randomUUID();setCase(undefined);setInstructions('');setResponsible({value:profile.id,label:profile.name});setType(undefined);
  // A single type is already the choice.
  void loadPleadingTypes('',0).then(({options})=>{if(options.length===1)setType(options[0]);}).catch(error=>toast.error((error as Error).message));
 },[open,profile.id,profile.name]);
 const loadCases=useCallback((search:string,offset:number)=>loadProcesses(search,offset,area),[area]);
 async function create(){
  if(busy)return;
  if(!kase?.value||!type?.value){toast.error('Escolha o processo e o tipo de peça.');play('error');return;}
  setBusy(true);play('submit');
  try{
   const result=await window.edict?.pleadings.create({id:id.current,caseId:kase.value,typeId:type.value,responsibleId:responsible?.value??null,instructions:instructions.trim()||null});
   if(result?.ok){onCreated(result.data);play('success');}
   else{toast.error(pleadingMessage(result?.code));play('error');}
  }catch{toast.error(pleadingMessage(undefined));play('error');}
  finally{setBusy(false);}
 }
 return <Modal open={open} title="Nova peça" size="fields-selects" busy={busy} onClose={onClose} onSubmit={()=>void create()} formLabel="Nova peça"
  submitLabel="Escrever peça" submittingLabel="Enviando…" canSubmit={!!kase?.value&&!!type?.value}>
  <SearchableSelect label="Processo: nome, CPF ou número" detailed emptyOption={false} selected={kase} disabled={busy} loadOptions={loadCases}
   onChange={item=>setCase(item&&{value:item.value,label:`${item.label} · ${item.detail}`})}/>
  <SearchableSelect label="Tipo de peça" emptyOption={false} selected={type} disabled={busy} loadOptions={loadPleadingTypes} onChange={setType}/>
  <SearchableSelect label="Responsável que assina" selected={responsible} disabled={busy} loadOptions={loadResponsibles} onChange={setResponsible}/>
  <FormTextarea label="Orientação (opcional)" maxLength={4000} disabled={busy} value={instructions} onChange={event=>setInstructions(event.target.value)}/>
 </Modal>;
}
