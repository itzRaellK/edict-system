import {useEffect,useLayoutEffect,useRef,useState} from 'react';
import {monthNames,type AuditCounts} from '../../../shared/audit';
import {TableFilters,type FilterValues} from '../data/TableFilters';
import {Skeleton} from '../Skeleton';
import {SummaryCards} from '../data/SummaryCards';
import {useSessionCache,useViewState} from '../data/session-cache';
import {toast} from '../toast';
import {auditFilterDefinitions,auditMessages,periodTitle,readFilters} from './audit-filters';

const HEIGHT=220,PAD={top:16,right:16,bottom:28,left:44};
const numbers=new Intl.NumberFormat('pt-BR');
const averages=new Intl.NumberFormat('pt-BR',{maximumFractionDigits:1});
/** A round top for the axis: 1, 2 or 5 times a power of ten, with four lines of grid. */
function axisTop(max:number){
 if(max<=4)return 4;
 const step=max/4,power=10**Math.floor(Math.log10(step)),unit=[1,2,5,10].find(value=>value*power>=step)!*power;
 return unit*4;
}
const pointLabel=(counts:AuditCounts,date:string)=>counts.bucket==='day'?date.slice(8,10)+'/'+date.slice(5,7):monthNames[Number(date.slice(5,7))-1]!;
const plural=(value:number,one:string,many:string)=>`${numbers.format(value)} ${value===1?one:many}`;

