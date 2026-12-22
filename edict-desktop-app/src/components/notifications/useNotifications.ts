import {useCallback,useEffect,useRef,useState} from 'react';
import type {AppNotification} from '../../../shared/notifications';

/** How often the bell asks for new notices, besides when the window comes back to the front. */
const POLL_MS=30_000;
/** Raised when new notices arrive: an open conversation reloads to show the notice the Sophia wrote in it. */
export const NOTIFICATIONS_EVENT='edict:notifications';

/**
 * The bell: the unread count kept current (every 30 s and on focus), the newest notices read when the bell opens, and
 * "read" when a notice is opened. Without a session the bridge refuses and the bell stays quiet.
 */
export function useNotifications(){
 const [unread,setUnread]=useState(0),[items,setItems]=useState<AppNotification[]|null>(null);
 const last=useRef<number|null>(null);
 const count=useCallback(async()=>{
  const result=await window.edict?.notifications.unread().catch(()=>undefined);
  if(!result?.ok)return;
  if(last.current!==null&&result.data>last.current)window.dispatchEvent(new Event(NOTIFICATIONS_EVENT));
  last.current=result.data;setUnread(result.data);
 },[]);
 useEffect(()=>{
  void count();
  const timer=setInterval(()=>{if(document.visibilityState==='visible')void count();},POLL_MS);
  const focus=()=>void count();
  window.addEventListener('focus',focus);
  return()=>{clearInterval(timer);window.removeEventListener('focus',focus);};
 },[count]);
 const load=useCallback(async()=>{
  const result=await window.edict?.notifications.list().catch(()=>undefined);
  setItems(result?.ok?result.data:[]);
 },[]);
 const open=useCallback(async(item:AppNotification)=>{
  if(!item.read_at){
   setItems(current=>current?.map(entry=>entry.id===item.id?{...entry,read_at:new Date().toISOString()}:entry)??current);
   setUnread(current=>Math.max(0,current-1));last.current=Math.max(0,(last.current??1)-1);
   void window.edict?.notifications.read({id:item.id}).catch(()=>{});
  }
  if(item.link)location.hash=item.link;
 },[]);
 return {unread,items,load,open};
}
