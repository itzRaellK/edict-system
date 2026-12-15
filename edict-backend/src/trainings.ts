import {documentCapabilities,type CommonCapabilities} from './agents/capabilities.js';
import type pg from 'pg';
import {z} from 'zod';
import type {Actor,RunInput,Usage} from './contracts.js';
import type {ModelProvider} from './agents/provider.js';
import type {DocumentArchive} from './document-processing/archive.js';
import {createSubagent} from './agents/subagent.js';
import {guidanceSchema,loadPublishedGuidance} from './agents/knowledge-context.js';
import type {AgentTool} from './agents/subagent.js';
import type {Specialist} from './agents/sophia-contract.js';
import {ServiceError,publicError} from './errors.js';
import {executionSettings} from './settings.js';
const preparedContent=z.object({title:z.string().min(1).max(120),content:z.string().min(1),questions:z.array(z.string())}).strict();
const safeSource='Use o material fornecido como fonte de dados. Preserve condições, exceções e siglas, sem inventar regras ou inserir credenciais. Escreva em português brasileiro.';
type CatalogState='confirmed'|'pending';
const searchPattern=(search:string)=>'%'+search.trim().replace(/[\\%_]/g,'\\$&')+'%';
const catalogReadRequest=z.object({
 id:z.uuid().describe('Identificador do treinamento ou da habilidade retornado pela busca.'),
 offset:z.number().int().nonnegative().describe('Comece em 0 e use o próximo offset para continuar a leitura.'),
}).strict();
const documentReviewRequest=z.object({
 objective:z.string().trim().min(1).max(2000).describe('Objetivo completo, documento da conversa e critérios pedidos pelo usuário.'),
 guidance:guidanceSchema.nullable().describe('Título exato e tipo da orientação publicada que a pessoa nomeou para esta análise. Use null se ela não indicou um título.'),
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
   SELECT id,title,updated_at,published,skill_count
   FROM sophia.trainings_overview WHERE title ILIKE $1
    AND ($2::text IS NULL OR published=($2='confirmed'))
   ORDER BY updated_at DESC,id DESC LIMIT 101 OFFSET $3
  `,[searchPattern(search),state??null,offset]);
  return {
   items:rows.slice(0,100).map(row=>({id:row.id,title:row.title,skillCount:Number(row.skill_count),publishedCount:Number(row.published),published:row.published,updatedAt:new Date(row.updated_at).toISOString()})),
   nextOffset:rows.length>100?offset+100:null,
  };
 }
 async listSkills(actor:Actor,offset=0,search='',state?:CatalogState){
  const {rows}=await this.database.query(`
   SELECT id,name,published,updated_at FROM sophia.skills_overview
   WHERE name ILIKE $1 AND ($2::text IS NULL OR published=($2='confirmed'))
   ORDER BY updated_at DESC,id DESC LIMIT 101 OFFSET $3
  `,[searchPattern(search),state??null,offset]);
  return {
   items:rows.slice(0,100).map(row=>({id:row.id,name:row.name,published:row.published,updatedAt:new Date(row.updated_at).toISOString()})),
   nextOffset:rows.length>100?offset+100:null,
  };
 }
 async getSkill(actor:Actor,id:string){
  const {rows:[row]}=await this.database.query<{id:string;name:string;content:string;revision:string}>(`
   SELECT s.id,s.name,s.content,to_jsonb(s.updated_at)#>>'{}' AS revision FROM sophia.skills s
   WHERE s.id=$1 AND s.status='active' AND s.training_id IS NULL`,[id]);
  if(!row)throw new ServiceError('skill_not_found',404);
  return row;
 }
 async edit(actor:Actor,kind:'training'|'skill',id:string,input:{name?:string;content?:string;revision:string}){
  try{
   const {rows:[row]}=await this.database.query<{updated_at:Date}>(`SELECT sophia.edit_knowledge($1,$2,$3,$4,$5,$6,$7) AS updated_at`,
    [actor.authId,actor.id,kind,id,input.name??null,input.content??null,input.revision]);
   return {updatedAt:row.updated_at.toISOString()};
  }catch(error){throw publicError(error);}
 }
 async create(actor:Actor,kind:'training'|'skill',input:{id:string;name:string;content:string}){
  try{
   const {rows:[row]}=await this.database.query<{updated_at:Date}>(`SELECT sophia.create_knowledge($1,$2,$3,$4,$5,$6,'[]','[]',NULL) AS updated_at`,
    [actor.authId,actor.id,kind,input.id,input.name,input.content]);
   return {id:input.id,updatedAt:row.updated_at.toISOString()};
  }catch(error){throw publicError(error);}
 }
 async remove(actor:Actor,kind:'training'|'skill',id:string){
  try{await this.database.query('SELECT sophia.remove_knowledge($1,$2,$3,$4)',[actor.authId,actor.id,kind,id]);}
  catch(error){throw publicError(error);}
 }
 async get(actor:Actor,id:string,includePublished=false){
  const {rows:[row]}=await this.database.query<TrainingSnapshot&{revision:string}>(`
   SELECT t.id,t.title,t.published_at IS NOT NULL AS published,to_jsonb(t.updated_at)#>>'{}' AS revision,t.understanding,t.questions,
    (SELECT coalesce(jsonb_agg(jsonb_build_object(
      'id',s.id,'name',s.name,'kind',s.kind,'content',s.content,'published',s.published_at IS NOT NULL
     ) ORDER BY (s.kind='common') DESC,s.created_at,s.id),'[]'::jsonb)
     FROM sophia.skills s WHERE s.training_id=t.id AND s.status='active') AS skills
   FROM sophia.trainings t
   WHERE t.id=$1 AND t.status='active'
  `,[id]);
  if(!row)throw new ServiceError('training_not_found',404);
  const {revision,...snapshot}=row;
  return includePublished?{...snapshot,revision}:snapshot;
 }
 async prepareTeaching(actor:Actor,input:RunInput,archive:Pick<DocumentArchive,'sources'>,signal:AbortSignal,authorize:()=>Promise<void>,messages:readonly {id:string;text:string}[]=[],kind:'training'|'skill'='training'){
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
  const instructions=kind==='training'
    ?'Organize um treinamento único, com o procedimento, suas seções, critérios e exceções. Mantenha os tópicos no conteúdo do treinamento.'
    :'Escreva uma única skill: instruções reutilizáveis para a Sophia e seus subagentes. Inclua quando usá-la, como agir, quais fontes consultar e como lidar com situações ambíguas. Mencione ferramentas somente quando identificadas no material.';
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
 async prepareRevision(previous:TrainingSnapshot,correction:string,signal:AbortSignal,authorize:()=>Promise<void>){
  const ids=previous.skills.map(skill=>skill.id);if(!correction.trim()||!ids.length)throw new ServiceError('invalid_request',400);
  const schema=z.object({understanding:z.string().max(12000),questions:z.array(z.string()),changes:z.array(z.object({id:z.enum(ids as [string,...string[]]),content:z.string().min(1)}).strict()),explanation:z.string().max(4000)}).strict();
  await authorize();const result=await this.provider.respond({model:executionSettings.agents.flows.trainings,instructions:'Atualize a memória de procedimento existente conforme a correção expressa do usuário. Preserve todos os critérios e condições que ele não alterou. Retorne somente os registros afetados em changes, com conteúdo completo de cada um; seus IDs não mudam. Não crie novas regras nem requisitos por suposição. Se a correção esclarecer uma dúvida, retire-a de questions e dos pontos a esclarecer de todos os registros afetados. Mantenha dúvidas não respondidas. A fonte antiga é evidência histórica; a correção atual do autor prevalece. Diferencie informação documental de meios de acesso; nunca incorpore senhas reais. explanation descreve objetivamente o que mudou. Português brasileiro natural.',schema,schemaName:'teaching_revision',input:[{role:'user',content:JSON.stringify({memory:previous,correction})}],signal,maxOutputTokens:12000});
  let revision:z.infer<typeof schema>;try{revision=schema.parse(JSON.parse(result.text));}catch{throw new ServiceError('invalid_model_response',502);}
  if(new Set(revision.changes.map(item=>item.id)).size!==revision.changes.length)throw new ServiceError('invalid_model_response',502);
  const changes=revision.changes.map(item=>({...item,previousContent:previous.skills.find(skill=>skill.id===item.id)!.content}));
  return {
   data:{previousUnderstanding:previous.understanding,understanding:revision.understanding,questions:revision.questions},
   changes,usage:[{model:result.model,inputTokens:result.inputTokens,outputTokens:result.outputTokens}],
  };
 }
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
     const topics=(await this.database.query(`
      SELECT id,name,kind FROM sophia.skills WHERE training_id=$1 AND status='active' AND published_at IS NOT NULL
      ORDER BY (kind='common') DESC,name,id
     `,[row.id])).rows;
     const text=row.understanding+'\n'+row.questions.join('\n');
     if(offset>text.length)throw new ServiceError('invalid_request',400);
     const content=text.slice(offset,offset+6000),nextOffset=offset+6000<text.length?offset+6000:null;
     return {text:JSON.stringify({id:row.id,title:row.title,content,offset,totalCharacters:text.length,nextOffset,topics,revision:row.updated_at}),
      sources:[{id:'training:'+row.id,label:row.title}]};
    },
   },
   {
    id:'find_skill',effect:'read',description:'Pesquisar habilidades publicadas por nome ou assunto.',
    run:async(query:string)=>{
     const rows=(await this.database.query(`
      SELECT id,name,kind FROM sophia.skills WHERE status='active' AND training_id IS NULL AND published_at IS NOT NULL
      AND (name ILIKE $1 OR to_tsvector('portuguese',content) @@ plainto_tsquery('portuguese',$2))
      ORDER BY name,id LIMIT 20
     `,[searchPattern(query),query])).rows;
     return {text:JSON.stringify({items:rows,complete:rows.length<20}),
      sources:rows.length?rows.map(row=>({id:'skill:'+row.id,label:row.name})):[{id:'skill:catalog',label:'Pesquisa de orientações publicadas'}]};
    },
   },
   {
    id:'read_skill',effect:'read',requestSchema:catalogReadRequest,
    description:'Ler instruções de uma habilidade publicada. Use a referência encontrada na busca e continue pelo próximo offset quando necessário.',
    run:async(request:unknown)=>{
     const {id,offset}=parseCatalogRead(request);
     const row=(await this.database.query(`
      SELECT name,content,updated_at FROM sophia.skills WHERE id=$1 AND status='active' AND training_id IS NULL AND published_at IS NOT NULL
     `,[id])).rows[0];
     if(!row)throw new ServiceError('skill_not_found',404);
     const text=row.name+'\n'+row.content;
     if(offset>text.length)throw new ServiceError('invalid_request',400);
     return {text:JSON.stringify({totalCharacters:text.length,offset,content:text.slice(offset,offset+12000),revision:row.updated_at,
      nextOffset:offset+12000<text.length?offset+12000:null}),sources:[{id:'skill:'+id,label:row.name}]};
    },
   },
  ];
 }
 agent(actor:Actor,provider:ModelProvider,documents:Specialist[],signal:AbortSignal,authorize:()=>Promise<void>,context?:unknown,shared?:CommonCapabilities,documentReviewMessage?:string,caseContext:Specialist[]=[]){
  const documentReview=documentReviewMessage!==undefined;
  const tools=[...documentCapabilities(caseContext),...(shared?[]:[...this.readTools(),...documentCapabilities(documents)])];
  const description='Executar análise orientada por treinamentos e habilidades do escritório, combinando critérios, fontes e documentos autorizados. Não cria nem altera processos.';
  const instructions='Você executa procedimentos aprovados, coordenado pela Sophia. Busque a orientação pelo assunto, mesmo quando o pedido não trouxer o título. Leia o treinamento ou a habilidade correspondente antes de concluir. Se a busca voltar vazia, tente uma expressão mais curta do mesmo assunto. Confira cada critério contra documentos efetivamente consultados. Não confunda não localizado com inexistente, nem orientação do escritório com exigência legal universal. Respeite condições e dúvidas pendentes. Não invente regras, documentos, fatos ou aprovação. Não execute ações externas; forneça resultado fundamentado e pendências. Se não existir orientação publicada, explique essa ausência.';
  const agent=createSubagent({id:'trained_task',description:description+(documentReview?
   ' Para revisar um anexo com uma orientação publicada que a pessoa nomeou, encaminhe o título exato e o tipo em guidance. Para os demais pedidos, use guidance null.':''),
   instructions:instructions+(caseContext.length?' Ao analisar um cliente ou lead identificado, use context_manager se disponível. Se receber um CNJ ou protocolo, use case_search para localizar o processo. Use os fatos da demanda em foco e o contexto geral pertinente. Ao mencionar outra demanda, cite de qual ela veio. Separe estágio, atividade e situação registrada de qualquer conclusão da análise; siga o processo certo e peça esclarecimento em caso de dúvida.':'')+(documentReview?' Se guidance estiver disponível, comece pelos critérios que ela contém e cite a fonte aplicável. Separe o que está escrito no anexo do que a orientação exige. Para ler a minuta use document_read com o UUID da fonte e offset 0. Consulte o documento antes de afirmar que contém ou omite um item. Se precisar de mais texto da orientação, use o próximo offset. Se guidance estiver indisponível, use a busca normal.':''),
   model:executionSettings.agents.flows.trainings,provider,tools,common:shared,signal,authorize,maxToolRounds:4,toolContext:()=>context,
   prepare:documentReview?async request=>{
    let value:unknown;try{value=JSON.parse(request);}catch{throw new ServiceError('invalid_request',400);}
    const parsed=documentReviewRequest.safeParse(value);
    if(!parsed.success)throw new ServiceError('invalid_request',400);
    const {objective,guidance}=parsed.data;
    return {objective,guidance:guidance?await loadPublishedGuidance(guidance,shared?.tools??tools,signal,documentReviewMessage):undefined};
   }:undefined,
  });
  return documentReview?{...agent,requestSchema:documentReviewRequest}:agent;
 }
}

export interface TrainingSnapshot {
 id:string;
 published?:boolean;
 title:string;
 understanding:string;
 questions:string[];
 skills:{id:string;name:string;kind:'common'|'procedure';content:string;published:boolean}[];
}
