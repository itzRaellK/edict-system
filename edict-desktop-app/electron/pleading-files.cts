import {dialog,type BrowserWindow} from 'electron';
import {createWriteStream} from 'node:fs';
import {readFile,stat} from 'node:fs/promises';
import {Readable} from 'node:stream';
import {pipeline} from 'node:stream/promises';
import type {DesktopAuth} from './auth.cjs';
import {pleadingUuid,type PleadingResult} from '../shared/pleadings.js';

const filters=[{name:'Documento do Word',extensions:['docx']}],MAX_BYTES=10*1024*1024;
const refused=async(response:Response):Promise<PleadingResult<never>>=>{
 const code=(await response.json().catch(()=>({})) as {error?:unknown}).error;
 return {ok:false,code:typeof code==='string'&&/^[a-z_]{1,80}$/.test(code)?code:'unavailable'};
};
/** The DOCX of a pleading goes out and comes back through native dialogs; the page never handles a local path. */
export class PleadingFiles {
 constructor(private readonly auth:DesktopAuth,private readonly window:()=>BrowserWindow|null){}
 async save(input:unknown):Promise<PleadingResult<{done:boolean}>> {
  const id=(input as {draftId?:unknown})?.draftId;if(!pleadingUuid(id))return {ok:false,code:'validation'};
  try{
   const response=await this.auth.backendFetch(`/v1/pleadings/drafts/${id}/content`);
   if(!response)return {ok:false,code:'unauthorized'};
   if(!response.ok)return refused(response);
   const encoded=response.headers.get('content-disposition')?.split("filename*=UTF-8''")[1],owner=this.window();
   const options={title:'Baixar peça',defaultPath:encoded?decodeURIComponent(encoded):'peca.docx',filters};
   const target=owner?await dialog.showSaveDialog(owner,options):await dialog.showSaveDialog(options);
   if(target.canceled||!target.filePath){await response.body?.cancel();return {ok:true,data:{done:false}};}
   await pipeline(Readable.fromWeb(response.body as never),createWriteStream(target.filePath));
   return {ok:true,data:{done:true}};
  }catch{return {ok:false,code:'unavailable'};}
 }
 async upload(input:unknown):Promise<PleadingResult<{done:boolean}>> {
  const value=(input&&typeof input==='object'?input:{}) as {id?:unknown;after?:unknown};
  if(!pleadingUuid(value.id)||!Number.isSafeInteger(value.after)||(value.after as number)<0)return {ok:false,code:'validation'};
  try{
   const owner=this.window(),options={title:'Enviar versão editada',properties:['openFile' as const],filters};
   const chosen=owner?await dialog.showOpenDialog(owner,options):await dialog.showOpenDialog(options),path=chosen.filePaths[0];
   if(chosen.canceled||!path)return {ok:true,data:{done:false}};
   if((await stat(path)).size>MAX_BYTES)return {ok:false,code:'document_too_large'};
   const response=await this.auth.backendFetch(`/v1/pleadings/${value.id}/drafts?after=${value.after}`,{method:'POST',headers:{'content-type':'application/octet-stream'},
    body:new Uint8Array(await readFile(path)),signal:AbortSignal.timeout(120_000)});
   if(!response)return {ok:false,code:'unauthorized'};
   return response.ok?{ok:true,data:{done:true}}:refused(response);
  }catch{return {ok:false,code:'unavailable'};}
 }
}
