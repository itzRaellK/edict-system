import {CASE_IDENTITY_RULE,caseIdentity} from './case-identity.js';
import type pg from 'pg';
import {z} from 'zod';
import type {Specialist} from './agents/sophia-contract.js';
import type {Actor} from './contracts.js';
import {ServiceError} from './errors.js';
import {caseNumberMatch,contractAdapter,lookupFor,type EntityDefinition,type FieldDefinition,type Values} from './record-contract.js';
import {withSession,type RecordDatabase} from './record-management.js';
import {RECORD_SEARCH_LIMIT,recordSearchMatch} from './record-search.js';

const options='matters.case_record_options';
const matterType:FieldDefinition={key:'matter_type',label:'Tipo de ação principal',column:'matter_type_id',kind:{type:'reference',option:'matter_type',labelKey:'matter_type'},required:true};
const formatCNJ=(value:string)=>value.replace(/^(\d{7})(\d{2})(\d{4})(\d)(\d{2})(\d{4})$/,'$1-$2.$3.$4.$5.$6');
const secondaryTypesSchema=z.array(z.uuid()).max(20);

async function saveSecondaryTypes(db:RecordDatabase,id:string,values:Values){
  const stored=values['@secondary_types'];
  if(stored===undefined||stored===null)return;
  const types=secondaryTypesSchema.parse(JSON.parse(stored));
  await db.query(`UPDATE matters.case_matter_types SET status='inactive'
    WHERE case_id=$1 AND status='active' AND NOT (matter_type_id=ANY($2::uuid[]))`,[id,types]);
  if(!types.length)return;
  // Insert only new links. The validation trigger also runs before an INSERT that would conflict.
  await db.query(`UPDATE matters.case_matter_types SET status='active'
    WHERE case_id=$1 AND status='inactive' AND matter_type_id=ANY($2::uuid[])`,[id,types]);
  await db.query(`INSERT INTO matters.case_matter_types (case_id,matter_type_id)
    SELECT $1,kind.id FROM unnest($2::uuid[]) AS kind(id) WHERE NOT EXISTS (
      SELECT 1 FROM matters.case_matter_types link WHERE link.case_id=$1 AND link.matter_type_id=kind.id)`,[id,types]);
}

