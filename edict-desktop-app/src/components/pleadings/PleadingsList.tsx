import {useCallback,useEffect,useRef,useState} from 'react';
import {pleadingRefreshMs,pleadingSituations,type Pleading,type PleadingFilters,type PleadingOptions} from '../../../shared/pleadings';
import type {UserProfile} from '../../../shared/profile';
import {Button} from '../../design-system/primitives';
import {useExperience} from '../../feedback/ExperienceProvider';
import {DataTable,TableRowActions,type TableColumn} from '../data/DataTable';
import {TableFilters,type FilterDefinition,type FilterValues} from '../data/TableFilters';
import {useViewState} from '../data/session-cache';
import {useInfiniteData} from '../data/useInfiniteData';
import {toast} from '../toast';
import {PleadingConfirmModal} from './PleadingConfirmModal';
import {PleadingCreateModal} from './PleadingCreateModal';
import {PleadingModal} from './PleadingModal';
import {pleadingMessage,processNumber,situationLabels} from './pleading-text';
import {pleadingsTableColumns} from './table-layouts';
import './pleadings.css';

const optionSize=20;
const plain=(value:string)=>value.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase();
const digits=(value:string)=>value.replace(/\D/g,'');
/** The same comparison the backend makes: any part of the text, or of the numbers when no letter was typed. */
const found=(term:string,texts:string[],numbers:string[])=>texts.some(text=>plain(text).includes(plain(term).trim()))||!/\p{L}/u.test(term)&&!!digits(term)&&numbers.some(item=>digits(item).includes(digits(term)));
const readFilters=(area:string,selected:FilterValues):PleadingFilters=>({area,...Object.fromEntries(Object.entries(selected).filter(([,option])=>option?.value).map(([key,option])=>[key,option!.value]))});
function matches(row:Pleading,filters:PleadingFilters){
 const {area,client,process,...exact}=filters;
 return row.area===area&&(!client||found(client,[row.clientName],[row.clientDocument]))&&(!process||found(process,[row.protocolNumber??''],[row.lawsuitNumber??'',row.protocolNumber??'']))
  &&Object.entries(exact).every(([key,value])=>row[key as keyof typeof exact]===value);
}

