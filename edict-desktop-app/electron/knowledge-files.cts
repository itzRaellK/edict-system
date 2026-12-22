import {readFile,stat} from 'node:fs/promises';
import type {DesktopAuth} from './auth.cjs';
import {KNOWLEDGE_EXTENSIONS,KNOWLEDGE_MAX_BYTES,knowledgeQuery,knowledgeRef,knowledgeUuid,type KnowledgeFile,type KnowledgeResult} from '../shared/knowledge-files.js';
import type {InstructionDetail,InstructionRow} from '../shared/instructions.js';

const refused=async(response:Response):Promise<KnowledgeResult<never>>=>{
 const code=(await response.json().catch(()=>({})) as {error?:unknown}).error;
 return {ok:false,code:typeof code==='string'&&/^[a-z_]{1,80}$/.test(code)?code:'unavailable'};
};
/** Reference files of trainings and instructions: the main process reads the chosen file (up to 10 MB) and sends it. */
export class KnowledgeFilesBridge {
 constructor(private readonly auth:DesktopAuth){}
 async list(input:unknown):Promise<KnowledgeResult<KnowledgeFile[]>>{
  const ref=knowledgeRef((input&&typeof input==='object'?input:{}) as Record<string,unknown>);if(!ref)return {ok:false,code:'validation'};
  try{
   const response=await this.auth.backendFetch('/v1/sophia/knowledge-files?'+knowledgeQuery(ref));
   if(!response)return {ok:false,code:'unauthorized'};
   return response.ok?{ok:true,data:await response.json() as KnowledgeFile[]}:refused(response);
  }catch{return {ok:false,code:'unavailable'};}
 }
 async upload(input:unknown):Promise<KnowledgeResult<KnowledgeFile>>{
  const value=(input&&typeof input==='object'?input:{}) as Record<string,unknown>;
  const ref=knowledgeRef(value),name=value.name,path=value.path;
  if(!ref||!knowledgeUuid(value.documentId)||(value.replaces!==undefined&&!knowledgeUuid(value.replaces))
   ||typeof name!=='string'||!name||name.length>255||/[\/\\\x00-\x1f]/.test(name)||typeof path!=='string'||!path||path.length>4096)return {ok:false,code:'validation'};
  const extension=name.toLowerCase().split('.').at(-1)??'';
  if(!(KNOWLEDGE_EXTENSIONS as readonly string[]).includes(extension))return {ok:false,code:'document_type_not_supported'};
  try{
   const info=await stat(path);
   if(!info.isFile()||!info.size)return {ok:false,code:'validation'};
   if(info.size>KNOWLEDGE_MAX_BYTES)return {ok:false,code:'document_too_large'};
   const form=new FormData();
   form.append('file',new Blob([new Uint8Array(await readFile(path))]),name);
   const response=await this.auth.backendFetch('/v1/sophia/knowledge-files?'+knowledgeQuery(ref)+'&documentId='+value.documentId+(value.replaces?'&replaces='+value.replaces:''),
    {method:'POST',body:form,signal:AbortSignal.timeout(180_000)});
   if(!response)return {ok:false,code:'unauthorized'};
   return response.ok?{ok:true,data:await response.json() as KnowledgeFile}:refused(response);
  }catch{return {ok:false,code:'unavailable'};}
 }
 async remove(input:unknown):Promise<KnowledgeResult<null>>{
  const value=(input&&typeof input==='object'?input:{}) as Record<string,unknown>,ref=knowledgeRef(value);
  if(!ref||!knowledgeUuid(value.documentId))return {ok:false,code:'validation'};
  try{
   const response=await this.auth.backendFetch('/v1/sophia/knowledge-files/'+value.documentId+'/delete',
    {method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(ref)});
   if(!response)return {ok:false,code:'unauthorized'};
   return response.ok?{ok:true,data:null}:refused(response);
  }catch{return {ok:false,code:'unavailable'};}
 }
}

/** Instructions for the agents: list, open, create, edit and delete (inactivate) through the backend. */
export class InstructionsBridge {
 constructor(private readonly auth:DesktopAuth){}
 private async call<T>(path:string,init?:RequestInit):Promise<KnowledgeResult<T>>{
  try{
   const response=await this.auth.backendFetch(path,init);
   if(!response)return {ok:false,code:'unauthorized'};
   if(!response.ok)return refused(response);
   return {ok:true,data:(response.status===204?null:await response.json()) as T};
  }catch{return {ok:false,code:'unavailable'};}
 }
 private post<T>(path:string,body:unknown){return this.call<T>(path,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)});}
 list(input:unknown){
  const value=(input&&typeof input==='object'?input:{}) as {offset?:unknown;search?:unknown};
  const offset=value.offset===undefined?0:value.offset,search=value.search===undefined?'':value.search;
  if(!Number.isSafeInteger(offset)||(offset as number)<0||typeof search!=='string'||search.length>200)return Promise.resolve({ok:false,code:'validation'} as const);
  return this.call<{items:InstructionRow[];nextOffset:number|null}>('/v1/sophia/instructions?offset='+offset+'&search='+encodeURIComponent(search));
 }
 get(input:unknown){const id=(input as {id?:unknown})?.id;return knowledgeUuid(id)?this.call<InstructionDetail>('/v1/sophia/instructions/'+id):Promise.resolve({ok:false,code:'validation'} as const);}
 create(input:unknown){
  const value=(input&&typeof input==='object'?input:{}) as {id?:unknown;notes?:unknown};
  if(!knowledgeUuid(value.id)||typeof value.notes!=='string'||value.notes.length>32000)return Promise.resolve({ok:false,code:'validation'} as const);
  return this.post<{id:string;updatedAt:string}>('/v1/sophia/instructions',{id:value.id,notes:value.notes});
 }
 save(input:unknown){
  const value=(input&&typeof input==='object'?input:{}) as {id?:unknown;notes?:unknown;revision?:unknown};
  if(!knowledgeUuid(value.id)||typeof value.notes!=='string'||value.notes.length>32000||typeof value.revision!=='string'||value.revision.length>64)return Promise.resolve({ok:false,code:'validation'} as const);
  return this.post<{updatedAt:string}>('/v1/sophia/instructions/'+value.id,{notes:value.notes,revision:value.revision});
 }
 remove(input:unknown){const id=(input as {id?:unknown})?.id;return knowledgeUuid(id)?this.post<null>('/v1/sophia/instructions/'+id+'/delete',{}):Promise.resolve({ok:false,code:'validation'} as const);}
}
