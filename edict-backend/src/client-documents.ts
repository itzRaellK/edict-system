import type pg from 'pg';
import {z} from 'zod';
import type {Actor} from './contracts.js';
import {ServiceError,publicError} from './errors.js';
import type {Backblaze} from './integrations/backblaze.js';

/** Accepted file types for client folders: documents, images, audio and video. Executables are never stored. */
const types:Record<string,string>={
 pdf:'application/pdf',jpg:'image/jpeg',jpeg:'image/jpeg',png:'image/png',webp:'image/webp',gif:'image/gif',heic:'image/heic',heif:'image/heif',tif:'image/tiff',tiff:'image/tiff',bmp:'image/bmp',
 mp4:'video/mp4',mov:'video/quicktime',webm:'video/webm',avi:'video/x-msvideo',mkv:'video/x-matroska','3gp':'video/3gpp',
 mp3:'audio/mpeg',m4a:'audio/mp4',wav:'audio/wav',ogg:'audio/ogg',opus:'audio/opus',aac:'audio/aac',amr:'audio/amr',
 doc:'application/msword',docx:'application/vnd.openxmlformats-officedocument.wordprocessingml.document',xls:'application/vnd.ms-excel',
 xlsx:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',ppt:'application/vnd.ms-powerpoint',pptx:'application/vnd.openxmlformats-officedocument.presentationml.presentation',
 odt:'application/vnd.oasis.opendocument.text',ods:'application/vnd.oasis.opendocument.spreadsheet',rtf:'application/rtf',txt:'text/plain',csv:'text/csv',xml:'application/xml',
 zip:'application/zip',rar:'application/vnd.rar','7z':'application/x-7z-compressed',eml:'message/rfc822',
};
export function clientFileType(fileName:string){
 const extension=/\.([a-z0-9]{1,8})$/i.exec(fileName)?.[1]?.toLowerCase();
 return extension&&types[extension]?{extension,mime:types[extension]}:null;
}
export const ClientUploadQuery=z.object({
 category:z.enum(['personal','office','process','financial']),caseId:z.uuid().optional(),
 title:z.string().trim().min(1).max(120),fileName:z.string().min(1).max(255),
}).strict().refine(value=>(value.category==='process')===(value.caseId!==undefined));
export type ClientUpload=z.infer<typeof ClientUploadQuery>;
type Storage=Pick<Backblaze,'putStream'|'stream'|'removeClientObject'>;

function failure(error:unknown):ServiceError{
 const driver=error as {code?:string;message?:string}|null;
 if(driver?.code==='P0002')return new ServiceError(driver.message==='client_not_found'?'client_not_found':'document_not_found',404);
 if(driver?.code==='22023')return new ServiceError('invalid_request',400);
 return publicError(error);
}

export class ClientDocuments {
 constructor(private readonly database:Pick<pg.Pool,'query'>,private readonly storage:Storage){}
 private async call(name:string,args:unknown[]){
  try{return (await this.database.query(`SELECT documents.${name}(${args.map((_,i)=>'$'+(i+1)).join(',')}) AS data`,args)).rows[0].data;}
  catch(error){throw failure(error);}
 }
 /** The name and folder come from the database (masked CPF/CNPJ, numbering); the file streams straight to storage. */
 async upload(actor:Actor,clientId:string,input:ClientUpload,source:AsyncIterable<Uint8Array>){
  const type=clientFileType(input.fileName);
  if(!type)throw new ServiceError('unsupported_file_type',415);
  const plan=await this.call('plan_client_document',[actor.authId,actor.id,clientId,input.category,input.caseId??null,input.title,type.extension]) as {id:string;name:string;key:string;title:string};
  const stored=await this.storage.putStream(plan.key,source,type.mime);
  try{
   return await this.call('save_client_document',[actor.authId,actor.id,plan.id,clientId,input.category,input.caseId??null,plan.title,plan.name,plan.key,type.mime,stored.bytes,stored.sha256,stored.id]);
  }catch(error){
   // Without a database record the stored file would be unreachable: remove it before reporting.
   await this.storage.removeClientObject(plan.key,AbortSignal.timeout(60000)).catch(()=>{});
   throw error;
  }
 }
 async download(actor:Actor,id:string){
  const file=await this.call('client_document_file',[actor.authId,actor.id,id]) as {key:string;name:string;mime_type:string;byte_size:number};
  return {...file,body:await this.storage.stream(file.key)};
 }
 /** Hard delete (admin): the record goes first; the file is removed right after. */
 async remove(actor:Actor,id:string){
  if(!actor.isAdmin)throw new ServiceError('access_denied',403);
  const removed=await this.call('delete_client_document',[actor.authId,actor.id,id]) as {key:string};
  await this.storage.removeClientObject(removed.key,AbortSignal.timeout(60000));
 }
}
