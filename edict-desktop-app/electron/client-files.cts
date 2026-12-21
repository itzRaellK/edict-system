import {dialog,type BrowserWindow} from 'electron';
import {createReadStream,createWriteStream} from 'node:fs';
import {stat} from 'node:fs/promises';
import {basename} from 'node:path';
import {Readable,Transform} from 'node:stream';
import {pipeline} from 'node:stream/promises';
import {randomUUID} from 'node:crypto';
import type {DesktopAuth} from './auth.cjs';
import {uuid,clientDocument,type DocumentFailure,type DocumentResult} from '../shared/client-documents.js';

/** Stored files accept up to 2 GB; the backend streams them to storage in parts. */
const MAX_FILE_BYTES=2*1024*1024*1024;
/** Previews load into memory; bigger files are downloaded to disk instead. */
const MAX_PREVIEW_BYTES=50*1024*1024;
const TOKEN_TTL_MS=60*60*1000;
const THUMBNAIL_BYTES=3*1024*1024;

function failure(code:unknown):DocumentFailure {
 return code==='document_too_large'||code==='request_too_large'?'too_large':code==='unsupported_file_type'?'unsupported':code==='access_denied'?'denied'
  :code==='client_not_found'||code==='document_not_found'?'not_found':code==='duplicate_record'||code==='document_conflict'?'conflict':code==='invalid_request'?'validation':'unavailable';
}
async function backendError(response:Response):Promise<DocumentResult<never>> {
 const body=await response.json().catch(()=>({})) as {error?:string};
 return {ok:false,code:failure(body.error)};
}

/** A folder is optional and only exists inside Financeiro. */
const validFolder=(value:Record<string,unknown>)=>value.folderId===undefined||value.folderId===null||uuid(value.folderId)&&value.category==='financial';

/**
 * Files the person picked in the native dialog. The page receives only opaque tokens,
 * so it can never ask the main process to read an arbitrary local path.
 */
export class ClientFiles {
 private readonly chosen=new Map<string,{path:string;name:string;size:number;expires:number}>();
 constructor(private readonly auth:DesktopAuth,private readonly window:()=>BrowserWindow|null){}
 private progress(token:string,sent:number,total:number){
  const owner=this.window();
  if(owner&&!owner.isDestroyed())owner.webContents.send('client-documents:progress',{token,sent,total});
 }

 async choose():Promise<DocumentResult<{token:string;name:string;size:number}[]>> {
  const owner=this.window();
  const result=owner?await dialog.showOpenDialog(owner,{title:'Enviar documentos',properties:['openFile','multiSelections']}):await dialog.showOpenDialog({title:'Enviar documentos',properties:['openFile','multiSelections']});
  if(result.canceled)return {ok:true,data:[]};
  return this.register(result.filePaths);
 }

 /**
  * Files dropped on the page: the preload resolves each dropped File to its real path with webUtils,
  * so only files the person actually dragged from the system reach here; they get the same opaque tokens.
  */
 async dropped(paths:unknown):Promise<DocumentResult<{token:string;name:string;size:number}[]>> {
  if(!Array.isArray(paths)||paths.some(path=>typeof path!=='string'||!path||path.length>4096))return {ok:false,code:'validation'};
  return this.register(paths as string[]);
 }

 private async register(paths:string[]):Promise<DocumentResult<{token:string;name:string;size:number}[]>> {
  const now=Date.now();for(const [token,item] of this.chosen)if(item.expires<now)this.chosen.delete(token);
  const files=[];
  for(const path of paths.slice(0,200)){
   const info=await stat(path).catch(()=>null);if(!info?.isFile())continue;
   if(info.size>MAX_FILE_BYTES)return {ok:false,code:'too_large'};
   const token=randomUUID(),name=basename(path);
   this.chosen.set(token,{path,name,size:info.size,expires:now+TOKEN_TTL_MS});
   files.push({token,name,size:info.size});
  }
  return {ok:true,data:files};
 }

