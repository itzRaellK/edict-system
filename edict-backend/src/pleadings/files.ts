import {randomUUID} from 'node:crypto';
import {mkdir,open,readdir,rename,stat,unlink,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import type {Backblaze} from '../integrations/backblaze.js';
import {executionSettings} from '../settings.js';
import {ServiceError} from '../errors.js';
import type pg from 'pg';

const fileName=/^[0-9a-f-]{36}_[0-9a-f-]{36}\.docx$/i;
const stagedName=/^[0-9a-f-]{36}_[0-9a-f-]{36}\.docx\.[0-9a-f-]{36}\.tmp$/i;
const prefix='pleadings/';

/** Drafts share the container volume between the API and worker. The base and concluded document use the archive. */
export class PleadingFiles {
  constructor(private readonly directory:string,private readonly archive:Pick<Backblaze,'streamById'|'removeClientObject'>){}
  private path(key:string){
    const name=key.slice(prefix.length);
    if(!key.startsWith(prefix)||!fileName.test(name))throw new ServiceError('invalid_request',400);
    return join(this.directory,name);
  }
  async put(pleadingId:string,bytes:Buffer){
    const key=`${prefix}${pleadingId}_${randomUUID()}.docx`,path=this.path(key),staged=path+'.'+randomUUID()+'.tmp';
    await mkdir(this.directory,{recursive:true,mode:0o700});
    try{await writeFile(staged,bytes,{flag:'wx',mode:0o600});await rename(staged,path);}
    finally{await unlink(staged).catch(error=>{if(error.code!=='ENOENT')throw error;});}
    return key;
  }
  async stream(fileId:string){
    if(!fileId.startsWith(prefix))return this.archive.streamById(fileId);
    try{return (await open(this.path(fileId),'r')).createReadStream();}
    catch(error){if((error as NodeJS.ErrnoException).code==='ENOENT')throw new ServiceError('document_expired',410);throw error;}
  }
  async remove(key:string){
    if(key.startsWith(prefix))await unlink(this.path(key)).catch(error=>{if(error.code!=='ENOENT')throw error;});
    else await this.archive.removeClientObject(key,AbortSignal.timeout(60000));
  }
  /** Remove abandoned writes and replaced files after a short grace period for transactions in progress. */
  async cleanup(database:Pick<pg.Pool,'query'>){
    const {rows}=await database.query<{storage_key:string}>('SELECT storage_key FROM pleadings.local_draft_files');
    const retained=new Set(rows.map(row=>row.storage_key.slice(prefix.length)));
    await mkdir(this.directory,{recursive:true,mode:0o700});
    let removed=0;
    for(const name of await readdir(this.directory)){
      if(retained.has(name)||!fileName.test(name)&&!stagedName.test(name))continue;
      const path=join(this.directory,name);
      try{
        if(Date.now()-(await stat(path)).mtimeMs<5*60*1000)continue;
        await unlink(path);removed++;
      }catch(error){if((error as NodeJS.ErrnoException).code!=='ENOENT')throw error;}
    }
    return removed;
  }
  /** A failed removal leaves the expired row eligible for the next maintenance run. */
  async purgeExpired(database:Pick<pg.Pool,'connect'>){
    const connection=await database.connect();
    try{
      await connection.query('BEGIN');
      const {rows}=await connection.query<{id:string;storage_key:string}>(`SELECT id,storage_key FROM pleadings.drafts
        WHERE created_at<=now()-$1*interval '1 millisecond' ORDER BY created_at LIMIT 100 FOR UPDATE SKIP LOCKED`,[executionSettings.pleadings.retentionMs]);
      for(const row of rows){
        await this.remove(row.storage_key);
        await connection.query('DELETE FROM pleadings.drafts WHERE id=$1',[row.id]);
      }
      await connection.query('COMMIT');
      return rows.length;
    }catch(error){await connection.query('ROLLBACK');throw error;}
    finally{connection.release();}
  }
}
