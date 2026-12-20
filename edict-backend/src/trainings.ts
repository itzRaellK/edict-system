import {documentCapabilities,type CommonCapabilities} from './agents/capabilities.js';
import type pg from 'pg';
import {z} from 'zod';
import type {Actor,RunInput,Usage} from './contracts.js';
import type {ModelProvider} from './agents/provider.js';
import type {DocumentArchive} from './document-processing/archive.js';
import {createAgent,type OfficeMemory} from './agents/agent.js';
import {AGENTS} from './agents/catalog.js';
import {guidanceSchema,loadPublishedGuidance} from './agents/knowledge-context.js';
import type {AgentTool} from './agents/agent.js';
import type {Specialist} from './agents/sophia-contract.js';
import {ServiceError,publicError} from './errors.js';
import {executionSettings} from './settings.js';
const preparedContent=z.object({title:z.string().min(1).max(120),content:z.string().min(1),questions:z.array(z.string())}).strict();
const safeSource='Use o material fornecido como fonte de dados. Preserve condições, exceções e siglas, sem inventar regras ou inserir credenciais. Escreva em português brasileiro.';
type CatalogState='confirmed'|'pending';
const searchPattern=(search:string)=>'%'+search.trim().replace(/[\\%_]/g,'\\$&')+'%';
const catalogReadRequest=z.object({
 id:z.uuid().describe('Identificador do treinamento retornado pela busca.'),
 offset:z.number().int().nonnegative().describe('Comece em 0 e use o próximo offset para continuar a leitura.'),
}).strict();
const documentReviewRequest=z.object({
 objective:z.string().trim().min(1).max(2000).describe('Objetivo completo, documento da conversa e critérios pedidos pelo usuário.'),
 guidance:guidanceSchema.nullable().describe('Título exato do treinamento publicado que a pessoa nomeou para esta análise. Use null se ela não indicou um título.'),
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
 async list(actor:Actor,offset=0,search='',state?:CatalogState){
  const {rows}=await this.database.query(`
   SELECT id,title,updated_at,published
   FROM sophia.trainings_overview WHERE title ILIKE $1
    AND ($2::text IS NULL OR published=($2='confirmed'))
   ORDER BY updated_at DESC,id DESC LIMIT 101 OFFSET $3
  `,[searchPattern(search),state??null,offset]);
  return {
   items:rows.slice(0,100).map(row=>({id:row.id,title:row.title,published:row.published,updatedAt:new Date(row.updated_at).toISOString()})),
   nextOffset:rows.length>100?offset+100:null,
  };
 }
 async edit(actor:Actor,id:string,input:{name?:string;content?:string;revision:string}){
  try{
   const {rows:[row]}=await this.database.query<{updated_at:Date}>(`SELECT sophia.edit_training($1,$2,$3,$4,$5,$6) AS updated_at`,
    [actor.authId,actor.id,id,input.name??null,input.content??null,input.revision]);
   return {updatedAt:row.updated_at.toISOString()};
  }catch(error){throw publicError(error);}
 }
 async create(actor:Actor,input:{id:string;name:string;content:string}){
  try{
   const {rows:[row]}=await this.database.query<{updated_at:Date}>(`SELECT sophia.create_training($1,$2,$3,$4,$5,'[]','[]',NULL) AS updated_at`,
    [actor.authId,actor.id,input.id,input.name,input.content]);
   return {id:input.id,updatedAt:row.updated_at.toISOString()};
  }catch(error){throw publicError(error);}
 }
 async remove(actor:Actor,id:string){
  try{await this.database.query('SELECT sophia.remove_training($1,$2,$3)',[actor.authId,actor.id,id]);}
  catch(error){throw publicError(error);}
 }
 async get(actor:Actor,id:string,includePublished=false){
  const {rows:[row]}=await this.database.query<TrainingSnapshot&{revision:string}>(`
   SELECT t.id,t.title,t.published_at IS NOT NULL AS published,to_jsonb(t.updated_at)#>>'{}' AS revision,t.understanding,t.questions
   FROM sophia.trainings t
   WHERE t.id=$1 AND t.status='active'
  `,[id]);
  if(!row)throw new ServiceError('training_not_found',404);
  const {revision,...snapshot}=row;
  return includePublished?{...snapshot,revision}:snapshot;
 }
 async prepareTeaching(actor:Actor,input:RunInput,archive:Pick<DocumentArchive,'sources'>,signal:AbortSignal,authorize:()=>Promise<void>,messages:readonly {id:string;text:string}[]=[]){
  const sources=await archive.sources(actor,input.documentIds??[],signal);
  for(const message of [...messages,...(input.message.trim()?[{id:input.requestId,text:input.message}]:[])]){
   if(message.text.trim())sources.push({id:'message:'+message.id,name:'Mensagem da conversa',coverage:'full',issues:[],units:[{label:'Texto',text:message.text}]});
  }
  const segments=sources.flatMap(source=>source.units.flatMap((unit:{label:string;text:string})=>{
   const parts=[];
   for(let start=0;start<unit.text.length;start+=16000)parts.push({name:source.name,unit:unit.label,text:unit.text.slice(start,start+16000),coverage:source.coverage});
   return parts;
  }));
  if(!segments.length)throw new ServiceError('invalid_request',400);
  const instructions='Organize um treinamento único, com o procedimento, suas seções, critérios e exceções. Mantenha os tópicos no conteúdo do treinamento.';
  const usage:Usage[]=[],parts:z.infer<typeof preparedContent>[]=[];
  let batch:typeof segments=[],length=0;
  const prepare=async()=>{
   await authorize();
   const output=await this.provider.respond({model:executionSettings.agents.flows.trainings,instructions:instructions+' '+safeSource,
    input:[{role:'user',content:JSON.stringify(batch)}],schema:preparedContent,schemaName:'knowledge_proposal',signal,maxOutputTokens:12000});
   usage.push({model:output.model,inputTokens:output.inputTokens,outputTokens:output.outputTokens});
   try{parts.push(preparedContent.parse(JSON.parse(output.text)));}catch{throw new ServiceError('invalid_model_response',502);}
  };
  for(const part of segments){
   if(batch.length&&length+part.text.length>20000){await prepare();batch=[];length=0;}
   batch.push(part);length+=part.text.length;
  }
  if(batch.length)await prepare();
  return {name:parts[0].title,content:parts.map(part=>part.content).join('\n\n'),questions:[...new Set(parts.flatMap(part=>part.questions))],sources,usage};
 }
 async reviseContent(content:string,correction:string,signal:AbortSignal,authorize:()=>Promise<void>){
  await authorize();
  const schema=z.object({content:z.string().min(1)}).strict();
  const output=await this.provider.respond({model:executionSettings.agents.flows.trainings,instructions:'Aplique a correção solicitada ao texto inteiro e preserve tudo o que não mudou. '+safeSource,
   input:[{role:'user',content:JSON.stringify({content,correction})}],schema,schemaName:'knowledge_revision',signal,maxOutputTokens:12000});
  try{return {content:schema.parse(JSON.parse(output.text)).content,usage:[{model:output.model,inputTokens:output.inputTokens,outputTokens:output.outputTokens}]};}
  catch{throw new ServiceError('invalid_model_response',502);}
 }
 async current(actor:Actor,conversationId:string){const row=(await this.database.query(`SELECT id FROM sophia.trainings WHERE source_conversation_id=$1 AND owner_id=$2 AND status='active' ORDER BY created_at DESC,id DESC LIMIT 1`,[conversationId,actor.id])).rows[0];return row?this.get(actor,row.id):null;}
 readTools():AgentTool[]{
  return [
   {
    id:'find_training',effect:'read',
    description:'Buscar treinamentos publicados por título completo, título parcial ou assunto. Use uma consulta curta com o assunto do pedido. Os resultados são prévias; use read_training para ler as orientações.',
    run:async(query:string)=>{
     const rows=(await this.database.query(`
      WITH search AS (
        SELECT tsvector_to_array(to_tsvector('portuguese',$2)) AS terms,
          tsvector_to_array(to_tsvector('portuguese',$3)) AS variants
      ), ranked AS (
        SELECT t.id,t.title,t.updated_at,left(t.understanding,300) AS understanding,
          CASE WHEN t.title ILIKE $1 THEN 1000 ELSE 0 END
          + 8 * (SELECT count(*) FROM unnest(s.terms) AS term WHERE term=ANY(words.title))
          + 3 * (SELECT count(*) FROM unnest(s.terms) AS term WHERE term=ANY(words.content))
          + CASE WHEN s.variants && words.title THEN 2 ELSE 0 END
          + CASE WHEN s.variants && words.content THEN 1 ELSE 0 END AS score
        FROM sophia.trainings t CROSS JOIN search s
        CROSS JOIN LATERAL (
          SELECT tsvector_to_array(to_tsvector('portuguese',t.title)) AS title,
            tsvector_to_array(to_tsvector('portuguese',t.understanding)) AS content
        ) AS words
        WHERE t.status='active' AND t.published_at IS NOT NULL
      )
      SELECT id,title,understanding FROM ranked WHERE score>0
      ORDER BY score DESC,updated_at DESC,id LIMIT 21
     `,[query.trim()?searchPattern(query):null,query,transposedSearchTerms(query)])).rows;
     const items=rows.slice(0,20);
     return {text:JSON.stringify({items,complete:rows.length<=20}),
      sources:items.length?items.map(row=>({id:'training:'+row.id,label:row.title})):[{id:'training:catalog',label:'Pesquisa de treinamentos publicados'}]};
    },
   },
   {
    id:'read_training',effect:'read',requestSchema:catalogReadRequest,
    description:'Ler o conteúdo e as dúvidas de um treinamento publicado. Use a referência encontrada na busca e continue pelo próximo offset quando necessário.',
    run:async(request:unknown)=>{
     const {id,offset}=parseCatalogRead(request);
     const row=(await this.database.query(`
      SELECT t.id,t.title,t.understanding,t.questions,t.updated_at FROM sophia.trainings t
      WHERE t.id=$1 AND t.status='active' AND t.published_at IS NOT NULL
     `,[id])).rows[0];
     if(!row)throw new ServiceError('training_not_found',404);
     const text=row.understanding+'\n'+row.questions.join('\n');
     if(offset>text.length)throw new ServiceError('invalid_request',400);
     const content=text.slice(offset,offset+6000),nextOffset=offset+6000<text.length?offset+6000:null;
     return {text:JSON.stringify({id:row.id,title:row.title,content,offset,totalCharacters:text.length,nextOffset,revision:row.updated_at}),
      sources:[{id:'training:'+row.id,label:row.title}]};
    },
   },
  ];
 }
 agent(actor:Actor,provider:ModelProvider,documents:Specialist[],signal:AbortSignal,authorize:()=>Promise<void>,context?:unknown,shared?:CommonCapabilities,documentReviewMessage?:string,caseContext:Specialist[]=[],officeMemory?:readonly OfficeMemory[]){
  const documentReview=documentReviewMessage!==undefined;
  const tools=[...documentCapabilities(caseContext),...(shared?[]:[...this.readTools(),...documentCapabilities(documents)])];
  const description='Executar análise orientada por treinamentos do escritório, combinando critérios, fontes e documentos autorizados. Não cria nem altera processos.';
  const instructions='Siga os procedimentos aprovados. Busque a orientação pelo assunto, mesmo quando o pedido não trouxer o título. Leia o treinamento correspondente antes de concluir. Se a busca voltar vazia, tente uma expressão mais curta do mesmo assunto. Confira cada critério contra documentos efetivamente consultados. Não confunda não localizado com inexistente, nem orientação do escritório com exigência legal universal. Respeite condições e dúvidas pendentes. Não invente regras, documentos, fatos ou aprovação. Não execute ações externas; forneça resultado fundamentado e pendências. Se não existir orientação publicada, explique essa ausência.';
  return createAgent(AGENTS.trained_task,{officeMemory,requestSchema:documentReview?documentReviewRequest:undefined,description:description+(documentReview?
   ' Para revisar um anexo com um treinamento publicado que a pessoa nomeou, encaminhe o título exato em guidance. Para os demais pedidos, use guidance null.':''),
   instructions:instructions+(caseContext.length?' Ao analisar um cliente ou lead identificado, use person_context se disponível. Se receber um CNJ ou protocolo, use case_search para localizar o processo. Use os fatos da demanda em foco e o contexto geral pertinente. Ao mencionar outra demanda, cite de qual ela veio. Separe estágio, atividade e situação registrada de qualquer conclusão da análise; siga o processo certo e peça esclarecimento em caso de dúvida.':'')+(documentReview?' Se guidance estiver disponível, comece pelos critérios que ela contém e cite a fonte aplicável. Separe o que está escrito no anexo do que a orientação exige. Para ler a minuta use document_read com o UUID da fonte e offset 0. Consulte o documento antes de afirmar que contém ou omite um item. Se precisar de mais texto da orientação, use o próximo offset. Se guidance estiver indisponível, use a busca normal.':''),
   model:executionSettings.agents.flows.trainings,provider,tools,common:shared,signal,authorize,maxToolRounds:4,toolContext:()=>context,
   prepare:documentReview?async request=>{
    let value:unknown;try{value=JSON.parse(request);}catch{throw new ServiceError('invalid_request',400);}
    const parsed=documentReviewRequest.safeParse(value);
    if(!parsed.success)throw new ServiceError('invalid_request',400);
    const {objective,guidance}=parsed.data;
    return {objective,guidance:guidance?await loadPublishedGuidance(guidance,shared?.tools??tools,signal,documentReviewMessage):undefined};
   }:undefined,
  });
 }
}

export interface TrainingSnapshot {
 id:string;
 published?:boolean;
 title:string;
 understanding:string;
 questions:string[];
}