 /**
  * A file chosen in the folder, sent as an attachment of a temporary Sophia conversation, so the existing treatment
  * (the same as the chat and the voice) prepares it and saves it to the client's folder. Progress uses the document id.
  */
 async attach(input:unknown):Promise<DocumentResult<unknown>> {
  const value=(input&&typeof input==='object'?input:{}) as Record<string,unknown>;
  const file=typeof value.token==='string'?this.chosen.get(value.token):undefined;
  if(!file||!uuid(value.documentId)||!uuid(value.conversationId))return {ok:false,code:'validation'};
  const result=await this.auth.document('upload',{documentId:value.documentId,name:file.name,path:file.path,mode:'chat',conversationId:value.conversationId});
  if(result.ok)this.chosen.delete(value.token as string);
  return result as DocumentResult<unknown>;
 }

 async upload(input:unknown):Promise<DocumentResult<unknown>> {
  const value=(input&&typeof input==='object'?input:{}) as Record<string,unknown>;
  const file=typeof value.token==='string'?this.chosen.get(value.token):undefined;
  if(!file||!uuid(value.clientId)||!['personal','office','financial','process'].includes(value.category as string)
   ||(value.category==='process')!==uuid(value.caseId)||value.caseId!==null&&!uuid(value.caseId)||!validFolder(value)
   ||typeof value.title!=='string'||!value.title.trim()||value.title.length>120)return {ok:false,code:'validation'};
  const query=new URLSearchParams({category:value.category as string,title:value.title.trim(),fileName:file.name});
  if(value.caseId)query.set('caseId',value.caseId as string);
  if(value.folderId)query.set('folderId',value.folderId as string);
  try{
   // The body streams from disk (large files never sit in memory) and reports the bytes actually sent.
   const token=value.token as string;let sent=0,reported=0;
   const report=(force=false)=>{const now=Date.now();if(!force&&now-reported<120)return;reported=now;this.progress(token,sent,file.size);};
   const counter=new Transform({transform(chunk:Buffer,_encoding,done){sent+=chunk.length;report();done(null,chunk);}});
   const response=await this.auth.backendFetch(`/v1/clients/${value.clientId}/documents?${query}`,{method:'POST',
    headers:{'content-type':'application/octet-stream','content-length':String(file.size)},
    body:Readable.toWeb(createReadStream(file.path).on('error',error=>counter.destroy(error)).pipe(counter)) as unknown as BodyInit,duplex:'half'});
   report(true);
   if(!response)return {ok:false,code:'denied'};
   if(!response.ok)return backendError(response);
   this.chosen.delete(value.token as string);
   const row=clientDocument(await response.json());
   return row?{ok:true,data:row}:{ok:false,code:'failed'};
  }catch{return {ok:false,code:'unavailable'};}
 }

