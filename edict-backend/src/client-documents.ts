import type pg from 'pg';
import {z} from 'zod';
import type {Actor} from './contracts.js';
import {ServiceError,publicError} from './errors.js';
import type {Backblaze} from './integrations/backblaze.js';
import {createWriteStream} from 'node:fs';
import {mkdir,rm} from 'node:fs/promises';
import {once} from 'node:events';
import {finished} from 'node:stream/promises';
import {join} from 'node:path';
import {createThumbnail,thumbnailKind,type ThumbnailKind} from './thumbnails.js';
import {clientFileTypes} from './file-types.js';
import {categoryLabels,findPlace,matchCase,type ClientCategory,type FolderAnswer,type FolderTarget} from './client-folders.js';
import {withSession} from './record-management.js';

export function clientFileType(fileName:string){
 const extension=/\.([a-z0-9]{1,8})$/i.exec(fileName)?.[1]?.toLowerCase();
 return extension&&clientFileTypes[extension]?{extension,mime:clientFileTypes[extension]}:null;
}
/** A process has its own folder; Financeiro may have folders inside it. */
const validPlace=(value:{category:string;caseId?:string|null;folderId?:string|null})=>(value.category==='process')===!!value.caseId&&(!value.folderId||value.category==='financial');
export const ClientUploadQuery=z.object({
 category:z.enum(['personal','office','process','financial']),caseId:z.uuid().optional(),folderId:z.uuid().optional(),
 title:z.string().trim().min(1).max(120),fileName:z.string().min(1).max(255),
}).strict().refine(validPlace);
export type ClientUpload=z.infer<typeof ClientUploadQuery>;
type Storage=Pick<Backblaze,'putStream'|'stream'|'streamById'|'removeClientObject'|'removeClientVersion'|'copyClientObject'>;
export const ClientChangeBody=z.object({
 category:z.enum(['personal','office','process','financial']),caseId:z.uuid().nullable(),folderId:z.uuid().nullable().optional(),title:z.string().trim().min(1).max(120),
}).strict().refine(validPlace);
export type ClientChange=z.infer<typeof ClientChangeBody>;

function failure(error:unknown):ServiceError{
 const driver=error as {code?:string;message?:string}|null;
 if(driver?.code==='P0002')return new ServiceError(driver.message==='client_not_found'?'client_not_found':'document_not_found',404);
 if(driver?.code==='22023')return new ServiceError('invalid_request',400);
 if(driver?.code==='P0001'&&driver.message==='document_conflict')return new ServiceError('document_conflict',409);
 return publicError(error);
}

/** Folder for a prepared document, from its type: contracts and powers of attorney are office files, payments are financial. */
export function preparedCategory(title:string):'personal'|'office'|'financial'{
 const text=title.toLowerCase().normalize('NFD').replace(/\p{Diacritic}/gu,'');
 if(/contrato|procuracao|substabelecimento|declaracao de hipossuficiencia|termo de/.test(text))return 'office';
 if(/boleto|comprovante de pagamento|comprovante de transferencia|pix|recibo|nota fiscal|fatura|extrato/.test(text))return 'financial';
 return 'personal';
}
export interface DeliveredDocuments {client:{id:string;name:string}|null;saved:{id:string;name:string;category:string;folder?:string;ref?:string}[];failed:string[];contextPending?:string[];indexPending?:string[]}
/** A file the Sophia sends to a client folder: its original name (for the extension), title, folder and content. */
export interface FolderDelivery {fileName:string;title:string;category?:'personal'|'office'|'financial';ref?:string;open():Promise<AsyncIterable<Uint8Array>>}

