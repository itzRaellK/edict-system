import {useEffect,useId,useLayoutEffect,useRef,useState,type ClipboardEvent,type KeyboardEvent} from 'react';
import {createPortal} from 'react-dom';
import {dateFromBrazilian,dateFromPaste,dateToBrazilian,formatBrazilianDateInput,today} from '../../../shared/dates';
import {monthNames} from '../../../shared/period';
import {Button} from '../../design-system/primitives';
import {usePresence} from '../usePresence';
import './data.css';
import './date-input.css';

const weekdays=['Domingo','Segunda-feira','Terça-feira','Quarta-feira','Quinta-feira','Sexta-feira','Sábado'];
const utc=(iso:string)=>new Date(iso+'T00:00:00Z'),iso=(date:Date)=>date.toISOString().slice(0,10);
const addDays=(value:string,days:number)=>{const date=utc(value);date.setUTCDate(date.getUTCDate()+days);return iso(date);};
/** The same day in another month, or its last day when that month is shorter. */
const addMonths=(value:string,months:number)=>{
 const date=utc(value),day=date.getUTCDate();date.setUTCDate(1);date.setUTCMonth(date.getUTCMonth()+months);
 date.setUTCDate(Math.min(day,new Date(Date.UTC(date.getUTCFullYear(),date.getUTCMonth()+1,0)).getUTCDate()));return iso(date);
};
const longDate=(value:string)=>`${weekdays[utc(value).getUTCDay()]}, ${utc(value).getUTCDate()} de ${monthNames[utc(value).getUTCMonth()]!.toLowerCase()} de ${value.slice(0,4)}`;
type View='days'|'months'|'years';

/**
 * Global date field: DD/MM/AAAA typed, a date pasted in any usual format, or a day chosen in the calendar. `value` is an
 * ISO day, empty while the text is not a complete date; that text also makes the field invalid, so the form is not sent. `min` and `max` disable days in the calendar; a typed date is still checked by the form.
 */
