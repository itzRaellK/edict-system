import {mkdir,readFile,writeFile,rename,unlink,readdir,stat} from 'node:fs/promises';
import {createReadStream,createWriteStream} from 'node:fs';
import {once} from 'node:events';
import {resolve,join} from 'node:path';
import {createHash,randomUUID} from 'node:crypto';
// Any extension accepted by the client folder; the type list itself is checked before storage.
const file=/^[0-9a-f-]{36}[.][a-z0-9]{1,8}$/i;
import {ServiceError} from '../errors.js';
export class TemporaryDocuments {
 readonly root:string;
 constructor(root:string,area:'transient'|'prepared'|'analysis'='transient'){this.root=resolve(root,area);}
 private path(key:string){const [actor,name]=key.split('/');if(key.split('/').length!==2||!/^[0-9a-f-]{36}$/i.test(actor)||!file.test(name??''))throw new ServiceError('invalid_request',400);return join(this.root,...key.split('/'));}
 async put(key:string,bytes:Buffer){const path=this.path(key);await mkdir(resolve(path,'..'),{recursive:true,mode:0o700});const pending=path+'.'+randomUUID()+'.tmp';try{await writeFile(pending,bytes,{flag:'wx',mode:0o600});await rename(pending,path);}finally{await unlink(pending).catch(()=>{});}return {id:key.split('/')[1],key};}
 /** Streams a large file to disk while hashing it; nothing is kept in memory beyond the first bytes used to check the type. */
 async putStream(key:string,source:AsyncIterable<Uint8Array>,maxBytes:number){
  const path=this.path(key);await mkdir(resolve(path,'..'),{recursive:true,mode:0o700});
  const pending=path+'.'+randomUUID()+'.tmp',hash=createHash('sha256'),head:Buffer[]=[];let size=0,headSize=0;
  const output=createWriteStream(pending,{flags:'wx',mode:0o600});
  try{
   for await(const value of source){
    const chunk=Buffer.from(value);size+=chunk.length;
    if(size>maxBytes)throw new ServiceError('document_too_large',413);
    hash.update(chunk);if(headSize<65536){head.push(chunk);headSize+=chunk.length;}
    if(!output.write(chunk))await once(output,'drain');
   }
   output.end();await once(output,'finish');
   if(!size)throw new ServiceError('invalid_document',400);
   await rename(pending,path);
  }finally{output.destroy();await unlink(pending).catch(()=>{});}
  return {id:key.split('/')[1],key,bytes:size,sha256:hash.digest('hex'),head:Buffer.concat(head).subarray(0,65536)};
 }
 async size(key:string){try{return (await stat(this.path(key))).size;}catch{throw new ServiceError('document_expired',410);}}
 /** Reads a stored file as a stream, so large attachments are never loaded whole. */
 async stream(key:string){const path=this.path(key);await this.size(key);return createReadStream(path);}
 async get(key:string,maxAge?:number){
  const path=this.path(key);
  try{
   if(maxAge!==undefined&&Date.now()-(await stat(path)).mtimeMs>maxAge)throw new Error('expired');
   return await readFile(path);
  }catch{throw new ServiceError('document_expired',410);}
 }
 async remove(key:string){await unlink(this.path(key)).catch(error=>{if(error.code!=='ENOENT')throw error;});}
 async keys(actorId:string){if(!/^[0-9a-f-]{36}$/i.test(actorId))throw new ServiceError('invalid_request',400);try{return (await readdir(join(this.root,actorId))).filter(name=>file.test(name)).map(name=>actorId+'/'+name);}catch(error){if((error as NodeJS.ErrnoException).code==='ENOENT')return [];throw error;}}
 async expire(key:string,age:number){
  try{if(Date.now()-(await stat(this.path(key))).mtimeMs<=age)return false;}
  catch(error){if((error as NodeJS.ErrnoException).code==='ENOENT')return false;throw error;}
  await this.remove(key);
  return true;
 }
 async cleanup(age:number,retained:ReadonlySet<string>=new Set()){let count=0;await mkdir(this.root,{recursive:true,mode:0o700});for(const actor of await readdir(this.root)){if(!/^[0-9a-f-]{36}$/i.test(actor))continue;for(const key of await this.keys(actor)){if(!retained.has(key)&&await this.expire(key,age))count++;}}return count;}
}
