import {useCallback,useEffect,useId,useRef,useState,type FormEvent,type InputHTMLAttributes} from 'react';
import {leadFields,type Lead,type LeadDetail,type LeadFailure,type LeadFields as Fields,type LeadOptionField} from '../../../shared/leads';
import type {CommercialChannel,ProfileReference} from '../../../shared/profile';
import {Button} from '../../design-system/primitives';
import {useExperience} from '../../feedback/ExperienceProvider';
import {Modal} from '../Modal';
import {cpfDigits,formatCpf} from '../../../shared/cpf';
import {FormInput,FormTextarea} from '../../design-system/primitives';
import {Skeleton,SkeletonGroup} from '../Skeleton';
import {SearchableSelect,type SelectedOption} from '../data/SearchableSelect';

type RefKey='city_id'|'unit_id'|'practice_area'|'matter_type_id'|'guide_id'|'situation_id'|'origin_id';
export interface LeadEditor {id:string|null;fields:Fields;refs:Partial<Record<RefKey,ProfileReference|null>>}
export const leadMessages:Record<LeadFailure,string>={
 denied:'Seu papel não permite esta ação nos leads.',
 validation:'Confira os campos: nome, CPF com 11 dígitos, tipo de processo, unidade e situação são obrigatórios.',
 not_found:'Lead não encontrado. Atualize a lista.',conflict:'Já existe um registro igual.',
 client_exists:'Este CPF já é de um cliente: o cadastro completo está na página Clientes.',
 in_use:'Este lead possui registros vinculados. Inative o cadastro para preservar esses vínculos.',
 unavailable:'Não foi possível acessar os leads. Tente novamente.',failed:'Não foi possível concluir a operação.',
};

export function editorFromLead(detail:LeadDetail):LeadEditor {
 const {fields,labels}=detail;
 return {id:detail.row.id,fields,refs:{
  city_id:fields.city_id&&labels.city?{id:fields.city_id,name:labels.city}:null,
  unit_id:{id:fields.unit_id!,name:labels.unit},
  practice_area:{id:labels.practice_area_id,name:labels.practice_area},
  matter_type_id:{id:fields.matter_type_id!,name:labels.matter_type},
  guide_id:fields.guide_id&&labels.guide?{id:fields.guide_id,name:labels.guide}:null,
  situation_id:{id:fields.situation_id!,name:labels.situation},
  origin_id:fields.origin_id&&labels.origin?{id:fields.origin_id,name:labels.origin}:null,
 }};
}
/** Phone mask for display; only digits are stored. */
export function phoneDigits(value:string|null|undefined){return (value??'').replace(/\D/g,'').slice(0,13);}
export function formatPhone(value:string|null|undefined){
 const digits=phoneDigits(value);
 if(digits.length<=2)return digits;
 const local=digits.length>11?digits.slice(-11):digits,prefix=digits.length>11?'+'+digits.slice(0,-11)+' ':'';
 const area=local.slice(0,2),rest=local.slice(2),split=rest.length>8?5:4;
 return prefix+`(${area}) `+rest.slice(0,split)+(rest.length>split?'-'+rest.slice(split):'');
}

function Reference({field,label,selected,busy,parent,onChange,onFreeText}:{field:LeadOptionField;label:string;selected?:SelectedOption;busy:boolean;parent?:string;onChange(option:SelectedOption|undefined):void;onFreeText?(text:string):void}){
 const load=useCallback(async(search:string,offset:number)=>{
  const result=await window.edict?.leads.options({field,search,offset,parent});
  if(!result?.ok)throw new Error('Não foi possível carregar as opções.');
  return result.data;
 },[field,parent]);
 return <SearchableSelect key={parent} label={label} disabled={busy} selected={selected} loadOptions={load} onChange={onChange} onFreeText={onFreeText}/>;
}

