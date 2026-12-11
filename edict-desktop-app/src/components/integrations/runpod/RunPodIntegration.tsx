import {useCallback,useEffect,useRef,useState} from 'react';
import {runPodMessages,shortTime,weekdayLabels,type RunPodBilling,type RunPodFailure,type RunPodPod,type RunPodState} from '../../../../shared/runpod';
import {IconButton} from '../../../design-system/primitives';
import {DataTable,TableRowActions,type TableColumn} from '../../data/DataTable';
import {SummaryCards} from '../../data/SummaryCards';
import {formatUpdatedAt} from '../../data/TableStructure';
import {StatusChip} from '../../StatusChip';
import {Skeleton} from '../../Skeleton';
import {toast} from '../../toast';
import {RunPodModal} from './RunPodModal';
import {runPodTableColumns} from './table-layouts';

type Row=RunPodPod&{state:RunPodState|null|undefined};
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
 const [acting,setActing]=useState<string|null>(null),[editing,setEditing]=useState<RunPodPod|null>(null);
 const [billing,setBilling]=useState<RunPodBilling|null|undefined>(undefined);
 const generation=useRef(0);
 const readState=useCallback(async(id:string)=>{
  const result=await window.edict?.runpod.state({id}).catch(()=>undefined);
  setRows(current=>current.map(row=>row.id===id?{...row,state:result?.ok?result.data:row.state===undefined?null:row.state}:row));
  return result;
 },[]);
 const load=useCallback(async()=>{
  const turn=++generation.current;setLoading(true);setError('');
  // Balance and spend come apart from the pods: a refusal there never hides the table.
  void window.edict?.runpod.billing().then(result=>{if(turn===generation.current)setBilling(result?.ok?result.data:null);},()=>{if(turn===generation.current)setBilling(null);});
  try{
   const result=await window.edict?.runpod.list();
   if(turn!==generation.current)return;
   if(!result?.ok){setError(runPodMessages[result?.code??'unavailable']);return;}
   setRows(result.data.map(pod=>({...pod,state:undefined})));
   setLoading(false);
   const states=await Promise.all(result.data.map(pod=>readState(pod.id)));
   const failed=states.find(item=>!item?.ok);
   if(turn===generation.current&&states.some(item=>!item?.ok))fail(failed&&!failed.ok?failed.code:'unavailable');
  }catch{if(turn===generation.current)setError(runPodMessages.unavailable);}
  finally{if(turn===generation.current)setLoading(false);}
 },[readState]);
 useEffect(()=>{void load();},[load]);
 // Pods getting ready are read again until they settle.
 const waiting=rows.filter(row=>pending(row.state)).map(row=>row.id).join(',');
 useEffect(()=>{
  if(!waiting)return;
  const timer=setInterval(()=>{for(const id of waiting.split(','))void readState(id);},WAIT_MS);
  return()=>clearInterval(timer);
 },[waiting,readState]);

 const act=async(row:Row,action:'start'|'stop')=>{
  setActing(row.id);
  try{
   const result=await window.edict?.runpod[action]({id:row.id});
   if(result?.ok){setRows(current=>current.map(item=>item.id===row.id?{...item,state:result.data}:item));toast.success(action==='start'?`Pedido de ligar ${row.name} enviado ao RunPod.`:`${row.name} desligado.`);}
   else fail(result?.code);
  }catch{fail('unavailable');}
  finally{setActing(null);}
 };

 const renderers:Record<typeof runPodTableColumns[number]['key'],TableColumn<Row>['render']>={
  name:row=>row.name,
  state:row=>row.state===undefined?<Skeleton width="72px" height="1.6em"/>:row.state===null?'—'
   :<StatusChip status={row.state.status==='RUNNING'?'active':'inactive'} activeLabel={statusLabels.RUNNING} inactiveLabel={statusLabels[row.state.status]}/>,
  gpu:row=>row.state===undefined?<Skeleton width="80px"/>:row.state?.gpu?`${row.state.gpuCount&&row.state.gpuCount>1?row.state.gpuCount+' × ':''}${row.state.gpu}`:'—',
  cost:row=>row.state===undefined?<Skeleton width="48px"/>:row.state?.costPerHour!=null?money.format(row.state.costPerHour):'—',
  automatic:row=>row.automatic?`${shortTime(row.start_time)} às ${shortTime(row.stop_time)}, ${weekdaysText(row.weekdays)}`:'Desligado',
  updated_at:row=>formatUpdatedAt(row.updated_at),
  actions:row=>{
   const running=on(row.state),busy=acting===row.id;
   return <TableRowActions>
    {running
     ?<IconButton size="sm" label={`Desligar ${row.name}`} icon="pause" variant="danger-hover" disabled={busy||!row.state} aria-busy={busy} onClick={()=>void act(row,'stop')}/>
     :<IconButton size="sm" label={`Ligar ${row.name}`} icon="play" variant="blue-hover" disabled={busy||!row.state||row.state.status==='TERMINATED'} aria-busy={busy} onClick={()=>void act(row,'start')}/>}
    <IconButton size="sm" label={`Editar ${row.name}`} icon="edit" variant="blue-hover" disabled={busy} onClick={()=>setEditing(row)}/>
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
  <SummaryCards label="Resumo do RunPod" loading={statesLoading} count={4} items={[
   {label:'Saldo',lead:true,value:billing?.balance!=null?money.format(billing.balance):'—',detail:billing?billing.billingMode==='PREPAID'?'Pré-pago':billing.billingMode??undefined:'Não consegui ler o saldo'},
   {label:'Gasto hoje',value:billing?money.format(billing.today):'—'},
   {label:'Gasto no mês',value:billing?money.format(billing.month):'—',detail:billing?`GPU ${money.format(billing.monthGpu)} · disco ${money.format(billing.monthDisk)}`:monthName},
   {label:'Custo por hora agora',value:money.format(cost),tone:running.length?'active':'default',detail:running.length?`${running.length} de ${rows.length} ${rows.length===1?'pod ligado':'pods ligados'}`:'Nenhum pod ligado'},
  ]}/>
 <DataTable label="Pods do RunPod" columns={columns} rows={rows} rowKey={row=>row.id} loading={loading} hasMore={false} error={error} onLoadMore={()=>void load()}
   emptyMessage="Nenhum pod cadastrado."
   actions={<IconButton label="Atualizar estado" icon="refresh" disabled={loading||!!acting} onClick={()=>void load()}/>}/>
  <RunPodModal pod={editing} onClose={()=>setEditing(null)} onSaved={pod=>{setRows(current=>current.map(row=>row.id===pod.id?{...pod,state:row.state}:row));setEditing(null);}}/>
 </>;
}
