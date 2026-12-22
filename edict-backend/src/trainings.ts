import type pg from 'pg';
import {z} from 'zod';
import type {Actor,RunInput,Usage} from './contracts.js';
import type {ModelProvider} from './agents/provider.js';
import type {DocumentArchive} from './document-processing/archive.js';
import type {AgentTool} from './agents/agent.js';
import {ServiceError,publicError} from './errors.js';
import {executionSettings} from './settings.js';

/**
 * Trainings (sophia.trainings): internal training for people, which the Sophia uses to teach and answer "how do I do X?".
 * Only the procedure (no title, doubts or copy of the source since 22/12/2026); the files go through knowledge-files.ts and
 * the context card (context) says what it is about. The agents do not work from trainings: they read the instructions.
 */
const preparedContent=z.object({content:z.string().min(1)}).strict();
const safeSource='Use o material fornecido como fonte de dados. Preserve condições, exceções e siglas, sem inventar regras ou inserir credenciais. Escreva em português brasileiro.';
type CatalogState='confirmed'|'pending';
const searchPattern=(search:string)=>'%'+search.trim().replace(/[\\%_]/g,'\\$&')+'%';
/** How a training is named where it has no title: the start of its text. */
export const trainingLabel=(text:string)=>{const line=text.trim().split('\n')[0]!.trim();return line.length>80?line.slice(0,79).trimEnd()+'…':line||'Treinamento';};
const catalogReadRequest=z.object({
 id:z.uuid().describe('Identificador do treinamento retornado pela busca.'),
 offset:z.number().int().nonnegative().describe('Comece em 0 e use o próximo offset para continuar a leitura.'),
}).strict();

function parseCatalogRead(request:unknown){
 let value:unknown=request;
 if(typeof request==='string'){
  try{value=JSON.parse(request);}catch{throw new ServiceError('invalid_request',400);}
 }
 const parsed=catalogReadRequest.safeParse(value);
 if(!parsed.success)throw new ServiceError('invalid_request',400);
 return parsed.data;
}

function transposedSearchTerms(query:string){
 const words=[...new Set(query.toLowerCase().match(/\p{L}+/gu)??[])];
 const variants=new Set<string>();
 for(const word of words.filter(word=>word.length>=5&&word.length<=32).slice(0,12)){
  for(let i=0;i<word.length-1;i++){
   if(word[i]===word[i+1])continue;
   variants.add(word.slice(0,i)+word[i+1]+word[i]+word.slice(i+2));
  }
 }
 return [...variants].join(' ');
}

