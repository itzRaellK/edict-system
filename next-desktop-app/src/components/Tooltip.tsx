import {cloneElement,useCallback,useEffect,useId,useLayoutEffect,useRef,useState,type HTMLAttributes,type ReactElement,type ReactNode,type Ref} from 'react';
import {createPortal} from 'react-dom';
import {usePresence} from './usePresence';
import './tooltip.css';

type TriggerProps=HTMLAttributes<HTMLElement>&{ref?:Ref<HTMLElement>};
/** Adds no wrapper: the trigger keeps its layout, handlers, ref and accessible name. */
export function Tooltip({content,children}:{content:ReactNode;children:ReactElement<TriggerProps>}){
 const id=useId(),anchor=useRef<HTMLElement|null>(null),panel=useRef<HTMLDivElement>(null);
 const timer=useRef<ReturnType<typeof setTimeout>|undefined>(undefined);
 const [open,setOpen]=useState(false),present=usePresence(open);
 const [position,setPosition]=useState({top:0,left:0});
 const childRef=children.props.ref;
 const ref=useCallback((element:HTMLElement|null)=>{anchor.current=element;if(typeof childRef==='function')childRef(element);else if(childRef)childRef.current=element;},[childRef]);
 function cancel(){clearTimeout(timer.current);}
 function hide(){cancel();setOpen(false);}
 function show(delay=400){cancel();timer.current=setTimeout(()=>setOpen(true),delay);}
 function leave(){cancel();timer.current=setTimeout(()=>setOpen(false),100);}
 useEffect(()=>()=>clearTimeout(timer.current),[]);
 useLayoutEffect(()=>{
  const tooltip=panel.current,trigger=anchor.current;
  if(!present||!tooltip||!trigger)return;
  tooltip.showPopover();
  const place=()=>{
   const a=trigger.getBoundingClientRect(),t=tooltip.getBoundingClientRect();
   const below=a.bottom+8,above=a.top-t.height-8;
   setPosition({left:Math.max(8,Math.min(a.left+(a.width-t.width)/2,innerWidth-t.width-8)),top:Math.max(8,Math.min(above>=8?above:below,innerHeight-t.height-8))});
  };
  place();window.addEventListener('resize',place);
  return()=>{window.removeEventListener('resize',place);if(tooltip.matches(':popover-open'))tooltip.hidePopover();};
 },[present,content]);
 useEffect(()=>{
  if(!present)return;
  const dismiss=()=>{clearTimeout(timer.current);setOpen(false);};
  const escape=(event:KeyboardEvent)=>{if(event.key==='Escape'&&open){event.preventDefault();event.stopPropagation();dismiss();}};
  window.addEventListener('scroll',dismiss,true);window.addEventListener('blur',dismiss);document.addEventListener('keydown',escape,true);
  return()=>{window.removeEventListener('scroll',dismiss,true);window.removeEventListener('blur',dismiss);document.removeEventListener('keydown',escape,true);};
 },[present,open]);
 const props=children.props;
 return <>{cloneElement(children,{
  ref,title:undefined,'aria-describedby':open?[props['aria-describedby'],id].filter(Boolean).join(' '):props['aria-describedby'],
  onPointerEnter:event=>{props.onPointerEnter?.(event);if(event.pointerType==='mouse')show();},
  onPointerLeave:event=>{props.onPointerLeave?.(event);leave();},
  onPointerDown:event=>{props.onPointerDown?.(event);hide();},
  onFocus:event=>{props.onFocus?.(event);if(event.currentTarget.matches(':focus-visible'))show(0);},
  onBlur:event=>{props.onBlur?.(event);hide();},
 })}{present&&createPortal(<div ref={panel} id={id} role="tooltip" popover="manual" className="app-tooltip" data-state={open?'open':'closed'} style={position} onPointerEnter={cancel} onPointerLeave={leave}>{content}</div>,anchor.current?.closest('dialog')??document.body)}</>;
}
