import {useCallback,useEffect,useId,useRef,useState,type FormEvent} from 'react';
import {caseFields,emptyCaseFields,formatLawsuit,lawsuitDigits,trackLabels,type Case,type CaseFailure,type CaseFields,type CaseOptionField,type CaseTrack} from '../../../shared/cases';
import type {ProfileReference} from '../../../shared/profile';
import {Button,FormInput} from '../../design-system/primitives';
import {useExperience} from '../../feedback/ExperienceProvider';
import {Modal} from '../Modal';
import {SelectionChip} from '../SelectionChip';
import {SearchableSelect,type SelectedOption} from '../data/SearchableSelect';
import './cases.css';

export interface CaseEditor {
 id:string|null;fields:CaseFields;startTrack:CaseTrack;
 /** Created inside a client: the client is already chosen and the field is not shown. */
 clientFixed?:boolean;
 refs:{client?:ProfileReference;practice_area?:ProfileReference;matter_type?:ProfileReference;responsible?:ProfileReference;secondary:ProfileReference[]};
}
export const caseMessages:Record<CaseFailure,string>={
 denied:'Sua sessão não permite esta ação nos processos.',
 validation:'Confira os campos: via inicial, cliente, responsável, área e tipo de ação principal são obrigatórios; o número CNJ tem 20 dígitos.',
 not_found:'Processo não encontrado. Atualize a lista.',conflict:'Não foi possível salvar: o registro mudou. Atualize a lista.',
 has_documents:'A pasta deste processo tem arquivos. Exclua ou mova os arquivos antes de excluir o processo.',
 in_use:'Este processo tem registros vinculados e não pode ser excluído.',
 stale:'A atividade já foi concluída por outra pessoa. Atualize o andamento.',closed:'Processo encerrado ou inativo: altere a situação para reabrir.',
 finished:'Esta é a última atividade do fluxo. Encerre o processo pela situação.',
 unavailable:'Não foi possível acessar os processos. Tente novamente.',failed:'Não foi possível concluir a operação.',
};
export function newCaseEditor(responsible:ProfileReference):CaseEditor{
 return {id:null,fields:emptyCaseFields(responsible.id),startTrack:'administrative',refs:{responsible,secondary:[]}};
}
export function editorFromCase(row:Case):CaseEditor{
 return {id:row.id,startTrack:row.stage.track,fields:{client_id:row.client.id,practice_area_id:row.practice_area.id,matter_type_id:row.matter_type.id,
  secondary_matter_type_ids:row.secondary_matter_types.map(item=>item.id),responsible_user_id:row.responsible.id,protocol_number:row.protocol_number,lawsuit_number:row.lawsuit_number},
  refs:{client:row.client,practice_area:row.practice_area,matter_type:row.matter_type,responsible:row.responsible,secondary:row.secondary_matter_types}};
}
const option=(value?:ProfileReference):SelectedOption|undefined=>value?{value:value.id,label:value.name}:undefined;
const reference=(value?:SelectedOption):ProfileReference|undefined=>value?{id:value.value!,name:value.label}:undefined;

function CaseOption({field,label,selected,parent,exclude,disabled,multiple,checked,onChange}:{field:CaseOptionField;label:string;selected?:SelectedOption;parent?:string;exclude?:string;disabled:boolean;multiple?:boolean;checked?:readonly string[];onChange(option:SelectedOption|undefined):void}){
 const load=useCallback(async(search:string,offset:number)=>{
  const result=await window.edict?.cases.options({field,search,offset,...(parent?{parent}:{})});
  if(!result?.ok)throw new Error('Não foi possível carregar as opções.');
  return exclude?{...result.data,options:result.data.options.filter(item=>item.value!==exclude)}:result.data;
 },[field,parent,exclude]);
 return <SearchableSelect key={field+(parent??'')} label={label} disabled={disabled} selected={selected} loadOptions={load} onChange={onChange} multiple={multiple} checked={checked} emptyOption={!multiple}/>;
}

