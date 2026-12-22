import {useId,useRef,useState,type ReactNode} from 'react';
import {Button} from '../design-system/primitives';
import {Icon,type IconName} from './Icon';
import './popover-panel.css';

/**
 * A control that opens a card right below it, over the page (native popover: above dialogs too, never cut), with a soft
 * entrance and exit. The control is a short pill with an icon, a label and a chevron; `tone` highlights what needs
 * attention ('active') or tells that there is nothing left ('done'). The card has a title, a short line beside it and the
 * content. Universal: the pendencies of a pleading are one use; any list that belongs to a heading can be another.
 */
export function PopoverPanel({label,icon,tone='default',disabled=false,title,subtitle,width=400,children}:{label:string;icon:IconName;tone?:'default'|'active'|'done';
 disabled?:boolean;title:string;subtitle?:string;width?:number;children:ReactNode}){
 const [open,setOpen]=useState(false),trigger=useRef<HTMLButtonElement>(null),panel=useRef<HTMLDivElement>(null),id=useId();
 function show(){
  const box=trigger.current?.getBoundingClientRect(),element=panel.current;if(!box||!element)return;
  const size=Math.min(width,window.innerWidth-24);
  element.style.top=`${box.bottom+8}px`;element.style.left=`${Math.max(12,Math.min(box.left,window.innerWidth-size-12))}px`;element.style.width=`${size}px`;
  element.showPopover();
 }
 return <>
  <Button ref={trigger} variant="bare" className="popover-panel-trigger" data-tone={tone} data-open={open||undefined} aria-expanded={open} aria-controls={id}
   disabled={disabled} onClick={()=>open?panel.current?.hidePopover():show()}>
   <Icon name={icon}/><span>{label}</span>{!disabled&&<Icon name="chevron-down" className="popover-panel-chevron"/>}
  </Button>
  <div ref={panel} id={id} popover="auto" className="popover-panel" role="dialog" aria-label={title}
   onToggle={event=>setOpen((event as unknown as {newState:string}).newState==='open')}>
   <header><strong>{title}</strong>{subtitle?<small>{subtitle}</small>:null}</header>
   {children}
  </div>
 </>;
}
