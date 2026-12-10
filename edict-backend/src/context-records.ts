import {z} from 'zod';
import {RECORD_BATCH_LIMIT,type RecordAdapter,type RecordDatabase} from './record-management.js';
import {contractAdapter,contractRequest,lookupFor,type EntityDefinition,type FieldDefinition,type Values} from './record-contract.js';

/**
 * Demands and interactions of the client (schema context, docs/database/supabase/context/readme.md) under the universal
 * record contract. An interaction is born linked to the right demand: the matter types said by the person pick the
 * person's active demand of that type or create it.
 */
export const formatDocument=(value:string)=>value.length===14?value.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/,'$1.$2.$3/$4-$5'):value.replace(/^(\d{3})(\d{3})(\d{3})(\d{2})$/,'$1.$2.$3-$4');
type DefaultUnit={id:string;name:string};
const OPTIONS='context.options';
const person:FieldDefinition={key:'person',label:'Pessoa',column:'client_id',kind:{type:'person'},required:true,createOnly:true};
const matterType:FieldDefinition={key:'matter_type',label:'Tipo de ação',column:'matter_type_id',kind:{type:'reference',option:'matter_type',labelKey:'matter_type',partial:true},required:true};
const personName=(details:{label:string;value:string}[])=>details.find(detail=>detail.label==='Pessoa')?.value.split(' · ')[0];

/** Document of the person of a record being created (client or lead), for matching demands. */
async function personDocument(db:RecordDatabase,values:Values){
  if(values.client_id)return (await db.query<{document:string}>('SELECT document FROM customers.clients_overview WHERE id=$1',[values.client_id])).rows[0]?.document;
  if(values.lead_id)return (await db.query<{cpf:string}>('SELECT cpf FROM customers.leads_overview WHERE id=$1',[values.lead_id])).rows[0]?.cpf;
  return undefined;
}

/** Active demands of the person by matter type (most recent first). */
async function activeDemands(db:RecordDatabase,document:string,types:string[]){
  const {rows}=await db.query<{id:string;matter_type_id:string}>(`SELECT id,matter_type->>'id' AS matter_type_id FROM context.demands_overview
    WHERE person_document=$1 AND status='active' AND matter_type->>'id'=ANY($2::text[]) ORDER BY updated_at DESC`,[document,types]);
  return rows;
}

const linksSchema=z.array(z.object({demandId:z.uuid().nullable(),matterTypeId:z.uuid()}).strict()).min(1).max(5);

