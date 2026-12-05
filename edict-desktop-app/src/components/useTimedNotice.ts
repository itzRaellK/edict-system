import {useEffect,useState} from 'react';

/** Confirmation notices (toasts) disappear after 5 seconds; a new message restarts the timer. */
export const NOTICE_DURATION_MS=5000;
export function useTimedNotice(){
 const [notice,setNotice]=useState('');
 useEffect(()=>{
  if(!notice)return;
  const timer=setTimeout(()=>setNotice(''),NOTICE_DURATION_MS);
  return()=>clearTimeout(timer);
 },[notice]);
 return [notice,setNotice] as const;
}
