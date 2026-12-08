import {useEffect,useState} from 'react';
import {useUploads} from './upload-queue';

/**
 * Height of the movements panel in the lower right corner (0 without it), followed as it opens, closes or grows, so
 * what floats in that corner (toasts, the voice cube) stays above it.
 */
export function useMovementsOffset(){
 const movements=useUploads();
 const [offset,setOffset]=useState(0);
 useEffect(()=>{
  const panel=document.querySelector<HTMLElement>('.upload-panel');
  if(!panel){setOffset(0);return;}
  const measure=()=>setOffset(panel.offsetHeight);
  measure();const observer=new ResizeObserver(measure);observer.observe(panel);
  return()=>observer.disconnect();
 },[movements.length>0]);
 return offset;
}
