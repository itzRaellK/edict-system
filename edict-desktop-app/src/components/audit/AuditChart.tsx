import {useCallback,useEffect,useLayoutEffect,useRef,useState} from 'react';
import {monthNames,type AuditCounts} from '../../../shared/audit';
import {TableFilters,type FilterValues} from '../data/TableFilters';
import {Skeleton} from '../Skeleton';
import {toast} from '../toast';
import {auditFilterDefinitions,auditMessages,periodTitle,readFilters} from './audit-filters';

const HEIGHT=220,PAD={top:16,right:16,bottom:28,left:44};
const numbers=new Intl.NumberFormat('pt-BR');
/** A round top for the axis: 1, 2 or 5 times a power of ten, with four lines of grid. */
function axisTop(max:number){
 if(max<=4)return 4;
 const step=max/4,power=10**Math.floor(Math.log10(step)),unit=[1,2,5,10].find(value=>value*power>=step)!*power;
 return unit*4;
}
const pointLabel=(counts:AuditCounts,date:string)=>counts.bucket==='day'?date.slice(8,10)+'/'+date.slice(5,7):monthNames[Number(date.slice(5,7))-1]!;
const plural=(value:number,one:string,many:string)=>`${numbers.format(value)} ${value===1?one:many}`;

/**
 * Cards of the period and the line chart (every movement in blue, failures in red), with their own filters,
 * independent of the table below.
 */
export function AuditChart(){
 const [values,setValues]=useState<FilterValues>({});
 const [counts,setCounts]=useState<AuditCounts|null>(null),[loading,setLoading]=useState(true);
 const [width,setWidth]=useState(640),[hover,setHover]=useState<number|null>(null);
 const box=useRef<HTMLDivElement>(null),generation=useRef(0);
 const filters=readFilters(values);
 const load=useCallback(async()=>{
  const turn=++generation.current;setLoading(true);
  try{
   const result=await window.edict?.audit.counts({filters:readFilters(values)});
   if(turn!==generation.current)return;
   if(result?.ok)setCounts(result.data);
   else toast.error(auditMessages[result?.code??'unavailable']);
  }catch{if(turn===generation.current)toast.error(auditMessages.unavailable);}
  finally{if(turn===generation.current)setLoading(false);}
 },[values]);
 useEffect(()=>{void load();},[load]);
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
 const line=(key:'total'|'failed')=>points.map((point,index)=>(index?'L':'M')+x(index).toFixed(1)+' '+y(point[key]).toFixed(1)).join(' ');
 // Day labels: 1st, every fifth day and the last; all twelve months.
 const ticks=points.map((_,index)=>index).filter(index=>counts?.bucket==='month'||index===0||index===points.length-1||(index+1)%5===0&&points.length-1-index>=2);
 const total=points.reduce((sum,point)=>sum+point.total,0),failed=points.reduce((sum,point)=>sum+point.failed,0);
 function move(event:React.PointerEvent<SVGSVGElement>){
  if(!points.length)return;
  const left=event.currentTarget.getBoundingClientRect().left;
  const index=Math.round((event.clientX-left-PAD.left)/(plotWidth/Math.max(1,points.length-1)));
  setHover(Math.max(0,Math.min(points.length-1,index)));
 }
 const current=hover!==null?points[hover]:undefined;
 const title=`Eventos por ${filters.period==='month'?'dia':'mês'} · ${periodTitle(filters)}`;
 const ready=!(loading&&!counts);

 return <section className="audit-overview" aria-label="Resumo da auditoria">
  <div className="audit-cards">
   <article className="audit-card"><span>Movimentações</span><strong>{ready?numbers.format(total):<Skeleton width={64}/>}</strong><small>{periodTitle(filters)}</small></article>
   <article className="audit-card audit-card-failed"><span>Erros</span><strong>{ready?numbers.format(failed):<Skeleton width={40}/>}</strong>
    <small>{ready&&total?`${(failed/total*100).toLocaleString('pt-BR',{maximumFractionDigits:1})}% das movimentações`:periodTitle(filters)}</small></article>
  </div>
  <div className="audit-chart">
   <header className="audit-chart-header">
    <div><h2>{title}</h2>
     <ul className="audit-legend" aria-label="Legenda"><li className="audit-legend-total">Movimentações</li><li className="audit-legend-failed">Erros</li></ul></div>
    <TableFilters filters={auditFilterDefinitions(values)} onApply={setValues} onClear={()=>setValues({})}/>
   </header>
   <div ref={box} className="audit-chart-plot" style={{height:HEIGHT}} aria-busy={loading}>
    {!ready?<Skeleton variant="field" height={HEIGHT} className="audit-chart-skeleton"/>:
    // Size set on the element itself: page rules sized for icons must not shrink the chart.
    <svg width={width} height={HEIGHT} style={{width,height:HEIGHT}} role="img"
     aria-label={`${title}: ${plural(total,'movimentação','movimentações')}, ${plural(failed,'erro','erros')}`} onPointerMove={move} onPointerLeave={()=>setHover(null)}>
     {[0,1,2,3,4].map(step=>{const value=top*step/4,level=y(value);return <g key={step} className="audit-grid">
      <line x1={PAD.left} x2={width-PAD.right} y1={level} y2={level}/><text x={PAD.left-8} y={level} dy="0.32em" textAnchor="end">{numbers.format(value)}</text></g>;})}
     {ticks.map(index=><text key={index} className="audit-axis" x={x(index)} y={HEIGHT-8} textAnchor="middle">
      {counts?.bucket==='day'?Number(points[index]!.date.slice(8,10)):monthNames[index]!.slice(0,3)}</text>)}
     <path className={`audit-line audit-line-total${loading?' is-loading':''}`} d={line('total')}/>
     <path className={`audit-line audit-line-failed${loading?' is-loading':''}`} d={line('failed')}/>
     {current&&<g className="audit-hover"><line x1={x(hover!)} x2={x(hover!)} y1={PAD.top} y2={PAD.top+plotHeight}/>
      <circle className="audit-dot-total" cx={x(hover!)} cy={y(current.total)} r={4.5}/>
      <circle className="audit-dot-failed" cx={x(hover!)} cy={y(current.failed)} r={4.5}/></g>}
    </svg>}
    {current&&<div className="audit-tooltip" role="status" style={{left:Math.min(Math.max(x(hover!),80),width-80),top:Math.max(y(current.total)-12,4)}}>
     <span className="audit-tooltip-date">{counts&&pointLabel(counts,current.date)}</span>
     <span className="audit-legend-total">{plural(current.total,'movimentação','movimentações')}</span>
     <span className="audit-legend-failed">{plural(current.failed,'erro','erros')}</span>
    </div>}
   </div>
  </div>
 </section>;
}
