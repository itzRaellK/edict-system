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
 /** Marks as read here at once and in the database (read_at); the count follows. */
 const markRead=useCallback((targets:AppNotification[])=>{
  const ids=new Set(targets.filter(item=>!item.read_at).map(item=>item.id));
  if(!ids.size)return;
  const at=new Date().toISOString();
  setItems(current=>current?.map(entry=>ids.has(entry.id)?{...entry,read_at:at}:entry)??current);
  setUnread(current=>Math.max(0,current-ids.size));last.current=Math.max(0,(last.current??ids.size)-ids.size);
  for(const id of ids)void window.edict?.notifications.read({id}).catch(()=>{});
 },[]);
 const read=useCallback((item:AppNotification)=>markRead([item]),[markRead]);
 /** The notices on the list (the newest twenty); the count is read again for any older ones left. */
 const readAll=useCallback(()=>{markRead(items??[]);setTimeout(()=>void count(),1500);},[items,markRead,count]);
 const open=useCallback((item:AppNotification)=>{markRead([item]);if(item.link)location.hash=item.link;},[markRead]);
 return {unread,items,load,open,read,readAll};
}
