import type pg from 'pg';
import {z} from 'zod';
import type {Actor} from './contracts.js';
import {ServiceError} from './errors.js';
import type {Specialist} from './agents/sophia-contract.js';
import {withSession,type RecordDatabase} from './record-management.js';
import {formatDocument} from './context-records.js';

/**
 * Context of a person (schema context) in three layers: the demand in focus, what is general to the person and the
 * other demands as background. docs/database/supabase/context/readme.md.
 */
export const ClientContextRequest=z.object({
  person:z.string().trim().min(2).max(160).describe('Nome completo ou CPF/CNPJ da pessoa (cliente ou lead).'),
  matter_type:z.string().trim().min(2).max(120).nullable().describe('Assunto em foco (tipo de ação, como "aposentadoria por idade"); null para a visão geral de todas as demandas.'),
}).strict();
type Request=z.infer<typeof ClientContextRequest>;

const plain=(sql:string)=>`translate(lower(${sql}),'áàâãäéèêëíìîïóòôõöúùûüç','aaaaaeeeeiiiiooooouuuuc')`;
const fold=(text:string)=>text.normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase();
const cut=(text:string|null,limit:number)=>text&&text.length>limit?text.slice(0,limit-1)+'…':text;
const day=(value:string)=>new Date(value).toLocaleString('pt-BR',{timeZone:'America/Sao_Paulo',dateStyle:'short',timeStyle:'short'});

type Interaction={id:string;occurred_at:string;kind:string;unit:string;report:string;pending:string|null;registered_by:string|null;demands:{id:string;matter_type:string}[]};
type Demand={id:string;matter_type:{name:string;area:string};case:{id:string;protocol_number:string|null;lawsuit_number:string|null;situation:string|null}|null;status:string;created_at:string;author:string|null};
type Case={id:string;protocol_number:string|null;lawsuit_number:string|null;situation:string;stage:string;track:string;activity:string;matter_type:string;status:string;updated_at:string};
type Document={occurred_at:string;title:string;body:string|null;author:string|null;demands:{id:string;matter_type:string}[];details:{
  ref:string;category:string|null;kind:string|null;points:string[]|null;uncertainties:string[]|null;reading:string;
}};

async function findPerson(db:RecordDatabase,query:string){
  const digits=/\p{L}/u.test(query)?'':query.replace(/\D/g,'');
  const {rows}=await db.query<{kind:'client'|'lead';name:string;document:string}>(`SELECT 'client' AS kind,name,document FROM customers.clients_overview
      WHERE ($1<>'' AND document=$1) OR ($1='' AND ${plain('name')}=${plain('$2::text')})
    UNION ALL SELECT 'lead',name,cpf FROM customers.leads_overview WHERE ($1<>'' AND cpf=$1) OR ($1='' AND ${plain('name')}=${plain('$2::text')})`,[digits,query]);
  const people=new Map<string,{name:string;client:boolean}>();
  for(const row of rows){const known=people.get(row.document);people.set(row.document,{name:known?.client?known.name:row.name,client:Boolean(known?.client)||row.kind==='client'});}
  return [...people.entries()].map(([document,person])=>({document,...person}));
}

export function clientContext(database:Pick<pg.Pool,'connect'>,actor:Actor,request:Request){
  return withSession(database,actor,db=>contextIn(db,request),{readOnly:true});
}

/** The context in layers inside a session already open. */
export async function contextIn(db:RecordDatabase,request:Request){
  const people=await findPerson(db,request.person);
  if(!people.length)return {observacao:'Nenhum cliente ou lead com esse nome completo ou documento. Confira a grafia ou peça o CPF/CNPJ; record_search encontra por parte do nome.'};
  if(people.length>1)return {observacao:'Há pessoas diferentes com esse nome; peça o CPF/CNPJ.',pessoas:people.slice(0,10).map(item=>({nome:item.name,documento:formatDocument(item.document)}))};
  const person=people[0]!;
  const pessoa={nome:person.name,documento:formatDocument(person.document),tipo:person.client?'cliente':'lead'};
  return {pessoa,...await contextByPersonDocument(db,person.document,request.matter_type)};
}

