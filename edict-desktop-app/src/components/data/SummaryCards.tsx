import type {ReactNode} from 'react';
import {Skeleton} from '../Skeleton';
import './summary-cards.css';

export interface SummaryCard {
 label:string;
 value:ReactNode;
 detail?:ReactNode;
 tone?:'default'|'active'|'danger';
 lead?:boolean;
}

interface SummaryCardsProps {
 label:string;
 items:readonly SummaryCard[];
 loading?:boolean;
}
/**
 * The figures above a table, as one strip: a single surface split by thin dividers, the leading figure (lead) larger.
 * Labels and details use the text inks; a dot marks a live state. While loading, the same strip keeps its geometry.
 */
export function SummaryCards({items,loading=false,label}:SummaryCardsProps){
 return <dl className="summary-strip" aria-label={label} aria-busy={loading}>
  {items.map(item=><div key={item.label} className="summary-item" data-lead={item.lead?'true':undefined} data-tone={loading?'default':item.tone??'default'}>
   <dt>{loading?<Skeleton width="45%"/>:item.label}</dt>
   <dd className="summary-value">{loading?<Skeleton width="60%" height="1.2em"/>:item.value}</dd>
   {item.detail!==undefined&&<dd className="summary-detail">{loading?<Skeleton width="48%"/>:item.detail}</dd>}
  </div>)}
 </dl>;
}
