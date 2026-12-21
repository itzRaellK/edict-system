import {toast} from '../toast';
import {emptyClientFields} from '../../../shared/clients';
import {useCallback,useEffect,useRef,useState} from 'react';
import {leadsTableColumns} from './table-layouts';
import {type CommercialChannel,type UserProfile} from '../../../shared/profile';
import {emptyLeadFields,leadSearch,type LeadFilterOptionField,type Lead,type LeadFailure,type LeadFilters,type LeadOptionField} from '../../../shared/leads';
import {formatCpf} from '../../../shared/cpf';
import {Button} from '../../design-system/primitives';
import {useExperience} from '../../feedback/ExperienceProvider';
import {ContextSplit,type ContextPerson} from '../context/ContextPanel';
import {DataTable,TableRowActions,type TableColumn} from '../data/DataTable';
import {TableFilters,includesText,type FilterDefinition} from '../data/TableFilters';
import {periodDefinitions,readPeriod,withoutPeriod} from '../data/period-filter';
import {inPeriod} from '../../../shared/period';
import type {SelectedOption} from '../data/SearchableSelect';
import {useInfiniteData} from '../data/useInfiniteData';
import {useViewState} from '../data/session-cache';
import {editorFromLead,leadMessages,type LeadEditor} from './LeadFields';
import {LeadModal} from './LeadModal';
import {ownOrigin,type ClientEditor} from '../clients/ClientFields';
import {ClientModal} from '../clients/ClientModal';
import {LeadDeleteModal} from './LeadDeleteModal';

const messages=leadMessages;
const statusOptions=[{value:'active',label:'Ativo'},{value:'inactive',label:'Inativo'}];
/** "!" of a CPF repeated in other leads: the tooltip gives the count and the click filters by that CPF. */
function RepeatedCpf({row,onFilter}:{row:Lead;onFilter():void}){
 const text=`CPF em mais ${row.same_cpf_count} lead${row.same_cpf_count===1?'':'s'}. Clique para ver todos.`;
 return <Button variant="bare" className="record-repeat-badge" label={text} text="!" tooltip={text} onClick={onFilter}/>;
}
function readFilters(selected:Record<string,SelectedOption|undefined>):LeadFilters {
 return {...Object.fromEntries(Object.entries(withoutPeriod(selected)).filter(([,option])=>option!==undefined).map(([key,option])=>[key,option!.value])),...readPeriod(selected)};
}
function searchMatches(row:Lead,text:string){
 const [term,[column]]=leadSearch(text);
 return column==='cpf'?row.cpf.includes(term):includesText(row.name,term);
}
function matches(row:Lead,selected:Record<string,SelectedOption|undefined>) {
 return inPeriod(row.created_at,readPeriod(selected))&&Object.entries(withoutPeriod(selected)).every(([key,option])=>option===undefined||(key==='search'?searchMatches(row,option.value??''):(['status','city'].includes(key)?row[key as 'status'|'city']:(row[key as 'situation'|'matter_type'|'unit'|'guide']?.id??null))===option.value));
}
function useOptions(field:LeadOptionField){
 return useCallback(async(search:string,offset:number)=>{
  const result=await window.edict?.leads.options({field,search,offset});
  if(!result?.ok)throw new Error(messages[result?.code??'unavailable']);
  return result.data;
 },[field]);
}

