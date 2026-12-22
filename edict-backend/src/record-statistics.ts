import type pg from 'pg';
import {z} from 'zod';
import type {Actor} from './contracts.js';
import {ServiceError} from './errors.js';
import type {Specialist} from './agents/sophia-contract.js';
import {withSession,type RecordDatabase} from './record-management.js';

/**
 * Counts and lists of the records by their own fields, made by the database over every record: the model never counts.
 * A new field is one line in the entity it belongs to; a new entity is a block here.
 */
interface Entity {
  noun:string;from:string;name:string;
  /** Field → what it is, for the model, and the text it is grouped and filtered by. */
  /** `code`: the value stored behind a label (external, company), also accepted by a filter, since the model may name either. */
  fields:Record<string,{about:string;sql:string;code?:string}>;
  /** Fields shown with each record in a list. */
  shown:string[];
}
const MONTH="to_char(v.created_at AT TIME ZONE 'America/Sao_Paulo','YYYY-MM')";
/** The city carries its state ("Ipatinga - MG"); one typed by hand, without a state, counts as not informed. */
const stateOf=(city:string)=>`substring(${city} from ' - ([A-Z]{2})$')`;
const caseCity="(SELECT c.city FROM customers.clients_overview c WHERE c.id=(v.client->>'id')::uuid)",caseUnit="(SELECT d.labels->>'unit' FROM customers.client_edit_details d WHERE d.id=(v.client->>'id')::uuid)";
export const STATISTICS={
  client:{noun:'clientes',from:'customers.clients_overview v JOIN customers.client_edit_details d USING (id)',name:'v.name',shown:['city','neighborhood','unit','origin'],fields:{
    neighborhood:{about:'bairro',sql:'v.neighborhood'},city:{about:'cidade, com a UF',sql:'v.city'},state:{about:'estado (UF)',sql:stateOf('v.city')},
    origin:{about:'origem',sql:"v.origin->>'name'"},unit:{about:'unidade',sql:"d.labels->>'unit'"},
    person_type:{about:'pessoa física ou jurídica',sql:"CASE v.person_type WHEN 'company' THEN 'Pessoa jurídica' ELSE 'Pessoa física' END",code:'v.person_type'},
    came_from_lead:{about:'se veio de um lead',sql:"CASE WHEN v.lead_id IS NULL THEN 'Cadastro direto' ELSE 'Veio de lead' END"},
    has_case:{about:'se tem processo',sql:"CASE WHEN EXISTS(SELECT 1 FROM matters.cases_overview k WHERE k.client->>'id'=v.id::text AND k.status='active') THEN 'Com processo' ELSE 'Sem processo' END"},
    month:{about:'mês do cadastro (AAAA-MM)',sql:MONTH}}},
  lead:{noun:'leads',from:'customers.leads_overview v JOIN customers.lead_edit_details d USING (id)',name:'v.name',shown:['matter_type','situation','city','unit'],fields:{
    matter_type:{about:'tipo de ação',sql:"v.matter_type->>'name'"},area:{about:'área do direito',sql:"v.matter_type->'area'->>'name'"},
    neighborhood:{about:'bairro',sql:"d.fields->>'neighborhood'"},city:{about:'cidade, com a UF',sql:'v.city'},state:{about:'estado (UF)',sql:stateOf('v.city')},
    unit:{about:'unidade',sql:"v.unit->>'name'"},situation:{about:'situação',sql:"v.situation->>'name'"},origin:{about:'origem',sql:"d.labels->>'origin'"},guide:{about:'guia',sql:"v.guide->>'name'"},
    channel:{about:'Comercial externo ou online',sql:"CASE v.channel WHEN 'online' THEN 'Comercial online' ELSE 'Comercial externo' END",code:'v.channel'},
    converted:{about:'se já virou cliente',sql:"CASE WHEN v.client_id IS NULL THEN 'Ainda não é cliente' ELSE 'Já é cliente' END"},month:{about:'mês do cadastro (AAAA-MM)',sql:MONTH}}},
  case:{noun:'processos',from:'matters.cases_overview v',name:"v.client->>'name'",shown:['identification','phase','step','responsible'],fields:{
    // Action type and number (masked CNJ or protocol), or without number: how a process is told (case-identity.ts).
    identification:{about:'tipo de ação e número do processo',sql:"(v.matter_type->>'name')||coalesce(', processo nº '||regexp_replace(v.lawsuit_number,'^(\\d{7})(\\d{2})(\\d{4})(\\d)(\\d{2})(\\d{4})$','\\1-\\2.\\3.\\4.\\5.\\6'),', protocolo '||v.protocol_number,', sem número cadastrado')"},
    matter_type:{about:'tipo de ação principal',sql:"v.matter_type->>'name'"},area:{about:'área do direito',sql:"v.practice_area->>'name'"},
    phase:{about:'fase',sql:"v.phase->>'name'"},step:{about:'etapa',sql:"v.step->>'name'"},responsible:{about:'responsável pelo processo',sql:"v.responsible->>'name'"},
    city:{about:'cidade do cliente, com a UF',sql:caseCity},state:{about:'estado do cliente (UF)',sql:stateOf(caseCity)},unit:{about:'unidade do cliente',sql:caseUnit},
    client:{about:'cliente',sql:"v.client->>'name'"},month:{about:'mês do cadastro (AAAA-MM)',sql:MONTH}}},
  pleading:{noun:'peças',from:'pleadings.pleadings_overview v',name:'v.client_name',shown:['pleading_type','situation','responsible'],fields:{
    pleading_type:{about:'tipo de peça',sql:'v.pleading_type'},matter_type:{about:'tipo de ação',sql:'v.matter_type'},responsible:{about:'responsável que assina',sql:'v.responsible'},
    situation:{about:'situação',sql:"CASE v.situation WHEN 'generating' THEN 'Escrevendo' WHEN 'reviewing' THEN 'Em conferência' WHEN 'failed' THEN 'Não concluída' WHEN 'concluded' THEN 'Concluída' ELSE 'Nova' END",code:'v.situation'},
    client:{about:'cliente',sql:'v.client_name'},month:{about:'mês do pedido (AAAA-MM)',sql:MONTH}}},
} satisfies Record<string,Entity>;
type EntityName=keyof typeof STATISTICS;
const GROUPS=200,PAGE=20,MISSING='Não informado';