/** Context for a CPF/CNPJ already resolved inside the caller's session. */
export async function readPersonContext(db:RecordDatabase,document:string){
    // Demands, interactions and documents (with their reading) in one round trip: the database is far.
    const {rows:[layersRow]}=await db.query<{demands:Demand[];interactions:Interaction[];documents:Document[];cases:Case[]}>(`SELECT
      coalesce((SELECT json_agg(d ORDER BY d.created_at,d.id) FROM (
        SELECT v.id,v.matter_type,v."case",v.status,v.created_at,t.author FROM context.demands_overview v
        LEFT JOIN context.timeline t ON t.person_document=$1 AND t.event='demand' AND t.id='demand:'||v.id
        WHERE v.person_document=$1) d),'[]') AS demands,
      coalesce((SELECT json_agg(i ORDER BY i.occurred_at,i.id) FROM (SELECT id,occurred_at,kind->>'name' AS kind,unit->>'name' AS unit,report,pending,registered_by,demands
        FROM context.interactions_overview WHERE person_document=$1 AND status='active') i),'[]') AS interactions,
      coalesce((SELECT json_agg(t ORDER BY t.occurred_at,t.details->>'ref') FROM (SELECT occurred_at,title,body,author,demands,details FROM context.timeline
        WHERE person_document=$1 AND event='document' AND status='active') t),'[]') AS documents,
      coalesce((SELECT json_agg(c ORDER BY c.updated_at DESC,c.id) FROM (SELECT id,protocol_number,lawsuit_number,updated_at,status,
        situation->>'name' AS situation,stage->>'name' AS stage,stage->>'track' AS track,activity->>'name' AS activity,matter_type->>'name' AS matter_type
        FROM matters.cases_overview WHERE client->>'document'=$1) c),'[]') AS cases`,[document]);
    return {demands:layersRow?.demands??[],interactions:layersRow?.interactions??[],
      documents:layersRow?.documents??[],cases:layersRow?.cases??[]};
}

export async function contextByPersonDocument(db:RecordDatabase,document:string,matterType:string|null){
    return describePersonContext(await readPersonContext(db,document),matterType);
}

