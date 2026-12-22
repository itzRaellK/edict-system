import {createHash} from 'node:crypto';
import type pg from 'pg';
import type {MultipartFile} from '@fastify/multipart';
import {z} from 'zod';
import type {Actor} from './contracts.js';
import {ServiceError,publicError} from './errors.js';
import type {ObjectStore,StoredObject} from './integrations/backblaze.js';
import {inspectFile} from './document-processing/extract.js';
import type {DocumentArchive} from './document-processing/archive.js';
import type {ModelProvider} from './agents/provider.js';
import {readWithRetry} from './document-processing/reading.js';
import {AGENTS} from './agents/catalog.js';
import {runAgent} from './agents/agent.js';
import {agentIdentity} from './agents/definition.js';
import {withUsage} from './ai-usage.js';
import {executionSettings} from './settings.js';

/**
 * Reference files of a memory (personal or office) or of a training (docs/application/20-memorias-e-treinamentos.md):
 * up to 10 PDF or DOCX files per record, up to 10 MB each. The original and the extracted text stay in Backblaze
 * (ai/materials/{document}/); the database keeps the link (documents.knowledge_documents) and the record's context card.
 * Writes go only through the executor functions, which check who may change the record and the limit of 10.
 */
export type KnowledgeTarget={memoryId:string;trainingId?:undefined}|{trainingId:string;memoryId?:undefined};
export interface KnowledgeContextTask {actorId:string;authId:string;memoryId:string|null;trainingId:string|null}
export interface KnowledgeFile {id:string;name:string;mimeType:string;byteSize:number;state:'reading'|'ready'|'failed';createdAt:string}

const MAX_FILES=10,ACCEPTED:Record<string,true>={pdf:true,docx:true};
const ids=(target:KnowledgeTarget)=>[target.memoryId??null,target.trainingId??null] as const;

export class KnowledgeFiles {
 constructor(private readonly database:pg.Pool,private readonly store:ObjectStore,private readonly enqueue:(task:KnowledgeContextTask)=>Promise<void>){}
 /** The record must be one the person may see: a personal memory only by its owner. */
 private async checkAccess(actor:Actor,target:KnowledgeTarget){
  const {rows}=target.memoryId
   ?await this.database.query('SELECT 1 FROM sophia.memories WHERE id=$1 AND status=$3 AND (scope=$4 OR owner_id=$2)',[target.memoryId,actor.id,'active','organization'])
   :await this.database.query('SELECT 1 FROM sophia.trainings WHERE id=$1 AND status=$2',[target.trainingId,'active']);
  if(!rows.length)throw new ServiceError(target.memoryId?'memory_not_found':'training_not_found',404);
 }
 async list(actor:Actor,target:KnowledgeTarget):Promise<KnowledgeFile[]>{
  await this.checkAccess(actor,target);
  const [memoryId,trainingId]=ids(target);
  const {rows}=await this.database.query(`SELECT d.id,d.name,d.mime_type,d.byte_size,d.processing_state,kd.created_at FROM documents.knowledge_documents kd
    JOIN documents.documents d ON d.id=kd.document_id
    WHERE kd.status='active' AND kd.memory_id IS NOT DISTINCT FROM $1 AND kd.training_id IS NOT DISTINCT FROM $2
    ORDER BY kd.created_at,kd.id LIMIT ${MAX_FILES}`,[memoryId,trainingId]);
  return rows.map(row=>({id:row.id,name:row.name,mimeType:row.mime_type,byteSize:Number(row.byte_size),
   state:row.processing_state==='ready'?'ready':row.processing_state==='failed'?'failed':'reading',createdAt:new Date(row.created_at).toISOString()}));
 }
 /** Stores the file in Backblaze, links it to the record (replacing another one when asked) and starts the reading. */
 async upload(actor:Actor,target:KnowledgeTarget,part:MultipartFile,documentId:string,replaces?:string):Promise<KnowledgeFile>{
  const extension=part.filename.toLowerCase().split('.').at(-1)??'';
  if(!ACCEPTED[extension]){part.file.resume();throw new ServiceError('document_type_not_supported',400);}
  const chunks:Buffer[]=[];let size=0;
  for await(const value of part.file){size+=value.length;if(size>executionSettings.documents.maxFileBytes)throw new ServiceError('document_too_large',413);chunks.push(Buffer.from(value));}
  if(part.file.truncated)throw new ServiceError('document_too_large',413);
  const bytes=Buffer.concat(chunks),{mime}=inspectFile(part.filename,bytes),hash=createHash('sha256').update(bytes).digest('hex');
  await this.checkAccess(actor,target);
  const [memoryId,trainingId]=ids(target);
  if(!replaces){
   const {rows}=await this.database.query(`SELECT count(*)::int AS total FROM documents.knowledge_documents WHERE status='active'
     AND memory_id IS NOT DISTINCT FROM $1 AND training_id IS NOT DISTINCT FROM $2`,[memoryId,trainingId]);
   if(rows[0].total>=MAX_FILES)throw new ServiceError('knowledge_files_limit',409);
  }
  const key='ai/materials/'+documentId+'/original.'+extension;
  let stored:StoredObject|undefined;
  try{
   stored=await this.store.put(key,bytes,mime,AbortSignal.timeout(120000));
   await this.database.query('SELECT documents.save_knowledge_upload($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)',
    [actor.authId,actor.id,documentId,memoryId,trainingId,part.filename,mime,bytes.length,hash,key,stored.id,replaces??null]);
  }catch(error){
   // Only an object created by this call is removed: a retry of the same file keeps the one already linked.
   if(stored?.created)await this.store.remove?.(stored).catch(()=>{});
   throw publicError(error);
  }
  await this.refresh(actor,target);
  return {id:documentId,name:part.filename,mimeType:mime,byteSize:bytes.length,state:'reading',createdAt:new Date().toISOString()};
 }
 async remove(actor:Actor,target:KnowledgeTarget,documentId:string){
  const [memoryId,trainingId]=ids(target);
  try{await this.database.query('SELECT documents.remove_knowledge_document($1,$2,$3,$4,$5)',[actor.authId,actor.id,documentId,memoryId,trainingId]);}
  catch(error){throw publicError(error);}
  await this.refresh(actor,target);
 }
 /** The text or the files changed: the context card is made again in the background (never blocks the save). */
 async refresh(actor:Pick<Actor,'id'|'authId'>,target:KnowledgeTarget){
  const [memoryId,trainingId]=ids(target);
  await this.enqueue({actorId:actor.id,authId:actor.authId,memoryId,trainingId}).catch(error=>{
   console.warn(JSON.stringify({event:'knowledge.context.enqueue_failed',reason:publicError(error).code}));
  });
 }
}

