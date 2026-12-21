import {viewQuery,where,searchable} from './view-query.js';
import {TABLE_BATCH_SIZE} from './pagination.js';
import type {ProfileReference} from './profile.js';
import {rowQuery,saveWrite,type TableWrite} from './table-write.js';

/** Client folders: pessoais, escritorio, financeiro and one folder per case (processos/{case}). */
export type DocumentCategory='personal'|'office'|'financial'|'process';
export const documentCategories:{id:DocumentCategory;label:string}[]=[
 {id:'personal',label:'Pessoais'},{id:'office',label:'Escritório'},{id:'financial',label:'Financeiro'},{id:'process',label:'Processos'},
];
export type DocumentKind='pdf'|'image'|'video'|'audio'|'other';
export const documentKinds:{id:DocumentKind;label:string}[]=[
 {id:'pdf',label:'PDF'},{id:'image',label:'Imagens'},{id:'video',label:'Vídeos'},{id:'audio',label:'Áudios'},{id:'other',label:'Outros'},
];
export type RecordStatus='active'|'inactive';
export interface ClientDocument {
 id:string;client_id:string;category:DocumentCategory;case_id:string|null;folder_id:string|null;title:string;name:string;mime_type:string;byte_size:number;
 status:RecordStatus;created_at:string;updated_at:string;uploaded_by:ProfileReference|null;
 /** A small JPEG preview exists (images, PDFs, videos); other files show their type. */
 has_thumbnail:boolean;
}
export interface ClientCase {id:string;client_id:string;label:string;status:RecordStatus;updated_at:string;matter_type:ProfileReference|null;document_count:number}
/** A folder inside Financeiro: a name of its own, or the folder of a process (case_id), labeled as the process. */
export interface ClientFolderRow {id:string;client_id:string;case_id:string|null;label:string;status:RecordStatus;updated_at:string;document_count:number}
export interface DocumentPage {rows:ClientDocument[];nextCursor:string|null}
export interface DocumentFilters {category?:DocumentCategory;caseId?:string;/** null: only what is outside the folders of Financeiro. */folderId?:string|null;kind?:DocumentKind;search?:string}
export type DocumentFailure='denied'|'validation'|'not_found'|'conflict'|'in_use'|'too_large'|'unsupported'|'unavailable'|'failed';
export type DocumentResult<T>={ok:true;data:T}|{ok:false;code:DocumentFailure};
export interface ChosenFile {token:string;name:string;size:number}
export interface PreviewFile {name:string;mimeType:string;bytes:Uint8Array}
export interface ClientDocumentsBridge {
 list(input:{clientId:string;after?:string|null;filters?:DocumentFilters}):Promise<DocumentResult<DocumentPage>>;
 /** Documents referenced inside one case folder; the files stay in their original folder. */
 references(input:{caseId:string}):Promise<DocumentResult<DocumentPage>>;
 cases(input:{clientId:string}):Promise<DocumentResult<ClientCase[]>>;
 folders(input:{clientId:string}):Promise<DocumentResult<ClientFolderRow[]>>;
 /** Creates a folder of Financeiro (id null), with a name or for a process, or renames a named one. */
 saveFolder(input:{id:string|null;clientId:string;caseId:string|null;name:string|null}):Promise<DocumentResult<ClientFolderRow>>;
 /** Only an empty folder is deleted. */
 removeFolder(input:{id:string}):Promise<DocumentResult<null>>;
 setReference(input:{caseId:string;documentId:string;active:boolean}):Promise<DocumentResult<null>>;
 /** Opens the native file picker in the main process; the page only receives opaque tokens. */
 choose():Promise<DocumentResult<ChosenFile[]>>;
 /** Files dropped on the page, resolved to opaque tokens like the native picker. */
 dropped(files:FileList|File[]):Promise<DocumentResult<ChosenFile[]>>;
 /** Real upload progress: bytes already sent from disk to the backend. */
 onProgress(callback:(progress:{token:string;sent:number;total:number})=>void):()=>void;
 upload(input:{token:string;clientId:string;category:DocumentCategory;caseId:string|null;folderId?:string|null;title:string}):Promise<DocumentResult<ClientDocument>>;
 /** A chosen file sent as an attachment of a temporary Sophia conversation, for the treatment ("tratar e salvar"). */
 attach(input:{token:string;documentId:string;conversationId:string}):Promise<DocumentResult<{id:string}>>;
 preview(input:{id:string}):Promise<DocumentResult<PreviewFile>>;
 /** Small JPEG preview (up to 3 MB, usually tens of KB). */
 thumbnail(input:{id:string}):Promise<DocumentResult<Uint8Array>>;
 save(input:{id:string}):Promise<DocumentResult<{saved:boolean}>>;
 remove(input:{id:string}):Promise<DocumentResult<null>>;
 /** Rename (title) or move to another folder; the file is copied inside storage and the old one removed. */
 change(input:{id:string;title:string;category:DocumentCategory;caseId:string|null;folderId?:string|null}):Promise<DocumentResult<ClientDocument>>;
}