export class Trainings {
 constructor(private readonly database:pg.Pool,private readonly provider:ModelProvider){}
 async list(_actor:Actor,offset=0,search='',state?:CatalogState){
  const {rows}=await this.database.query(`
   SELECT id,left(understanding,240) AS preview,updated_at,published
   FROM sophia.trainings_overview WHERE understanding ILIKE $1
    AND ($2::text IS NULL OR published=($2='confirmed'))
   ORDER BY updated_at DESC,id DESC LIMIT 101 OFFSET $3
  `,[searchPattern(search),state??null,offset]);
  return {
   items:rows.slice(0,100).map(row=>({id:row.id,preview:row.preview,published:row.published,updatedAt:new Date(row.updated_at).toISOString()})),
   nextOffset:rows.length>100?offset+100:null,
  };
 }
 async edit(actor:Actor,id:string,input:{content:string;revision:string}){
  try{
   const {rows:[row]}=await this.database.query<{updated_at:Date}>(`SELECT sophia.edit_training($1,$2,$3,$4,$5) AS updated_at`,
    [actor.authId,actor.id,id,input.content,input.revision]);
   return {updatedAt:row.updated_at.toISOString()};
  }catch(error){throw publicError(error);}
 }
 async create(actor:Actor,input:{id:string;content:string}){
  try{
   const {rows:[row]}=await this.database.query<{updated_at:Date}>(`SELECT sophia.create_training($1,$2,$3,$4,'{}'::uuid[],NULL) AS updated_at`,
    [actor.authId,actor.id,input.id,input.content]);
   return {id:input.id,updatedAt:row.updated_at.toISOString()};
  }catch(error){throw publicError(error);}
 }
 async remove(actor:Actor,id:string){
  try{await this.database.query('SELECT sophia.remove_training($1,$2,$3)',[actor.authId,actor.id,id]);}
  catch(error){throw publicError(error);}
 }
 async get(_actor:Actor,id:string,includePublished=false){
  const {rows:[row]}=await this.database.query<TrainingSnapshot&{revision:string}>(`
   SELECT t.id,t.published_at IS NOT NULL AS published,to_jsonb(t.updated_at)#>>'{}' AS revision,t.understanding
   FROM sophia.trainings t
   WHERE t.id=$1 AND t.status='active'
  `,[id]);
  if(!row)throw new ServiceError('training_not_found',404);
  const {revision,...snapshot}=row;
  return includePublished?{...snapshot,revision}:snapshot;
 }
 /** The procedure from the chosen messages and attachments; the attachments become the training's files when confirmed. */
 async prepareTeaching(actor:Actor,input:RunInput,archive:Pick<DocumentArchive,'sources'>,signal:AbortSignal,authorize:()=>Promise<void>,messages:readonly {id:string;text:string}[]=[]){
  const documentIds=[...input.documentIds??[]];
  const sources=await archive.sources(actor,documentIds,signal);
  for(const message of [...messages,...(input.message.trim()?[{id:input.requestId,text:input.message}]:[])]){
   if(message.text.trim())sources.push({id:'message:'+message.id,name:'Mensagem da conversa',coverage:'full',issues:[],units:[{label:'Texto',text:message.text}]});
  }
  const segments=sources.flatMap(source=>source.units.flatMap((unit:{label:string;text:string})=>{
   const parts=[];
   for(let start=0;start<unit.text.length;start+=16000)parts.push({name:source.name,unit:unit.label,text:unit.text.slice(start,start+16000),coverage:source.coverage});
   return parts;
  }));
  if(!segments.length)throw new ServiceError('invalid_request',400);
  const instructions='Organize um treinamento único, com o procedimento, suas seções, critérios e exceções, até 32.000 caracteres. Comece por uma linha curta que diga do que ele trata. Se algo ficar em aberto, escreva no próprio texto, em uma seção de pontos a esclarecer.';
  const usage:Usage[]=[],parts:string[]=[];
  let batch:typeof segments=[],length=0;
  const prepare=async()=>{
   await authorize();
   const output=await this.provider.respond({model:executionSettings.agents.flows.trainings,instructions:instructions+' '+safeSource,
    input:[{role:'user',content:JSON.stringify(batch)}],schema:preparedContent,schemaName:'knowledge_proposal',signal,maxOutputTokens:12000});
   usage.push({model:output.model,inputTokens:output.inputTokens,outputTokens:output.outputTokens});
   try{parts.push(preparedContent.parse(JSON.parse(output.text)).content);}catch{throw new ServiceError('invalid_model_response',502);}
  };
  for(const part of segments){
   if(batch.length&&length+part.text.length>20000){await prepare();batch=[];length=0;}
   batch.push(part);length+=part.text.length;
  }
  if(batch.length)await prepare();
  return {content:parts.join('\n\n').slice(0,32000),documentIds,usage};
 }
 async reviseContent(content:string,correction:string,signal:AbortSignal,authorize:()=>Promise<void>){
  await authorize();
  const schema=z.object({content:z.string().min(1)}).strict();
  const output=await this.provider.respond({model:executionSettings.agents.flows.trainings,instructions:'Aplique a correção solicitada ao texto inteiro e preserve tudo o que não mudou. '+safeSource,
   input:[{role:'user',content:JSON.stringify({content,correction})}],schema,schemaName:'knowledge_revision',signal,maxOutputTokens:12000});
  try{return {content:schema.parse(JSON.parse(output.text)).content.slice(0,32000),usage:[{model:output.model,inputTokens:output.inputTokens,outputTokens:output.outputTokens}]};}
  catch{throw new ServiceError('invalid_model_response',502);}
 }
 async current(actor:Actor,conversationId:string){const row=(await this.database.query(`SELECT id FROM sophia.trainings WHERE source_conversation_id=$1 AND owner_id=$2 AND status='active' ORDER BY created_at DESC,id DESC LIMIT 1`,[conversationId,actor.id])).rows[0];return row?this.get(actor,row.id):null;}
 /** The Sophia's readers: search by subject (text and context card) and read in parts. */
 readTools():AgentTool[]{
  return [
   {
    id:'find_training',effect:'read',
    description:'Buscar treinamentos publicados pelo assunto. Use uma consulta curta com os termos distintivos do pedido. Os resultados trazem a ficha de cada treinamento (do que trata e quando usar); use read_training para ler o procedimento.',
    run:async(query:string)=>{
     const rows=(await this.database.query(`
      WITH search AS (
        SELECT tsvector_to_array(to_tsvector('portuguese',$2)) AS terms,
          tsvector_to_array(to_tsvector('portuguese',$3)) AS variants
      ), ranked AS (
        SELECT t.id,t.updated_at,t.understanding,coalesce(t.context,left(t.understanding,300)) AS about,
          CASE WHEN t.understanding ILIKE $1 OR t.context ILIKE $1 THEN 100 ELSE 0 END
          + 5 * (SELECT count(*) FROM unnest(s.terms) AS term WHERE term=ANY(words.context))
          + 3 * (SELECT count(*) FROM unnest(s.terms) AS term WHERE term=ANY(words.content))
          + CASE WHEN s.variants && words.context THEN 2 ELSE 0 END
          + CASE WHEN s.variants && words.content THEN 1 ELSE 0 END AS score
        FROM sophia.trainings t CROSS JOIN search s
        CROSS JOIN LATERAL (
          SELECT tsvector_to_array(to_tsvector('portuguese',coalesce(t.context,''))) AS context,
            tsvector_to_array(to_tsvector('portuguese',t.understanding)) AS content
        ) AS words
        WHERE t.status='active' AND t.published_at IS NOT NULL
      )
      SELECT id,understanding,about FROM ranked WHERE score>0
      ORDER BY score DESC,updated_at DESC,id LIMIT 21
     `,[query.trim()?searchPattern(query):null,query,transposedSearchTerms(query)])).rows;
     const items=rows.slice(0,20).map(row=>({id:row.id,label:trainingLabel(row.understanding),about:row.about}));
     return {text:JSON.stringify({items,complete:rows.length<=20}),
      sources:items.length?items.map(row=>({id:'training:'+row.id,label:row.label})):[{id:'training:catalog',label:'Pesquisa de treinamentos publicados'}]};
    },
   },
   {
    id:'read_training',effect:'read',requestSchema:catalogReadRequest,
    description:'Ler o procedimento de um treinamento publicado. Use a referência encontrada na busca e continue pelo próximo offset quando necessário.',
    run:async(request:unknown)=>{
     const {id,offset}=parseCatalogRead(request);
     const row=(await this.database.query(`
      SELECT t.id,t.understanding,t.updated_at FROM sophia.trainings t
      WHERE t.id=$1 AND t.status='active' AND t.published_at IS NOT NULL
     `,[id])).rows[0];
     if(!row)throw new ServiceError('training_not_found',404);
     const text=row.understanding as string;
     if(offset>text.length)throw new ServiceError('invalid_request',400);
     const content=text.slice(offset,offset+6000),nextOffset=offset+6000<text.length?offset+6000:null;
     return {text:JSON.stringify({id:row.id,content,offset,totalCharacters:text.length,nextOffset,revision:row.updated_at}),
      sources:[{id:'training:'+row.id,label:trainingLabel(text)}]};
    },
   },
  ];
 }
}

export interface TrainingSnapshot {
 id:string;
 published?:boolean;
 understanding:string;
}