export function LeadFields({editor,busy,onChange}:{editor:LeadEditor;busy:boolean;onChange(editor:LeadEditor):void}){
 const change=<K extends keyof Fields>(key:K,value:Fields[K])=>onChange({...editor,fields:{...editor.fields,[key]:value}});
 const reference=(key:RefKey,option:SelectedOption|undefined)=>{
  const value=option?.value??null,refs={...editor.refs,[key]:value?{id:value,name:option!.label}:null},fields={...editor.fields};
  if(key==='practice_area'){if(value!==editor.refs.practice_area?.id){fields.matter_type_id=null;refs.matter_type_id=null;}}
  else fields[key]=value;
  // A chosen IBGE city stores only its id; clearing removes both forms of the place.
  if(key==='city_id')fields.city_name=null;
  onChange({...editor,fields,refs});
 };
 type TextKey='name'|'address'|'neighborhood';
 const field=(key:TextKey,label:string,maxLength:number,props:InputHTMLAttributes<HTMLInputElement>={})=><FormInput key={key} label={label} maxLength={maxLength} disabled={busy} value={editor.fields[key]??''} onChange={event=>change(key,event.target.value)} autoComplete="off" {...props}/>;
 const area=editor.refs.practice_area?.id;
 const option=(ref?:ProfileReference|null):SelectedOption|undefined=>ref?{value:ref.id,label:ref.name}:undefined;
 // Typed text that is not an IBGE option is kept as city_name, without an id.
 const city=editor.fields.city_id?option(editor.refs.city_id):editor.fields.city_name?{value:'',label:editor.fields.city_name}:undefined;
 return <>
  <fieldset className="user-field-group"><legend>Dados do lead</legend>
   {field('name','Nome',120,{required:true,autoFocus:true,'data-modal-autofocus':''} as InputHTMLAttributes<HTMLInputElement>)}
   <FormInput label="CPF" inputMode="numeric" maxLength={14} required disabled={busy} autoComplete="off" value={formatCpf(editor.fields.cpf)} onChange={event=>change('cpf',cpfDigits(event.target.value)||null)}/>
   <FormInput label="Telefone" inputMode="tel" maxLength={20} disabled={busy} autoComplete="off" value={formatPhone(editor.fields.phone)} onChange={event=>change('phone',phoneDigits(event.target.value)||null)}/>
  </fieldset>
  <fieldset className="user-field-group"><legend>Processo</legend>
   <Reference field="practice_area" label="Área" selected={option(editor.refs.practice_area)} busy={busy} onChange={option=>reference('practice_area',option)}/>
   <Reference field="matter_type" label="Tipo de processo" parent={area} selected={option(editor.refs.matter_type_id)} busy={busy||!area} onChange={option=>reference('matter_type_id',option)}/>
   <Reference field="situation" label="Situação" selected={option(editor.refs.situation_id)} busy={busy} onChange={value=>reference('situation_id',value)}/>
  </fieldset>
  <fieldset className="user-field-group"><legend>Endereço</legend>
   {field('address','Endereço (rua e número)',200)}
   {field('neighborhood','Bairro',120)}
   <Reference field="city" label="Cidade" selected={city} busy={busy} onChange={value=>reference('city_id',value)}
    onFreeText={text=>onChange({...editor,fields:{...editor.fields,city_id:null,city_name:text.slice(0,120)},refs:{...editor.refs,city_id:null}})}/>
  </fieldset>
  <fieldset className="user-field-group"><legend>Captação</legend>
   <Reference field="unit" label="Unidade" selected={option(editor.refs.unit_id)} busy={busy} onChange={option=>reference('unit_id',option)}/>
   <Reference field="origin" label="Origem" selected={option(editor.refs.origin_id)} busy={busy} onChange={value=>reference('origin_id',value)}/>
   <Reference field="guide" label="Guia" selected={option(editor.refs.guide_id)} busy={busy} onChange={option=>reference('guide_id',option)}/>
   <FormTextarea label="Anotações" rows={4} maxLength={3000} autoComplete="off" disabled={busy} value={editor.fields.notes??''} onChange={event=>change('notes',event.target.value||null)}/>
  </fieldset>
 </>;
}

/** Mirrors the four field groups of the lead form. */
export function LeadFormSkeleton(){
 return <SkeletonGroup label="Carregando lead" className="modal-form user-form user-form-skeleton">
  {[3,3,3,3].map((count,group)=><fieldset key={group} className="user-field-group" aria-hidden="true"><legend><Skeleton width={90}/></legend>
   {Array.from({length:count},(_,index)=><Skeleton key={index} variant="field"/>)}
  </fieldset>)}
 </SkeletonGroup>;
}

/**
 * Cadastro e edição de lead num modal próprio, no molde do ClientModal: usado pelo Comercial e por quem precisa criar um
 * lead a partir de outra tela (como o "Adicionar contato" das Conversas). O canal (externo ou online) vem de quem abre.
 */
export function LeadModal({editor,loading=false,channel,onChange,onClose,onSaved}:{editor:LeadEditor|null;loading?:boolean;channel:CommercialChannel;
 onChange(editor:LeadEditor):void;onClose():void;onSaved(lead:Lead):void}){
 const [busy,setBusy]=useState(false),[error,setError]=useState('');
 const formId=useId(),alive=useRef(false),{play}=useExperience();
 useEffect(()=>{alive.current=true;return()=>{alive.current=false;};},[]);
 useEffect(()=>{if(!editor)setError('');},[editor]);
 const fail=(code:LeadFailure)=>{setError(leadMessages[code]);play('error');};
 async function save(event:FormEvent){
  event.preventDefault();if(!editor||busy)return;
  if(!leadFields(editor.fields)){fail('validation');return;}
  setBusy(true);setError('');play('submit');
  try{
   const result=await window.edict?.leads.save({id:editor.id,channel,fields:editor.fields});
   if(!alive.current)return;
   if(result?.ok){onSaved(result.data);play('success');}else fail(result?.code??'unavailable');
  }catch{if(alive.current)fail('unavailable');}
  finally{if(alive.current)setBusy(false);}
 }
 return <Modal open={!!editor||loading} title="Lead" size="user" busy={busy} loading={loading} onClose={onClose}
  footer={<><Button variant="text" disabled={busy} onClick={onClose}>Cancelar</Button><Button type="submit" form={formId} disabled={busy||loading}>{busy?'Salvando…':'Salvar'}</Button></>}>
  {loading&&<LeadFormSkeleton/>}
  {editor&&<form id={formId} className="modal-form user-form" aria-label={editor.id?'Editar lead':'Novo lead'} onSubmit={save}>
   <LeadFields editor={editor} busy={busy} onChange={onChange}/>{error&&<p className="settings-error" role="alert">{error}</p>}
  </form>}
 </Modal>;
}