export function caseRecordAdapter(){
  const details='matters.case_record_details';
  const definition:EntityDefinition={
    entity:'case',noun:['processo','processos'],summary:'processos administrativos e judiciais dos clientes, identificados pelo protocolo ou número CNJ',
    table:'matters.cases',overview:details,details,options,caseNumbers:true,
    document:{column:'number_label',label:'Número',format:value=>value},
    fields:[
      {key:'client',label:'Cliente',column:'client_id',kind:{type:'person',clientsOnly:true},required:true,createOnly:true},
      {key:'phase',label:'Fase inicial',column:'step_id',kind:{type:'reference',option:'initial_phase',labelKey:'phase'},required:true,createOnly:true,mustBeStated:true},
      {key:'responsible',label:'Responsável',column:'responsible_user_id',kind:{type:'reference',option:'responsible',labelKey:'responsible'},required:true},
      {key:'practice_area',label:'Área',column:'practice_area_id',kind:{type:'reference',option:'practice_area',labelKey:'practice_area'},required:true},
      matterType,
      {key:'protocol_number',label:'Protocolo',column:'protocol_number',kind:{type:'text',limit:40}},
      {key:'lawsuit_number',label:'Número CNJ',column:'lawsuit_number',kind:{type:'digits',pattern:/^\d{20}$/,invalid:'O número CNJ precisa de vinte dígitos',format:formatCNJ}},
      {key:'secondary_types',label:'Tipos de ação secundários',column:'@secondary_types',kind:{type:'virtual'}},
      {key:'notes',label:'Anotações',column:'notes',kind:{type:'text',limit:3000}},
      {key:'step',label:'Etapa',column:'step_id',kind:{type:'reference',option:'step',labelKey:'step',partial:true},updateOnly:true},
    ],
    itemTitle(details){
      const client=details.find(item=>item.label==='Cliente')?.value.replace(/ · cliente$/,'');
      const type=details.find(item=>item.label===matterType.label)?.value;
      return [client,type].filter(Boolean).join(' · ').slice(0,200)||undefined;
    },
    async resolveVirtual(db,field,raw){
      const names=raw.split(/[;\n]/).map(name=>name.trim()).filter(Boolean);
      if(names.length>20)return 'Informe até vinte tipos de ação secundários.';
      const fieldOption={...matterType,label:field.label};
      const lookup=await lookupFor(db,{options},names.map(label=>({field:fieldOption,label})));
      const types=new Map<string,string>();
      for(const name of names){
        const resolved=await lookup(fieldOption,name);
        if(typeof resolved==='string')return resolved;
        types.set(resolved.value,resolved.label);
      }
      return {stored:JSON.stringify([...types.keys()]),shown:[...types.values()].join('; ')||'Remover todos'};
    },
    afterCreate:saveSecondaryTypes,afterUpdate:saveSecondaryTypes,
    errors:error=>({invalid_matter_type:'O tipo de ação principal precisa estar ativo e pertencer à área escolhida.',
      invalid_secondary_matter_types:'Os tipos secundários devem estar ativos, pertencer à mesma área e ser diferentes do tipo principal.',
      invalid_start_step:'A etapa inicial da fase mudou. Peça uma nova proposta.',invalid_step:'A etapa escolhida não está mais disponível. Peça uma nova proposta.',
      case_inactive:'Reative o processo antes de mudar a etapa.',
    } as Record<string,string>)[error.message??'']??null,
    description:'Criar, atualizar, inativar, reativar ou excluir processos. Na criação, cliente pelo nome completo ou CPF/CNPJ, fase inicial Administrativo ou Judicial, responsável pelo nome completo, área e tipo de ação principal. Protocolo, CNJ e anotações são opcionais. O processo começa na primeira etapa da fase inicial. Na edição, step muda a etapa, com o nome da fase quando houver etapas iguais (por exemplo, “Judicial · Preparação”); arquivar ou registrar pagamento é escolher a etapa da fase Encerramento. Separe tipos de ação secundários por ponto e vírgula; enviar null na edição remove todos. Para cadastro existente, consulte case_search por número ou pelo nome ou CPF/CNPJ do cliente; use a referência id recebida, ou target by number com CNJ ou protocolo exato. Sem número registrado, use a referência da consulta.',
  };
  return contractAdapter(definition);
}

const clientCaseRequest=z.object({
  client:z.string().trim().min(2).max(160).describe('Nome completo ou parte do nome do cliente, ou CPF/CNPJ completo, com ou sem máscara.'),
  page:z.int().min(1).max(100000).describe('1 na primeira consulta; use a página indicada em proximaPagina se o usuário pedir mais resultados.'),
}).strict();
const caseSearchRequest=z.union([
  z.object({number:z.string().trim().min(1).max(40).describe('Número CNJ ou protocolo administrativo exato.')}).strict(),
  clientCaseRequest,
]);

/** Each process with its identification: action type and number (masked CNJ or protocol), or without number. */
const identified=(rows:unknown[])=>(rows as {tipoDeAcao?:string;numero?:string|null;protocolo?:string|null}[]).map(row=>({...row,...caseIdentity(row.tipoDeAcao,row.numero,row.protocolo)}));
const caseFields=`c.id AS ref,c.matter_type->>'name' AS "tipoDeAcao",c.phase->>'name' AS fase,c.step->>'name' AS etapa,c.status`;