export class ClientDocuments {
 /** tempDirectory holds a short-lived local copy used only to draw the thumbnail. */
 constructor(private readonly database:Pick<pg.Pool,'query'|'connect'>,private readonly storage:Storage,private readonly tempDirectory?:string,private readonly thumbnail:typeof createThumbnail=createThumbnail){}
 private async call(name:string,args:unknown[]){
  try{return (await this.database.query(`SELECT documents.${name}(${args.map((_,i)=>'$'+(i+1)).join(',')}) AS data`,args)).rows[0].data;}
  catch(error){throw failure(error);}
 }
 /** The name and folder come from the database (masked CPF/CNPJ, numbering); the file streams straight to storage. */
 async upload(actor:Actor,clientId:string,input:ClientUpload,source:AsyncIterable<Uint8Array>){
  const type=clientFileType(input.fileName);
  if(!type)throw new ServiceError('unsupported_file_type',415);
  const plan=await this.call('plan_client_document',[actor.authId,actor.id,clientId,input.category,input.caseId??null,input.title,type.extension,input.folderId??null]) as {id:string;name:string;key:string;title:string};
  const kind=this.tempDirectory?thumbnailKind(type.mime):null,local=kind?join(this.tempDirectory!,'thumbnails',plan.id+'.'+type.extension):null;
  try{
   if(local)await mkdir(join(this.tempDirectory!,'thumbnails'),{recursive:true});
   const stored=await this.storage.putStream(plan.key,local?copyTo(source,local):source,type.mime);
   let row:Record<string,unknown>;
   try{
    row=await this.call('save_client_document',[actor.authId,actor.id,plan.id,clientId,input.category,input.caseId??null,plan.title,plan.name,plan.key,type.mime,stored.bytes,stored.sha256,stored.id,input.folderId??null]);
   }catch(error){
    // Without a database record the stored file would be unreachable. Only this upload's version is removed:
    // a concurrent upload that won the same name keeps its file.
    await this.storage.removeClientVersion(plan.key,stored.id).catch(()=>{});
    throw error;
   }
   if(local&&kind&&await this.storeThumbnail(actor,clientId,plan.id,local,kind))row={...row,has_thumbnail:true};
   return row;
  }finally{if(local)await rm(local,{force:true});}
 }
 /** A missing thumbnail never fails the upload: the page shows the file type instead. */
 private async storeThumbnail(actor:Actor,clientId:string,id:string,local:string,kind:ThumbnailKind){
  try{
   const image=await this.thumbnail(local,kind);if(!image)return false;
   const key=`clients/${clientId}/thumbnails/${id}.jpg`;
   await this.storage.putStream(key,(async function*(){yield image;})(),'image/jpeg');
   await this.call('set_client_document_thumbnail',[actor.authId,actor.id,id,key]);
   return true;
  }catch{return false;}
 }
 async thumbnailOf(actor:Actor,id:string){
  const file=await this.call('client_document_file',[actor.authId,actor.id,id]) as {thumbnail_key:string|null};
  if(!file.thumbnail_key)throw new ServiceError('document_not_found',404);
  return this.storage.stream(file.thumbnail_key);
 }
 /** The place asked in the folder of the client with this CPF/CNPJ, or what has to be asked first. Null without a client. */
 async place(actor:Actor,document:string,target:FolderTarget,create=false):Promise<FolderAnswer|null>{
  const client=await this.clientByDocument(actor,document);
  return client?withSession(this.database,actor,db=>findPlace(db,client.id,target,create),{readOnly:!create}):null;
 }
 /**
  * Sends files to the client's folder (found by CPF/CNPJ) through the same upload used by the page; the stored name
  * becomes "{CPF/CNPJ} - {title}.{ext}". Without a client for the document nothing is stored. With a target, the whole
  * batch goes to that place; without it, each file goes to the folder of its type.
  */
 async deliver(actor:Actor,cpf:string,files:readonly FolderDelivery[],target?:FolderTarget|null):Promise<DeliveredDocuments>{
  const client=await this.call('find_client_by_document',[actor.authId,actor.id,cpf]) as {id:string;name:string}|null;
  const result:DeliveredDocuments={client,saved:[],failed:[]};
  if(!client)return result;
  const found=target?await this.place(actor,cpf,target,true):null;
  // The process changed or left between the question and the delivery.
  if(found&&'note' in found)throw new ServiceError('invalid_request',400);
  const place=found?.place;
  for(const file of files){
   const title=file.title.trim().slice(0,120),category:ClientCategory=place?.category??file.category??preparedCategory(title);
   try{
    const row=await this.upload(actor,client.id,{category,title,fileName:file.fileName,...(place?.caseId?{caseId:place.caseId}:{}),...(place?.folderId?{folderId:place.folderId}:{})},await file.open()) as {id:string;name:string};
    result.saved.push({id:row.id,name:row.name,category,folder:place?.label??categoryLabels[category],...(file.ref?{ref:file.ref}:{})});
   }catch{result.failed.push(file.fileName);}
  }
  return result;
 }
 /**
  * Documents of a client folder for the Sophia, found by the CPF/CNPJ the person typed; an optional term matches the
  * title or the identified kind, without accents. Up to 50 documents.
  */
 /** Active clients whose name has every word typed (accents and case ignored); up to 11, to tell when there are too many. */
 /** The active client with this CPF/CNPJ, or null. */
 async clientByDocument(actor:Actor,document:string){
  return await this.call('find_client_by_document',[actor.authId,actor.id,document]) as {id:string;name:string}|null;
 }
 /** The process of this client the person named, matched only among this client's processes (client-folders.ts). */
 async caseOf(actor:Actor,clientId:string,asked:string|null){
  return withSession(this.database,actor,db=>matchCase(db,clientId,asked),{readOnly:true});
 }
 async clientsByName(actor:Actor,name:string){
  return (await this.call('find_clients_by_name',[actor.authId,actor.id,name]) ?? []) as {id:string;name:string;document:string}[];
 }
 async find(actor:Actor,cpf:string,{search='',category}:{search?:string;category?:'personal'|'office'|'financial'|'process'}={}){
  const client=await this.call('find_client_by_document',[actor.authId,actor.id,cpf]) as {id:string;name:string}|null;
  if(!client)return {client:null,items:[],hasMore:false};
  const term=search.trim().toLowerCase().normalize('NFD').replace(/\p{Diacritic}/gu,'');
  const {rows}=await this.database.query(`
   SELECT id,name,title,category,mime_type,byte_size,processing_state,coverage,analysis->>'kind' AS kind,thumbnail_key IS NOT NULL AS has_thumbnail
   FROM documents.documents
   WHERE area='client' AND client_id=$1 AND status='active' AND ($3::text IS NULL OR category=$3)
     AND ($2='' OR strpos(translate(lower(title||' '||coalesce(analysis->>'kind','')),'áàâãäéèêëíìîïóòôõöúùûüç','aaaaaeeeeiiiiooooouuuuc'),$2)>0)
   ORDER BY category,title,id LIMIT 51`,[client.id,term,category??null]);
  return {client,items:rows.slice(0,50),hasMore:rows.length>50};
 }
 /** PDFs prepared by the Sophia, named "{CPF} - {type}.pdf"; the folder follows the document type. */
 async deliverPrepared(actor:Actor,cpf:string,files:readonly {name:string;bytes:Buffer;ref?:string;category?:'personal'|'office'|'financial'}[],target?:FolderTarget|null):Promise<DeliveredDocuments>{
  return this.deliver(actor,cpf,files.map(file=>({fileName:file.name,ref:file.ref,...(file.category?{category:file.category}:{}),
   title:file.name.replace(/\.[^.]+$/,'').split(' - ').slice(1).join(' - ').trim()||file.name.replace(/\.[^.]+$/,''),
   open:async()=>(async function*(){yield file.bytes;})()})),target);
 }
 async download(actor:Actor,id:string){
  const file=await this.call('client_document_file',[actor.authId,actor.id,id]) as {key:string;file_id:string|null;name:string;mime_type:string;byte_size:number};
  return {...file,body:file.file_id?await this.storage.streamById(file.file_id):await this.storage.stream(file.key)};
 }
 /**
  * Rename or move: copy to the new path inside the bucket, update the record, then remove the old file.
  * If the record update fails the copy is removed and the original stays untouched.
  */
 async change(actor:Actor,id:string,input:ClientChange){
  const plan=await this.call('plan_client_document_change',[actor.authId,actor.id,id,input.category,input.caseId,input.title,input.folderId??null]) as {key:string;name:string;title:string;old_key:string;file_id:string|null};
  const moved=plan.key!==plan.old_key;
  if(moved&&!plan.file_id)throw new ServiceError('document_conflict',409);
  const fileId=moved?await this.storage.copyClientObject(plan.file_id!,plan.key):null;
  let row;
  try{row=await this.call('apply_client_document_change',[actor.authId,actor.id,id,plan.old_key,plan.key,plan.name,input.category,input.caseId,input.title,fileId,input.folderId??null]);}
  catch(error){if(moved)await this.storage.removeClientVersion(plan.key,fileId!).catch(()=>{});throw error;}
  if(moved)await this.storage.removeClientVersion(plan.old_key,plan.file_id!).catch(()=>{});
  return row;
 }
 /** Hard delete: the record goes first; the file is removed right after. */
 /** Files left in storage by documents deleted in a transaction (a client deleted for good); a failure leaves the file. */
 async removeObjects(keys:readonly string[]){
  for(const key of keys)await this.storage.removeClientObject(key,AbortSignal.timeout(60000)).catch(()=>{
   console.warn(JSON.stringify({event:'client_documents.object_removal_failed'}));
  });
 }
 async remove(actor:Actor,id:string){
  const removed=await this.call('delete_client_document',[actor.authId,actor.id,id]) as {key:string;thumbnail_key:string|null;context_key:string|null};
  await this.storage.removeClientObject(removed.key,AbortSignal.timeout(60000));
  for(const key of [removed.thumbnail_key,removed.context_key])if(key)await this.storage.removeClientObject(key,AbortSignal.timeout(60000)).catch(()=>{});
 }
}

/** Passes the upload through unchanged while writing the same bytes to a local file. */
async function* copyTo(source:AsyncIterable<Uint8Array>,path:string){
 const file=createWriteStream(path);
 try{
  for await(const chunk of source){if(!file.write(chunk))await once(file,'drain');yield chunk;}
  file.end();await finished(file);
 }catch(error){file.destroy();throw error;}
}