const object=(value:unknown):value is Record<string,unknown>=>!!value&&typeof value==='object'&&!Array.isArray(value);
export const uuid=(value:unknown):value is string=>typeof value==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
const text=(value:unknown,max=4096):value is string=>typeof value==='string'&&value.length<=max;
const categories=['personal','office','financial','process'];
const statuses=['active','inactive'];
const columns='id,client_id,category,case_id,title,name,mime_type,byte_size,status,created_at,updated_at,uploaded_by,has_thumbnail,folder_id';

export function documentKind(mime:string):DocumentKind {
 return mime==='application/pdf'?'pdf':mime.startsWith('image/')?'image':mime.startsWith('video/')?'video':mime.startsWith('audio/')?'audio':'other';
}
const kindFilter:Record<DocumentKind,string>={pdf:'mime_type.eq.application/pdf',image:'mime_type.like.image/*',video:'mime_type.like.video/*',audio:'mime_type.like.audio/*',
 other:'and(mime_type.neq.application/pdf,mime_type.not.like.image/*,mime_type.not.like.video/*,mime_type.not.like.audio/*)'};
export function documentListRequest(input:unknown){
 if(!object(input)||!uuid(input.clientId)||input.after!==undefined&&input.after!==null&&!uuid(input.after))return null;
 const filters=input.filters??{};if(!object(filters))return null;
 if(Object.keys(filters).some(key=>!['category','caseId','folderId','kind','search'].includes(key))||filters.category!==undefined&&!categories.includes(filters.category as string)
  ||filters.caseId!==undefined&&!uuid(filters.caseId)||filters.folderId!==undefined&&filters.folderId!==null&&!uuid(filters.folderId)||filters.kind!==undefined&&!(filters.kind as string in kindFilter)||filters.search!==undefined&&!text(filters.search,120))return null;
 const query=viewQuery('documents','client_documents',columns);where(query,'client_id',input.clientId);
 if(input.after)where(query,'id',input.after as string,'gt');
 if(filters.category)where(query,'category',filters.category as string);
 if(filters.caseId)where(query,'case_id',filters.caseId as string);
 if(filters.folderId!==undefined)where(query,'folder_id',filters.folderId as string|null);
 if(filters.kind)query.filters.push({column:'',operator:'or',value:kindFilter[filters.kind as DocumentKind]});
 if(filters.search)searchable(query,filters.search as string,['name']);
 return query;
}
export function referencesRequest(input:unknown){
 if(!object(input)||!uuid(input.caseId))return null;
 const query=viewQuery('documents','case_references',columns);where(query,'case_id',input.caseId);return query;
}
export function casesRequest(input:unknown){
 if(!object(input)||!uuid(input.clientId))return null;
 const query=viewQuery('matters','client_cases','id,client_id,label,status,updated_at,matter_type,document_count');where(query,'client_id',input.clientId);query.order=['updated_at','id'];return query;
}
const folderColumns='id,client_id,case_id,label,status,updated_at,document_count';
export function foldersRequest(input:unknown){
 if(!object(input)||!uuid(input.clientId))return null;
 const query=viewQuery('documents','client_folders',folderColumns);where(query,'client_id',input.clientId);query.order=['label','id'];return query;
}
/** A folder of Financeiro is a direct write; the database checks the client, the process and the repeated name. */
export function folderWrite(input:unknown):TableWrite|null{
 if(!object(input)||input.id!==null&&!uuid(input.id)||!uuid(input.clientId)||input.caseId!==null&&!uuid(input.caseId)||input.name!==null&&(!text(input.name,80)||!input.name.trim())
  ||(input.caseId===null)===(input.name===null)||input.id!==null&&input.name===null)return null;
 const name=typeof input.name==='string'?input.name.trim():null;
 return saveWrite('documents','folders',input.id as string|null,input.id?{name}:{client_id:input.clientId,...(name?{name}:{case_id:input.caseId})},rowQuery('documents','client_folders',folderColumns));
}
function reference(value:unknown):ProfileReference|null|undefined {
 if(value===null)return null;
 return object(value)&&uuid(value.id)&&text(value.name)?{id:value.id,name:value.name}:undefined;
}
export function clientDocument(value:unknown):ClientDocument|null {
 if(!object(value)||!uuid(value.id)||!uuid(value.client_id)||!categories.includes(value.category as string)||value.case_id!==null&&!uuid(value.case_id)||value.folder_id!==null&&!uuid(value.folder_id)
  ||!text(value.title,160)||!text(value.name,300)||!text(value.mime_type,120)||typeof value.byte_size!=='number'||!statuses.includes(value.status as string)
  ||!text(value.created_at,64)||!text(value.updated_at,64)||typeof value.has_thumbnail!=='boolean')return null;
 const by=reference(value.uploaded_by);if(by===undefined)return null;
 return {id:value.id,client_id:value.client_id,category:value.category as DocumentCategory,case_id:value.case_id as string|null,folder_id:value.folder_id as string|null,title:value.title,name:value.name,
  mime_type:value.mime_type,byte_size:value.byte_size,status:value.status as RecordStatus,created_at:value.created_at,updated_at:value.updated_at,uploaded_by:by,has_thumbnail:value.has_thumbnail};
}
export function clientCase(value:unknown):ClientCase|null {
 if(!object(value)||!uuid(value.id)||!uuid(value.client_id)||!text(value.label,200)||!statuses.includes(value.status as string)||!text(value.updated_at,64)||typeof value.document_count!=='number')return null;
 const type=reference(value.matter_type);if(type===undefined)return null;
 return {id:value.id,client_id:value.client_id,label:value.label,status:value.status as RecordStatus,updated_at:value.updated_at,matter_type:type,document_count:value.document_count};
}
export function clientFolder(value:unknown):ClientFolderRow|null {
 if(!object(value)||!uuid(value.id)||!uuid(value.client_id)||value.case_id!==null&&!uuid(value.case_id)||!text(value.label,200)||!statuses.includes(value.status as string)||!text(value.updated_at,64)||typeof value.document_count!=='number')return null;
 return {id:value.id,client_id:value.client_id,case_id:value.case_id as string|null,label:value.label,status:value.status as RecordStatus,updated_at:value.updated_at,document_count:value.document_count};
}
export function documentPage(value:unknown,limit=TABLE_BATCH_SIZE):DocumentPage|null {
 if(!Array.isArray(value)||value.length>limit)return null;
 const rows=value.map(clientDocument);
 if(!rows.every((row):row is ClientDocument=>!!row))return null;
 return {rows,nextCursor:rows.length===limit?rows.at(-1)!.id:null};
}
export function formatBytes(size:number){
 if(size<1024)return size+' B';
 const units=['KB','MB','GB'];let value=size/1024,index=0;
 while(value>=1024&&index<units.length-1){value/=1024;index++;}
 return value.toLocaleString('pt-BR',{maximumFractionDigits:value<10?1:0})+' '+units[index];
}

