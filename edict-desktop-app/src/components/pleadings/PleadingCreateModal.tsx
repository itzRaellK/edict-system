import {useCallback,useEffect,useRef,useState} from 'react';
import type {PleadingDetail,PleadingOptions} from '../../../shared/pleadings';
import type {UserProfile} from '../../../shared/profile';
import {FormTextarea} from '../../design-system/primitives';
import {useExperience} from '../../feedback/ExperienceProvider';
import {Modal} from '../Modal';
import {SearchableSelect,type SelectedOption} from '../data/SearchableSelect';
import {toast} from '../toast';
import {pleadingMessage} from './pleading-text';

const pageSize=20;
/** New pleading: case, type, who signs as responsible and a note for this case. The agents choose the rest. */
export function PleadingCreateModal({open,profile,onClose,onCreated}:{open:boolean;profile:UserProfile;onClose():void;onCreated(detail:PleadingDetail):void}){
 const [kase,setCase]=useState<SelectedOption>(),[type,setType]=useState<SelectedOption>(),[responsible,setResponsible]=useState<SelectedOption>(),[instructions,setInstructions]=useState('');
 const [busy,setBusy]=useState(false),options=useRef<Promise<PleadingOptions>|null>(null),id=useRef(''),{play}=useExperience();
 const load=useCallback(()=>options.current??=(async()=>{
  const result=await window.edict?.pleadings.options();
  if(!result?.ok){options.current=null;throw new Error(pleadingMessage(result?.code));}
  return result.data;
 })(),[]);
 useEffect(()=>{
  if(!open)return;
  id.current=crypto.randomUUID();options.current=null;setCase(undefined);setInstructions('');setResponsible({value:profile.id,label:profile.name});setType(undefined);
  // A single type is already the choice.
  void load().then(data=>{if(data.types.length===1)setType({value:data.types[0]!.id,label:data.types[0]!.name});}).catch(error=>toast.error((error as Error).message));
 },[open,load,profile.id,profile.name]);
 const loadCases=useCallback(async(search:string,offset:number)=>{
  const result=await window.edict?.pleadings.cases({search,offset});
  if(!result?.ok)throw new Error(pleadingMessage(result?.code));
  return {options:result.data.options.map(item=>({value:item.id,label:item.label})),nextOffset:result.data.nextOffset};
 },[]);
 const among=useCallback((field:'types'|'people')=>async(search:string,offset:number)=>{
  const term=search.trim().toLocaleLowerCase('pt-BR'),found=(await load())[field].filter(item=>item.name.toLocaleLowerCase('pt-BR').includes(term));
  return {options:found.slice(offset,offset+pageSize).map(item=>({value:item.id,label:item.name})),nextOffset:found.length>offset+pageSize?offset+pageSize:null};
 },[load]);
 const loadTypes=useCallback(among('types'),[among]),loadPeople=useCallback(among('people'),[among]);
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
 return <Modal open={open} title="Nova peça" size="form" busy={busy} onClose={onClose} onSubmit={()=>void create()} formLabel="Nova peça" formClassName="modal-form user-form"
  submitLabel="Escrever peça" submittingLabel="Enviando…" canSubmit={!!kase?.value&&!!type?.value}>
  <fieldset className="user-field-group"><legend>Peça</legend>
   <SearchableSelect label="Processo" emptyOption={false} selected={kase} disabled={busy} loadOptions={loadCases} onChange={setCase}/>
   <SearchableSelect label="Tipo de peça" emptyOption={false} selected={type} disabled={busy} loadOptions={loadTypes} onChange={setType}/>
   <SearchableSelect label="Responsável que assina" selected={responsible} disabled={busy} loadOptions={loadPeople} onChange={setResponsible}/>
  </fieldset>
  <fieldset className="user-field-group"><legend>Orientação para este caso</legend>
   <FormTextarea label="Orientação (opcional)" maxLength={4000} disabled={busy} value={instructions} onChange={event=>setInstructions(event.target.value)}/>
  </fieldset>
 </Modal>;
}