export function DateInput({label,value,onChange,disabled=false,min,max,placeholder=label}:{label:string;value:string;onChange(value:string):void;disabled?:boolean;min?:string;max?:string;placeholder?:string}){
 const id=useId(),[text,setText]=useState(()=>dateToBrazilian(value)),[open,setOpen]=useState(false),[view,setView]=useState<View>('days');
 const [cursor,setCursor]=useState(()=>value||today()),[position,setPosition]=useState({top:0,left:0});
 const expanded=open&&!disabled,present=usePresence(expanded);
 const root=useRef<HTMLDivElement>(null),input=useRef<HTMLInputElement>(null),panel=useRef<HTMLDivElement>(null),focusDay=useRef(false);
 // A value set from outside replaces the text; an incomplete text being typed is kept.
 useEffect(()=>{setText(current=>(dateFromBrazilian(current)??'')===value?current:dateToBrazilian(value));},[value]);
 useEffect(()=>{if(disabled)setOpen(false);},[disabled]);
 useEffect(()=>{input.current?.setCustomValidity(text&&!dateFromBrazilian(text)?`${label}: informe uma data válida em DD/MM/AAAA.`:'');},[text,label]);
 useLayoutEffect(()=>{
  const element=panel.current;
  if(!present||!element)return;
  element.showPopover?.();
  const place=()=>{
   const anchor=root.current?.getBoundingClientRect();if(!anchor)return;
   const top=(document.querySelector('.window-bar')?.getBoundingClientRect().bottom??0)+8,{offsetHeight:height,offsetWidth:width}=element;
   const below=anchor.bottom+6+height<=innerHeight-8||anchor.top-6-height<top;
   setPosition({top:Math.max(top,Math.min(below?anchor.bottom+6:anchor.top-6-height,innerHeight-height-8)),left:Math.max(8,Math.min(anchor.left,innerWidth-width-8))});
  };
  place();window.addEventListener('resize',place);window.addEventListener('scroll',place,true);
  return()=>{window.removeEventListener('resize',place);window.removeEventListener('scroll',place,true);if(element.matches(':popover-open'))element.hidePopover();};
 },[present]);
 useEffect(()=>{
  if(!expanded)return;
  const outside=(event:PointerEvent)=>{if(!root.current?.contains(event.target as Node)&&!panel.current?.contains(event.target as Node))setOpen(false);};
  // Escape closes only the calendar, wherever the focus is; the dialog behind stays.
  const escape=(event:globalThis.KeyboardEvent)=>{if(event.key==='Escape'){event.preventDefault();event.stopPropagation();setOpen(false);input.current?.focus();}};
  document.addEventListener('pointerdown',outside);document.addEventListener('keydown',escape,true);
  return()=>{document.removeEventListener('pointerdown',outside);document.removeEventListener('keydown',escape,true);};
 },[expanded]);
 useEffect(()=>{
  // Changing the view removes the button that had the focus: it goes to the current day, month or year.
  if(!focusDay.current||!expanded)return;
  focusDay.current=false;panel.current?.querySelector<HTMLElement>(view==='days'?`[data-day="${cursor}"]`:'[aria-pressed="true"]')?.focus();
 });
 const blocked=(day:string)=>!!min&&day<min||!!max&&day>max;
 function show(intoCalendar=false){
  if(!open){setCursor(value||(min&&min>today()?min:today()));setView('days');setOpen(true);}
  focusDay.current=intoCalendar;
 }
 function close(){setOpen(false);input.current?.focus();}
 function type(next:string){const formatted=formatBrazilianDateInput(next),day=dateFromBrazilian(formatted)??'';setText(formatted);if(day)setCursor(day);if(day!==value)onChange(day);}
 function paste(event:ClipboardEvent<HTMLInputElement>){
  // Without a recognised date, the browser pastes the text as if it were typed.
  const day=dateFromPaste(event.clipboardData.getData('text'));
  if(day){event.preventDefault();type(dateToBrazilian(day));}
 }
 function choose(day:string){if(blocked(day))return;setText(dateToBrazilian(day));setCursor(day);if(day!==value)onChange(day);close();}
 function move(day:string){focusDay.current=true;setCursor(day);}
 function dayKey(event:KeyboardEvent){
  const weekday=utc(cursor).getUTCDay();
  const next:Record<string,string>={ArrowLeft:addDays(cursor,-1),ArrowRight:addDays(cursor,1),ArrowUp:addDays(cursor,-7),ArrowDown:addDays(cursor,7),Home:addDays(cursor,-weekday),End:addDays(cursor,6-weekday),
   PageUp:addMonths(cursor,event.shiftKey?-12:-1),PageDown:addMonths(cursor,event.shiftKey?12:1)};
  if(next[event.key]){event.preventDefault();move(next[event.key]!);}
 }
 const year=Number(cursor.slice(0,4)),month=Number(cursor.slice(5,7))-1,first=`${cursor.slice(0,8)}01`,start=addDays(first,-utc(first).getUTCDay()),firstYear=year-5;
 const step={days:1,months:12,years:144}[view],unit={days:'Mês',months:'Ano',years:'Período'}[view];
 const title={days:`${monthNames[month]} de ${year}`,months:String(year),years:`${firstYear} a ${firstYear+11}`}[view];
 return <div className="date-input" ref={root} onBlur={event=>{const next=event.relatedTarget as Node|null;if(next&&!root.current?.contains(next)&&!panel.current?.contains(next))setOpen(false);}}>
  <label className="sr-only" htmlFor={id}>{label}</label>
  <div className="searchable-input">
   <input ref={input} id={id} role="combobox" aria-haspopup="dialog" aria-expanded={expanded} aria-controls={id+'-calendar'} inputMode="numeric" autoComplete="off" maxLength={10} placeholder={placeholder} disabled={disabled} value={text}
    onClick={()=>show()} onPaste={paste} onChange={event=>type(event.target.value)} onKeyDown={event=>{
     if(event.key==='ArrowDown'){event.preventDefault();show(true);}
     if(event.key==='Enter'&&open){event.preventDefault();setOpen(false);}
    }}/>
   <Button iconOnly size="xs" label={`Calendário de ${label}`} icon="calendar" disabled={disabled} aria-expanded={expanded} onClick={()=>{if(open)close();else show(true);}}/>
  </div>
  {present&&createPortal(<div ref={panel} id={id+'-calendar'} className="date-calendar" popover="manual" role="dialog" aria-label={`Calendário de ${label}`} data-state={expanded?'open':'closed'} inert={!expanded} style={position}
    onPointerDown={event=>event.stopPropagation()} onBlur={event=>{const next=event.relatedTarget as Node|null;if(next&&!root.current?.contains(next)&&!panel.current?.contains(next))setOpen(false);}}>
   <header>
    <Button iconOnly size="xs" label={`${unit} anterior`} icon="chevron-left" onClick={()=>setCursor(addMonths(cursor,-step))}/>
    <Button variant="bare" className="date-title" aria-live="polite" disabled={view==='years'} aria-label={view==='days'?`${title}. Escolher mês e ano`:view==='months'?`${title}. Escolher ano`:title}
     onClick={()=>{focusDay.current=true;setView(view==='days'?'months':'years');}}>{title}</Button>
    <Button iconOnly size="xs" label={view==='years'?'Próximo período':`Próximo ${unit.toLowerCase()}`} icon="chevron-right" onClick={()=>setCursor(addMonths(cursor,step))}/>
   </header>
   {view==='days'?<div className="date-days" role="grid" aria-label={title} onKeyDown={dayKey}>
     <div role="row">{weekdays.map(name=><span key={name} role="columnheader" aria-label={name}>{name[0]}</span>)}</div>
     {[0,1,2,3,4,5].map(week=><div role="row" key={week}>{weekdays.map((_,index)=>{
      const day=addDays(start,week*7+index);
      return <Button key={day} variant="bare" role="gridcell" data-day={day} data-outside={day.slice(0,7)!==cursor.slice(0,7)||undefined} data-today={day===today()||undefined} aria-label={longDate(day)} aria-selected={day===value}
       aria-disabled={blocked(day)||undefined} tabIndex={day===cursor?0:-1} onClick={()=>choose(day)}>{Number(day.slice(8))}</Button>;
     })}</div>)}
    </div>
    :<div className="date-choices" role="group" aria-label={view==='months'?'Meses':'Anos'}>{Array.from({length:12},(_,index)=>{
      const target=view==='months'?index:firstYear+index,current=view==='months'?target===month:target===year;
      return <Button key={target} variant="bare" aria-pressed={current} aria-label={view==='months'?monthNames[index]:undefined}
       onClick={()=>{focusDay.current=true;setCursor(addMonths(cursor,view==='months'?target-month:(target-year)*12));setView(view==='months'?'days':'months');}}>{view==='months'?monthNames[index]!.slice(0,3):target}</Button>;
     })}</div>}
   <footer><Button variant="text" disabled={blocked(today())} onClick={()=>choose(today())}>Hoje</Button><Button variant="text" disabled={!text} onClick={()=>{setText('');if(value)onChange('');close();}}>Limpar</Button></footer>
  </div>,root.current?.closest('dialog')??document.body)}
 </div>;
}