/**
 * File types accepted by client folders and chat attachments: the universal catalog of edict-backend/src/file-types.ts
 * (same extensions). Executables, scripts, macro-enabled Office files, web pages, SVG and private keys stay out.
 */
export const CLIENT_FILE_EXTENSIONS=[
 'pdf','jpg','jpeg','jfif','png','webp','heic','heif','avif','tif','tiff','bmp','gif','dng','cr2','nef','arw','psd','ai','eps','cdr','dwg','dxf',
 'doc','docx','dot','dotx','odt','ott','rtf','pages','wpd','xps','oxps','epub',
 'xls','xlsx','xlsb','xltx','ods','numbers','csv','tsv','ppt','pptx','pps','ppsx','odp','key',
 'txt','md','log','json','xml','ofx','ics','vcf','eml','msg','p7s','p7m','cer','crt',
 'mp3','m4a','wav','ogg','oga','opus','aac','amr','wma','flac','aif','aiff','caf','3ga',
 'mp4','m4v','mov','webm','avi','mkv','3gp','wmv','flv','mpg','mpeg','mts','m2ts','ts',
 'zip','rar','7z','tar','gz','tgz','bz2','xz',
] as const;
/** Largest file stored in a client folder or sent in the chat (2 GB). */
export const CLIENT_FILE_MAX_BYTES=2*1024*1024*1024;
/** Why a file cannot be sent, naming it; null when it is accepted. */
export function clientFileProblem(name:string,size:number):string|null{
 const extension=/\.([a-z0-9]{1,8})$/i.exec(name)?.[1]?.toLowerCase();
 if(!extension)return `${name} não tem extensão, e o tipo não pode ser identificado.`;
 if(!(CLIENT_FILE_EXTENSIONS as readonly string[]).includes(extension))return `O tipo .${extension} (${name}) não está na lista de arquivos aceitos.`;
 if(!size)return `${name} está vazio.`;
 if(size>CLIENT_FILE_MAX_BYTES)return `${name} passa de 2 GB.`;
 return null;
}
export function acceptedClientFile(name:string,size:number){
 const extension=/\.([a-z0-9]{1,8})$/i.exec(name)?.[1]?.toLowerCase();
 return !!extension&&(CLIENT_FILE_EXTENSIONS as readonly string[]).includes(extension)&&size>0&&size<=CLIENT_FILE_MAX_BYTES;
}
