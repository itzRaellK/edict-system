import {readFile,stat} from 'node:fs/promises';
import type {DesktopAuth} from './auth.cjs';
import {KNOWLEDGE_EXTENSIONS,KNOWLEDGE_MAX_BYTES,knowledgeTarget,knowledgeUuid,type KnowledgeFile,type KnowledgeResult,type KnowledgeTarget} from '../shared/knowledge-files.js';

const query=(target:KnowledgeTarget)=>'memoryId' in target?'memoryId='+target.memoryId:'trainingId='+target.trainingId;
const refused=async(response:Response):Promise<KnowledgeResult<never>>=>{
 const code=(await response.json().catch(()=>({})) as {error?:unknown}).error;
 return {ok:false,code:typeof code==='string'&&/^[a-z_]{1,80}$/.test(code)?code:'unavailable'};
};
/** Reference files of memories and trainings: the main process reads the chosen file (up to 10 MB) and sends it. */
export class KnowledgeFilesBridge {
 constructor(private readonly auth:DesktopAuth){}
 async list(input:unknown):Promise<KnowledgeResult<KnowledgeFile[]>>{
  const target=knowledgeTarget((input as {target?:unknown})?.target);if(!target)return {ok:false,code:'validation'};
  try{
   const response=await this.auth.backendFetch('/v1/sophia/knowledge-files?'+query(target));
   if(!response)return {ok:false,code:'unauthorized'};
   return response.ok?{ok:true,data:await response.json() as KnowledgeFile[]}:refused(response);
  }catch{return {ok:false,code:'unavailable'};}
 }
 async upload(input:unknown):Promise<KnowledgeResult<KnowledgeFile>>{
  const value=(input&&typeof input==='object'?input:{}) as Record<string,unknown>;
  const target=knowledgeTarget(value.target),name=value.name,path=value.path;
  if(!target||!knowledgeUuid(value.documentId)||(value.replaces!==undefined&&!knowledgeUuid(value.replaces))
   ||typeof name!=='string'||!name||name.length>255||/[\/\\\x00-\x1f]/.test(name)||typeof path!=='string'||!path||path.length>4096)return {ok:false,code:'validation'};
  const extension=name.toLowerCase().split('.').at(-1)??'';
  if(!(KNOWLEDGE_EXTENSIONS as readonly string[]).includes(extension))return {ok:false,code:'document_type_not_supported'};
  try{
   const info=await stat(path);
   if(!info.isFile()||!info.size)return {ok:false,code:'validation'};
   if(info.size>KNOWLEDGE_MAX_BYTES)return {ok:false,code:'document_too_large'};
   const form=new FormData();
   form.append('file',new Blob([new Uint8Array(await readFile(path))]),name);
   const response=await this.auth.backendFetch('/v1/sophia/knowledge-files?'+query(target)+'&documentId='+value.documentId+(value.replaces?'&replaces='+value.replaces:''),
    {method:'POST',body:form,signal:AbortSignal.timeout(180_000)});
   if(!response)return {ok:false,code:'unauthorized'};
   return response.ok?{ok:true,data:await response.json() as KnowledgeFile}:refused(response);
  }catch{return {ok:false,code:'unavailable'};}
 }
 async remove(input:unknown):Promise<KnowledgeResult<null>>{
  const value=(input&&typeof input==='object'?input:{}) as Record<string,unknown>,target=knowledgeTarget(value.target);
  if(!target||!knowledgeUuid(value.documentId))return {ok:false,code:'validation'};
  try{
   const response=await this.auth.backendFetch('/v1/sophia/knowledge-files/'+value.documentId+'/delete',
    {method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(target)});
   if(!response)return {ok:false,code:'unauthorized'};
   return response.ok?{ok:true,data:null}:refused(response);
  }catch{return {ok:false,code:'unavailable'};}
 }
}
