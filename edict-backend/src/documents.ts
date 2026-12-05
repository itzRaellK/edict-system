import { mkdir,open,readFile,readdir,rm,stat } from 'node:fs/promises';
import { join,resolve } from 'node:path';
import { randomUUID } from 'node:crypto';
import { pipeline } from 'node:stream/promises';
import type { MultipartFile } from '@fastify/multipart';
import { ServiceError } from './errors.js';
import { executionSettings } from './settings.js';

export class Documents {
  readonly root: string;
  constructor(directory: string) { this.root=resolve(directory); }
  private path(actorId:string,id:string) {
    const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    if(!uuid.test(actorId)||!uuid.test(id)) throw new ServiceError('document_not_found',404);
    return join(this.root,actorId,id+'.pdf');
  }
  async upload(actorId:string,part:MultipartFile):Promise<{id:string}> {
    const id=randomUUID(),file=this.path(actorId,id);
    if(part.mimetype!=='application/pdf') {part.file.resume();throw new ServiceError('pdf_required',400);}
    await mkdir(join(this.root,actorId),{recursive:true,mode:0o700});
    const handle=await open(file,'wx',0o600);
    try {
      await pipeline(part.file,handle.createWriteStream());
      if(part.file.truncated)throw new ServiceError('document_too_large',413);
      await this.inspect(file);
      return {id};
    } catch(error) {await rm(file,{force:true});throw error;}
  }
  private async inspect(file:string) {
    try {
      const info=await stat(file);
      if(info.size>executionSettings.documents.maxFileBytes)throw new ServiceError('document_too_large',413);
      if(Date.now()-info.mtimeMs>executionSettings.documents.retentionMs)throw new ServiceError('document_expired',410);
      const handle=await open(file,'r');
      try {
        const header=Buffer.alloc(5);await handle.read(header,0,5,0);
        if(header.toString()!=='%PDF-')throw new ServiceError('invalid_pdf',400);
      } finally {await handle.close();}
    } catch(error) {
      if((error as NodeJS.ErrnoException).code==='ENOENT')throw new ServiceError('document_not_found',404);
      throw error;
    }
  }
  async read(actorId:string,id:string):Promise<string> {
    const file=this.path(actorId,id);await this.inspect(file);
    return 'data:application/pdf;base64,'+(await readFile(file)).toString('base64');
  }
  async assertAvailable(actorId:string,ids:readonly string[]) {
    for(const id of ids)await this.inspect(this.path(actorId,id));
  }
  async cleanup(now=Date.now()) {
    let count=0;
    await mkdir(this.root,{recursive:true,mode:0o700});
    for(const folder of await readdir(this.root,{withFileTypes:true})) {
      if(!folder.isDirectory()||!/^[0-9a-f-]{36}$/i.test(folder.name))continue;
      const directory=join(this.root,folder.name);
      for(const entry of await readdir(directory,{withFileTypes:true})) {
        if(!entry.isFile()||!/^[0-9a-f-]{36}\.pdf$/i.test(entry.name))continue;
        const file=join(directory,entry.name);
        const info=await stat(file);
        if(now-info.mtimeMs>executionSettings.documents.retentionMs) {await rm(file,{force:true});count++;}
      }
    }
    return count;
  }
}
