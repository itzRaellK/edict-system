import {useEffect,useState} from 'react';

/**
 * Height of the movements panel in the lower right corner (0 without it), followed as it opens, closes or grows, so
 * what floats in that corner (toasts, the voice cube) stays above it.
 */
export function useMovementsOffset(){
 const [offset,setOffset]=useState(0);
 useEffect(()=>{
  const observer=new ResizeObserver(entries=>setOffset((entries[0]?.target as HTMLElement|undefined)?.offsetHeight??0));
  const bind=()=>{
   observer.disconnect();
   const panel=document.querySelector<HTMLElement>('.upload-panel');
   setOffset(panel?.offsetHeight??0);
   if(panel)observer.observe(panel);
  };
  bind();window.addEventListener('edict:movements-panel-changed',bind);
  return()=>{observer.disconnect();window.removeEventListener('edict:movements-panel-changed',bind);};
 },[]);
 return offset;
}