/** The pleadings of one area, the most recent first. Rows being written are read again until the agents finish. */
export default function PleadingsList({profile,area}:{profile:UserProfile;area:string}){
 const [selected,setSelected]=useViewState<FilterValues>(`pleadings:${area}:filters`,{}),filters=readFilters(area,selected),filterKey=JSON.stringify(filters);
 const [creating,setCreating]=useState(false),[opened,setOpened]=useState<Pleading|null>(null),[confirming,setConfirming]=useState<{action:'delete'|'conclude';row:Pleading}|null>(null),[busy,setBusy]=useState(false);
 const alive=useRef(false),{play}=useExperience();
 useEffect(()=>{alive.current=true;return()=>{alive.current=false;};},[]);
 const loader=useCallback(async(after:string|null)=>{
  const result=await window.edict?.pleadings.list({...JSON.parse(filterKey) as PleadingFilters,...(after?{after}:{})});
  if(!result?.ok)throw new Error(pleadingMessage(result?.code));
  return result.data;
 },[filterKey]);
 const choices=useRef<Promise<PleadingOptions>|null>(null);
 const choose=useCallback((pick:(options:PleadingOptions)=>{id:string;name:string}[])=>async(search:string,offset:number)=>{
  const options=await(choices.current??=(async()=>{const result=await window.edict?.pleadings.options();if(!result?.ok)throw new Error(pleadingMessage(result?.code));return result.data;})().catch(error=>{choices.current=null;throw error;}));
  const items=pick(options).filter(item=>plain(item.name).includes(plain(search).trim()));
  return {options:items.slice(offset,offset+optionSize).map(item=>({value:item.id,label:item.name})),nextOffset:items.length>offset+optionSize?offset+optionSize:null};
 },[]);
 // The action types of this area, from the same options the Processos page uses.
 const areaId=useRef<string|null>(null);
 const loadMatters=useCallback(async(search:string,offset:number)=>{
  const read=async(input:Parameters<NonNullable<Window['edict']>['cases']['options']>[0])=>{const result=await window.edict?.cases.options(input);if(!result?.ok)throw new Error(pleadingMessage(undefined));return result.data;};
  areaId.current??=(await read({field:'practice_area',search:area,offset:0})).options.find(item=>item.label===area)?.value??null;
  return areaId.current?read({field:'matter_type',parent:areaId.current,search,offset}):{options:[],nextOffset:null};
 },[area]);
 const loadTypes=useCallback(choose(options=>options.types),[choose]),loadPeople=useCallback(choose(options=>options.people),[choose]);
 const loadSituations=useCallback(async(search:string)=>({options:pleadingSituations.map(value=>({value,label:situationLabels[value]})).filter(item=>plain(item.label).includes(plain(search).trim())),nextOffset:null}),[]);
 const definitions:FilterDefinition[]=[
  {key:'client',kind:'text',label:'Cliente (nome ou CPF/CNPJ)',selected:selected.client},
  {key:'process',kind:'text',label:'Número do processo ou protocolo',selected:selected.process},
  {key:'matterTypeId',label:'Tipo de ação',emptyOption:false,selected:selected.matterTypeId,loadOptions:loadMatters},
  {key:'typeId',label:'Peça',emptyOption:false,selected:selected.typeId,loadOptions:loadTypes},
  {key:'responsibleId',label:'Responsável',emptyOption:false,selected:selected.responsibleId,loadOptions:loadPeople},
  {key:'situation',label:'Situação',emptyOption:false,selected:selected.situation,loadOptions:loadSituations},
 ];
 const data=useInfiniteData(loader,{key:['pleadings',filterKey],matches:row=>matches(row,filters)}),{upsert}=data,working=data.rows.some(row=>row.situation==='generating');
 useEffect(()=>{
  if(!working)return;
  const timer=setInterval(()=>{if(!document.hidden)void window.edict?.pleadings.list(JSON.parse(filterKey) as PleadingFilters).then(result=>{if(alive.current&&result.ok)upsert(result.data.rows,false);}).catch(()=>{});},pleadingRefreshMs);
  return()=>clearInterval(timer);
 },[working,upsert,filterKey]);
 async function confirm(){
  if(!confirming||busy)return;
  const {action,row}=confirming;setBusy(true);
  try{
   const result=await window.edict?.pleadings[action==='delete'?'remove':'conclude']({id:row.id});
   if(!alive.current)return;
   if(!result?.ok){toast.error(pleadingMessage(result?.code));play('error');return;}
   if(action==='delete')data.remove(row.id);else upsert([{...row,situation:'concluded'}]);
   setConfirming(null);setOpened(null);play('success');toast.success(action==='delete'?'Peça excluída.':'Peça concluída e guardada na pasta do processo.');
  }catch{if(alive.current){toast.error(pleadingMessage(undefined));play('error');}}
  finally{if(alive.current)setBusy(false);}
 }
 async function download(row:Pleading){
  const result=await window.edict?.pleadings.save({draftId:row.draftId!}).catch(()=>undefined);
  if(!alive.current)return;
  if(!result?.ok){toast.error(pleadingMessage(result?.code));play('error');}else if(result.data.done)toast.success('Peça baixada.');
 }
 const renderers:Record<typeof pleadingsTableColumns[number]['key'],TableColumn<Pleading>['render']>={
  client:row=>row.clientName,process:row=><span className="pleading-process"><span>{processNumber(row)}</span><small>{row.matterType}</small></span>,type:row=>row.type,responsible:row=>row.responsible??'—',situation:row=>situationLabels[row.situation],
  actions:row=>{const label=`${row.type} de ${row.clientName}`;return <TableRowActions>
   <Button iconOnly size="sm" label={`Abrir ${label}`} icon="eye" variant="blue-hover" onClick={()=>{setOpened(row);play('tap');}}/>
   <Button iconOnly size="sm" label={`Baixar ${label}`} icon="download" variant="blue-hover" disabled={!row.draftId} onClick={()=>void download(row)}/>
   <Button iconOnly size="sm" label={`Excluir ${label}`} icon="trash" variant="danger-hover" disabled={busy||row.situation==='generating'} onClick={()=>setConfirming({action:'delete',row})}/>
  </TableRowActions>;},
 };
 return <>
  <DataTable updatingRows={data.updatingRows} cacheKey={data.cacheKey} label="Peças" columns={pleadingsTableColumns.map(column=>({...column,render:renderers[column.key]}))} rows={data.rows} rowKey={row=>row.id}
   loading={data.loading} hasMore={data.hasMore} error={data.error} onLoadMore={()=>void data.loadMore()} emptyMessage={Object.values(selected).some(Boolean)?'Nenhuma peça encontrada para estes filtros.':'Nenhuma peça criada.'}
   actions={<><TableFilters filters={definitions} disabled={busy} onApply={setSelected} onClear={()=>setSelected({})}/>
    <Button iconOnly label="Nova peça" icon="plus" variant="primary" onClick={()=>{setCreating(true);play('tap');}}/></>}/>
  <PleadingCreateModal open={creating} area={area} profile={profile} onClose={()=>setCreating(false)} onCreated={detail=>{upsert([detail.pleading]);setCreating(false);setOpened(detail.pleading);toast.success('Peça enviada para os agentes.');}}/>
  <PleadingModal row={opened} onClose={()=>setOpened(null)} onChanged={row=>upsert([row],false)} onConclude={row=>setConfirming({action:'conclude',row})}/>
  <PleadingConfirmModal action={confirming?.action??null} pleading={confirming?.row??null} busy={busy} onConfirm={()=>void confirm()} onClose={()=>setConfirming(null)}/>
 </>;
}
