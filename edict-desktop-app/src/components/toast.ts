import {useSyncExternalStore} from 'react';

/**
 * Global toaster: success, error and information messages float over the page, never inside its layout.
 * Any page calls toast.error/success/info; the Toaster at the application level shows them and removes them by time.
 */
export type ToastTone='success'|'error'|'info';
export interface ToastItem {id:string;tone:ToastTone;text:string;action?:{label:string;run():void}}

/** Messages disappear after 5 seconds (10 when they offer an action); the same message again restarts the time. */
export const NOTICE_DURATION_MS=5000;
let items:ToastItem[]=[];
const listeners=new Set<()=>void>(),timers=new Map<string,ReturnType<typeof setTimeout>>();
function emit(){for(const listener of listeners)listener();}
function clearTimer(id:string){clearTimeout(timers.get(id));timers.delete(id);}
function dismiss(id:string){clearTimer(id);items=items.filter(item=>item.id!==id);emit();}
function show(tone:ToastTone,text:string,action?:ToastItem['action']){
 // Keep one notice per message and refresh the callback for the latest attempt.
 const existing=items.find(item=>item.text===text&&item.tone===tone);
 const id=existing?.id??crypto.randomUUID();
 if(existing){
  if(existing.action!==action)items=items.map(item=>item.id===id?{...item,action}:item);
 }else{
  if(items.length===3)clearTimer(items[0]!.id);
  items=[...items,{id,tone,text,action}].slice(-3);
 }
 clearTimer(id);
 timers.set(id,setTimeout(()=>dismiss(id),action?NOTICE_DURATION_MS*2:NOTICE_DURATION_MS));
 emit();return id;
}
export const toast={
 success:(text:string)=>show('success',text),
 error:(text:string,action?:ToastItem['action'])=>show('error',text,action),
 info:(text:string)=>show('info',text),
 dismiss,
 subscribe(listener:()=>void){listeners.add(listener);return()=>{listeners.delete(listener);};},
 snapshot(){return items;},
};
export function useToasts(){return useSyncExternalStore(toast.subscribe,toast.snapshot);}

// A native modal makes the rest of the document inert, including the app-level toaster.
const dialogs=new Set<HTMLDialogElement>();
const dialogListeners=new Set<()=>void>();
function emitDialog(){for(const listener of dialogListeners)listener();}
export function registerToastDialog(dialog:HTMLDialogElement){
 dialogs.add(dialog);emitDialog();
 return()=>{dialogs.delete(dialog);emitDialog();};
}
function subscribeToDialog(listener:()=>void){
 dialogListeners.add(listener);
 return()=>{dialogListeners.delete(listener);};
}
function currentDialog(){return [...dialogs].at(-1)??null;}
export function useToastDialog(){return useSyncExternalStore(subscribeToDialog,currentDialog);}
