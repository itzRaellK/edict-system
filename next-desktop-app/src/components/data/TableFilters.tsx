import { useEffect, useLayoutEffect, useId, useRef, useState } from 'react';
import { Button, IconButton } from '../../design-system/primitives';
import { FILTER_BATCH_SIZE } from '../../../shared/pagination';
import { SearchableSelect, type OptionPage, type SelectedOption } from './SearchableSelect';
import { usePresence } from '../usePresence';
import './data.css';

export type FilterValues=Record<string,SelectedOption|undefined>;
export interface FilterDefinition {
  key:string; label:string; selected:SelectedOption|undefined;
  loadOptions(search:string,offset:number,limit:typeof FILTER_BATCH_SIZE):Promise<OptionPage>;
}
export function TableFilters({filters,onApply,onClear,disabled=false}:{filters:FilterDefinition[];onApply(values:FilterValues):void;onClear():void;disabled?:boolean}) {
  const [open,setOpen]=useState(false);
  const present=usePresence(open);
  const [draft,setDraft]=useState<FilterValues>({});
  const root=useRef<HTMLDivElement>(null), trigger=useRef<HTMLButtonElement>(null);
  const id=useId();
  const [position,setPosition]=useState({top:0,left:0,width:300,maxHeight:350});
  useLayoutEffect(()=>{
    if(!open) return;
    const place=(event?:Event)=>{
      if(event?.type==='scroll' && (root.current?.contains(event.target as Node) || (event.target as Element)?.closest?.('[data-search-options]'))) return;
      const anchor=trigger.current?.getBoundingClientRect();if(!anchor)return;
      const width=Math.min(parseFloat(getComputedStyle(root.current!).getPropertyValue('--filter-width'))||300,innerWidth-28);
      const bar=document.querySelector('.window-bar')?.getBoundingClientRect().bottom ?? 0;
      const top=Math.max(bar+8,Math.min(anchor.bottom+8,innerHeight-340));
      setPosition({top,left:Math.max(12,Math.min(anchor.right+42-width,innerWidth-width-12)),width,maxHeight:innerHeight-top-12});
    };
    place();window.addEventListener('resize',place);window.addEventListener('scroll',place,true);
    return()=>{window.removeEventListener('resize',place);window.removeEventListener('scroll',place,true);};
  },[open]);
  const active=filters.filter(filter=>filter.selected!==undefined).length;
  const changed=filters.some(filter=>draft[filter.key]?.value!==filter.selected?.value);
  const canClear=active>0 || Object.values(draft).some(value=>value!==undefined);
  useEffect(()=>{if(disabled)setOpen(false);},[disabled]);
  useEffect(()=>{
    if(!open) return;
    const outside=(event:PointerEvent)=>{if(!root.current?.contains(event.target as Node))setOpen(false);};
    const escape=(event:KeyboardEvent)=>{if(event.key==='Escape'&&!event.defaultPrevented){setOpen(false);trigger.current?.focus();}};
    document.addEventListener('pointerdown',outside);document.addEventListener('keydown',escape);
    return()=>{document.removeEventListener('pointerdown',outside);document.removeEventListener('keydown',escape);};
  },[open]);
  function toggle() {
    if(!open)setDraft(Object.fromEntries(filters.map(filter=>[filter.key,filter.selected])));
    setOpen(value=>!value);
  }
  return <div className="table-filters" ref={root}>
    <IconButton ref={trigger} className="filter-trigger" label={active?`Filtros (${active} ativos)`:'Filtros'} title="Filtros" icon="filter" aria-expanded={open} aria-controls={id} disabled={disabled} onClick={toggle} badge={active>0?<span className="filter-count">{active}</span>:undefined} />
    {present&&<div id={id} data-state={open?'open':'closed'} inert={!open} className="filters-popover fixed overflow-auto" style={position} role="group" aria-label="Filtros da tabela" onBlur={event=>{const next=event.relatedTarget as Element|null;if(next&&!root.current?.contains(next)&&!next.closest('[data-search-options]'))setOpen(false);}}>
      <div className="filters-heading flex items-center justify-between"><strong>Filtros</strong><IconButton size="xs" label="Fechar filtros" icon="close" onClick={()=>{setOpen(false);trigger.current?.focus();}} /></div>
      {filters.map(filter=><SearchableSelect disabled={!open} key={filter.key} label={filter.label} selected={draft[filter.key]} loadOptions={filter.loadOptions} onChange={value=>setDraft(current=>({...current,[filter.key]:value}))} />)}
      <div className="filters-footer flex justify-between gap-3"><Button variant="text" disabled={!canClear} onClick={()=>{setDraft({});if(active)onClear();}}>Limpar filtros</Button><Button disabled={!changed} onClick={()=>{if(!changed)return;onApply(draft);setOpen(false);trigger.current?.focus();}}>Aplicar</Button></div>
    </div>}
  </div>;
}
