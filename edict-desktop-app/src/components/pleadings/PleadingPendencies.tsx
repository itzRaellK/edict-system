import {useState} from 'react';
import type {PleadingPending} from '../../../shared/pleadings';
import {Skeleton,SkeletonGroup} from '../Skeleton';
import {toast} from '../toast';
import {pleadingMessage} from './pleading-text';

/**
 * What the agents left to check in a pleading (pleadings.pending_items), beside the editor on the page of the pleading and in
 * the modal of the chat: the open ones first, each with a box to mark it resolved (who and when stay in the database) and
 * the resolved ones below, faded. Marking is immediate here and goes back if the server refuses.
 */
export function PleadingPendencies({items,onChanged}:{items:PleadingPending[]|null;onChanged?():void}){
 const [changed,setChanged]=useState<Record<string,boolean>>({});
 const resolvedOf=(item:PleadingPending)=>changed[item.id]??item.resolved;
 async function toggle(item:PleadingPending){
  const next=!resolvedOf(item);
  setChanged(current=>({...current,[item.id]:next}));
  const result=await window.edict?.pleadings.resolve({id:item.id,resolved:next}).catch(()=>undefined);
  if(!result?.ok){setChanged(current=>({...current,[item.id]:!next}));toast.error(pleadingMessage(result?.code));return;}
  onChanged?.();
 }
 const sorted=items?[...items].sort((a,b)=>Number(resolvedOf(a))-Number(resolvedOf(b))):null;
 const open=items?.filter(item=>!resolvedOf(item)).length??0;
 return <section className="pleading-pendencies" aria-label="Pendências da peça">
  <header className="context-panel-head"><h2>Pendências{items?<span className="pleading-pendencies-count">{open?`${open} em aberto`:'Tudo conferido'}</span>:null}</h2></header>
  {!sorted?<SkeletonGroup label="Carregando pendências" className="pleading-pendencies-list">{Array.from({length:3},(_,item)=><Skeleton key={item} className="pleading-document-skeleton"/>)}</SkeletonGroup>
  :!sorted.length?<p>Nenhuma pendência nesta peça.</p>
  :<ul className="pleading-pendencies-list">{sorted.map(item=><li key={item.id} data-resolved={resolvedOf(item)||undefined}>
    <label><input type="checkbox" checked={resolvedOf(item)} onChange={()=>void toggle(item)} aria-label={`${resolvedOf(item)?'Reabrir':'Marcar como resolvida'}: ${item.description}`}/>
     <span>{item.description}{resolvedOf(item)&&item.resolvedBy?<small>Resolvida por {item.resolvedBy}</small>:null}</span></label>
   </li>)}</ul>}
 </section>;
}
