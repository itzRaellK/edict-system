import {useSyncExternalStore} from 'react';
import type {ChosenFile,ClientDocument,DocumentCategory,DocumentFailure} from '../../../shared/client-documents';

/** Uploads keep running when the person leaves the client folder; the panel lives at the application level. */
export type UploadState='queued'|'sending'|'finishing'|'done'|'failed';
export interface UploadItem {
 token:string;name:string;size:number;sent:number;state:UploadState;error?:DocumentFailure;
 clientId:string;clientName:string;folderLabel:string;category:DocumentCategory;caseId:string|null;title:string;document?:ClientDocument;
}
export interface UploadTarget {clientId:string;clientName:string;category:DocumentCategory;caseId:string|null;folderLabel:string}

/** At most three files travel at the same time; the rest wait in line. */
export const PARALLEL_UPLOADS=3;
let items:UploadItem[]=[];
const listeners=new Set<()=>void>(),completed=new Set<(item:UploadItem)=>void>();
let unsubscribeProgress:(()=>void)|null=null;

function emit(){for(const listener of listeners)listener();}
function update(token:string,change:Partial<UploadItem>){items=items.map(item=>item.token===token?{...item,...change}:item);emit();}
const titleFrom=(name:string)=>name.replace(/\.[^.]+$/,'').replace(/[_]+/g,' ').replace(/\s+/g,' ').trim().slice(0,120)||'Documento';

function listenProgress(){
 if(unsubscribeProgress||!window.edict?.clientDocuments)return;
 unsubscribeProgress=window.edict.clientDocuments.onProgress(({token,sent,total})=>{
  const item=items.find(entry=>entry.token===token);
  if(!item||item.state!=='sending')return;
  // Every byte has left the computer: the server is finishing (storage, thumbnail, record).
  update(token,{sent:Math.min(sent,total),state:sent>=total?'finishing':'sending'});
 });
}

async function pump(){
 const bridge=window.edict?.clientDocuments;if(!bridge)return;
 while(items.filter(item=>item.state==='sending'||item.state==='finishing').length<PARALLEL_UPLOADS){
  const next=items.find(item=>item.state==='queued');if(!next)return;
  update(next.token,{state:'sending',sent:0});
  void bridge.upload({token:next.token,clientId:next.clientId,category:next.category,caseId:next.caseId,title:next.title}).then(result=>{
   if(result.ok){update(next.token,{state:'done',sent:next.size,document:result.data});const done=items.find(item=>item.token===next.token)!;for(const callback of completed)callback(done);}
   else update(next.token,{state:'failed',error:result.code});
  },()=>update(next.token,{state:'failed',error:'unavailable'})).finally(()=>void pump());
 }
}

export const uploads={
 enqueue(files:ChosenFile[],target:UploadTarget){
  if(!files.length)return;
  listenProgress();
  // Newest uploads appear first, like a sent-items list.
  items=[...files.map(file=>({token:file.token,name:file.name,size:file.size,sent:0,state:'queued' as const,...target,title:titleFrom(file.name)})),...items];
  emit();void pump();
 },
 retry(token:string){update(token,{state:'queued',sent:0,error:undefined});void pump();},
 /** Clears finished and failed rows; uploads still running stay. */
 clear(){items=items.filter(item=>item.state==='queued'||item.state==='sending'||item.state==='finishing');emit();},
 onCompleted(callback:(item:UploadItem)=>void){completed.add(callback);return()=>{completed.delete(callback);};},
 subscribe(listener:()=>void){listeners.add(listener);return()=>{listeners.delete(listener);};},
 snapshot(){return items;},
};
export function useUploads(){return useSyncExternalStore(uploads.subscribe,uploads.snapshot);}
