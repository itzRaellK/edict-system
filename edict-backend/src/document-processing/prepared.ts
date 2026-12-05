import {createHash,randomUUID} from 'node:crypto';
import type pg from 'pg';
import type {Actor} from '../contracts.js';
import {ServiceError} from '../errors.js';
import {executionSettings} from '../settings.js';
import type {DocumentArchive} from './archive.js';
import type {TemporaryDocuments} from './temporary.js';

export interface PreparedDocument {
  id:string;
  name:string;
  bytes:number;
  sha256:string;
  sourcePages:number[];
  saved?:boolean;
  clientDocument?:boolean;
}

export interface PreparedBatchLocator {
  conversationId:string;
  requestId:string;
}
export interface PreparedDocumentLocator extends PreparedBatchLocator {
  id:string;
}
export interface PreparedBatchResult {
  archivedIds:string[];
  expiredIds:string[];
  failedIds:string[];
}

const hash=(bytes:Buffer)=>createHash('sha256').update(bytes).digest('hex');
const key=(actorId:string,id:string)=>actorId+'/'+id+'.pdf';

export class PreparedDocuments {
  constructor(private readonly database:pg.Pool,private readonly files:TemporaryDocuments){}

  async stage(actor:Actor,documents:readonly {name:string;bytes:Buffer;sourcePages:number[]}[],signal:AbortSignal){
    const staged:PreparedDocument[]=[];
    try{
      for(const document of documents){
        signal.throwIfAborted();
        const id=randomUUID();
        await this.files.put(key(actor.id,id),document.bytes);
        staged.push({id,name:document.name,bytes:document.bytes.length,sha256:hash(document.bytes),sourcePages:document.sourcePages});
      }
      return staged;
    }catch(error){
      await Promise.allSettled(staged.map(document=>this.files.remove(key(actor.id,document.id))));
      throw error;
    }
  }

  async list(actor:Actor,{conversationId,requestId}:PreparedBatchLocator,id?:string){
    const {rows}=await this.database.query<{document:PreparedDocument}>(`
      SELECT item.document||jsonb_build_object('saved',v.original_file_id IS NOT NULL,
        'clientDocument',coalesce(m.response->'reply'->>'preparedDestination'='client_documents',false)) AS document
      FROM sophia.messages m JOIN sophia.conversations c ON c.id=m.conversation_id
      CROSS JOIN LATERAL jsonb_array_elements(m.response->'reply'->'preparedDocuments') item(document)
      LEFT JOIN documents.document_overview v ON v.id=(item.document->>'id')::uuid AND v.owner_id=$2
        AND v.sha256=item.document->>'sha256' AND v.retention='archive'
      WHERE c.id=$1 AND c.owner_id=$2 AND c.status='active' AND m.request_id=$3
        AND m.role='assistant' AND m.status='active'
        AND ($4::text IS NULL OR item.document->>'id'=$4)`,
    [conversationId,actor.id,requestId,id??null]);
    return rows.map(row=>row.document);
  }

  async locate(actor:Actor,locator:PreparedDocumentLocator){
    const [document]=await this.list(actor,locator,locator.id);
    if(!document)throw new ServiceError('document_not_found',404);
    return document;
  }

  async send(actor:Actor,document:PreparedDocument,archive:Pick<DocumentArchive,'send'>,signal:AbortSignal){
    signal.throwIfAborted();
    if(document.clientDocument)throw new ServiceError('client_document_destination_required',409);
    if(document.saved)return;
    const bytes=await this.read(actor,document);
    await archive.send(actor,document.id,{name:document.name,bytes},signal);
  }

  async sendBatch(actor:Actor,locator:PreparedBatchLocator,archive:Pick<DocumentArchive,'send'>,signal:AbortSignal,authorize?:()=>Promise<void>){
    signal.throwIfAborted();
    await authorize?.();
    const documents=await this.list(actor,locator);
    if(!documents.length)throw new ServiceError('document_not_found',404);
    if(documents.some(document=>document.clientDocument))throw new ServiceError('client_document_destination_required',409);
    const result:PreparedBatchResult={archivedIds:[],expiredIds:[],failedIds:[]};
    for(const document of documents){
      await authorize?.();
      try{
        await this.send(actor,document,archive,signal);
        result.archivedIds.push(document.id);
      }catch(error){
        signal.throwIfAborted();
        if(error instanceof ServiceError&&error.code==='access_denied')throw error;
        if(error instanceof ServiceError&&error.code==='document_expired')result.expiredIds.push(document.id);
        else result.failedIds.push(document.id);
      }
    }
    return result;
  }

  async read(actor:Actor,document:PreparedDocument){
    const bytes=await this.files.get(key(actor.id,document.id),executionSettings.documents.retentionMs);
    if(bytes.length!==document.bytes||hash(bytes)!==document.sha256)throw new ServiceError('storage_integrity_failed');
    return bytes;
  }


  async forDeletion(actor:Actor,scope:{conversationIds?:readonly string[];folderId?:string}){
    const {rows}=await this.database.query<{id:string}>(`
      SELECT item.document->>'id' AS id
      FROM sophia.messages m JOIN sophia.conversations c ON c.id=m.conversation_id
      CROSS JOIN LATERAL jsonb_array_elements(m.response->'reply'->'preparedDocuments') item(document)
      WHERE c.owner_id=$1 AND c.status='active' AND m.status='active' AND m.role='assistant'
        AND (c.id=ANY($2::uuid[]) OR c.folder_id=$3::uuid)`,[actor.id,scope.conversationIds??[],scope.folderId??null]);
    return rows.map(row=>row.id);
  }

  async remove(actor:Actor,ids:readonly string[]){
    await Promise.all(ids.map(id=>this.files.remove(key(actor.id,id))));
  }
}
