import {toast} from '../toast';
import { useCallback, useEffect, useLayoutEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import { createPortal } from 'react-dom';
import {OptionsSkeleton} from './DataSkeleton';
import { Button} from '../../design-system/primitives';
import { Icon } from '../Icon';
import { FILTER_BATCH_SIZE } from '../../../shared/pagination';
import { usePresence } from '../usePresence';
import './data.css';

export interface SelectedOption { value: string | null; label: string; detail?: string }
export interface OptionPage { options: {value:string;label:string;detail?:string}[]; nextOffset:number|null }
/** onFreeText: text typed without choosing an option is kept when the field closes (blur, Tab or outside click).
 *  multiple: the list stays open after each choice, `checked` marks the chosen values and the parent toggles them on onChange.
 *  detailed: options have a second line (`detail`) that tells similar ones apart, such as the processes of a client.
 *  emptyOption: offers Vazio (NULL); off where an empty choice means nothing, such as adding items to a list. */
interface Props { disabled?:boolean; label:string; selected?:SelectedOption; onChange(value:SelectedOption|undefined):void; loadOptions(search:string,offset:number,limit:typeof FILTER_BATCH_SIZE):Promise<OptionPage>; onFreeText?(text:string):void; multiple?:boolean; checked?:readonly string[]; emptyOption?:boolean; detailed?:boolean }
export function SearchableSelect({label,selected,onChange,loadOptions,disabled=false,onFreeText,multiple=false,checked,emptyOption=true,detailed=false}:Props) {
  const id=useId(), listId=id+'-list';
  const [open,setOpen]=useState(false), [search,setSearch]=useState('');
  const expanded=open&&!disabled;
  const present=usePresence(expanded);
  useEffect(()=>{if(disabled)setOpen(false);},[disabled]);
  const [options,setOptions]=useState<OptionPage['options']>([]);
  const [next,setNext]=useState<number|null>(null), [loading,setLoading]=useState(false), [error,setError]=useState(false);
  const [active,setActive]=useState(0);
  const root=useRef<HTMLDivElement>(null), input=useRef<HTMLInputElement>(null), list=useRef<HTMLDivElement>(null);
  const [position,setPosition]=useState({top:0,left:0,width:200,height:176,maxHeight:176});
  useLayoutEffect(()=>{
    if(!open)return;
    const place=(event?:Event)=>{
      if(event?.type==='scroll' && list.current?.contains(event.target as Node))return;
      const rect=root.current?.querySelector('.searchable-input')?.getBoundingClientRect();if(!rect)return;
      const minTop=(document.querySelector('.window-bar')?.getBoundingClientRect().bottom ?? 0)+8;
      const below=innerHeight-rect.bottom-12, above=rect.top-minTop-6;
      const optionHeight=parseFloat(getComputedStyle(root.current!).getPropertyValue('--filter-option-height'))||32;
      const wanted=optionHeight*6+10;
      const upward=below<wanted && above>below;
      const height=Math.max(40,Math.min(wanted,upward?above:below));
      setPosition({top:upward?rect.top-height-6:rect.bottom+6,left:Math.max(8,Math.min(rect.left,innerWidth-rect.width-8)),width:rect.width,height,maxHeight:height});
    };
    place();window.addEventListener('resize',place);window.addEventListener('scroll',place,true);
    return()=>{window.removeEventListener('resize',place);window.removeEventListener('scroll',place,true);};
  },[open]);
  useLayoutEffect(()=>{
    const element=list.current;
    if(!present||!element)return;
    element.showPopover?.();
    return()=>{if(element.matches(':popover-open'))element.hidePopover();};
  },[present]);
  const request=useRef({generation:0,pending:false,search:'',offset:null as number|null});
  const typed=search.trim();
  const choices:SelectedOption[]=emptyOption?[{value:null,label:'Vazio'},...options]:options;
  const isChecked=(option:SelectedOption)=>multiple?option.value!==null&&!!checked?.includes(option.value):selected?.value===option.value;
  const chosen=useRef(false);
  // Closing without a choice keeps the typed text when free text is allowed; Escape still cancels.
  function dismiss(){if(onFreeText&&open&&!chosen.current&&typed)onFreeText(typed);setOpen(false);}
  const load=useCallback(async (query:string,offset:number,reset:boolean)=>{
    if (!reset && request.current.pending) return;
    if (reset) { request.current.generation++; request.current.search=query; request.current.offset=null; setOptions([]); setNext(null); setActive(0); }
    const generation=request.current.generation;
    request.current.pending=true; setLoading(true); setError(false);
    try {
      const result=await loadOptions(query,offset,FILTER_BATCH_SIZE);
      if(result.options.length>FILTER_BATCH_SIZE || (result.nextOffset!==null && (!result.options.length || result.nextOffset<=offset))) throw new Error('Página de opções inválida.');
      if (request.current.generation!==generation) return;
      setOptions(current=>reset?result.options:[...current,...result.options.filter(option=>!current.some(item=>item.value===option.value))]);
      request.current.offset=result.nextOffset; setNext(result.nextOffset);
    } catch { if (request.current.generation===generation) { setError(true); toast.error('Não foi possível carregar as opções.'); } }
    finally { if(request.current.generation===generation) {request.current.pending=false;setLoading(false);} }
  },[loadOptions]);
  useEffect(()=>{
    request.current.generation++; request.current.pending=false;
    if (!expanded) return;
    // Invalidate immediately, including the debounce interval, so older searches cannot append.
    setOptions([]); setNext(null); setLoading(true); setError(false); setActive(0);
    if (list.current) list.current.scrollTop=0;
    const timer=setTimeout(()=>void load(search,0,true),200);
    return ()=>{clearTimeout(timer);request.current.generation++;request.current.pending=false;};
  },[expanded,search,load]);
  useEffect(()=>{
    if (!expanded) return;
    const outside=(event:PointerEvent)=>{if(!root.current?.contains(event.target as Node)&&!list.current?.contains(event.target as Node)) dismiss();};
    document.addEventListener('pointerdown',outside);
    return ()=>document.removeEventListener('pointerdown',outside);
  },[open,typed]);
  function show() { if(!open) {chosen.current=false;setSearch('');setActive(0);setOpen(true);} }
  function choose(option:SelectedOption|undefined) {if(!option)return;chosen.current=true;onChange(option);if(!multiple)setOpen(false);input.current?.focus();}
  function key(event:KeyboardEvent<HTMLInputElement>) {
    if (event.key==='Escape' && open) {event.preventDefault();event.stopPropagation();setOpen(false);return;}
    if (event.key==='ArrowDown' || event.key==='ArrowUp') {
      event.preventDefault();
      if(!open) {show();return;}
      const index=Math.max(0,Math.min(choices.length-1,active+(event.key==='ArrowDown'?1:-1)));
      setActive(index);
      document.getElementById(listId+'-'+index)?.scrollIntoView({block:'nearest'});
      if(index>=choices.length-2 && next!==null && !loading && !error) void load(search,next,false);
    }
    if(event.key==='Enter' && open) {event.preventDefault();choose(choices[active] ?? choices[0]);}
    if(event.key==='Tab') dismiss();
  }
  return <div className="searchable-select" ref={root} onBlur={event=>{if(event.relatedTarget && !event.currentTarget.contains(event.relatedTarget as Node)&&!list.current?.contains(event.relatedTarget as Node)) dismiss();}}>
    <label className="sr-only" htmlFor={id}>{label}</label>
    <div className="searchable-input"><input ref={input} id={id} role="combobox" aria-autocomplete="list" aria-expanded={expanded} aria-controls={listId} aria-activedescendant={open?listId+'-'+Math.min(active,choices.length-1):undefined} autoComplete="off" maxLength={120} placeholder={label} disabled={disabled} value={open?search:multiple?'':selected?.label ?? ''} onClick={show} onKeyDown={key} onChange={event=>{setSearch(event.target.value);setOpen(true);}} />
      {!multiple && selected!==undefined && <Button iconOnly size="xs" label={`Limpar ${label}`} icon="close" onClick={()=>{onChange(undefined);setSearch('');}} />}
      <Button iconOnly size="xs" label={`Opções de ${label}`} icon="chevron-down" aria-expanded={expanded} onClick={()=>{if(open)dismiss();else {show();input.current?.focus();}}} />
    </div>
    {present && createPortal(<div data-state={expanded?'open':'closed'} inert={!expanded} className={detailed?"searchable-options searchable-detailed":"searchable-options"} popover="manual" data-search-options="" style={position} onPointerDown={event=>event.stopPropagation()} ref={list} onScroll={event=>{const el=event.currentTarget;if(el.scrollHeight-el.scrollTop-el.clientHeight<48 && next!==null && !loading && !error) void load(search,next,false);}}>
      <div role="listbox" id={listId} aria-label={`Opções de ${label}`} aria-busy={loading} aria-multiselectable={multiple||undefined}>{choices.map((option,index)=><div key={option.value ?? '__null'} id={listId+'-'+index} role="option" aria-selected={isChecked(option)} className={active===index?'option-active':''} onMouseDown={event=>event.preventDefault()} onClick={()=>choose(option)}><span className="searchable-option-label">{option.label}{option.detail&&<small>{option.detail}</small>}</span>{isChecked(option)&&<Icon name="check" className="searchable-option-check"/>}</div>)}</div>
      {loading && <OptionsSkeleton label={`Carregando opções de ${label}`} rows={options.length?3:5}/>}
      {!loading && !error && !options.length && <p>Nenhuma opção encontrada.</p>}
      {error && <div><Button type="button" variant="text" onClick={()=>void load(search,request.current.offset ?? 0,request.current.offset===null)}>Tentar novamente</Button></div>}
    </div>,root.current?.closest('dialog')??document.body)}
  </div>;
}
