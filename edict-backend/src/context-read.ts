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
type Demand={id:string;matter_type:{name:string;area:string};case:{protocol_number:string|null;lawsuit_number:string|null;situation:string|null}|null;status:string;created_at:string};

async function findPerson(db:RecordDatabase,query:string){
  const digits=/\p{L}/u.test(query)?'':query.replace(/\D/g,'');
  const {rows}=await db.query<{kind:'client'|'lead';name:string;document:string}>(`SELECT 'client' AS kind,name,document FROM customers.clients_overview
      WHERE ($1<>'' AND document=$1) OR ($1='' AND ${plain('name')}=${plain('$2::text')})
    UNION ALL SELECT 'lead',name,cpf FROM customers.leads_overview WHERE ($1<>'' AND cpf=$1) OR ($1='' AND ${plain('name')}=${plain('$2::text')})`,[digits,query]);
  const people=new Map<string,{name:string;client:boolean}>();
  for(const row of rows){const known=people.get(row.document);people.set(row.document,{name:known?.client?known.name:row.name,client:Boolean(known?.client)||row.kind==='client'});}
  return [...people.entries()].map(([document,person])=>({document,...person}));
}

export async function clientContext(database:Pick<pg.Pool,'connect'>,actor:Actor,request:Request){
  return withSession(database,actor,async db=>{
    const people=await findPerson(db,request.person);
    if(!people.length)return {observacao:'Nenhum cliente ou lead com esse nome completo ou documento. Confira a grafia ou peça o CPF/CNPJ; record_search encontra por parte do nome.'};
    if(people.length>1)return {observacao:'Há pessoas diferentes com esse nome; peça o CPF/CNPJ.',pessoas:people.slice(0,10).map(item=>({nome:item.name,documento:formatDocument(item.document)}))};
    const person=people[0]!;
    const demands=(await db.query<Demand>(`SELECT id,matter_type,"case",status,created_at FROM context.demands_overview WHERE person_document=$1 ORDER BY created_at`,[person.document])).rows;
    const interactions=(await db.query<Interaction>(`SELECT id,occurred_at,kind->>'name' AS kind,unit->>'name' AS unit,report,pending,registered_by,demands
      FROM context.interactions_overview WHERE person_document=$1 AND status='active' ORDER BY occurred_at`,[person.document])).rows;
    const documents=demands.length?(await db.query<{demand_id:string;title:string|null;category:string|null;processing_state:string}>(`SELECT demand_id,title,category,processing_state
      FROM context.demand_documents_overview WHERE demand_id=ANY($1::uuid[]) AND status='active' ORDER BY created_at`,[demands.map(item=>item.id)])).rows:[];

    const describeDemand=(demand:Demand)=>({ref:demand.id,assunto:demand.matter_type.name,area:demand.matter_type.area,aberta:day(demand.created_at),status:demand.status==='active'?'ativa':'inativa',
      processo:demand.case?{protocolo:demand.case.protocol_number,numero:demand.case.lawsuit_number,situacao:demand.case.situation}:null,
      documentos:documents.filter(item=>item.demand_id===demand.id).map(item=>({titulo:item.title,pasta:item.category,leitura:item.processing_state}))});
    const describe=(item:Interaction,limit:number)=>({ref:item.id,quando:day(item.occurred_at),tipo:item.kind,unidade:item.unit,registradoPor:item.registered_by,
      relato:cut(item.report,limit),pendencias:cut(item.pending,limit),demandas:item.demands.map(demand=>demand.matter_type)});
    const general=interactions.filter(item=>!item.demands.length);
    const base={pessoa:{nome:person.name,documento:formatDocument(person.document),tipo:person.client?'cliente':'lead'}};

    if(!request.matter_type){
      return {...base,visaoGeral:true,
        demandas:demands.map(demand=>({...describeDemand(demand),movimentacoes:interactions.filter(item=>item.demands.some(link=>link.id===demand.id)).map(item=>describe(item,600))})),
        geral:general.map(item=>describe(item,600)),
        observacao:demands.length||interactions.length?null:'Ainda não há demandas nem movimentações registradas para esta pessoa.'};
    }
    const wanted=fold(request.matter_type).split(/\s+/).filter(Boolean);
    const focus=demands.filter(demand=>{const name=fold(demand.matter_type.name);return wanted.every(word=>name.includes(word));});
    if(!focus.length)return {...base,observacao:`A pessoa não tem demanda de “${request.matter_type}”. Demandas existentes: ${demands.map(item=>item.matter_type.name).join(', ')||'nenhuma'}.`};
    const focusIds=new Set(focus.map(item=>item.id));
    const others=demands.filter(demand=>!focusIds.has(demand.id));
    return {...base,
      regra:'demandaAtual: fatos do assunto. geral: vale para todas as demandas. antecedentes: só para entender a pessoa; não são fatos nem provas do assunto atual e, se citados, sempre com a origem.',
      demandaAtual:focus.map(demand=>({...describeDemand(demand),movimentacoes:interactions.filter(item=>item.demands.some(link=>link.id===demand.id)).map(item=>describe(item,2000))})),
      geral:general.map(item=>describe(item,1200)),
      antecedentes:others.map(demand=>({...describeDemand(demand),movimentacoes:interactions.filter(item=>item.demands.some(link=>link.id===demand.id)&&!item.demands.some(link=>focusIds.has(link.id))).map(item=>describe(item,300))})),
    };
  });
}

export function clientContextTool(database:Pick<pg.Pool,'connect'>,actor:Actor,authorize:()=>Promise<void>):Specialist{
  return {id:'client_context',kind:'tool',requestSchema:ClientContextRequest,
    description:'Contexto da pessoa (cliente ou lead) no escritório, montado das demandas e movimentações registradas: atendimentos, visitas, ligações e retornos com relato e pendências, documentos ligados e processos. Com matter_type, traz o assunto em foco (demandaAtual), o que é geral da pessoa e as outras demandas como antecedentes, que só servem para entender a pessoa. Sem matter_type, traz a visão geral. ref identifica demandas e movimentações para alterá-las. Somente leitura.',
    async run(raw){
      let value:unknown;try{value=JSON.parse(raw);}catch{throw new ServiceError('invalid_request',400);}
      const request=ClientContextRequest.safeParse(value);
      if(!request.success)throw new ServiceError('invalid_request',400);
      await authorize();
      const found=await clientContext(database,actor,request.data);
      const text=JSON.stringify(found);
      return {specialistId:'client_context',text:text.length>18000?text.slice(0,17990)+'…"}':text,sources:[{id:'context:person',label:'Contexto do cliente'}]};
    }};
}