/** The summary and chart share the same filter, independently of the table. */
export function AuditChart(){
 const cache=useSessionCache();
 const [values,setValues]=useViewState<FilterValues>('audit:chart:filters',{});
 const filters=readFilters(values);
 const key=JSON.stringify(['audit:chart',filters]);
 const [result,setResult]=useState<{key:string;counts:AuditCounts|null}|undefined>(()=>{
  const saved=cache?.readQuery<AuditCounts>(key);
  return saved?{key,counts:saved}:undefined;
 });
 const [width,setWidth]=useState(640),[hover,setHover]=useState<number|null>(null);
 const box=useRef<HTMLDivElement>(null);
 const currentResult=result?.key===key?result:undefined;
 const counts=currentResult?.counts;
 const loading=!currentResult;
 useEffect(()=>{
  const saved=cache?.readQuery<AuditCounts>(key);
  if(saved){setResult({key,counts:saved});return;}
  let cancelled=false;
  const revision=cache?.revision;
  async function load(){
   try{
    const response=await window.edict?.audit.counts({filters:readFilters(values)});
    if(cancelled)return;
    if(response?.ok&&cache?.revision===revision)cache?.writeQuery(key,response.data);
    setResult({key,counts:response?.ok?response.data:null});
    if(!response?.ok)toast.error(auditMessages[response?.code??'unavailable']);
   }catch{
    if(cancelled)return;
    setResult({key,counts:null});
    toast.error(auditMessages.unavailable);
   }
  }
  void load();
  return()=>{cancelled=true;};
 },[cache,key,values]);
 useLayoutEffect(()=>{
  const element=box.current;if(!element)return;
  const measure=()=>setWidth(Math.max(320,element.clientWidth));
  measure();const observer=new ResizeObserver(measure);observer.observe(element);
  return()=>observer.disconnect();
 },[]);

 const points=counts?.points??[];
 const top=axisTop(Math.max(0,...points.map(point=>point.total)));
 const plotWidth=width-PAD.left-PAD.right,plotHeight=HEIGHT-PAD.top-PAD.bottom;
 const x=(index:number)=>PAD.left+(points.length>1?index*plotWidth/(points.length-1):plotWidth/2);
 const y=(total:number)=>PAD.top+plotHeight-total/top*plotHeight;
 const line=points.map((point,index)=>(index?'L':'M')+x(index).toFixed(1)+' '+y(point.total).toFixed(1)).join(' ');
 // Day labels: 1st, every fifth day and the last; all twelve months.
 const ticks=points.map((_,index)=>index).filter(index=>counts?.bucket==='month'||index===0||index===points.length-1||(index+1)%5===0&&points.length-1-index>=2);
 const total=points.reduce((sum,point)=>sum+point.total,0);
 const active=points.filter(point=>point.total>0);
 const peak=active.reduce<(typeof points)[number]|undefined>((highest,point)=>!highest||point.total>highest.total?point:highest,undefined);
 function move(event:React.PointerEvent<SVGSVGElement>){
  if(!points.length)return;
  const left=event.currentTarget.getBoundingClientRect().left;
  const index=Math.round((event.clientX-left-PAD.left)/(plotWidth/Math.max(1,points.length-1)));
  setHover(Math.max(0,Math.min(points.length-1,index)));
 }
 const current=hover!==null?points[hover]:undefined;
 const daily=filters.period==='month';
 const period=periodTitle(filters);
 const title=`Eventos por ${daily?'dia':'mês'} · ${period}`;
 const applyFilters=(next:FilterValues)=>{setHover(null);setValues(next);};

 return <section className="audit-overview" aria-label="Resumo da auditoria">
  <SummaryCards label="Movimentações do período" loading={loading} items={[
   {label:'Movimentações',lead:true,value:counts?numbers.format(total):'—',detail:period},
   {label:daily?'Dias com movimentações':'Meses com movimentações',value:counts?numbers.format(active.length):'—'},
   {label:daily?'Média por dia ativo':'Média por mês ativo',value:active.length?averages.format(total/active.length):'—'},
   {label:daily?'Pico diário':'Pico mensal',value:peak?numbers.format(peak.total):'—',detail:peak&&counts?pointLabel(counts,peak.date):undefined},
  ]}/>
  <div className="audit-chart">
   <header className="audit-chart-header">
    <div><h2>{title}</h2></div>
    <TableFilters filters={auditFilterDefinitions(values)} onApply={applyFilters} onClear={()=>applyFilters({})}/>
   </header>
   <div ref={box} className="audit-chart-plot" style={{height:HEIGHT}} aria-busy={loading}>
    {loading?<Skeleton variant="field" height={HEIGHT} className="audit-chart-skeleton"/>:counts&&
    // Size set on the element itself: page rules sized for icons must not shrink the chart.
    <svg width={width} height={HEIGHT} style={{width,height:HEIGHT}} role="img"
     aria-label={`${title}: ${plural(total,'movimentação','movimentações')}`} onPointerMove={move} onPointerLeave={()=>setHover(null)}>
     {[0,1,2,3,4].map(step=>{const value=top*step/4,level=y(value);return <g key={step} className="audit-grid">
      <line x1={PAD.left} x2={width-PAD.right} y1={level} y2={level}/><text x={PAD.left-8} y={level} dy="0.32em" textAnchor="end">{numbers.format(value)}</text></g>;})}
     {ticks.map(index=><text key={index} className="audit-axis" x={x(index)} y={HEIGHT-8} textAnchor="middle">
      {counts?.bucket==='day'?Number(points[index]!.date.slice(8,10)):monthNames[index]!.slice(0,3)}</text>)}
     <path className="audit-line audit-line-total" d={line}/>
     {current&&<g className="audit-hover"><line x1={x(hover!)} x2={x(hover!)} y1={PAD.top} y2={PAD.top+plotHeight}/>
      <circle className="audit-dot-total" cx={x(hover!)} cy={y(current.total)} r={4.5}/></g>}
    </svg>}
    {current&&<div className="audit-tooltip" role="status" style={{left:Math.min(Math.max(x(hover!),80),width-80),top:Math.max(y(current.total)-12,4)}}>
     <span className="audit-tooltip-date">{counts&&pointLabel(counts,current.date)}</span>
     <span className="audit-legend-total">{plural(current.total,'movimentação','movimentações')}</span>
    </div>}
   </div>
  </div>
 </section>;
}