export function interactionDefinition(defaultUnit:DefaultUnit|null=null):EntityDefinition{
  return {
    entity:'interaction',noun:['movimentação','movimentações'],summary:'do cliente ou do lead: atendimento presencial, visita externa, ligação, retorno, com o que a pessoa trouxe, relatou e o que ficou pendente',
    table:'context.interactions',overview:'context.interactions_overview',details:'context.interaction_edit_details',options:OPTIONS,
    nameColumn:'person_name',document:{column:'person_document',label:'Documento',format:formatDocument},
    fields:[
      person,
      {key:'kind',label:'Tipo',column:'kind_id',kind:{type:'reference',option:'kind',labelKey:'kind',partial:true},required:true},
      {key:'occurred_at',label:'Data e hora',column:'occurred_at',kind:{type:'datetime'}},
      {key:'unit',label:'Unidade',column:'unit_id',kind:{type:'reference',option:'unit',labelKey:'unit'},required:true},
      {key:'report',label:'Relato',column:'report',kind:{type:'text',limit:20000},required:true},
      {key:'pending',label:'Pendências',column:'pending',kind:{type:'text',limit:5000}},
      {key:'demands',label:'Demanda',column:'@demands',kind:{type:'virtual'},createOnly:true},
    ],
    async defaults(){const result:Record<string,{value:string;label:string}>={};if(defaultUnit)result.unit={value:defaultUnit.id,label:defaultUnit.name};return result;},
    itemTitle:details=>{const name=personName(details),kind=details.find(detail=>detail.label==='Tipo')?.value;return name&&kind?`${kind} · ${name}`:name;},
    // Matter types said by the person ("salário-maternidade; LOAS") → the person's active demand of each, or a new one.
    async resolveVirtual(db,_field,raw,values){
      const document=await personDocument(db,values);
      if(!document)return 'Indique a pessoa antes da demanda.';
      const names=[...new Set(raw.split(/[;,\n]/).map(name=>name.trim()).filter(Boolean))];
      if(!names.length||names.length>5)return 'Informe de 1 a 5 tipos de ação para a demanda.';
      const lookup=await lookupFor(db,{options:OPTIONS},names.map(label=>({field:matterType,label})));
      const types:{id:string;label:string}[]=[];
      for(const name of names){const option=await lookup(matterType,name);if(typeof option==='string')return option;types.push({id:option.value,label:option.label});}
      const existing=await activeDemands(db,document,types.map(type=>type.id));
      const links=types.map(type=>({demandId:existing.find(item=>item.matter_type_id===type.id)?.id??null,matterTypeId:type.id}));
      return {stored:JSON.stringify(links),shown:types.map((type,index)=>`${type.label} (${links[index]!.demandId?'existente':'nova'})`).join('; ')};
    },
    async afterCreate(db,id,values){
      const raw=values['@demands'];
      if(!raw)return;
      for(const link of linksSchema.parse(JSON.parse(raw))){
        const demandId=link.demandId??(await db.query<{id:string}>('INSERT INTO context.demands (client_id,lead_id,matter_type_id) VALUES ($1,$2,$3) RETURNING id',
          [values.client_id??null,values.lead_id??null,link.matterTypeId])).rows[0]!.id;
        await db.query('INSERT INTO context.interaction_demands (interaction_id,demand_id) VALUES ($1,$2)',[id,demandId]);
      }
    },
    errors:error=>error.code==='22023'&&error.message==='person_mismatch'?'A demanda é de outra pessoa.':null,
    description:`Movimentações do cliente ou do lead (o trabalho feito com ele no escritório): criar, atualizar, inativar, reativar ou excluir, de 1 a ${RECORD_BATCH_LIMIT} numa proposta. Criação: target null; person é o nome completo ou o CPF/CNPJ da pessoa; kind é o tipo (Atendimento presencial, Visita externa, Ligação, Retorno); report é o relato com o que a pessoa trouxe, disse e o que foi esclarecido, só com o que foi informado; pending são as pendências e compromissos; occurred_at só se a data e a hora foram ditas (ISO 8601), senão fica a hora do registro; unit fica a do solicitante. demands: os tipos de ação a que a movimentação se refere, separados por ponto e vírgula, quando o assunto foi dito; liga à demanda ativa da pessoa daquele tipo ou cria uma nova; sem assunto, a movimentação fica geral da pessoa. Atualização, inativação e exclusão: target por id (referência de client_context). Prepara a proposta sem gravar.`,
  };
}

export function demandDefinition():EntityDefinition{
  return {
    entity:'demand',noun:['demanda','demandas'],summary:'cada assunto da pessoa',
    table:'context.demands',overview:'context.demands_overview',details:'context.demand_edit_details',options:OPTIONS,
    nameColumn:'person_name',document:{column:'person_document',label:'Documento',format:formatDocument},
    fields:[person,matterType],
    itemTitle:details=>{const name=personName(details),type=details.find(detail=>detail.label==='Tipo de ação')?.value;return name&&type?`${type} · ${name}`:name;},
    // Another active demand of the same type for the person is only a notice (a second attempt is possible).
    async checks(db,items){
      const result=new Map<string,{blocked?:string;notice?:string}>();
      for(const item of items){
        if(item.operation!=='create'||!item.values.matter_type_id)continue;
        const document=await personDocument(db,item.values);
        if(document&&(await activeDemands(db,document,[item.values.matter_type_id])).length)result.set(item.key,{notice:'A pessoa já tem uma demanda ativa deste tipo.'});
      }
      return result;
    },
    errors:error=>error.code==='22023'&&error.message==='person_mismatch'?'O processo é de outra pessoa.':null,
    description:'Demandas da pessoa (cada assunto, com o tipo de ação, que pode virar processo): criar, atualizar o tipo de ação (reclassificar), inativar, reativar ou excluir. Criação: person (nome completo ou CPF/CNPJ) e matter_type. Atualização, inativação e exclusão: target por id (referência de client_context). Movimentações já criam a demanda quando o assunto é dito; use esta ferramenta para abrir ou reclassificar uma demanda sem movimentação.',
  };
}

export const InteractionRecordRequest=contractRequest(interactionDefinition());
export function interactionRecordAdapter(defaultUnit:DefaultUnit|null=null):RecordAdapter{return contractAdapter(interactionDefinition(defaultUnit));}
export function demandRecordAdapter():RecordAdapter{return contractAdapter(demandDefinition());}
