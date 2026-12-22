/**
 * Reference files of a training (the instructions will use the same when they come; memories have no attachments):
 * up to 10 PDF or DOCX files per training, up to 10 MB each (docs/application/20-memorias-e-treinamentos.md).
 * The page names the training; the main process sends the file.
 */
export type KnowledgeFileState='reading'|'ready'|'failed';
export interface KnowledgeFile {id:string;name:string;mimeType:string;byteSize:number;state:KnowledgeFileState;createdAt:string}
export type KnowledgeResult<T>={ok:true;data:T}|{ok:false;code:string};
export const KNOWLEDGE_MAX_FILES=10,KNOWLEDGE_MAX_BYTES=10*1024*1024,KNOWLEDGE_EXTENSIONS=['pdf','docx'] as const;
export interface KnowledgeFilesBridge {
  list(input:{trainingId:string}):Promise<KnowledgeResult<KnowledgeFile[]>>;
  /** The page passes the File; the preload turns it into its path on disk. replaces: id of the file it takes the place of. */
  upload(input:{trainingId:string;documentId:string;file:File;replaces?:string}):Promise<KnowledgeResult<KnowledgeFile>>;
  remove(input:{trainingId:string;documentId:string}):Promise<KnowledgeResult<null>>;
}
export const knowledgeUuid=(value:unknown):value is string=>typeof value==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
