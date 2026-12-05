import {setTimeout as delay} from 'node:timers/promises';
import {createHash} from 'node:crypto';
import type {VaultSecrets} from './vault.js';
import {executionSettings} from '../settings.js';
import {ServiceError} from '../errors.js';

export interface StoredObject {id:string;key:string;bytes:number;sha1:string;created?:boolean}
export interface ObjectStore {put(key:string,bytes:Buffer,type:string,signal?:AbortSignal):Promise<StoredObject>;get(key:string,signal?:AbortSignal):Promise<Buffer>;remove?(object:StoredObject,signal?:AbortSignal):Promise<void>}
type Authorization={token:string;apiUrl:string;downloadUrl:string;accountId:string;bucketId:string;fingerprint:string;until:number};
const endpoint=(value:string)=>{const url=new URL(value);if(url.protocol!=='https:'||url.username||url.password||!['backblazeb2.com','backblaze.com'].some(domain=>url.hostname===domain||url.hostname.endsWith('.'+domain)))throw new ServiceError('storage_unavailable');return value.replace(/\/$/,'');};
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
 private key(key:string){if(!/^(?:(?:ai\/materials|office\/documents)\/[0-9a-f-]{36}\/(?:original\.(?:pdf|docx|xlsx|csv|txt|png|jpg|jpeg|webp)|extracted\.json)|clients\/[0-9a-f-]{36}\/documents\/[0-9a-f-]{36}\/(?:arquivo\.pdf|extracted\.json))$/i.test(key))throw new ServiceError('invalid_request',400);return key;}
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
