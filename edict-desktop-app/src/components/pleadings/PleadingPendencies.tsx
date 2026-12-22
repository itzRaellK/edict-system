import {useState} from 'react';
import type {PleadingPending} from '../../../shared/pleadings';
import {PopoverPanel} from '../PopoverPanel';
import {toast} from '../toast';
import {pleadingMessage} from './pleading-text';

/**
 * What the agents left to check in a pleading (pleadings.pending_items), in the universal PopoverPanel beside the heading:
 * "8 pendências" opens the list right below it. The open ones come first, each with a box to mark it resolved (who and when
 * stay in the database); the resolved ones go below, faded. Marking is immediate here and goes back if the server refuses.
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
 const sorted=items?[...items].sort((a,b)=>Number(resolvedOf(a))-Number(resolvedOf(b))):[];
 const count=items?.filter(item=>!resolvedOf(item)).length??0;
 return <PopoverPanel variant={count?'warning':'text'} icon={items&&!count?'check':'help'} disabled={!items?.length}
  label={!items?'Pendências':count?`${count} ${count===1?'pendência':'pendências'}`:items.length?'Tudo conferido':'Sem pendências'}
  title="Pendências" subtitle={count?`${count} em aberto`:'Tudo conferido'}>
  <ul className="pleading-pendencies-list">{sorted.map(item=><li key={item.id} data-resolved={resolvedOf(item)||undefined}>
   <label><input type="checkbox" checked={resolvedOf(item)} onChange={()=>void toggle(item)} aria-label={`${resolvedOf(item)?'Reabrir':'Marcar como resolvida'}: ${item.description}`}/>
    <span><span className="pleading-pending-text">{item.description}</span>{resolvedOf(item)&&item.resolvedBy?<small>Resolvida por {item.resolvedBy}</small>:null}</span></label>
  </li>)}</ul>
 </PopoverPanel>;
}
