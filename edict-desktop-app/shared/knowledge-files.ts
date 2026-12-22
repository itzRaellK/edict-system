/**
 * Reference files of a memory (personal or office) or of a training: up to 10 PDF or DOCX files per record, up to 10 MB
 * each (docs/application/20-memorias-e-treinamentos.md). The page names the record; the main process sends the file.
 */
export type KnowledgeTarget={memoryId:string}|{trainingId:string};
export type KnowledgeFileState='reading'|'ready'|'failed';
export interface KnowledgeFile {id:string;name:string;mimeType:string;byteSize:number;state:KnowledgeFileState;createdAt:string}
export type KnowledgeResult<T>={ok:true;data:T}|{ok:false;code:string};
export const KNOWLEDGE_MAX_FILES=10,KNOWLEDGE_MAX_BYTES=10*1024*1024,KNOWLEDGE_EXTENSIONS=['pdf','docx'] as const;
export interface KnowledgeFilesBridge {
  list(input:{target:KnowledgeTarget}):Promise<KnowledgeResult<KnowledgeFile[]>>;
  /** The page passes the File; the preload turns it into its path on disk. replaces: id of the file it takes the place of. */
  upload(input:{target:KnowledgeTarget;documentId:string;file:File;replaces?:string}):Promise<KnowledgeResult<KnowledgeFile>>;
  remove(input:{target:KnowledgeTarget;documentId:string}):Promise<KnowledgeResult<null>>;
}
const uuid=(value:unknown):value is string=>typeof value==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
/** The record, checked in the main process before anything goes to the backend. */
export function knowledgeTarget(value:unknown):KnowledgeTarget|null{
  if(!value||typeof value!=='object'||Array.isArray(value))return null;
  const keys=Object.keys(value),record=value as Record<string,unknown>;
  if(keys.length!==1)return null;
  if(keys[0]==='memoryId'&&uuid(record.memoryId))return {memoryId:record.memoryId};
  if(keys[0]==='trainingId'&&uuid(record.trainingId))return {trainingId:record.trainingId};
  return null;
}
export const knowledgeUuid=uuid;
