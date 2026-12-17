import {useCallback,useEffect,useRef,useState} from 'react';
import {runPodMessages,shortTime,weekdayLabels,type RunPodBilling,type RunPodFailure,type RunPodPod,type RunPodState} from '../../../../shared/runpod';
import {Button} from '../../../design-system/primitives';
import {DataTable,TableRowActions,type TableColumn} from '../../data/DataTable';
import {SummaryCards} from '../../data/SummaryCards';
import {formatUpdatedAt} from '../../data/TableStructure';
import {useRowUpdates} from '../../data/useRowUpdates';
import {StatusChip} from '../../StatusChip';
import {Skeleton} from '../../Skeleton';
import {toast} from '../../toast';
import {RunPodModal} from './RunPodModal';
import {RunPodCreateModal} from './RunPodCreateModal';
import {runPodTableColumns} from './table-layouts';

type Row={podId:string;name:string;configuration?:RunPodPod;state:RunPodState|null|undefined};
const inventoryRow=(state:RunPodState,configuration?:RunPodPod):Row=>({podId:state.id,name:configuration?.name??state.name,configuration,state});
const statusLabels:Record<RunPodState['status'],string>={PROVISIONING:'Preparando',STARTING:'Ligando',RUNNING:'Ligado',EXITED:'Desligado',ERROR:'Com erro',TERMINATED:'Excluído no RunPod'};
const money=new Intl.NumberFormat('pt-BR',{style:'currency',currency:'USD'});
const fail=(code:RunPodFailure|undefined)=>toast.error(runPodMessages[code??'unavailable']);
const on=(state:RunPodState|null|undefined)=>state?.status==='RUNNING'||state?.status==='STARTING'||state?.status==='PROVISIONING';
const pending=(state:RunPodState|null|undefined)=>state?.status==='STARTING'||state?.status==='PROVISIONING';
/** While a pod is getting ready, its state is read again this often. */
const WAIT_MS=10000;

/** "seg a sex", "seg, qua e sex" or "todos os dias". */
export function weekdaysText(days:number[]){
 if(days.length===7)return 'todos os dias';
 const names=days.map(day=>weekdayLabels.find(([value])=>value===day)![1].toLowerCase());
 const consecutive=days.length>2&&days.every((day,index)=>index===0||day===days[index-1]+1);
 if(consecutive)return `${names[0]} a ${names.at(-1)}`;
 return names.length>1?`${names.slice(0,-1).join(', ')} e ${names.at(-1)}`:names[0];
}

