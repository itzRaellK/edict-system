import { useEffect, useState } from 'react';

export function reducedMotion() {
  return document.documentElement.dataset.motion==='off' || matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/** Keep overlays mounted through their exit animation, including rapid reopening. */
export function usePresence(open:boolean, duration=180) {
  const [retained,setRetained]=useState(open);
  useEffect(()=>{
    if(open) {setRetained(true);return;}
    if(!retained)return;
    if(reducedMotion()) {setRetained(false);return;}
    const timer=setTimeout(()=>setRetained(false),duration);
    return()=>clearTimeout(timer);
  },[open,duration,retained]);
  return open||retained;
}
