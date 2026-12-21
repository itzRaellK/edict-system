import type pg from 'pg';
import {z} from 'zod';
import type {Actor} from './contracts.js';
import {ServiceError} from './errors.js';
import type {Specialist} from './agents/sophia-contract.js';
import {withSession,type RecordDatabase} from './record-management.js';

export const RECORD_SEARCH_LIMIT=20;
/** Full details only for a few matches; longer lists carry a summary of each record. */
const DETAILED=3;

export const RecordSearchRequest=z.object({
  entity:z.enum(['client','lead','any']).describe('client: cadastro completo de cliente; lead: captação do Comercial; any: quando a pessoa não disse ou não sabe.'),
  query:z.string().trim().min(2).max(120).nullable().describe('Nome (completo ou parte, como a pessoa escreveu) ou CPF/CNPJ, com ou sem máscara; null para todos (contagens e listas gerais).'),
  channel:z.enum(['external','online']).nullable().describe('Só para leads: external (Comercial externo) ou online, quando a pessoa limitou; senão null.'),
}).strict();
type Request=z.infer<typeof RecordSearchRequest>;

const plain=(sql:string)=>`translate(lower(${sql}),'áàâãäéèêëíìîïóòôõöúùûüç','aaaaaeeeeiiiiooooouuuuc')`;
const mask={
  cpf:(value:string)=>value.replace(/^(\d{3})(\d{3})(\d{3})(\d{2})$/,'$1.$2.$3-$4'),
  cnpj:(value:string)=>value.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/,'$1.$2.$3/$4-$5'),
  phone:(value:string)=>value.length===11?value.replace(/^(\d{2})(\d{5})(\d{4})$/,'($1) $2-$3'):value.length===10?value.replace(/^(\d{2})(\d{4})(\d{4})$/,'($1) $2-$3'):value,
  cep:(value:string)=>value.replace(/^(\d{5})(\d{3})$/,'$1-$2'),
};
const channels={external:'Comercial externo',online:'Comercial online'};
const brief=(value:string|null,limit:number)=>value&&value.length>limit?value.slice(0,limit-1)+'…':value;

/** Name: words in order, each at the start of a word, without accents. Document: the digits typed (prefix). */
export function recordSearchMatch(query:string|null,nameColumn:string,documentColumn:string,offset:number,exactDocument:boolean):{sql:string;value:string|null}{
  if(query===null)return {sql:'true',value:null};
  const digits=query.replace(/\D/g,'');
  if(digits.length>=3&&!/\p{L}/u.test(query)){
    return exactDocument?{sql:`${documentColumn}=$${offset}`,value:digits}:{sql:`${documentColumn} LIKE $${offset}`,value:digits+'%'};
  }
  const words=query.split(/\s+/).filter(Boolean).map(word=>'\\m'+word.replace(/[.*+?^${}()|[\]\\]/g,'\\$&'));
  return {sql:`${plain(nameColumn)} ~ ${plain('$'+offset+'::text')}`,value:words.join('.*')};
}

type Row=Record<string,any>&{total:number};

const leadsSql=(where:string,preferredOrder:string)=>`SELECT v.id,v.channel,v.name,v.cpf,v.phone,v.status,v.updated_at,v.city,v.unit->>'name' AS unit,
      v.matter_type->>'name' AS matter_type,v.matter_type->'area'->>'name' AS area,v.guide->>'name' AS guide,v.situation->>'name' AS situation,
      v.client_id,v.same_cpf_count,d.fields->>'address' AS address,d.fields->>'neighborhood' AS neighborhood,d.labels->>'origin' AS origin,
      d.fields->>'notes' AS notes,count(*) OVER ()::int AS total
    FROM customers.leads_overview v JOIN customers.lead_edit_details d USING (id)
    WHERE ${where} ORDER BY ${preferredOrder}v.updated_at DESC,v.id LIMIT ${RECORD_SEARCH_LIMIT}`;
const clientsSql=(where:string)=>`SELECT v.id,v.person_type,v.name,v.document,v.status,v.updated_at,v.city,v.origin->>'name' AS origin,v.lead_id,
      d.fields->>'identity_number' AS identity_number,d.fields->>'phone' AS phone,d.fields->>'postal_code' AS postal_code,
      d.fields->>'address' AS address,d.fields->>'neighborhood' AS neighborhood,d.labels->>'unit' AS unit,d.fields->>'notes' AS notes,
      count(*) OVER ()::int AS total
    FROM customers.clients_overview v JOIN customers.client_edit_details d USING (id)
    WHERE ${where} ORDER BY v.updated_at DESC,v.id LIMIT ${RECORD_SEARCH_LIMIT}`;

