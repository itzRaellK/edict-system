import {useCallback,useEffect,useRef,useState} from 'react';
import {pleadingRefreshMs,type Pleading} from '../../../shared/pleadings';
import type {UserProfile} from '../../../shared/profile';
import {Button} from '../../design-system/primitives';
import {useExperience} from '../../feedback/ExperienceProvider';
import {DataTable,TableRowActions,type TableColumn} from '../data/DataTable';
import {formatUpdatedAt} from '../data/TableStructure';
import {useInfiniteData} from '../data/useInfiniteData';
import {toast} from '../toast';
import {PleadingConfirmModal} from './PleadingConfirmModal';
import {PleadingCreateModal} from './PleadingCreateModal';
import {PleadingModal} from './PleadingModal';
import {pleadingMessage,situationLabels} from './pleading-text';
import {pleadingsTableColumns} from './table-layouts';

/** Every pleading, the most recent first. Rows being written are read again until the agents finish. */
export default function PleadingsList({profile}:{profile:UserProfile}){
 const [creating,setCreating]=useState(false),[opened,setOpened]=useState<Pleading|null>(null),[confirming,setConfirming]=useState<{action:'delete'|'conclude';row:Pleading}|null>(null),[busy,setBusy]=useState(false);
 const alive=useRef(false),{play}=useExperience();
 useEffect(()=>{alive.current=true;return()=>{alive.current=false;};},[]);
 const loader=useCallback(async(after:string|null)=>{
  const result=await window.edict?.pleadings.list(after?{after}:{});
  if(!result?.ok)throw new Error(pleadingMessage(result?.code));
  return result.data;
 },[]);
 const data=useInfiniteData(loader,{key:['pleadings']}),{upsert}=data,working=data.rows.some(row=>row.situation==='generating');
 useEffect(()=>{
  if(!working)return;
  const timer=setInterval(()=>{if(!document.hidden)void window.edict?.pleadings.list({}).then(result=>{if(alive.current&&result.ok)upsert(result.data.rows,false);}).catch(()=>{});},pleadingRefreshMs);
  return()=>clearInterval(timer);
 },[working,upsert]);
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
  client:row=>row.clientName,type:row=>row.type,matter:row=>row.matterType,responsible:row=>row.responsible??'—',situation:row=>situationLabels[row.situation],
  pending:row=>row.situation==='reviewing'?String(row.pendingCount):'—',updated_at:row=>formatUpdatedAt(row.updatedAt),
  actions:row=>{const label=`${row.type} de ${row.clientName}`;return <TableRowActions>
   <Button iconOnly size="sm" label={`Abrir ${label}`} icon="eye" variant="blue-hover" onClick={()=>{setOpened(row);play('tap');}}/>
   <Button iconOnly size="sm" label={`Baixar ${label}`} icon="download" variant="blue-hover" disabled={!row.draftId} onClick={()=>void download(row)}/>
   <Button iconOnly size="sm" label={`Excluir ${label}`} icon="trash" variant="danger-hover" disabled={busy||row.situation==='generating'} onClick={()=>setConfirming({action:'delete',row})}/>
  </TableRowActions>;},
 };
 return <>
  <DataTable updatingRows={data.updatingRows} cacheKey={data.cacheKey} label="Peças" columns={pleadingsTableColumns.map(column=>({...column,render:renderers[column.key]}))} rows={data.rows} rowKey={row=>row.id}
   loading={data.loading} hasMore={data.hasMore} error={data.error} onLoadMore={()=>void data.loadMore()} emptyMessage="Nenhuma peça criada."
   actions={<Button iconOnly label="Nova peça" icon="plus" variant="primary" onClick={()=>{setCreating(true);play('tap');}}/>}/>
  <PleadingCreateModal open={creating} profile={profile} onClose={()=>setCreating(false)} onCreated={detail=>{upsert([detail.pleading]);setCreating(false);setOpened(detail.pleading);toast.success('Peça enviada para os agentes.');}}/>
  <PleadingModal row={opened} onClose={()=>setOpened(null)} onChanged={row=>upsert([row],false)} onConclude={row=>setConfirming({action:'conclude',row})}/>
  <PleadingConfirmModal action={confirming?.action??null} pleading={confirming?.row??null} busy={busy} onConfirm={()=>void confirm()} onClose={()=>setConfirming(null)}/>
 </>;
}