/** Integrações → RunPod: the GPU pods, their state read from RunPod, start and stop, and the automatic control. */
export default function RunPodIntegration(){
 const [rows,setRows]=useState<Row[]>([]),[loading,setLoading]=useState(true),[error,setError]=useState('');
 const [editing,setEditing]=useState<RunPodPod|null>(null);
 const {updatingRows,beginRowUpdate}=useRowUpdates();
 const [creating,setCreating]=useState(false);
 const [billing,setBilling]=useState<RunPodBilling|null|undefined>(undefined);
 const [nextCursor,setNextCursor]=useState<string|null>(null),[paging,setPaging]=useState(false);
 const configurations=useRef(new Map<string,RunPodPod>());
 const generation=useRef(0);
 const readState=useCallback(async(pod:RunPodPod,discover=false)=>{
  const turn=generation.current;
  const result=await window.edict?.runpod.state({id:pod.id}).catch(()=>undefined);
  if(turn===generation.current&&result?.ok)setRows(current=>{
   const row:Row={podId:pod.pod_id,name:pod.name,configuration:pod,state:result.data};
   if(current.some(item=>item.podId===pod.pod_id))return current.map(item=>item.podId===pod.pod_id?{...item,state:row.state}:item);
   return discover?[...current,row]:current;
  });
  return result;
 },[]);
 const load=useCallback(async()=>{
  const turn=++generation.current;setLoading(true);setPaging(false);setError('');setNextCursor(null);
  // Balance and spend come apart from the pods: a refusal there never hides the table.
  void window.edict?.runpod.billing().then(result=>{if(turn===generation.current)setBilling(result?.ok?result.data:null);},()=>{if(turn===generation.current)setBilling(null);});
  try{
   const [registered,inventory]=await Promise.all([
    window.edict?.runpod.list().catch(()=>undefined),
    window.edict?.runpod.inventory({}).catch(()=>undefined),
   ]);
   if(turn!==generation.current)return;
   if(registered?.ok)configurations.current=new Map(registered.data.map(pod=>[pod.pod_id,pod]));
   const available=inventory?.ok?inventory.data.pods:[];
   const availableIds=new Set(available.map(pod=>pod.id));
   const missing=[...configurations.current.values()].filter(pod=>!availableIds.has(pod.pod_id));
   setRows(available.map(pod=>inventoryRow(pod,configurations.current.get(pod.id))));
   if(inventory?.ok)setNextCursor(inventory.data.nextCursor);
   else setError(runPodMessages[inventory?.code??'unavailable']);
   if(!registered?.ok&&inventory?.ok)fail(registered?.code);
   setLoading(false);
   const states=await Promise.all(missing.map(pod=>readState(pod,true)));
   const failures=states.flatMap(item=>!item?.ok&&item?.code!=='not_found'?[item?.code??'unavailable']:[]);
   if(turn===generation.current&&inventory?.ok&&failures.length)fail(failures[0]);
  }catch{if(turn===generation.current)setError(runPodMessages.unavailable);}
  finally{if(turn===generation.current)setLoading(false);}
 },[readState]);
 useEffect(()=>{void load();},[load]);
 const loadMore=useCallback(async()=>{
  if(!nextCursor||error){await load();return;}
  if(loading||paging)return;
  const turn=generation.current;
  setPaging(true);
  try{
   const result=await window.edict?.runpod.inventory({cursor:nextCursor});
   if(turn!==generation.current)return;
   if(!result?.ok){setError(runPodMessages[result?.code??'unavailable']);return;}
   const mapped=result.data.pods.map(pod=>inventoryRow(pod,configurations.current.get(pod.id)));
   setRows(current=>[...new Map([...current,...mapped].map(row=>[row.podId,row])).values()]);
   setNextCursor(result.data.nextCursor===nextCursor?null:result.data.nextCursor);
  }catch{if(turn===generation.current)setError(runPodMessages.unavailable);}
  finally{if(turn===generation.current)setPaging(false);}
 },[error,load,loading,nextCursor,paging]);
 // Pods getting ready are read again until they settle.
 const waiting=rows.filter(row=>row.configuration&&pending(row.state)).map(row=>row.podId).join(',');
 useEffect(()=>{
  if(!waiting)return;
  const timer=setInterval(()=>{for(const id of waiting.split(',')){const pod=configurations.current.get(id);if(pod)void readState(pod);}},WAIT_MS);
  return()=>clearInterval(timer);
 },[waiting,readState]);

 const act=async(pod:RunPodPod,action:'start'|'stop')=>{
  const finishUpdate=beginRowUpdate(pod.pod_id);
  try{
   const result=await window.edict?.runpod[action]({id:pod.id});
   if(result?.ok){setRows(current=>current.map(item=>item.podId===pod.pod_id?{...item,state:result.data}:item));toast.success(action==='start'?`Pedido de ligar ${pod.name} enviado ao RunPod.`:`${pod.name} desligado.`);}
   else fail(result?.code);
  }catch{fail('unavailable');}
  finally{finishUpdate();}
 };

 const renderers:Record<typeof runPodTableColumns[number]['key'],TableColumn<Row>['render']>={
  name:row=>row.name,
  state:row=>row.state===undefined?<Skeleton width="72px" height="1.6em"/>:row.state===null?'—'
   :<StatusChip status={row.state.status==='RUNNING'?'active':'inactive'} activeLabel={statusLabels.RUNNING} inactiveLabel={statusLabels[row.state.status]}/>,
  gpu:row=>row.state===undefined?<Skeleton width="80px"/>:row.state?.gpu?`${row.state.gpuCount&&row.state.gpuCount>1?row.state.gpuCount+' × ':''}${row.state.gpu}`:'—',
  cost:row=>row.state===undefined?<Skeleton width="48px"/>:row.state?.costPerHour!=null?money.format(row.state.costPerHour):'—',
  automatic:({configuration:pod})=>pod?(pod.automatic?`${shortTime(pod.start_time)} às ${shortTime(pod.stop_time)}, ${weekdaysText(pod.weekdays)}`:'Desligado'):'Sem configuração ativa',
  updated_at:row=>row.configuration?formatUpdatedAt(row.configuration.updated_at):'—',
  actions:row=>{
   const pod=row.configuration;
   if(!pod)return '—';
   const running=on(row.state),busy=updatingRows.has(row.podId);
   return <TableRowActions>
    {running
     ?<Button iconOnly size="sm" label={`Desligar ${row.name}`} icon="pause" variant="danger-hover" disabled={busy||!row.state} aria-busy={busy} onClick={()=>void act(pod,'stop')}/>
     :<Button iconOnly size="sm" label={`Ligar ${row.name}`} icon="play" variant="blue-hover" disabled={busy||!row.state||row.state.status==='TERMINATED'} aria-busy={busy} onClick={()=>void act(pod,'start')}/>}
    <Button iconOnly size="sm" label={`Editar ${row.name}`} icon="edit" variant="blue-hover" disabled={busy} onClick={()=>setEditing(pod)}/>
   </TableRowActions>;
  },
 };
 const columns=runPodTableColumns.map(column=>({...column,render:renderers[column.key]}));
 const known=rows.filter(row=>row.state);
 const running=known.filter(row=>on(row.state));
 const cost=running.reduce((total,row)=>total+(row.state?.costPerHour??0),0);
 const statesLoading=loading||rows.some(row=>row.state===undefined)||billing===undefined;
 const monthName=new Intl.DateTimeFormat('pt-BR',{month:'long',timeZone:'America/Sao_Paulo'}).format(new Date());

 return <>
  <SummaryCards label="Resumo do RunPod" loading={statesLoading} items={[
   {label:'Saldo',lead:true,value:billing?.balance!=null?money.format(billing.balance):'—',detail:billing?billing.billingMode==='PREPAID'?'Pré-pago':billing.billingMode??undefined:'Não consegui ler o saldo'},
   {label:'Gasto hoje',value:billing?money.format(billing.today):'—'},
   {label:'Gasto no mês',value:billing?money.format(billing.month):'—',detail:billing?`GPU ${money.format(billing.monthGpu)} · disco ${money.format(billing.monthDisk)}`:monthName},
   {label:'Custo por hora agora',value:money.format(cost),tone:running.length?'active':'default',detail:running.length?`${running.length} de ${rows.length} ${rows.length===1?'pod ligado':'pods ligados'}`:'Nenhum pod ligado'},
  ]}/>
 <DataTable updatingRows={updatingRows} label="Pods do RunPod" columns={columns} rows={rows} rowKey={row=>row.podId} loading={loading||paging} hasMore={!!nextCursor} error={error} onLoadMore={loadMore}
   emptyMessage="Nenhum pod encontrado no RunPod."
   actions={<>
    <Button iconOnly label="Atualizar estado" icon="refresh" disabled={loading||updatingRows.size>0} onClick={()=>void load()}/>
    <Button iconOnly label="Novo pod de documentos" icon="plus" variant="primary" onClick={()=>setCreating(true)}/>
   </>}/>
  <RunPodCreateModal open={creating} onClose={()=>setCreating(false)} onCreated={()=>{setCreating(false);toast.success('Pod criado. O modelo fica disponível após o carregamento.');void load();}}/>
  <RunPodModal pod={editing} beginRowUpdate={beginRowUpdate} onClose={()=>setEditing(null)} onSaved={pod=>{configurations.current.set(pod.pod_id,pod);setRows(current=>current.map(row=>row.podId===pod.pod_id?{...row,configuration:pod}:row));setEditing(null);}}/>
 </>;
}
