import {useCallback,type InputHTMLAttributes} from 'react';
import type {UserDetail,UserFields as Fields,UserOptionField} from '../../../shared/users';
import type {ProfileReference} from '../../../shared/profile';
import {Skeleton,SkeletonGroup} from '../Skeleton';
import {cpfDigits,formatCpf} from '../../../shared/cpf';
import {FormInput} from '../../design-system/primitives';
import {SearchableSelect,type SelectedOption} from '../data/SearchableSelect';

export interface UserEditor {id:string|null;original?:UserDetail;fields:Fields;refs:Partial<Record<keyof Fields,ProfileReference|null>>;active:boolean}
export function editorFromUser(detail:UserDetail):UserEditor {
 return {id:detail.row.id,original:detail,fields:{...detail.fields,cpf:cpfDigits(detail.fields.cpf)||null},active:detail.row.status==='active',refs:{
  unit_id:detail.row.unit,sector_id:detail.row.sector,job_position_id:detail.row.job_position,contract_type_id:detail.row.contract_type,role_id:detail.row.role,
 }};
}
function ReferenceField({field,label,selected,busy,onChange}:{field:UserOptionField;label:string;selected?:ProfileReference|null;busy:boolean;onChange(option:SelectedOption|undefined):void}){
 const load=useCallback(async(search:string,offset:number)=>{
  const result=await window.edict?.users.options({field,search,offset,purpose:'form'});
  if(!result?.ok)throw new Error('Não foi possível carregar as opções.');
  return result.data;
 },[field]);
 return <SearchableSelect label={label} disabled={busy} selected={selected?{value:selected.id,label:selected.name}:undefined} loadOptions={load} onChange={onChange}/>;
}
export function UserFields({editor,busy,onChange}:{editor:UserEditor;busy:boolean;onChange(editor:UserEditor):void}){
 const movedUnit=!!editor.original&&editor.fields.unit_id!==editor.original.fields.unit_id;
 const movedSector=!!editor.original&&editor.fields.sector_id!==editor.original.fields.sector_id;
 const change=<K extends keyof Fields>(key:K,value:Fields[K])=>onChange({...editor,fields:{...editor.fields,[key]:value}});
 const reference=(key:keyof UserEditor['refs'],option:SelectedOption|undefined)=>{
  const fields={...editor.fields,[key]:option?.value??null};
  if(key==='unit_id'&&fields.unit_id!==editor.fields.unit_id){fields.is_unit_manager=false;fields.is_sector_leader=false;}
  if(key==='sector_id'&&fields.sector_id!==editor.fields.sector_id)fields.is_sector_leader=false;
  onChange({...editor,fields,refs:{...editor.refs,[key]:option?.value?{id:option.value,name:option.label}:null}});
 };
 type TextKey=Exclude<keyof Fields,typeof import('../../../shared/users').userReferenceFields[number]|'is_unit_manager'|'is_sector_leader'>;
 const field=(key:TextKey,label:string,props:InputHTMLAttributes<HTMLInputElement>={})=><FormInput key={key} label={label} maxLength={4096} disabled={busy} value={editor.fields[key]??''} onChange={event=>change(key,event.target.value)} autoComplete="off" {...props}/>;
 return <>
  <fieldset className="user-field-group"><legend>Dados do usuário</legend>
   {field('name','Nome',{required:true,maxLength:120,autoFocus:true,'data-modal-autofocus':''} as InputHTMLAttributes<HTMLInputElement>)}
   {field('cpf','CPF',{inputMode:'numeric',maxLength:14,value:formatCpf(editor.fields.cpf),onChange:event=>change('cpf',cpfDigits(event.target.value)||null)})}
   {field('corporate_email','E-mail corporativo',{type:'email',maxLength:320})}
  </fieldset>
  <fieldset className="user-field-group"><legend>Vínculo profissional</legend>
   <ReferenceField field="sector" label="Setor" selected={editor.refs.sector_id} busy={busy} onChange={option=>reference('sector_id',option)}/>
   <ReferenceField field="unit" label="Unidade" selected={editor.refs.unit_id} busy={busy} onChange={option=>reference('unit_id',option)}/>
   <ReferenceField field="job_position" label="Cargo" selected={editor.refs.job_position_id} busy={busy} onChange={option=>reference('job_position_id',option)}/>
   <ReferenceField field="contract_type" label="Tipo de contrato" selected={editor.refs.contract_type_id} busy={busy} onChange={option=>reference('contract_type_id',option)}/>
   <ReferenceField field="role" label="Papel" selected={editor.refs.role_id} busy={busy} onChange={option=>reference('role_id',option)}/>
   <div className="user-flags">
     <label className="user-flag"><input type="checkbox" aria-label="Líder do setor nesta unidade" disabled={busy||movedUnit||movedSector||!editor.fields.unit_id||!editor.fields.sector_id} checked={editor.fields.is_sector_leader} onChange={event=>change('is_sector_leader',event.target.checked)}/>Líder do setor</label>
     <label className="user-flag"><input type="checkbox" disabled={busy||movedUnit||!editor.fields.unit_id} checked={editor.fields.is_unit_manager} onChange={event=>change('is_unit_manager',event.target.checked)}/>Gestor da unidade</label>
   </div>
  </fieldset>
 </>;
}

/** Mirrors the two real field groups, eight controls and two side-by-side flags. */
export function UserFormSkeleton(){
 return <SkeletonGroup label={'Carregando usu\u00e1rio'} className="modal-form user-form user-form-skeleton">
  {[0,1].map(group=><fieldset key={group} className="user-field-group" aria-hidden="true"><legend><Skeleton width={group===0?80:100}/></legend>
   {Array.from({length:group===0?3:5},(_,field)=>field).map(field=><Skeleton key={field} variant="field" className={group===1?'skeleton-select':''}/>)}
   {group===1&&<div className="user-flags">{[0,1].map(flag=><div key={flag} className="user-flag"><Skeleton variant="checkbox"/><Skeleton width="54%"/></div>)}</div>}
  </fieldset>)}
 </SkeletonGroup>;
}