function CaseFieldsForm({editor,busy,onChange}:{editor:CaseEditor;busy:boolean;onChange(editor:CaseEditor):void}){
 const {fields,refs}=editor;
 const set=(next:Partial<CaseFields>,nextRefs:Partial<CaseEditor['refs']>={})=>onChange({...editor,fields:{...fields,...next},refs:{...refs,...nextRefs}});
 const toggleSecondary=(value?:SelectedOption)=>{
  const item=reference(value);
  if(!item||item.id===fields.matter_type_id)return;
  if(fields.secondary_matter_type_ids.includes(item.id)){removeSecondary(item.id);return;}
  if(fields.secondary_matter_type_ids.length>=20)return;
  set({secondary_matter_type_ids:[...fields.secondary_matter_type_ids,item.id]},{secondary:[...refs.secondary,item]});
 };
 const removeSecondary=(id:string)=>set({secondary_matter_type_ids:fields.secondary_matter_type_ids.filter(item=>item!==id)},{secondary:refs.secondary.filter(item=>item.id!==id)});
 return <>
  <fieldset className="user-field-group"><legend>Processo</legend>
   {!editor.id&&<fieldset className="client-person-type" aria-label="Via inicial">
    {(['administrative','judicial'] as CaseTrack[]).map(track=><label key={track} className="user-flag">
     <input type="radio" name="start_track" value={track} checked={editor.startTrack===track} disabled={busy}
      onChange={()=>onChange({...editor,startTrack:track,fields:{...fields,...(track==='administrative'?{lawsuit_number:null}:{protocol_number:null})}})}/>Via {trackLabels[track].toLowerCase()}
    </label>)}
   </fieldset>}
   {(editor.id||editor.startTrack==='administrative')&&<FormInput label="Número do protocolo (administrativo)" maxLength={40} disabled={busy} autoComplete="off" value={fields.protocol_number??''}
    onChange={event=>set({protocol_number:event.target.value||null})}/>}
   {(editor.id||editor.startTrack==='judicial')&&<FormInput label="Número do processo (CNJ)" inputMode="numeric" maxLength={25} disabled={busy} autoComplete="off" value={formatLawsuit(fields.lawsuit_number)}
    onChange={event=>set({lawsuit_number:lawsuitDigits(event.target.value)||null})}/>}
   {!editor.clientFixed&&<CaseOption field="client" label="Cliente" selected={option(refs.client)} disabled={busy||!!editor.id}
    onChange={value=>set({client_id:value?.value??''},{client:reference(value)})}/>}
   <CaseOption field="responsible" label="Responsável" selected={option(refs.responsible)} disabled={busy}
    onChange={value=>set({responsible_user_id:value?.value??''},{responsible:reference(value)})}/>
  </fieldset>
  <fieldset className="user-field-group"><legend>Área e tipos de ação</legend>
   <CaseOption field="practice_area" label="Área" selected={option(refs.practice_area)} disabled={busy}
    onChange={value=>{if(value?.value!==fields.practice_area_id)set({practice_area_id:value?.value??'',matter_type_id:'',secondary_matter_type_ids:[]},{practice_area:reference(value),matter_type:undefined,secondary:[]});}}/>
   <CaseOption field="matter_type" label="Tipo de ação principal" parent={fields.practice_area_id||undefined} selected={option(refs.matter_type)} disabled={busy||!fields.practice_area_id}
    onChange={value=>set({matter_type_id:value?.value??'',secondary_matter_type_ids:fields.secondary_matter_type_ids.filter(id=>id!==value?.value)},
     {matter_type:reference(value),secondary:refs.secondary.filter(item=>item.id!==value?.value)})}/>
   <CaseOption field="matter_type" label="Tipos de ação secundários" multiple checked={fields.secondary_matter_type_ids} parent={fields.practice_area_id||undefined} exclude={fields.matter_type_id||undefined} disabled={busy||!fields.practice_area_id} onChange={toggleSecondary}/>
   {refs.secondary.length>0&&<div className="case-secondary-types" aria-label="Tipos de ação secundários">
    {refs.secondary.map(item=><SelectionChip key={item.id} compact label={item.name} disabled={busy} removeLabel={`Remover ${item.name}`} onRemove={()=>removeSecondary(item.id)}/>)}
   </div>}
  </fieldset>
 </>;
}

/** Shared create/edit modal of a process; the client and the starting track are chosen only on creation. */
export function CaseModal({editor,onChange,onClose,onSaved}:{editor:CaseEditor|null;onChange(editor:CaseEditor):void;onClose():void;onSaved(row:Case):void}){
 const [busy,setBusy]=useState(false),[error,setError]=useState('');
 const formId=useId(),alive=useRef(false),{play}=useExperience();
 useEffect(()=>{alive.current=true;return()=>{alive.current=false;};},[]);
 useEffect(()=>{if(!editor)setError('');},[editor]);
 async function save(event:FormEvent){
  event.preventDefault();if(!editor||busy)return;
  if(!caseFields(editor.fields)){setError(caseMessages.validation);play('error');return;}
  setBusy(true);setError('');play('submit');
  try{
   const result=await window.edict?.cases.save({id:editor.id,fields:editor.fields,...(editor.id?{}:{startTrack:editor.startTrack})});
   if(!alive.current)return;
   if(result?.ok){onSaved(result.data);play('success');}
   else{setError(caseMessages[result?.code??'unavailable']);play('error');}
  }catch{if(alive.current){setError(caseMessages.unavailable);play('error');}}
  finally{if(alive.current)setBusy(false);}
 }
 return <Modal open={!!editor} title="Processo" size="form" busy={busy} onClose={onClose}
  footer={<><Button variant="text" disabled={busy} onClick={onClose}>Cancelar</Button><Button type="submit" form={formId} disabled={busy}>{busy?'Salvando…':'Salvar'}</Button></>}>
  {editor&&<form id={formId} className="modal-form user-form" aria-label={editor.id?'Editar processo':'Novo processo'} onSubmit={save}>
   <CaseFieldsForm editor={editor} busy={busy} onChange={onChange}/>{error&&<p className="settings-error" role="alert">{error}</p>}
  </form>}
 </Modal>;
}