 async preview(input:unknown):Promise<DocumentResult<{name:string;mimeType:string;bytes:Uint8Array}>> {
  const id=(input as {id?:unknown})?.id;if(!uuid(id))return {ok:false,code:'validation'};
  try{
   const response=await this.auth.backendFetch(`/v1/clients/documents/${id}/content`,{signal:AbortSignal.timeout(5*60*1000)});
   if(!response)return {ok:false,code:'denied'};
   if(!response.ok)return backendError(response);
   if(Number(response.headers.get('content-length')??0)>MAX_PREVIEW_BYTES){await response.body?.cancel();return {ok:false,code:'too_large'};}
   const chunks:Uint8Array[]=[];let size=0;
   for await(const chunk of response.body!){size+=chunk.length;if(size>MAX_PREVIEW_BYTES)return {ok:false,code:'too_large'};chunks.push(chunk);}
   const bytes=new Uint8Array(size);let offset=0;for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.length;}
   const encoded=response.headers.get('content-disposition')?.split("filename*=UTF-8''")[1];
   return {ok:true,data:{name:encoded?decodeURIComponent(encoded):'documento',mimeType:response.headers.get('content-type')??'application/octet-stream',bytes}};
  }catch{return {ok:false,code:'unavailable'};}
 }

 async thumbnail(input:unknown):Promise<DocumentResult<Uint8Array>> {
  const id=(input as {id?:unknown})?.id;if(!uuid(id))return {ok:false,code:'validation'};
  try{
   const response=await this.auth.backendFetch(`/v1/clients/documents/${id}/thumbnail`,{signal:AbortSignal.timeout(60000)});
   if(!response)return {ok:false,code:'denied'};
   if(!response.ok)return backendError(response);
   const bytes=new Uint8Array(await response.arrayBuffer());
   return bytes.length<=THUMBNAIL_BYTES?{ok:true,data:bytes}:{ok:false,code:'too_large'};
  }catch{return {ok:false,code:'unavailable'};}
 }

 /** Downloads straight to the file the person chooses, for any size. */
 async save(input:unknown):Promise<DocumentResult<{saved:boolean}>> {
  const id=(input as {id?:unknown})?.id;if(!uuid(id))return {ok:false,code:'validation'};
  try{
   const response=await this.auth.backendFetch(`/v1/clients/documents/${id}/content`);
   if(!response)return {ok:false,code:'denied'};
   if(!response.ok)return backendError(response);
   const encoded=response.headers.get('content-disposition')?.split("filename*=UTF-8''")[1];
   const owner=this.window(),options={title:'Salvar documento',defaultPath:encoded?decodeURIComponent(encoded):'documento'};
   const target=owner?await dialog.showSaveDialog(owner,options):await dialog.showSaveDialog(options);
   if(target.canceled||!target.filePath){await response.body?.cancel();return {ok:true,data:{saved:false}};}
   await pipeline(Readable.fromWeb(response.body as never),createWriteStream(target.filePath));
   return {ok:true,data:{saved:true}};
  }catch{return {ok:false,code:'unavailable'};}
 }

 async change(input:unknown):Promise<DocumentResult<unknown>> {
  const value=(input&&typeof input==='object'?input:{}) as Record<string,unknown>;
  if(!uuid(value.id)||!['personal','office','financial','process'].includes(value.category as string)||(value.category==='process')!==uuid(value.caseId)
   ||value.caseId!==null&&!uuid(value.caseId)||!validFolder(value)||typeof value.title!=='string'||!value.title.trim()||value.title.length>120)return {ok:false,code:'validation'};
  try{
   const response=await this.auth.backendFetch(`/v1/clients/documents/${value.id}/change`,{method:'POST',headers:{'content-type':'application/json'},
    body:JSON.stringify({category:value.category,caseId:value.caseId,folderId:value.folderId??null,title:value.title.trim()}),signal:AbortSignal.timeout(15*60*1000)});
   if(!response)return {ok:false,code:'denied'};
   if(!response.ok)return backendError(response);
   const row=clientDocument(await response.json());
   return row?{ok:true,data:row}:{ok:false,code:'failed'};
  }catch{return {ok:false,code:'unavailable'};}
 }

 /** What goes with a client deleted for good: counts read by the backend, shown before confirming. */
 async clientRemoval(input:unknown):Promise<DocumentResult<{documents:number}>> {
  const id=(input as {id?:unknown})?.id;if(!uuid(id))return {ok:false,code:'validation'};
  try{
   const response=await this.auth.backendFetch(`/v1/clients/${id}/removal`,{method:'GET'});
   if(!response)return {ok:false,code:'denied'};
   if(!response.ok)return backendError(response);
   const body=await response.json() as Record<string,unknown>;
   const count=(value:unknown)=>Number.isSafeInteger(value)&&(value as number)>=0?value as number:0;
   return {ok:true,data:{documents:count(body.documents)}};
  }catch{return {ok:false,code:'unavailable'};}
 }
 /** Deletes a client for good through the backend: documents and their files, processes and the client's own context. */
 async deleteClient(input:unknown):Promise<DocumentResult<null>> {
  const id=(input as {id?:unknown})?.id;if(!uuid(id))return {ok:false,code:'validation'};
  try{
   const response=await this.auth.backendFetch(`/v1/clients/${id}/delete`,{method:'POST'});
   if(!response)return {ok:false,code:'denied'};
   return response.ok?{ok:true,data:null}:backendError(response);
  }catch{return {ok:false,code:'unavailable'};}
 }
 async remove(input:unknown):Promise<DocumentResult<null>> {
  const id=(input as {id?:unknown})?.id;if(!uuid(id))return {ok:false,code:'validation'};
  try{
   const response=await this.auth.backendFetch(`/v1/clients/documents/${id}/delete`,{method:'POST'});
   if(!response)return {ok:false,code:'denied'};
   return response.ok?{ok:true,data:null}:backendError(response);
  }catch{return {ok:false,code:'unavailable'};}
 }
}
