import type {ReactNode} from 'react';
import {Skeleton} from '../Skeleton';
import './summary-cards.css';

export interface SummaryCard {label:string;value:ReactNode;detail?:ReactNode;tone?:'default'|'active'|'danger';lead?:boolean}
/**
 * The figures above a table, as one strip: a single surface split by thin dividers, the leading figure (lead) larger.
 * Labels and details use the text inks; a dot marks a live state. While loading, the same strip keeps its geometry.
 */
export function SummaryCards({items,loading=false,count=items.length,label}:{items:SummaryCard[];loading?:boolean;count?:number;label:string}){
 const cells=loading?Array.from({length:count},(_,index)=>({label:'',value:null,lead:index===0} as SummaryCard)):items;
 return <dl className="summary-strip" aria-label={label} aria-busy={loading}>
  {cells.map((item,index)=><div key={loading?index:item.label} className="summary-item" data-lead={item.lead?'true':undefined} data-tone={item.tone??'default'}>
   {loading?<><dt><Skeleton width="45%"/></dt><dd className="summary-value"><Skeleton width="60%" height="1.2em"/></dd></>
    :<><dt>{item.label}</dt><dd className="summary-value">{item.value}</dd>{item.detail!==undefined&&<dd className="summary-detail">{item.detail}</dd>}</>}
  </div>)}
 </dl>;
}
