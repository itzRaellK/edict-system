import {RECORD_BATCH_LIMIT,type RecordAdapter} from './record-management.js';
import {contractAdapter,contractRequest,type EntityDefinition} from './record-contract.js';

export const formatCpf=(cpf:string)=>cpf.replace(/^(\d{3})(\d{3})(\d{3})(\d{2})$/,'$1.$2.$3-$4');
const formatPhone=(phone:string)=>phone.length===11?phone.replace(/^(\d{2})(\d{5})(\d{4})$/,'($1) $2-$3'):phone.length===10?phone.replace(/^(\d{2})(\d{4})(\d{4})$/,'($1) $2-$3'):phone;
const CLIENT_EXISTS='Já é cliente: o cadastro completo está na página Clientes.';
type DefaultUnit={id:string;name:string};

/** Leads under the universal record contract (docs/application/25-contrato-universal-de-cadastros.md). */
export function leadDefinition(defaultUnit:DefaultUnit|null=null):EntityDefinition{
  return {
    entity:'lead',noun:['lead','leads'],summary:'do Comercial, um ou vários, inclusive uma lista; canal Comercial externo ou online quando dito',
    table:'customers.leads',overview:'customers.leads_overview',details:'customers.lead_edit_details',options:'customers.lead_options',
    document:{column:'cpf',label:'CPF',format:formatCpf},
    fields:[
      {key:'channel',label:'Canal',column:'channel',kind:{type:'choice',choices:{external:'Comercial externo',online:'Comercial online'}},required:true,createOnly:true,mustBeStated:true},
      {key:'name',label:'Nome',column:'name',kind:{type:'text',limit:120},required:true},
      {key:'cpf',label:'CPF',column:'cpf',kind:{type:'digits',pattern:/^\d{11}$/,invalid:'CPF inválido: são 11 dígitos',format:formatCpf},required:true},
      {key:'phone',label:'Telefone',column:'phone',kind:{type:'digits',pattern:/^\d{10,13}$/,invalid:'Telefone inválido: DDD e número',format:formatPhone}},
      {key:'address',label:'Endereço',column:'address',kind:{type:'text',limit:200}},
      {key:'neighborhood',label:'Bairro',column:'neighborhood',kind:{type:'text',limit:120}},
      {key:'city',label:'Cidade',column:'city_id',kind:{type:'reference',option:'city',labelKey:'city'},clears:['city_name']},
      {key:'city_name',label:'Cidade (texto livre)',column:'city_name',kind:{type:'text',limit:120},clears:['city_id']},
      {key:'unit',label:'Unidade',column:'unit_id',kind:{type:'reference',option:'unit',labelKey:'unit'},required:true},
      {key:'matter_type',label:'Tipo de ação',column:'matter_type_id',kind:{type:'reference',option:'matter_type',labelKey:'matter_type',partial:true},required:true},
      {key:'situation',label:'Situação',column:'situation_id',kind:{type:'reference',option:'situation',labelKey:'situation'},required:true},
      {key:'guide',label:'Guia',column:'guide_id',kind:{type:'reference',option:'guide',labelKey:'guide',partial:true}},
      {key:'origin',label:'Origem',column:'origin_id',kind:{type:'reference',option:'origin',labelKey:'origin',partial:true}},
      {key:'notes',label:'Anotações',column:'notes',kind:{type:'text',limit:3000}},
    ],
    async defaults(lookup){
      const pending=await lookup(leadSituation,'Pendente');
      return {situation:typeof pending==='string'?'Não encontrei a situação Pendente. Peça a situação dos leads.':pending,
        ...(defaultUnit?{unit:{value:defaultUnit.id,label:defaultUnit.name}}:{})};
    },
    // A CPF that is already a client blocks the lead; a CPF repeated in other leads is only a notice.
    async checks(db,items){
      const result=new Map<string,{blocked?:string;notice?:string}>();
      const cpfs=[...new Set(items.flatMap(item=>item.values.cpf?[item.values.cpf]:[]))];
      if(!cpfs.length)return result;
      const clients=new Set((await db.query<{document:string}>('SELECT document FROM customers.clients_overview WHERE document=ANY($1::text[])',[cpfs])).rows.map(row=>row.document));
      const leads=await db.query<{cpf:string;id:string}>('SELECT cpf,id FROM customers.leads_overview WHERE cpf=ANY($1::text[])',[cpfs]);
      for(const item of items){
        const cpf=item.values.cpf;
        if(!cpf)continue;
        if(clients.has(cpf)){result.set(item.key,{blocked:CLIENT_EXISTS});continue;}
        const others=leads.rows.filter(row=>row.cpf===cpf&&row.id!==item.target?.id).length;
        if(others)result.set(item.key,{notice:`CPF já está em ${others} lead${others===1?'':'s'}.`});
      }
      return result;
    },
    errors:error=>error.code==='23505'&&error.message==='lead_client_exists'?CLIENT_EXISTS:null,
    description:`Leads do Comercial: criar, atualizar, inativar, reativar ou excluir definitivamente, de 1 a ${RECORD_BATCH_LIMIT} numa proposta (uma operação por proposta). shared: dados comuns a todos os itens; items: um por lead. Criação: target null; nome e CPF obrigatórios; channel (Comercial externo ou online) só se a pessoa disse; matter_type é o tipo de ação dito; situação sem informação fica Pendente e unidade fica a do solicitante. Atualização: target do lead e só os campos pedidos (value null remove um campo opcional). Inativar, reativar e excluir: só target, sem campos. target por id (referência da consulta record_search, preferível), document (CPF) ou name (nome completo). Cidade oficial em city como Cidade - UF; city_name é texto livre. Prepara a proposta sem gravar.`,
  };
}
const leadSituation=leadDefinition().fields.find(field=>field.key==='situation')!;

export const LeadRecordRequest=contractRequest(leadDefinition());
export function leadRecordAdapter(defaultUnit:DefaultUnit|null=null):RecordAdapter{
  return contractAdapter(leadDefinition(defaultUnit));
}