function leadItems(rows:Row[]){
  const detailed=rows.length<=DETAILED;
  return {total:rows[0]?.total??0,items:rows.map(row=>({
    ref:row.id,tipo:'lead',nome:row.name,cpf:mask.cpf(row.cpf),canal:channels[row.channel as keyof typeof channels],situacao:row.situation,
    tipoDeAcao:row.matter_type,area:row.area,cidade:row.city,unidade:row.unit,status:row.status==='active'?'ativo':'inativo',
    jaECliente:Boolean(row.client_id),outrosLeadsComMesmoCpf:row.same_cpf_count,atualizadoEm:row.updated_at,
    ...(detailed?{telefone:row.phone?mask.phone(row.phone):null,endereco:row.address,bairro:row.neighborhood,guia:row.guide,origem:row.origin,anotacoes:brief(row.notes,1500)}
      :{telefone:row.phone?mask.phone(row.phone):null}),
  }))};
}
function clientItems(rows:Row[]){
  const detailed=rows.length<=DETAILED;
  return {total:rows[0]?.total??0,items:rows.map(row=>({
    ref:row.id,tipo:'cliente',nome:row.name,pessoa:row.person_type==='company'?'jurídica':'física',
    documento:row.person_type==='company'?mask.cnpj(row.document):mask.cpf(row.document),cidade:row.city,unidade:row.unit,origem:row.origin,
    status:row.status==='active'?'ativo':'inativo',vindoDeLead:Boolean(row.lead_id),atualizadoEm:row.updated_at,
    ...(detailed?{rg:row.identity_number,telefone:row.phone?mask.phone(row.phone):null,cep:row.postal_code?mask.cep(row.postal_code):null,
      endereco:row.address,bairro:row.neighborhood,anotacoes:brief(row.notes,1500)}:{telefone:row.phone?mask.phone(row.phone):null}),
  }))};
}

/**
 * Clients and leads that match, inside a session already open (the context manager joins several reads in one). Both
 * lists come in a single query: the database is far, and a search of everyone (counts) would otherwise wait twice.
 */
export async function searchIn(db:RecordDatabase,request:Request,{exactDocument=false,preferredLeadId}:{exactDocument?:boolean;preferredLeadId?:string}={}){
  const byClient=recordSearchMatch(request.query,'v.name','v.document',1,exactDocument),byLead=recordSearchMatch(request.query,'v.name','v.cpf',1,exactDocument);
  const params:unknown[]=byClient.value===null?[]:[byClient.value];
  if(request.channel&&request.entity!=='client')params.push(request.channel);
  const channelParam=params.length;
  if(preferredLeadId&&request.entity!=='client')params.push(preferredLeadId);
  const preferredOrder=preferredLeadId?`(v.id=$${params.length}::uuid) DESC,`:'';
  const list=(sql:string)=>`coalesce((SELECT json_agg(r) FROM (${sql}) r),'[]')`;
  const parts=[
    ...(request.entity!=='lead'?[list(clientsSql(byClient.sql))+' AS clients']:[]),
    ...(request.entity!=='client'?[list(leadsSql(byLead.sql+(request.channel?' AND v.channel=$'+channelParam:''),preferredOrder))+' AS leads']:[]),
  ];
  const {rows:[row]}=await db.query<{clients?:Row[];leads?:Row[]}>(`SELECT ${parts.join(',')}`,params);
  return {
    ...(request.entity!=='lead'?{clientes:clientItems(row?.clients??[])}:{}),
    ...(request.entity!=='client'?{leads:leadItems(row?.leads??[])}:{}),
  };
}
export function searchRecords(database:Pick<pg.Pool,'connect'>,actor:Actor,request:Request){
  return withSession(database,actor,db=>searchIn(db,request),{readOnly:true});
}

/** Read-only lookup of clients and leads for the Sophia, with the person's session and the same views as the screens. */
export function recordSearchTool(database:Pick<pg.Pool,'connect'>,actor:Actor,authorize:()=>Promise<void>):Specialist{
  return {id:'record_search',kind:'tool',requestSchema:RecordSearchRequest,
    description:'Pesquisar e ler cadastros de clientes e de leads do Comercial pelo nome (completo ou parte, sem precisar de acento) ou pelo CPF/CNPJ. Use para responder sobre dados de um cliente ou lead, conferir se existe, se é lead ou cliente, ou antes de propor alterações. Sem nome (query null) lista os mais recentes, com o filtro de canal para leads; para contar, agrupar ou listar por cidade, unidade, origem ou outro campo, use record_statistics. Retorna até 20 por tipo, com o total real; com até 3 resultados traz todos os dados. ref é a referência do cadastro, para indicar exatamente qual alterar. Homônimos: apresente as opções e peça para escolher. Somente leitura.',
    async run(raw){
      let value:unknown;try{value=JSON.parse(raw);}catch{throw new ServiceError('invalid_request',400);}
      const request=RecordSearchRequest.safeParse(value);
      if(!request.success)throw new ServiceError('invalid_request',400);
      await authorize();
      const found=await searchRecords(database,actor,request.data);
      const counts=Object.values(found).map(group=>group.total);
      const note=counts.every(total=>total===0)?'Nenhum cadastro corresponde. Diga isso com clareza; não peça de novo um nome que a pessoa já deu completo, sugira o CPF/CNPJ ou outra grafia.':
        Object.values(found).some(group=>group.total>group.items.length)?`Lista limitada a ${RECORD_SEARCH_LIMIT} por tipo; informe o total e peça um dado para refinar. Contagens e listas por campo vêm de record_statistics.`:null;
      const sources=[...(found.clientes?.total?[{id:'records:client',label:'Cadastro de clientes'}]:[]),...(found.leads?.total?[{id:'records:lead',label:'Cadastro de leads'}]:[])];
      return {specialistId:'record_search',text:JSON.stringify({...found,...(note?{observacao:note}:{})}),
        sources:sources.length?sources:[{id:'records:search',label:'Consulta de cadastros'}]};
    }};
}
