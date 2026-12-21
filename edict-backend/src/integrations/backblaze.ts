import {setTimeout as delay} from 'node:timers/promises';
import {createHash} from 'node:crypto';
import type {VaultSecrets} from './vault.js';
import {executionSettings} from '../settings.js';
import {ServiceError} from '../errors.js';

export interface StoredObject {id:string;key:string;bytes:number;sha1:string;created?:boolean}
export interface ObjectStore {put(key:string,bytes:Buffer,type:string,signal?:AbortSignal):Promise<StoredObject>;get(key:string,signal?:AbortSignal):Promise<Buffer>;remove?(object:StoredObject,signal?:AbortSignal):Promise<void>}
type Authorization={token:string;apiUrl:string;downloadUrl:string;accountId:string;bucketId:string;fingerprint:string;until:number};
const endpoint=(value:string)=>{const url=new URL(value);if(url.protocol!=='https:'||url.username||url.password||!['backblazeb2.com','backblaze.com'].some(domain=>url.hostname===domain||url.hostname.endsWith('.'+domain)))throw new ServiceError('storage_unavailable');return value.replace(/\/$/,'');};
/** Client folder: clients/{client}/{personal|office|financial[/{folder}]|lawsuits/{lawsuit}}/{file name with masked document}, plus thumbnails/{document}.jpg, contexts/{document}.json (document context) and pleadings/{pleading}/{draft}.docx. */
export function clientKey(key:string){
 return /^clients\/[0-9a-f-]{36}\/(?:(?:personal|office|financial(?:\/[0-9a-f-]{36})?|lawsuits\/[0-9a-f-]{36})\/[^/\x00-\x1f]{1,200}|thumbnails\/[0-9a-f-]{36}\.jpg|contexts\/[0-9a-f-]{36}\.json|pleadings\/[0-9a-f-]{36}\/[0-9a-f-]{36}\.docx)$/i.test(key);
}
/** Storage limit for stored files; uploads above one part use the B2 large file API. */
export const STORED_FILE_LIMIT=executionSettings.documents.maxStoredFileBytes;
export interface StreamedObject {id:string;key:string;bytes:number;sha256:string}
interface LargeUpload {fileId:string;sha1:string[];upload:{url:string;token:string}}
export class Backblaze implements ObjectStore {
 private authorization:Authorization|null=null;
 constructor(private readonly vault:Pick<VaultSecrets,'backblaze'>,private readonly request:typeof fetch=fetch){}
 private async json(url:string,init:RequestInit){
  const response=await this.request(endpoint(url),{...init,redirect:'error',signal:init.signal??AbortSignal.timeout(30000)});
  if(!response.ok){if(response.status===401)this.authorization=null;throw new ServiceError('storage_unavailable');}
  return await response.json() as any;
 }
 private async authorized(signal?:AbortSignal){
  const keys=await this.vault.backblaze(),fingerprint=createHash('sha256').update(keys.keyId+'\0'+keys.applicationKey).digest('hex');
  if(this.authorization?.fingerprint===fingerprint&&this.authorization.until>Date.now())return this.authorization;
  const data=await this.json('https://api.backblazeb2.com/b2api/v4/b2_authorize_account',{headers:{Authorization:'Basic '+Buffer.from(keys.keyId+':'+keys.applicationKey).toString('base64')},signal});
  const storage=data.apiInfo?.storageApi,allowed=storage?.allowed;
  if(!storage?.apiUrl||!storage.downloadUrl||!data.authorizationToken||!allowed?.capabilities?.includes('readFiles')||!allowed.capabilities.includes('writeFiles'))throw new ServiceError('storage_not_configured');
  const name=executionSettings.integrations.backblaze.bucketName;
  const buckets=await this.json(endpoint(storage.apiUrl)+'/b2api/v4/b2_list_buckets',{method:'POST',headers:{Authorization:data.authorizationToken,'Content-Type':'application/json'},body:JSON.stringify({accountId:data.accountId,bucketName:name}),signal});
  const bucket=buckets.buckets?.find((item:any)=>item.bucketName===name);
  if(!bucket||bucket.bucketType!=='allPrivate'||allowed.namePrefix)throw new ServiceError('storage_not_configured');
  this.authorization={token:data.authorizationToken,apiUrl:endpoint(storage.apiUrl),downloadUrl:endpoint(storage.downloadUrl),accountId:data.accountId,bucketId:bucket.bucketId,fingerprint,until:Date.now()+20*60*60*1000};return this.authorization;
 }
 private key(key:string){if(!/^(?:(?:ai\/materials|office\/documents)\/[0-9a-f-]{36}\/(?:original\.(?:pdf|docx|xlsx|csv|txt|png|jpg|jpeg|webp)|extracted\.json)|clients\/[0-9a-f-]{36}\/documents\/[0-9a-f-]{36}\/(?:arquivo\.pdf|extracted\.json)|pleadings\/bases\/[0-9a-f-]{36}\.docx)$/i.test(key)&&!clientKey(key))throw new ServiceError('invalid_request',400);return key;}
 private async retry<T>(operation:()=>Promise<T>,signal?:AbortSignal):Promise<T>{
  for(let attempt=0;;attempt++){
   signal?.throwIfAborted();
   try{return await operation();}catch(error){
    if(error instanceof ServiceError&&error.code!=='storage_unavailable')throw error;
    if(attempt>=2)throw new ServiceError('storage_unavailable');
    await delay(1000*(attempt+1),undefined,{signal});
   }
  }
 }
 async put(key:string,bytes:Buffer,type:string,signal?:AbortSignal):Promise<StoredObject>{return this.retry(()=>this.putOnce(key,bytes,type,signal),signal);}
 private async putOnce(key:string,bytes:Buffer,type:string,signal?:AbortSignal):Promise<StoredObject>{
  this.key(key);const auth=await this.authorized(signal),sha1=createHash('sha1').update(bytes).digest('hex');
  const listed=await this.json(auth.apiUrl+'/b2api/v4/b2_list_file_names',{method:'POST',headers:{Authorization:auth.token,'Content-Type':'application/json'},body:JSON.stringify({bucketId:auth.bucketId,startFileName:key,prefix:key,maxFileCount:1}),signal});
  const existing=listed.files?.find((item:any)=>item.fileName===key);
  if(existing){if(existing.contentLength!==bytes.length||existing.contentSha1!==sha1)throw new ServiceError('document_conflict',409);return {id:existing.fileId,key,bytes:bytes.length,sha1,created:false};}
  const upload=await this.json(auth.apiUrl+'/b2api/v4/b2_get_upload_url',{method:'POST',headers:{Authorization:auth.token,'Content-Type':'application/json'},body:JSON.stringify({bucketId:auth.bucketId}),signal});
  const response=await this.json(upload.uploadUrl,{method:'POST',headers:{Authorization:upload.authorizationToken,'X-Bz-File-Name':encodeURIComponent(key),'X-Bz-Content-Sha1':sha1,'Content-Type':type,'Content-Length':String(bytes.length)},body:Uint8Array.from(bytes),signal});
  if(response.fileName!==key||response.contentLength!==bytes.length||response.contentSha1!==sha1)throw new ServiceError('storage_integrity_failed');
  return {id:response.fileId,key,bytes:bytes.length,sha1,created:true};
 }
 async remove(object:StoredObject,signal?:AbortSignal){
  if(!object.created)return;this.key(object.key);const auth=await this.authorized(signal);
  await this.json(auth.apiUrl+'/b2api/v4/b2_delete_file_version',{method:'POST',headers:{Authorization:auth.token,'Content-Type':'application/json'},body:JSON.stringify({fileId:object.id,fileName:object.key}),signal});
 }
 async removeKnowledgeObject(key:string,signal:AbortSignal){
  this.key(key);
  if(!key.startsWith('ai/materials/'))throw new ServiceError('invalid_request',400);
  await this.removeVersions(key,signal);
 }
 private async removeVersions(key:string,signal:AbortSignal){
  const auth=await this.authorized(signal);
  for(;;){
   signal.throwIfAborted();
   const listed=await this.json(auth.apiUrl+'/b2api/v4/b2_list_file_versions',{method:'POST',
    headers:{Authorization:auth.token,'Content-Type':'application/json'},
    body:JSON.stringify({bucketId:auth.bucketId,prefix:key,maxFileCount:100}),signal});
   if(!Array.isArray(listed.files))throw new ServiceError('storage_unavailable');
   const versions=listed.files.filter((item:any)=>item.fileName===key);
   if(!versions.length)return;
   for(const version of versions){
    if(typeof version.fileId!=='string')throw new ServiceError('storage_unavailable');
    const response=await this.request(auth.apiUrl+'/b2api/v4/b2_delete_file_version',{method:'POST',redirect:'error',
      headers:{Authorization:auth.token,'Content-Type':'application/json'},
      body:JSON.stringify({fileId:version.fileId,fileName:key}),signal});
    if(response.ok)continue;
    if(response.status===400&&(await response.json() as {code?:string}).code==='file_not_present')continue;
    if(response.status===401)this.authorization=null;
    throw new ServiceError('storage_unavailable');
   }
  }
 }
 /** Streams any stored file to B2 without holding it in memory: one request up to a part, B2 large file API above it. */
 async putStream(key:string,source:AsyncIterable<Uint8Array>,type:string,signal?:AbortSignal):Promise<StreamedObject>{
  this.key(key);
  const partSize=executionSettings.documents.uploadPartBytes,hash=createHash('sha256');
  // Assigned inside flushPart, so TypeScript cannot narrow it after the loop.
  let buffer:Buffer[]=[],buffered=0,total=0,large:LargeUpload|null=null;
  const auth=await this.authorized(signal);
  const flushPart=async(final:boolean)=>{
   const part=Buffer.concat(buffer,buffered);buffer=[];buffered=0;
   if(!large){
    if(final){
     const sha1=createHash('sha1').update(part).digest('hex');
     const upload=await this.json(auth.apiUrl+'/b2api/v4/b2_get_upload_url',{method:'POST',headers:{Authorization:auth.token,'Content-Type':'application/json'},body:JSON.stringify({bucketId:auth.bucketId}),signal});
     const response=await this.json(upload.uploadUrl,{method:'POST',headers:{Authorization:upload.authorizationToken,'X-Bz-File-Name':encodeURIComponent(key),'X-Bz-Content-Sha1':sha1,'Content-Type':type,'Content-Length':String(part.length)},body:part,signal:signal??AbortSignal.timeout(10*60*1000)});
     if(response.fileName!==key||response.contentLength!==part.length)throw new ServiceError('storage_integrity_failed');
     return response.fileId as string;
    }
    const started=await this.json(auth.apiUrl+'/b2api/v4/b2_start_large_file',{method:'POST',headers:{Authorization:auth.token,'Content-Type':'application/json'},body:JSON.stringify({bucketId:auth.bucketId,fileName:key,contentType:type}),signal});
    const upload=await this.json(auth.apiUrl+'/b2api/v4/b2_get_upload_part_url',{method:'POST',headers:{Authorization:auth.token,'Content-Type':'application/json'},body:JSON.stringify({fileId:started.fileId}),signal});
    large={fileId:started.fileId,sha1:[],upload:{url:upload.uploadUrl,token:upload.authorizationToken}};
   }
   const sha1=createHash('sha1').update(part).digest('hex');
   await this.json(large.upload.url,{method:'POST',headers:{Authorization:large.upload.token,'X-Bz-Part-Number':String(large.sha1.length+1),'X-Bz-Content-Sha1':sha1,'Content-Length':String(part.length)},body:part,signal:signal??AbortSignal.timeout(10*60*1000)});
   large.sha1.push(sha1);
   return null;
  };
  try{
   for await(const chunk of source){
    signal?.throwIfAborted();
    total+=chunk.length;if(total>STORED_FILE_LIMIT)throw new ServiceError('document_too_large',413);
    hash.update(chunk);buffer.push(Buffer.from(chunk));buffered+=chunk.length;
    if(buffered>=partSize)await flushPart(false);
   }
   if(!total)throw new ServiceError('invalid_request',400);
   if(!large)return {id:(await flushPart(true))!,key,bytes:total,sha256:hash.digest('hex')};
   if(buffered)await flushPart(false);
   const finished=await this.json(auth.apiUrl+'/b2api/v4/b2_finish_large_file',{method:'POST',headers:{Authorization:auth.token,'Content-Type':'application/json'},body:JSON.stringify({fileId:(large as LargeUpload).fileId,partSha1Array:(large as LargeUpload).sha1}),signal});
   if(finished.fileName!==key||finished.contentLength!==total)throw new ServiceError('storage_integrity_failed');
   return {id:finished.fileId,key,bytes:total,sha256:hash.digest('hex')};
  }catch(error){
   const pending=large as {fileId:string}|null;
   if(pending)await this.json(auth.apiUrl+'/b2api/v4/b2_cancel_large_file',{method:'POST',headers:{Authorization:auth.token,'Content-Type':'application/json'},body:JSON.stringify({fileId:pending.fileId})}).catch(()=>{});
   throw error;
  }
 }
 /** Download as a stream, for files of any stored size. */
 async stream(key:string,signal?:AbortSignal){
  this.key(key);const auth=await this.authorized(signal),name=executionSettings.integrations.backblaze.bucketName;
  const response=await this.request(auth.downloadUrl+'/file/'+encodeURIComponent(name)+'/'+key.split('/').map(encodeURIComponent).join('/'),{headers:{Authorization:auth.token},redirect:'error',signal});
  if(!response.ok||!response.body){if(response.status===401)this.authorization=null;throw new ServiceError(response.status===404?'document_not_found':'storage_unavailable',response.status===404?404:503);}
  return response.body;
 }
 /** Streams one exact stored version by its B2 file id, so a concurrent upload under the same name is never served. */
 async streamById(fileId:string,signal?:AbortSignal){
  if(!/^[\w-]{1,300}$/.test(fileId))throw new ServiceError('invalid_request',400);
  const auth=await this.authorized(signal);
  const response=await this.request(auth.downloadUrl+'/b2api/v4/b2_download_file_by_id?fileId='+encodeURIComponent(fileId),{headers:{Authorization:auth.token},redirect:'error',signal});
  if(!response.ok||!response.body){if(response.status===401)this.authorization=null;throw new ServiceError(response.status===404?'document_not_found':'storage_unavailable',response.status===404?404:503);}
  return response.body;
 }
 /** Deletes only the version this operation created; other versions under the same name stay untouched. */
 async removeClientVersion(key:string,fileId:string,signal?:AbortSignal){
  this.key(key);if(!clientKey(key)||!/^[\w-]{1,300}$/.test(fileId))throw new ServiceError('invalid_request',400);
  const auth=await this.authorized(signal);
  const response=await this.request(auth.apiUrl+'/b2api/v4/b2_delete_file_version',{method:'POST',redirect:'error',
   headers:{Authorization:auth.token,'Content-Type':'application/json'},body:JSON.stringify({fileId,fileName:key}),signal:signal??AbortSignal.timeout(60000)});
  if(response.ok)return;
  if(response.status===400&&(await response.json() as {code?:string}).code==='file_not_present')return;
  if(response.status===401)this.authorization=null;
  throw new ServiceError('storage_unavailable');
 }
 /** Server-side copy inside the bucket (no download), used to rename or move a client file. */
 async copyClientObject(sourceFileId:string,key:string,signal?:AbortSignal){
  this.key(key);if(!clientKey(key)||!/^[\w-]{1,300}$/.test(sourceFileId))throw new ServiceError('invalid_request',400);
  const auth=await this.authorized(signal);
  const copied=await this.json(auth.apiUrl+'/b2api/v4/b2_copy_file',{method:'POST',headers:{Authorization:auth.token,'Content-Type':'application/json'},
   body:JSON.stringify({sourceFileId,fileName:key,metadataDirective:'COPY'}),signal:signal??AbortSignal.timeout(10*60*1000)});
  if(copied.fileName!==key||typeof copied.fileId!=='string')throw new ServiceError('storage_integrity_failed');
  return copied.fileId as string;
 }
 /** Removes every version of a client file (hard delete by admin). */
 async removeClientObject(key:string,signal:AbortSignal){
  this.key(key);
  if(!clientKey(key))throw new ServiceError('invalid_request',400);
  await this.removeVersions(key,signal);
 }
 async get(key:string,signal?:AbortSignal){return this.retry(()=>this.getOnce(key,signal),signal);}
 private async getOnce(key:string,signal?:AbortSignal){
  this.key(key);const auth=await this.authorized(signal),name=executionSettings.integrations.backblaze.bucketName;
  const response=await this.request(auth.downloadUrl+'/file/'+encodeURIComponent(name)+'/'+key.split('/').map(encodeURIComponent).join('/'),{headers:{Authorization:auth.token},redirect:'error',signal:signal??AbortSignal.timeout(60000)});
  if(!response.ok)throw new ServiceError('storage_unavailable');
  const limit=key.endsWith('extracted.json')?executionSettings.documents.maxExpandedBytes:executionSettings.documents.maxFileBytes;
  const chunks:Buffer[]=[];let size=0;if(!response.body)throw new ServiceError('storage_unavailable');
  for await(const chunk of response.body){size+=chunk.length;if(size>limit)throw new ServiceError('document_too_large',413);chunks.push(Buffer.from(chunk));}
  return Buffer.concat(chunks);
 }
}
