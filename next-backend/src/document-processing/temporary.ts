import {mkdir,readFile,writeFile,rename,unlink,readdir,stat} from 'node:fs/promises';
import {resolve,join} from 'node:path';
import {randomUUID} from 'node:crypto';
import {ServiceError} from '../errors.js';
export class TemporaryDocuments {
 readonly root:string;
 constructor(root:string,area:'transient'|'prepared'='transient'){this.root=resolve(root,area);}
 private path(key:string){if(!/^[0-9a-f-]{36}\/[0-9a-f-]{36}[.](pdf|docx|xlsx|csv|txt|png|jpg|jpeg|webp)$/i.test(key))throw new ServiceError('invalid_request',400);return join(this.root,...key.split('/'));}
 async put(key:string,bytes:Buffer){const path=this.path(key);await mkdir(resolve(path,'..'),{recursive:true,mode:0o700});const pending=path+'.'+randomUUID()+'.tmp';try{await writeFile(pending,bytes,{flag:'wx',mode:0o600});await rename(pending,path);}finally{await unlink(pending).catch(()=>{});}return {id:key.split('/')[1],key};}
 async get(key:string,maxAge?:number){
  const path=this.path(key);
  try{
   if(maxAge!==undefined&&Date.now()-(await stat(path)).mtimeMs>maxAge)throw new Error('expired');
   return await readFile(path);
  }catch{throw new ServiceError('document_expired',410);}
 }
 async remove(key:string){await unlink(this.path(key)).catch(error=>{if(error.code!=='ENOENT')throw error;});}
 async keys(actorId:string){if(!/^[0-9a-f-]{36}$/i.test(actorId))throw new ServiceError('invalid_request',400);try{return (await readdir(join(this.root,actorId))).filter(name=>/^[0-9a-f-]{36}[.](pdf|docx|xlsx|csv|txt|png|jpg|jpeg|webp)$/i.test(name)).map(name=>actorId+'/'+name);}catch(error){if((error as NodeJS.ErrnoException).code==='ENOENT')return [];throw error;}}
 async expire(key:string,age:number){
  try{if(Date.now()-(await stat(this.path(key))).mtimeMs<=age)return false;}
  catch(error){if((error as NodeJS.ErrnoException).code==='ENOENT')return false;throw error;}
  await this.remove(key);
  return true;
 }
 async cleanup(age:number){let count=0;await mkdir(this.root,{recursive:true,mode:0o700});for(const actor of await readdir(this.root)){if(!/^[0-9a-f-]{36}$/i.test(actor))continue;for(const key of await this.keys(actor)){if(await this.expire(key,age))count++;}}return count;}
}