const day=z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const requestFor=(entity:EntityName)=>{
  const {fields,noun}=STATISTICS[entity] as Entity,names=Object.keys(fields) as [string,...string[]],guide=Object.entries(fields).map(([key,{about}])=>`${key}: ${about}`).join('; ');
  return z.object({
    entity:z.literal(entity).describe(noun),
    groupBy:z.array(z.enum(names)).max(2).describe(`Contar ${noun} por até dois campos, combinados. Vazio para só o total. ${guide}.`),
    filters:z.array(z.object({field:z.enum(names),value:z.string().trim().min(1).max(120).nullable().describe('Texto ou parte dele, sem depender de acento; UF no estado. Null para os que não têm a informação.')}).strict()).max(5).describe('Só os que atendem a todos; vazio para todos.'),
    from:day.nullable().describe('Cadastrados a partir deste dia (AAAA-MM-DD); null sem limite.'),to:day.nullable().describe('Cadastrados até este dia, inclusive; null sem limite.'),
    status:z.enum(['active','inactive','all']).describe('active, salvo se a pessoa pedir os inativos ou todos.'),
    list:z.boolean().describe(`true quando a pessoa quer saber quais são, e não só quantos: traz os nomes, ${PAGE} por página.`),
    page:z.int().min(1).max(10000).describe('1 na primeira; proximaPagina para continuar a lista.'),
  }).strict();
};
export const RecordStatisticsRequest=z.union([requestFor('client'),requestFor('lead'),requestFor('case'),requestFor('pleading')]);
type Request=z.infer<typeof RecordStatisticsRequest>;

const plain=(sql:string)=>`translate(lower(${sql}),'áàâãäéèêëíìîïóòôõöúùûüç','aaaaaeeeeiiiiooooouuuuc')`;