export function describePersonContext({demands,interactions,documents,cases}:Awaited<ReturnType<typeof readPersonContext>>,matterType:string|null){
    const casesById=new Map(cases.map(item=>[item.id,item]));
    const linkedCases=new Set(demands.flatMap(demand=>demand.case?.id?[demand.case.id]:[]));
    const describeCase=(item:NonNullable<Demand['case']>,current:Case|undefined)=>({ref:item.id,protocolo:item.protocol_number,numero:item.lawsuit_number,
      situacao:current?.situation??item.situation,estagio:current?.stage,atividade:current?.activity,
      via:current?.track==='administrative'?'administrativa':current?.track==='judicial'?'judicial':undefined,
      assunto:current?.matter_type,status:current?current.status==='active'?'ativo':'inativo':undefined});
    const generalCases=cases.filter(item=>!linkedCases.has(item.id)).map(item=>describeCase(item,item));
    const describeDocument=(item:typeof documents[number],includeDetails=true)=>({ref:item.details.ref,titulo:item.title,pasta:item.details.category,quando:day(item.occurred_at),
      tipo:item.details.kind,resumo:item.body,pontos:includeDetails?(item.details.points??[]):[],incertezas:includeDetails?(item.details.uncertainties??[]):undefined,
      leitura:item.details.reading==='ready'?undefined:'ainda não lido; abra pela pasta do cliente para ler'});
    const documentsOf=(ids:Set<string>,exclude:Set<string>=new Set())=>documents.filter(item=>item.demands.some(link=>ids.has(link.id))&&!item.demands.some(link=>exclude.has(link.id)));

    const describeDemand=(demand:Demand)=>({ref:demand.id,assunto:demand.matter_type.name,area:demand.matter_type.area,aberta:day(demand.created_at),status:demand.status==='active'?'ativa':'inativa',
      processo:demand.case?describeCase(demand.case,casesById.get(demand.case.id)):null});
    const describe=(item:Interaction,limit:number)=>({ref:item.id,quando:day(item.occurred_at),tipo:item.kind,unidade:item.unit,registradoPor:item.registered_by,
      relato:cut(item.report,limit),pendencias:cut(item.pending,limit),demandas:item.demands.map(demand=>demand.matter_type)});
    const general=interactions.filter(item=>!item.demands.length);
    const wanted=matterType?fold(matterType).split(/\s+/).filter(Boolean):[];
    const focus=wanted.length?demands.filter(demand=>{
      const name=fold(demand.matter_type.name);
      return wanted.every(word=>name.includes(word));
    }):[];
    if(!focus.length){
      const observacao=matterType
        ?`A pessoa não tem demanda de “${matterType}”. Demandas existentes: ${demands.map(item=>item.matter_type.name).join(', ')||'nenhuma'}. A consulta trouxe a visão geral da pessoa.`
        :demands.length||interactions.length||cases.length?null:documents.length
          ?'Ainda não há demandas nem movimentações; o contexto desta pessoa está na leitura dos documentos da pasta (documentosGerais).'
          :'Ainda não há demandas, processos, movimentações nem documentos registrados para esta pessoa.';
      return {visaoGeral:true,
        demandas:demands.map(demand=>({...describeDemand(demand),movimentacoes:interactions.filter(item=>item.demands.some(link=>link.id===demand.id)).map(item=>describe(item,600)),
          documentos:documentsOf(new Set([demand.id])).map(item=>describeDocument(item))})),
        geral:general.map(item=>describe(item,600)),
        processosGerais:generalCases,
        documentosGerais:documents.filter(item=>!item.demands.length).map(item=>describeDocument(item)),
        observacao};
    }
    const focusIds=new Set(focus.map(item=>item.id));
    const others=demands.filter(demand=>!focusIds.has(demand.id));
    return {
      regra:'demandaAtual: fatos do assunto. geral: vale para todas as demandas. antecedentes: só para entender a pessoa; não são fatos nem provas do assunto atual e, se citados, sempre com a origem.',
      demandaAtual:focus.map(demand=>({...describeDemand(demand),movimentacoes:interactions.filter(item=>item.demands.some(link=>link.id===demand.id)).map(item=>describe(item,2000)),
        documentos:documentsOf(new Set([demand.id])).map(item=>describeDocument(item))})),
      geral:general.map(item=>describe(item,1200)),
      processosGerais:generalCases,
      documentosGerais:documents.filter(item=>!item.demands.length).map(item=>describeDocument(item)),
      antecedentes:others.map(demand=>({...describeDemand(demand),movimentacoes:interactions.filter(item=>item.demands.some(link=>link.id===demand.id)&&!item.demands.some(link=>focusIds.has(link.id))).map(item=>describe(item,300)),
        documentos:documentsOf(new Set([demand.id]),focusIds).map(item=>describeDocument(item,false))})),
    };
}

export function clientContextTool(database:Pick<pg.Pool,'connect'>,actor:Actor,authorize:()=>Promise<void>):Specialist{
  return {id:'client_context',kind:'tool',requestSchema:ClientContextRequest,
    description:'Contexto do cliente ou lead com demandas, movimentações, processos e leituras dos documentos na pasta. Para cruzar documentos, cite o que confirma a identidade e a fonte que declara o papel ou vínculo. Exemplo: use a identidade para identificar a pessoa e o contrato para confirmar que ela é locatária. Homônimos e documentos na mesma pasta não bastam para afirmar um vínculo. Para o texto integral, abra o documento da pasta. Com matter_type, respeite demandaAtual, geral e antecedentes. Sem esse campo, retorna a visão geral. ref identifica os registros consultados. Somente leitura.',
    async run(raw){
      let value:unknown;try{value=JSON.parse(raw);}catch{throw new ServiceError('invalid_request',400);}
      const request=ClientContextRequest.safeParse(value);
      if(!request.success)throw new ServiceError('invalid_request',400);
      await authorize();
      const found=await clientContext(database,actor,request.data);
      return {specialistId:'client_context',text:JSON.stringify(found),sources:[{id:'context:person',label:'Contexto do cliente'}]};
    }};
}
