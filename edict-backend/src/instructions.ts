import type pg from 'pg';
import {z} from 'zod';
import type {AgentTool} from './agents/agent.js';
import type {ObjectStore} from './integrations/backblaze.js';
import type {Actor} from './contracts.js';
import {ServiceError,publicError} from './errors.js';
import {withSession} from './record-management.js';

/**
 * Instructions for the agents (sophia.instructions, docs/application/20-memorias-e-treinamentos.md): only the text, with
 * no title and no link to an agent; the files go through knowledge-files.ts. Reads are of the backend role; writes are
 * direct in the table, in the session of the person (RLS, metadata and audit by trigger). Delete inactivates.
 * Every agent reads them with find_instruction (context cards) and read_instruction (text and files, in parts).
 */
export interface InstructionRow {id:string;notes:string|null;files:number;updatedAt:string}
export interface InstructionDetail {id:string;notes:string|null;revision:string}

const PAGE=100,PART=6000;
const readRequest=z.object({
 id:z.uuid().describe('Identificador da instrução retornado por find_instruction.'),
 offset:z.number().int().nonnegative().describe('Comece em 0 e use o próximo offset para continuar a leitura.'),
}).strict();
const searchPattern=(search:string)=>'%'+search.trim().replace(/[\\%_]/g,'\\$&')+'%';
const label=(text:string|null)=>{const line=(text??'').trim().split('\n')[0]!.trim();return line?(line.length>80?line.slice(0,79).trimEnd()+'…':line):'Instrução';};
export class Instructions {
 constructor(private readonly database:pg.Pool,private readonly store?:Pick<ObjectStore,'get'>){}
 async list(_actor:Actor,offset=0,search=''){
  const term=search.trim();
  const {rows}=await this.database.query(`SELECT i.id,left(i.notes,240) AS notes,i.updated_at,
     (SELECT count(*)::int FROM documents.knowledge_documents kd WHERE kd.instruction_id=i.id AND kd.status='active') AS files
    FROM sophia.instructions i WHERE i.status='active' AND ($1='' OR strpos(lower(coalesce(i.notes,'')),lower($1))>0)
    ORDER BY i.updated_at DESC,i.id DESC LIMIT ${PAGE+1} OFFSET $2`,[term,offset]);
  return {items:rows.slice(0,PAGE).map(row=>({id:row.id,notes:row.notes,files:row.files,updatedAt:new Date(row.updated_at).toISOString()}) satisfies InstructionRow),
   nextOffset:rows.length>PAGE?offset+PAGE:null};
 }
 async get(_actor:Actor,id:string):Promise<InstructionDetail>{
  const {rows:[row]}=await this.database.query(`SELECT id,notes,to_jsonb(updated_at)#>>'{}' AS revision FROM sophia.instructions WHERE id=$1 AND status='active'`,[id]);
  if(!row)throw new ServiceError('instruction_not_found',404);
  return {id:row.id,notes:row.notes,revision:row.revision};
 }
 async create(actor:Actor,input:{id:string;notes:string|null}){
  return withSession(this.database,actor,async db=>{
   const {rows:[row]}=await db.query<{updated_at:Date}>('INSERT INTO sophia.instructions(id,notes) VALUES($1,$2) ON CONFLICT(id) DO NOTHING RETURNING updated_at',[input.id,input.notes]);
   if(!row)throw new ServiceError('instruction_conflict',409);
   return {id:input.id,updatedAt:row.updated_at.toISOString()};
  }).catch(error=>{throw publicError(error);});
 }
 /** Changes the text only if nobody changed it since it was opened (revision = updated_at). */
 async edit(actor:Actor,id:string,input:{notes:string|null;revision:string}){
  return withSession(this.database,actor,async db=>{
   const {rows:[row]}=await db.query<{updated_at:Date}>(`UPDATE sophia.instructions SET notes=$2 WHERE id=$1 AND status='active' AND updated_at=$3::timestamptz RETURNING updated_at`,[id,input.notes,input.revision]);
   if(!row){
    const {rows}=await db.query('SELECT 1 FROM sophia.instructions WHERE id=$1 AND status=$2',[id,'active']);
    throw new ServiceError(rows.length?'instruction_conflict':'instruction_not_found',rows.length?409:404);
   }
   return {updatedAt:row.updated_at.toISOString()};
  }).catch(error=>{throw publicError(error);});
 }
 async remove(actor:Actor,id:string){
  await withSession(this.database,actor,async db=>{
   const {rowCount}=await db.query(`UPDATE sophia.instructions SET status='inactive' WHERE id=$1 AND status='active'`,[id]);
   if(!rowCount)throw new ServiceError('instruction_not_found',404);
  }).catch(error=>{throw publicError(error);});
 }
 /** The full text an agent reads: the instruction and the extracted text of each file already read. */
 private async fullText(id:string,signal?:AbortSignal){
  const {rows:[row]}=await this.database.query('SELECT notes FROM sophia.instructions WHERE id=$1 AND status=$2',[id,'active']);
  if(!row)throw new ServiceError('instruction_not_found',404);
  const files=(await this.database.query(`SELECT d.name,d.extracted_key,d.processing_state FROM documents.knowledge_documents kd JOIN documents.documents d ON d.id=kd.document_id
    WHERE kd.instruction_id=$1 AND kd.status='active' ORDER BY kd.created_at,kd.id`,[id])).rows;
  const parts=[row.notes??''];
  for(const file of files){
   let text='(arquivo ainda sem leitura)';
   if(file.processing_state==='ready'&&file.extracted_key&&this.store){
    try{
     const manifest=JSON.parse((await this.store.get(file.extracted_key,signal)).toString()) as {units?:{label?:string;text?:string}[]};
     text=(manifest.units??[]).map(unit=>(unit.label?unit.label+'\n':'')+(unit.text??'')).join('\n\n')||text;
    }catch{text='(leitura do arquivo indisponível agora)';}
   }
   parts.push(`# Arquivo: ${file.name}\n${text}`);
  }
  return {text:parts.filter(Boolean).join('\n\n'),label:label(row.notes)};
 }
 readTools():AgentTool[]{
  return [
   {
    id:'find_instruction',effect:'read',
    description:'Buscar as instruções do escritório (como fazer o trabalho: redação, textos fixos, critérios de leitura e qualidade) pelo assunto do pedido. Devolve a ficha de cada uma (do que trata e quando usar); escolha pela ficha e use read_instruction para ler a que serve. Instrução orienta e nunca é prova.',
    run:async(query:string)=>{
     const terms=query.trim();
     const rows=(await this.database.query(`SELECT i.id,i.notes,coalesce(i.context,left(i.notes,300)) AS about,
       (SELECT array_agg(d.name ORDER BY kd.created_at) FROM documents.knowledge_documents kd JOIN documents.documents d ON d.id=kd.document_id WHERE kd.instruction_id=i.id AND kd.status='active') AS files
      FROM sophia.instructions i WHERE i.status='active'
       AND ($1='' OR i.notes ILIKE $2 OR i.context ILIKE $2
        OR to_tsvector('portuguese',coalesce(i.context,'')||' '||coalesce(i.notes,'')) @@ plainto_tsquery('portuguese',$1))
      ORDER BY i.updated_at DESC,i.id LIMIT 21`,[terms,searchPattern(terms)])).rows;
     const items=rows.slice(0,20).map(row=>({id:row.id,label:label(row.notes),about:row.about,files:row.files??[]}));
     return {text:JSON.stringify({items,complete:rows.length<=20}),
      sources:items.length?items.map(item=>({id:'instruction:'+item.id,label:item.label})):[{id:'instruction:catalog',label:'Pesquisa de instruções'}]};
    },
   },
   {
    id:'read_instruction',effect:'read',requestSchema:readRequest,
    description:'Ler uma instrução, com o texto dos seus arquivos, em partes. Use a referência de find_instruction e continue pelo próximo offset quando precisar.',
    run:async(request:unknown)=>{
     let value:unknown=request;
     if(typeof request==='string'){try{value=JSON.parse(request);}catch{throw new ServiceError('invalid_request',400);}}
     const parsed=readRequest.safeParse(value);
     if(!parsed.success)throw new ServiceError('invalid_request',400);
     const {id,offset}=parsed.data,{text,label:name}=await this.fullText(id);
     if(offset>text.length)throw new ServiceError('invalid_request',400);
     const content=text.slice(offset,offset+PART),nextOffset=offset+PART<text.length?offset+PART:null;
     return {text:JSON.stringify({id,content,offset,totalCharacters:text.length,nextOffset}),sources:[{id:'instruction:'+id,label:name}]};
    },
   },
  ];
 }
}