export async function recordStatistics(db:RecordDatabase,request:Request){
  const entity=STATISTICS[request.entity] as Entity,params:unknown[]=[],add=(value:unknown)=>'$'+params.push(value);
  const sqlOf=(field:string)=>`nullif(btrim(${entity.fields[field]!.sql}),'')`;
  // The label or part of it ("externo"), or the stored code ("external"): "online" matched only by chance before.
  const matchOf=(field:string,value:string)=>{const code=entity.fields[field]!.code,label=`strpos(${plain(sqlOf(field))},${plain(value+'::text')})>0`;
    return code?`(${label} OR ${plain(code+'::text')}=${plain(value+'::text')})`:label;};
  const where=[request.status==='all'?'true':`v.status=${add(request.status)}`,
    ...request.filters.map(({field,value})=>value===null?`${sqlOf(field)} IS NULL`
      :field==='state'?`${sqlOf(field)}=upper(${add(value)})`:matchOf(field,add(value))),
    ...(request.from?[`v.created_at>=(${add(request.from)}::date)::timestamp AT TIME ZONE 'America/Sao_Paulo'`]:[]),
    ...(request.to?[`v.created_at<(${add(request.to)}::date+1)::timestamp AT TIME ZONE 'America/Sao_Paulo'`]:[])].join(' AND ');
  const groups=[...new Set(request.groupBy)],columns=groups.map(field=>`coalesce(${sqlOf(field)},'${MISSING}') AS ${field}`).join(',');
  const shown=entity.shown.map(field=>`${sqlOf(field)} AS ${field}`).join(',');
  // Always told, with any count: how many lack each information.
  const missing=Object.keys(entity.fields).map(field=>`'${field}',count(*) FILTER (WHERE ${sqlOf(field)} IS NULL)`).join(',');
  const parts=[`(SELECT json_build_object('total',count(*)::int,'missing',json_build_object(${missing})) FROM ${entity.from} WHERE ${where}) AS summary`,
    ...(groups.length?[`(SELECT json_agg(g) FROM (SELECT ${columns},count(*)::int AS quantidade,count(*) OVER ()::int AS grupos FROM ${entity.from} WHERE ${where}
      GROUP BY ${groups.map((_,index)=>index+1).join(',')} ORDER BY ${groups.length+1} DESC,${groups.map((_,index)=>index+1).join(',')} LIMIT ${GROUPS}) g) AS groups`]:[]),
    ...(request.list?[`(SELECT json_agg(r) FROM (SELECT ${entity.name} AS nome,${shown} FROM ${entity.from} WHERE ${where} ORDER BY 1,v.id LIMIT ${PAGE} OFFSET ${(request.page-1)*PAGE}) r) AS items`]:[])];
  const {rows:[row]}=await db.query<{summary:{total:number;missing:Record<string,number>};groups?:(Record<string,unknown>&{quantidade:number;grupos:number})[]|null;items?:Record<string,unknown>[]|null}>(`SELECT ${parts.join(',')}`,params);
  const total=row?.summary?.total??0,lacking=Object.fromEntries(Object.entries(row?.summary?.missing??{}).filter(([,count])=>count));
  const found=row?.groups??[],count=found[0]?.grupos??0,items=row?.items??[];
  return {o_que:entity.noun,total,...(total&&Object.keys(lacking).length?{semAInformacao:lacking}:{}),
    ...(groups.length?{por:groups,grupos:found.map(({grupos:_,...group})=>group),...(count>found.length?{gruposForaDaLista:count-found.length}:{})}:{}),
    ...(request.list?{lista:items,proximaPagina:request.page*PAGE<total?request.page+1:null}:{}),
    observacao:!total?'Nenhum cadastro atende a esse pedido.':`Contagem completa, feita no banco sobre todos os ${entity.noun} que atendem aos filtros.`};
}

/** Counts and lists for the Sophia, in the session of the person and over the same views as the screens. */
export function recordStatisticsTool(database:Pick<pg.Pool,'connect'>,actor:Actor,authorize:()=>Promise<void>):Specialist{
  return {id:'record_statistics',kind:'tool',requestSchema:RecordStatisticsRequest,
    description:'Contar, agrupar, comparar e listar clientes, leads, processos e peças por qualquer campo deles: bairro, cidade, estado, unidade, origem, guia, situação, tipo de ação, área, fase, etapa, responsável, canal, mês e outros. Use para "quantos", "quais", "qual tem mais", "por cidade", "sem origem", "deste mês" e cruzamentos de dois campos. A contagem é completa, feita no banco, e sempre diz em semAInformacao quantos estão sem cada campo. Se a pergunta tem mais de uma contagem, faça todas na mesma rodada, uma chamada para cada. Clientes não têm responsável próprio: conte processos por responsável. Para comparar tipos de cadastro, chame uma vez para cada um. Dados de uma pessoa específica vêm de record_search ou do administrador de contexto.',
    async run(raw){
      let value:unknown;try{value=JSON.parse(raw);}catch{throw new ServiceError('invalid_request',400);}
      const request=RecordStatisticsRequest.safeParse(value);
      if(!request.success)throw new ServiceError('invalid_request',400);
      await authorize();
      const result=await withSession(database,actor,db=>recordStatistics(db,request.data),{readOnly:true});
      return {specialistId:'record_statistics',text:JSON.stringify(result),sources:[{id:'records:'+request.data.entity,label:'Cadastro de '+STATISTICS[request.data.entity].noun}]};
    }};
}
