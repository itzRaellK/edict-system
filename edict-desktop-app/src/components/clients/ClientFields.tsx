import {toast} from '../toast';
import {useCallback,useRef,useState,type InputHTMLAttributes} from 'react';
import {documentDigits,formatDocument,formatPostalCode,postalCodeDigits,type ClientDetail,type ClientFailure,type ClientFields as Fields,type ClientFormOption,type PersonType} from '../../../shared/clients';
import type {ProfileReference} from '../../../shared/profile';
import {FormInput,FormTextarea,Button} from '../../design-system/primitives';
import {Skeleton,SkeletonGroup} from '../Skeleton';
import {SearchableSelect,type SelectedOption} from '../data/SearchableSelect';
import {formatPhone,phoneDigits} from '../commercial/LeadFields';

type RefKey='city_id'|'state_id'|'unit_id'|'origin_id';
export interface ClientEditor {id:string|null;fields:Fields;refs:Partial<Record<RefKey,ProfileReference|null>>;derivedState?:string|null}
export const clientMessages:Record<ClientFailure,string>={
 denied:'Seu papel não permite esta ação nos clientes.',
 validation:'Confira os campos: nome, CPF (11 dígitos) ou CNPJ (14 dígitos) e unidade são obrigatórios.',
 not_found:'Cliente não encontrado. Atualize a lista.',conflict:'Este lead já foi convertido em cliente.',
 document_exists:'Já existe cliente com este CPF/CNPJ. Confira na página Clientes; se estiver inativo, reative o cadastro.',
 in_use:'Este cliente possui registros vinculados. Inative o cadastro para preservar esses vínculos.',
 unavailable:'Não foi possível acessar os clientes. Tente novamente.',failed:'Não foi possível concluir a operação.',
};
const ref=(id:string|null,name:string|null|undefined)=>id&&name?{id,name}:null;
export function editorFromClient(detail:ClientDetail):ClientEditor {
 const {fields,labels}=detail;
 return {id:detail.row.id,fields:{...fields,lead_id:null},derivedState:fields.city_id?labels.city?.split(' - ').at(-1)??null:null,refs:{
  city_id:ref(fields.city_id,labels.city),state_id:fields.city_id?null:ref(fields.state_id,labels.state),
  unit_id:ref(fields.unit_id,labels.unit),origin_id:ref(fields.origin_id,labels.origin),
 }};
}
const option=(value?:ProfileReference|null):SelectedOption|undefined=>value?{value:value.id,label:value.name}:undefined;

function Reference({field,label,selected,busy,onChange,onFreeText}:{field:ClientFormOption;label:string;selected?:SelectedOption;busy:boolean;onChange(option:SelectedOption|undefined):void;onFreeText?(text:string):void}){
 const load=useCallback(async(search:string,offset:number)=>{
  const result=await window.edict?.clients.options({field,search,offset});
  if(!result?.ok)throw new Error('Não foi possível carregar as opções.');
  return result.data;
 },[field]);
 return <SearchableSelect label={label} disabled={busy} selected={selected} loadOptions={load} onChange={onChange} onFreeText={onFreeText}/>;
}