async function searchClientCases(db:RecordDatabase,{client,page}:z.infer<typeof clientCaseRequest>){
  const match=recordSearchMatch(client,'v.name','v.document',1,true);
  const offset=(page-1)*RECORD_SEARCH_LIMIT;
  const numbers=',c.lawsuit_number AS numero,c.protocol_number AS protocolo';
  const {rows:[result]}=await db.query<{clients:{nome:string;finalDoDocumento:string}[];total:number;processos:unknown[]}>(`WITH candidates AS MATERIALIZED (
      SELECT v.id,v.name,right(v.document,4) AS document_end FROM customers.clients_overview v
      WHERE ${match.sql} ORDER BY v.name,v.id LIMIT ${RECORD_SEARCH_LIMIT+1}
    ), cases AS MATERIALIZED (
      SELECT ${caseFields}${numbers},c.updated_at FROM matters.cases_overview c
      JOIN candidates p ON p.id::text=c.client->>'id' WHERE (SELECT count(*) FROM candidates)=1
    ) SELECT coalesce((SELECT json_agg(json_build_object('nome',name,'finalDoDocumento',document_end) ORDER BY name,id) FROM candidates),'[]') AS clients,
      (SELECT count(*)::int FROM cases) AS total,
      coalesce((SELECT json_agg(to_jsonb(listed)-'updated_at' ORDER BY listed.updated_at DESC,listed.ref)
        FROM (SELECT * FROM cases ORDER BY updated_at DESC,ref LIMIT ${RECORD_SEARCH_LIMIT} OFFSET $2) listed),'[]') AS processos`,[match.value,offset]);
  if(!result?.clients.length)return {processos:[],observacao:'Nenhum cliente encontrado. Confira o nome ou peça o CPF/CNPJ completo.'};
  if(result.clients.length>1)return {processos:[],clientes:result.clients.slice(0,RECORD_SEARCH_LIMIT),
    observacao:'Há mais de um cliente com esse nome. Peça o CPF/CNPJ completo antes de listar os processos.'};
  return {cliente:result.clients[0]!.nome,total:result.total,processos:identified(result.processos),
    proximaPagina:offset+result.processos.length<result.total?page+1:null,
    ...(!result.total?{observacao:'O cliente foi encontrado e não tem processos cadastrados.'}:{})};
}

export function caseSearchTool(database:Pick<pg.Pool,'connect'>,actor:Actor,authorize:()=>Promise<void>):Specialist{
  return {id:'case_search',kind:'tool',requestSchema:caseSearchRequest,
    description:'Consultar pelo número CNJ ou protocolo, ou listar processos de um cliente pelo nome ou CPF/CNPJ. Na lista, identifique cada processo por identificacao (tipo de ação e número, ou sem número cadastrado). Se houver homônimos, peça o CPF/CNPJ antes de listar. Se houver vários processos e a pessoa quer falar de um só, peça para escolher. Use proximaPagina se a pessoa quiser continuar a lista.',
    async run(raw){
      let value:unknown;try{value=JSON.parse(raw);}catch{throw new ServiceError('invalid_request',400);}
      const request=caseSearchRequest.safeParse(value);
      if(!request.success)throw new ServiceError('invalid_request',400);
      await authorize();
      const input=request.data;
      const result=await withSession(database,actor,async db=>{
        if('client' in input)return searchClientCases(db,input);
        const {rows}=await db.query(`SELECT ${caseFields},c.client->>'name' AS cliente,c.matter_type->>'name' AS assunto,
          c.lawsuit_number AS numero,c.protocol_number AS protocolo,count(*) OVER ()::int AS total
          FROM matters.cases_overview c WHERE ${caseNumberMatch('c','$1::text')} ORDER BY c.updated_at DESC,c.id LIMIT ${RECORD_SEARCH_LIMIT}`,[input.number]);
        return {processos:identified(rows)};
      },{readOnly:true});
      return {specialistId:'case_search',text:JSON.stringify({...result,regra:CASE_IDENTITY_RULE}),sources:[{id:'records:case',label:'Processos do Edict'}]};
    }};
}