export default function LeadsPage({profile,channel}:{profile:UserProfile;channel:CommercialChannel}){
 const [filters,setFilters]=useViewState<Record<string,SelectedOption|undefined>>(`leads:${channel}:filters`,{});
 const [editorLoading,setEditorLoading]=useState<Lead|null>(null);
 const editorRequest=useRef(0);
 const [editor,setEditor]=useState<LeadEditor|null>(null),[deleting,setDeleting]=useState<Lead|null>(null);
 const [busy,setBusy]=useState(false);
 const [context,setContext]=useState<ContextPerson|null>(null);
 const setNotice=(text:string)=>{if(text)toast.success(text);};
 const alive=useRef(false),{play}=useExperience();
 useEffect(()=>{alive.current=true;return()=>{alive.current=false;};},[]);
 const loader=useCallback(async(after:string|null)=>{
  const result=await window.edict?.leads.list({channel,after,filters:readFilters(filters)});
  if(!result?.ok)throw new Error(messages[result?.code??'unavailable']);
  return result.data;
 },[channel,filters]);
 const data=useInfiniteData(loader,{key:['leads',channel,readFilters(filters)],matches:row=>row.channel===channel&&matches(row,filters)});
 const loadSituations=useOptions('situation'),loadUnits=useOptions('unit'),loadGuides=useOptions('guide');
 const loadTypes=useOptions('matter_type');
 const loadRecordStatus=useCallback(async()=>({options:statusOptions,nextOffset:null}),[]);
 const filterOptions=(field:LeadFilterOptionField)=>async(search:string,offset:number)=>{
  const result=await window.edict?.leads.options({field,purpose:'filter',channel,search,offset});
  if(!result?.ok)throw new Error(messages[result?.code??'unavailable']);
  return result.data;
 };
 const loadCities=useCallback(filterOptions('city'),[channel]);
 const definitions:FilterDefinition[]=[
  {key:'search',kind:'text',label:'Nome ou CPF',selected:filters.search},
  {key:'matter_type',label:'Tipo de processo',selected:filters.matter_type,loadOptions:loadTypes},
  {key:'city',label:'Cidade',selected:filters.city,loadOptions:loadCities},
  {key:'unit',label:'Unidade',selected:filters.unit,loadOptions:loadUnits},
  {key:'guide',label:'Guia',selected:filters.guide,loadOptions:loadGuides},
  {key:'situation',label:'Situação',selected:filters.situation,loadOptions:loadSituations},
  {key:'status',label:'Status',selected:filters.status,loadOptions:loadRecordStatus},
  ...periodDefinitions(filters),
 ];
 function fail(code:LeadFailure){toast.error(messages[code]);play('error');}
 function closeEditor(){editorRequest.current++;setEditor(null);setEditorLoading(null);}
 async function create(){
  const request=++editorRequest.current;
  setEditor({id:null,fields:emptyLeadFields(profile.unit.id),refs:{unit_id:profile.unit}});setNotice('');play('tap');
  // Suggest the origin linked to the person registering the lead, when there is exactly one.
  const origin=await ownOrigin(profile.id);
  if(alive.current&&request===editorRequest.current&&origin)setEditor(current=>current&&!current.id&&!current.fields.origin_id?{...current,fields:{...current.fields,origin_id:origin.id},refs:{...current.refs,origin_id:origin}}:current);
 }
 const [converting,setConverting]=useState<ClientEditor|null>(null),[convertLoading,setConvertLoading]=useState(false);
 /** Opens the client form with everything the lead already has, including its notes. */
 async function convert(row:Lead){
  if(busy||convertLoading)return;
  setConvertLoading(true);setNotice('');play('tap');
  try{
   const result=await window.edict?.leads.get({id:row.id});
   if(!alive.current)return;
   if(!result?.ok){fail(result?.code??'unavailable');return;}
   const {fields,labels}=result.data;
   setConverting({id:null,fields:{...emptyClientFields(fields.unit_id),name:fields.name,document:fields.cpf,phone:fields.phone,address:fields.address,neighborhood:fields.neighborhood,
    city_id:fields.city_id,city_name:fields.city_name,origin_id:fields.origin_id,notes:fields.notes,lead_id:row.id},
    derivedState:labels.city?.split(' - ').at(-1)??null,
    refs:{unit_id:{id:fields.unit_id!,name:labels.unit},city_id:fields.city_id&&labels.city?{id:fields.city_id,name:labels.city}:null,origin_id:fields.origin_id&&labels.origin?{id:fields.origin_id,name:labels.origin}:null}});
  }catch{if(alive.current)fail('unavailable');}
  finally{if(alive.current)setConvertLoading(false);}
 }
 async function edit(row:Lead){
  if(busy||editorLoading)return;
  const request=++editorRequest.current;
  setEditor(null);setEditorLoading(row);setNotice('');play('tap');
  try{
   const result=await window.edict?.leads.get({id:row.id});
   if(!alive.current||request!==editorRequest.current)return;
   if(result?.ok)setEditor(editorFromLead(result.data));else fail(result?.code??'unavailable');
  }catch{if(alive.current&&request===editorRequest.current)fail('unavailable');}
  finally{if(alive.current&&request===editorRequest.current)setEditorLoading(null);}
 }
 async function setStatus(row:Lead){
  if(busy)return;
  const finishUpdate=data.beginRowUpdate(row.id);
  setBusy(true);setNotice('');
  try{
   const result=await window.edict?.leads.setStatus({id:row.id,status:row.status==='active'?'inactive':'active'});
   if(!alive.current)return;
   // An empty result means the lead is no longer visible to this session: only admin sees inactive leads.
   if(result?.ok){if(result.data)data.upsert([result.data]);else data.remove(row.id);setNotice(result.data?.status==='active'?'Lead ativado.':'Lead inativado.');play('success');}
   else fail(result?.code??'unavailable');
  }catch{if(alive.current)fail('unavailable');}
  finally{finishUpdate();if(alive.current)setBusy(false);}
 }
 async function remove(){
  if(!deleting||busy)return;
  const finishUpdate=data.beginRowUpdate(deleting.id);
  setBusy(true);setNotice('');
  try{
   const result=await window.edict?.leads.remove({id:deleting.id});
   if(!alive.current)return;
   if(result?.ok){data.remove(deleting.id);setDeleting(null);setNotice('Lead excluído.');play('success');}
   else fail(result?.code??'unavailable');
  }catch{if(alive.current)fail('unavailable');}
  finally{finishUpdate();if(alive.current)setBusy(false);}
 }
 const renderers:Record<typeof leadsTableColumns[number]['key'],TableColumn<Lead>['render']>={
  name:row=>row.name,
  cpf:row=>row.same_cpf_count?<span className="lead-cpf">{formatCpf(row.cpf)}<RepeatedCpf row={row} onFilter={()=>setFilters({search:{value:formatCpf(row.cpf),label:formatCpf(row.cpf)}})}/></span>:formatCpf(row.cpf),matter_type:row=>row.matter_type.name,city:row=>row.city??'—',unit:row=>row.unit.name,
  situation:row=>row.situation.name,
  actions:row=><TableRowActions>
   {!row.client_id&&row.status==='active'?<Button iconOnly size="sm" label={`Converter ${row.name} em cliente`} icon="people" variant="blue-hover" disabled={busy||!!editorLoading||convertLoading} onClick={()=>void convert(row)}/>
    // Already a client (or inactive): the place of the action stays, so the other actions keep their columns.
    :<span aria-hidden="true" className="inline-block size-8 shrink-0"/>}
   <Button iconOnly size="sm" label={`Contexto de ${row.name}`} icon="list" variant="blue-hover" disabled={busy||!!editorLoading}
    onClick={()=>setContext(current=>current?.document===row.cpf?null:{name:row.name,document:row.cpf})}/>
   {<Button iconOnly size="sm" label={`Editar ${row.name}`} icon="edit" variant="blue-hover" disabled={busy||!!editorLoading} onClick={()=>void edit(row)}/>}
   {<Button iconOnly size="sm" label={`${row.status==='active'?'Inativar':'Ativar'} ${row.name}`} icon={row.status==='active'?'pause':'play'} variant={row.status==='active'?'danger-hover':'blue-hover'} disabled={busy||!!editorLoading} onClick={()=>void setStatus(row)}/>}
   {<Button iconOnly size="sm" label={`Excluir ${row.name}`} icon="trash" variant="danger-hover" disabled={busy||!!editorLoading} onClick={()=>{setDeleting(row);setNotice('');}}/>}
  </TableRowActions>
 };
 const columns=leadsTableColumns.map(column=>({...column,render:renderers[column.key]}));
 return <>
  <ContextSplit person={context} onClose={()=>setContext(null)}>
  <DataTable updatingRows={data.updatingRows} cacheKey={data.cacheKey} label="Leads" columns={columns} rows={data.rows} rowKey={row=>row.id} loading={data.loading} hasMore={data.hasMore} error={data.error} onLoadMore={()=>void data.loadMore()} emptyMessage={Object.values(filters).some(Boolean)?'Nenhum lead encontrado para estes filtros.':'Nenhum lead cadastrado neste mês.'}
   actions={<><TableFilters filters={definitions} disabled={busy} onApply={setFilters} onClear={()=>setFilters({})}/><Button iconOnly label="Novo lead" icon="plus" variant="primary" disabled={busy||!!editorLoading} onClick={()=>void create()}/></>}/>
  </ContextSplit>
  <ClientModal beginRowUpdate={data.beginRowUpdate} editor={converting} loading={convertLoading} onChange={setConverting} onClose={()=>{setConverting(null);setConvertLoading(false);}}
   onSaved={client=>{const lead=data.rows.find(row=>row.id===client.lead_id);
    // The database marks the converted lead as "Documentação completa" (trigger clients_lead_situation); shown at once.
    if(lead)data.upsert([{...lead,client_id:client.id,situation:{...lead.situation,name:'Documentação completa',sort_order:1}}]);setConverting(null);setNotice('Lead convertido em cliente.');}}/>
  <LeadModal beginRowUpdate={data.beginRowUpdate} editor={editor} loading={!!editorLoading} channel={channel} onClose={closeEditor}
   onChange={next=>setEditor(current=>current&&current.id===next.id?next:current)}
   onSaved={lead=>{data.upsert([lead]);setEditor(null);setNotice('Lead salvo.');}}/>
  <LeadDeleteModal row={deleting} busy={busy} onConfirm={()=>void remove()} onClose={()=>setDeleting(null)}/>
 </>;
}