const contextSchema=z.object({context:z.string().min(1).max(2000)}).strict();
const CONTEXT_RULES=`Você escreve a ficha de contexto de um registro de conhecimento do escritório (memória ou treinamento).
A ficha é lida pelos agentes para decidir se o registro serve ao pedido; o texto integral continua disponível para leitura.
Escreva em texto puro, objetivo e explicativo, até 2.000 caracteres: do que trata, quando usar, o que pede e o que cada arquivo acrescenta (pelo nome).
Não repita o conteúdo, não invente o que não está no texto nem nos arquivos e não use markdown, listas com símbolos ou JSON dentro do texto.
Arquivo sem leitura disponível aparece só pelo nome: diga isso, sem supor o conteúdo.`;

/**
 * Worker side: reads the files of the record that are still unread (as their uploader) and writes the context card,
 * only when the set (text + active files) changed. If it changes while the card is made, it is made again.
 */
export class KnowledgeContext {
 constructor(private readonly database:pg.Pool,private readonly archive:Pick<DocumentArchive,'process'>,private readonly provider:ModelProvider){}
 async run(task:KnowledgeContextTask,signal:AbortSignal){
  const actor:Actor={id:task.actorId,authId:task.authId,name:'',role:''};
  return withUsage('knowledge',{actorId:task.actorId},()=>runAgent(AGENTS.document_reading,task.memoryId??task.trainingId,async()=>{
   for(let attempt=0;attempt<3;attempt++){
    const record=await this.record(task);
    if(!record)return;
    // Files sent by this person and not read yet; files of other people are read by their own job.
    for(const file of record.files)if(file.owner_id===actor.id&&!['ready','failed'].includes(file.processing_state)){
     await this.archive.process(actor,file.id,signal).catch(error=>{signal.throwIfAborted();console.warn(JSON.stringify({event:'knowledge.file.read_failed',document:file.id,reason:publicError(error).code}));});
    }
    const current=await this.record(task);
    if(!current||current.contextHash===current.hash)return;
    const files=current.files.map(file=>({nome:file.name,leitura:file.processing_state==='ready'?{tipo:file.analysis?.kind??null,resumo:file.analysis?.summary??null,pontos:(file.analysis?.points??[]).slice(0,12)}:null}));
    const response=await readWithRetry(this.provider,{model:executionSettings.agents.flows.knowledgeContext,instructions:agentIdentity(AGENTS.document_reading)+'\n'+CONTEXT_RULES,
     input:[{role:'user',content:JSON.stringify({tipo:current.kind,nome:current.title,texto:current.text.slice(0,24000),arquivos:files})}],
     schema:contextSchema,schemaName:'knowledge_context',maxOutputTokens:1500,signal});
    let context:string;
    try{context=contextSchema.parse(JSON.parse(response.text)).context;}catch{throw new ServiceError('invalid_model_response',502);}
    // Saved or not, the next turn checks the set again: a change while the card was made (which joined this job) is covered.
    await this.database.query('SELECT sophia.save_knowledge_context($1,$2,$3,$4)',[task.memoryId,task.trainingId,context,current.hash]);
   }
  }));
 }
 private async record(task:KnowledgeContextTask){
  const base=task.memoryId
   ?await this.database.query(`SELECT CASE WHEN scope='personal' THEN 'Memória pessoal' ELSE 'Memória do escritório' END AS kind,NULL AS title,content AS text,context_hash FROM sophia.memories WHERE id=$1 AND status='active'`,[task.memoryId])
   :await this.database.query(`SELECT 'Treinamento' AS kind,title,understanding AS text,context_hash FROM sophia.trainings WHERE id=$1 AND status='active'`,[task.trainingId]);
  if(!base.rows[0])return null;
  const files=await this.database.query(`SELECT d.id,d.owner_id,d.name,d.processing_state,d.analysis FROM documents.knowledge_documents kd JOIN documents.documents d ON d.id=kd.document_id
    WHERE kd.status='active' AND kd.memory_id IS NOT DISTINCT FROM $1 AND kd.training_id IS NOT DISTINCT FROM $2 ORDER BY kd.created_at,kd.id`,[task.memoryId,task.trainingId]);
  const hash=(await this.database.query<{hash:string}>('SELECT documents.knowledge_hash($1,$2) AS hash',[task.memoryId,task.trainingId])).rows[0]!.hash;
  const row=base.rows[0];
  return {kind:row.kind as string,title:row.title as string|null,text:row.text as string,contextHash:row.context_hash as string|null,hash,files:files.rows};
 }
}
