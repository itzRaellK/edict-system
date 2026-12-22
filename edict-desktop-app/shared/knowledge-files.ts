/**
 * Reference files of a training or an instruction (memories have no attachments): up to 10 PDF or DOCX files per
 * record, up to 10 MB each (docs/application/20-memorias-e-treinamentos.md). The page names the record; the main
 * process sends the file.
 */
export type KnowledgeRef={trainingId:string}|{instructionId:string};
export type KnowledgeFileState='reading'|'ready'|'failed';
export interface KnowledgeFile {id:string;name:string;mimeType:string;byteSize:number;state:KnowledgeFileState;createdAt:string}
export type KnowledgeResult<T>={ok:true;data:T}|{ok:false;code:string};
export const KNOWLEDGE_MAX_FILES=10,KNOWLEDGE_MAX_BYTES=10*1024*1024,KNOWLEDGE_EXTENSIONS=['pdf','docx'] as const;
export interface KnowledgeFilesBridge {
  list(input:KnowledgeRef):Promise<KnowledgeResult<KnowledgeFile[]>>;
  /** The page passes the File; the preload turns it into its path on disk. replaces: id of the file it takes the place of. */
  upload(input:KnowledgeRef&{documentId:string;file:File;replaces?:string}):Promise<KnowledgeResult<KnowledgeFile>>;
  remove(input:KnowledgeRef&{documentId:string}):Promise<KnowledgeResult<null>>;
}
export const knowledgeUuid=(value:unknown):value is string=>typeof value==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
/** The record named by the input, checked in the main process: exactly one of trainingId and instructionId. */
export function knowledgeRef(value:Record<string,unknown>):KnowledgeRef|null{
  const training=value.trainingId,instruction=value.instructionId;
  if(knowledgeUuid(training)&&instruction===undefined)return {trainingId:training};
  if(knowledgeUuid(instruction)&&training===undefined)return {instructionId:instruction};
  return null;
}
export const knowledgeQuery=(ref:KnowledgeRef)=>'trainingId' in ref?'trainingId='+ref.trainingId:'instructionId='+ref.instructionId;