export function ClientFields({editor,busy,onChange}:{editor:ClientEditor;busy:boolean;onChange(editor:ClientEditor):void}){
 const {fields}=editor,company=fields.person_type==='company';
 const change=<K extends keyof Fields>(key:K,value:Fields[K])=>onChange({...editor,fields:{...fields,[key]:value}});
 const reference=(key:RefKey,selected:SelectedOption|undefined)=>{
  const value=selected?.value??null,next={...fields,[key]:value},refs={...editor.refs,[key]:value?{id:value,name:selected!.label}:null};
  // An IBGE city stores only its id (state derived); clearing removes every form of the place.
  if(key==='city_id'){next.city_name=null;next.state_id=null;refs.state_id=null;}
  onChange({...editor,fields:next,refs,derivedState:key==='city_id'&&value?selected!.label.split(' - ').at(-1)??null:key==='city_id'?null:editor.derivedState});
 };
 const [lookingUp,setLookingUp]=useState(false);
 const latest=useRef(editor);latest.current=editor;
 const lookupRequest=useRef(0);
 async function findPostalCode(){
  const digits=postalCodeDigits(fields.postal_code);
  if(digits.length!==8){toast.error('Informe os 8 dígitos do CEP.');return;}
  const request=++lookupRequest.current,start=latest.current.fields;
  setLookingUp(true);
  const result=await window.edict?.clients.lookupPostalCode({postalCode:digits}).catch(()=>undefined);
  if(request!==lookupRequest.current)return;
  if(!result?.ok){setLookingUp(false);toast.error(result?.code==='not_found'?'CEP não encontrado.':'Não foi possível consultar o CEP.');return;}
  // Fill only fields the person did not change while the lookup was running.
  const current=latest.current,next={...current.fields},refs={...current.refs};let derived=current.derivedState;
  if(current.fields.address===start.address&&result.data.address)next.address=result.data.address;
  if(current.fields.neighborhood===start.neighborhood&&result.data.neighborhood)next.neighborhood=result.data.neighborhood;
  if(current.fields.city_id===start.city_id&&current.fields.city_name===start.city_name&&result.data.city){
   next.city_id=result.data.city.id;next.city_name=null;next.state_id=null;refs.city_id=result.data.city;refs.state_id=null;derived=result.data.city.name.split(' - ').at(-1)??null;
  }
  onChange({...current,fields:next,refs,derivedState:derived});
  setLookingUp(false);
 }
 const field=(key:'name'|'identity_number'|'address'|'neighborhood',label:string,maxLength:number,props:InputHTMLAttributes<HTMLInputElement>={})=>
  <FormInput key={key} label={label} maxLength={maxLength} disabled={busy} value={fields[key]??''} onChange={event=>change(key,event.target.value)} autoComplete="off" {...props}/>;
 const city=fields.city_id?option(editor.refs.city_id):fields.city_name?{value:'',label:fields.city_name}:undefined;
 return <>
  <fieldset className="client-person-type" aria-label="Tipo de pessoa">
   {([['individual','Pessoa física'],['company','Pessoa jurídica']] as [PersonType,string][]).map(([value,label])=><label key={value} className="user-flag">
    <input type="radio" name="person_type" value={value} checked={fields.person_type===value} disabled={busy}
     onChange={()=>onChange({...editor,fields:{...fields,person_type:value,document:documentDigits(fields.document,value)||null,identity_number:value==='company'?null:fields.identity_number}})}/>{label}
   </label>)}
  </fieldset>
  <fieldset className="user-field-group"><legend>{company?'Dados da empresa':'Dados pessoais'}</legend>
   {field('name',company?'Razão social':'Nome',160,{required:true,autoFocus:true,'data-modal-autofocus':''} as InputHTMLAttributes<HTMLInputElement>)}
   <FormInput label={company?'CNPJ':'CPF'} inputMode="numeric" maxLength={company?18:14} required disabled={busy} autoComplete="off"
    value={formatDocument(fields.document,fields.person_type)} onChange={event=>change('document',documentDigits(event.target.value,fields.person_type)||null)}/>
   {!company&&field('identity_number','RG',20)}
   <FormInput label="Telefone" inputMode="tel" maxLength={20} disabled={busy} autoComplete="off" value={formatPhone(fields.phone)} onChange={event=>change('phone',phoneDigits(event.target.value)||null)}/>
  </fieldset>
  <fieldset className="user-field-group"><legend>Endereço</legend>
   <div className="postal-code-field">
    <FormInput label="CEP" inputMode="numeric" maxLength={9} disabled={busy} autoComplete="off" value={formatPostalCode(fields.postal_code)}
     onChange={event=>{lookupRequest.current++;change('postal_code',postalCodeDigits(event.target.value)||null);setLookingUp(false);}}
     onKeyDown={event=>{if(event.key==='Enter'){event.preventDefault();void findPostalCode();}}}/>
    <Button iconOnly size="xs" label="Buscar CEP" icon="search" variant="blue-hover" disabled={busy||lookingUp} onClick={()=>void findPostalCode()}/>
   </div>
   {field('address','Endereço (rua e número)',200)}
   {field('neighborhood','Bairro',120)}
   <Reference field="city" label="Cidade" selected={city} busy={busy} onChange={value=>reference('city_id',value)}
    onFreeText={text=>onChange({...editor,fields:{...fields,city_id:null,city_name:text.slice(0,120)},refs:{...editor.refs,city_id:null},derivedState:null})}/>
   {fields.city_id
    ?<FormInput label="Estado" disabled value={editor.derivedState??''} readOnly/>
    :<Reference field="state" label="Estado" selected={option(editor.refs.state_id)} busy={busy} onChange={value=>reference('state_id',value)}/>}
  </fieldset>
  <fieldset className="user-field-group"><legend>Captação</legend>
   <Reference field="unit" label="Unidade" selected={option(editor.refs.unit_id)} busy={busy} onChange={value=>reference('unit_id',value)}/>
   <Reference field="origin" label="Origem" selected={option(editor.refs.origin_id)} busy={busy} onChange={value=>reference('origin_id',value)}/>
  </fieldset>
  <fieldset className="user-field-group"><legend>Anotações</legend>
   <FormTextarea label="Anotações" rows={4} maxLength={3000} autoComplete="off" disabled={busy} value={fields.notes??''} onChange={event=>change('notes',event.target.value||null)}/>
  </fieldset>
 </>;
}

export function ClientFormSkeleton(){
 return <SkeletonGroup label="Carregando cliente" className="modal-form user-form user-form-skeleton">
  {[4,5,2,1].map((count,group)=><fieldset key={group} className="user-field-group" aria-hidden="true"><legend><Skeleton width={90}/></legend>
   {Array.from({length:count},(_,index)=><Skeleton key={index} variant="field"/>)}
  </fieldset>)}
 </SkeletonGroup>;
}

/** The origin linked to the person creating the record, when exactly one exists. */
export async function ownOrigin(profileId:string):Promise<ProfileReference|null>{
 const result=await window.edict?.clients.options({field:'origin',parent:profileId,offset:0}).catch(()=>undefined);
 return result?.ok&&result.data.options.length===1?{id:result.data.options[0].value,name:result.data.options[0].label}:null;
}
