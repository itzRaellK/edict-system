import {useSyncExternalStore} from 'react';
import type {ChosenFile,ClientDocument,DocumentCategory,DocumentFailure} from '../../../shared/client-documents';

/**
 * Movements of documents (folder uploads, chat attachments and deletions) keep running when the person leaves the
 * page; the panel lives at the application level and shows each one until it ends, so the screen never waits for them.
 */
export type UploadState='queued'|'sending'|'finishing'|'done'|'failed';
export type MovementKind='upload'|'attachment'|'delete'|'task';
export interface UploadItem {
 token:string;kind:MovementKind;name:string;size:number;sent:number;state:UploadState;error?:DocumentFailure;
 clientId:string;clientName:string;folderLabel:string;category:DocumentCategory;caseId:string|null;title:string;document?:ClientDocument;
 /** When it started running and when it ended (ISO), for the time it took. */
 startedAt?:string;finishedAt?:string;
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
  if(!item||item.state!=='sending'||item.kind==='delete')return;
  // Every byte has left the computer: the server is finishing (storage, thumbnail, record).
  update(token,{sent:Math.min(sent,total),state:sent>=total?'finishing':'sending'});
 });
}

async function pump(){
 const bridge=window.edict?.clientDocuments;if(!bridge)return;
 while(items.filter(item=>item.state==='sending'||item.state==='finishing').length<PARALLEL_UPLOADS){
  const next=items.find(item=>item.state==='queued');if(!next)return;
  update(next.token,{state:'sending',sent:0,startedAt:new Date().toISOString(),finishedAt:undefined});
  const run=next.kind==='delete'
   ?bridge.remove({id:next.document!.id}).then(result=>result.ok?{ok:true as const,data:next.document!}:result)
   :bridge.upload({token:next.token,clientId:next.clientId,category:next.category,caseId:next.caseId,title:next.title});
  void run.then(result=>{
   if(result.ok){update(next.token,{state:'done',sent:next.size,document:result.data,finishedAt:new Date().toISOString()});const done=items.find(item=>item.token===next.token)!;for(const callback of completed)callback(done);}
   else update(next.token,{state:'failed',error:result.code,finishedAt:new Date().toISOString()});
  },()=>update(next.token,{state:'failed',error:'unavailable',finishedAt:new Date().toISOString()})).finally(()=>void pump());
 }
}

export const uploads={
 enqueue(files:ChosenFile[],target:UploadTarget){
  if(!files.length)return;
  listenProgress();
  // Newest uploads appear first, like a sent-items list.
  items=[...files.map(file=>({token:file.token,kind:'upload' as const,name:file.name,size:file.size,sent:0,state:'queued' as const,...target,title:titleFrom(file.name)})),...items];
  emit();void pump();
 },
 /** Hard deletes run in line like the uploads; the folder refreshes when each one ends. */
 remove(documents:ClientDocument[],client:{id:string;name:string}){
  if(!documents.length)return;
  items=[...documents.map(document=>({token:crypto.randomUUID(),kind:'delete' as const,name:document.name,size:document.byte_size,sent:0,state:'queued' as const,
   clientId:client.id,clientName:client.name,folderLabel:'',category:document.category,caseId:document.case_id??null,title:document.title,document})),...items];
  emit();void pump();
 },
 /**
  * A chat attachment sent by the chat itself: the panel follows its real progress (same channel as the folder uploads,
  * keyed by the document id) and the chat reports the end.
  */
 track(input:{token:string;name:string;size:number;label?:string;kind?:'attachment'|'task'}){
  listenProgress();
  items=[{token:input.token,kind:input.kind??'attachment',name:input.name,size:input.size,sent:0,state:'sending',clientId:'',clientName:'',folderLabel:input.label??'Chat da Sophia',category:'personal',caseId:null,title:input.name,startedAt:new Date().toISOString()},...items.filter(item=>item.token!==input.token)];
  emit();
  return {
   done:()=>update(input.token,{state:'done',sent:input.size,finishedAt:new Date().toISOString()}),
   fail:(error:DocumentFailure='unavailable')=>update(input.token,{state:'failed',error,finishedAt:new Date().toISOString()}),
  };
 },
 retry(token:string){const item=items.find(entry=>entry.token===token);if(!item||item.kind==='attachment'||item.kind==='task')return;update(token,{state:'queued',sent:0,error:undefined});void pump();},
 /** Clears finished and failed rows; uploads still running stay. */
 clear(){items=items.filter(item=>item.state==='queued'||item.state==='sending'||item.state==='finishing');emit();},
 onCompleted(callback:(item:UploadItem)=>void){completed.add(callback);return()=>{completed.delete(callback);};},
 subscribe(listener:()=>void){listeners.add(listener);return()=>{listeners.delete(listener);};},
 snapshot(){return items;},
};
export function useUploads(){return useSyncExternalStore(uploads.subscribe,uploads.snapshot);}
