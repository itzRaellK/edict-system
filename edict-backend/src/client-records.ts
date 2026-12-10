import {RECORD_BATCH_LIMIT,type RecordAdapter,type RecordDatabase} from './record-management.js';
import {contractAdapter,contractRequest,type EnrichItem,type EntityDefinition} from './record-contract.js';
import {clientRemoval,deleteClient,removalText,type RemoveObjects} from './client-removal.js';

export {clientRemoval,deleteClient,removalText,type RemoveObjects} from './client-removal.js';

const formatDocument=(value:string)=>value.length===14?value.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/,'$1.$2.$3/$4-$5'):value.replace(/^(\d{3})(\d{3})(\d{3})(\d{2})$/,'$1.$2.$3-$4');
const formatPhone=(phone:string)=>phone.length===11?phone.replace(/^(\d{2})(\d{5})(\d{4})$/,'($1) $2-$3'):phone.length===10?phone.replace(/^(\d{2})(\d{4})(\d{4})$/,'($1) $2-$3'):phone;
const formatPostalCode=(value:string)=>value.replace(/^(\d{5})(\d{3})$/,'$1-$2');
type DefaultUnit={id:string;name:string};

/**
 * A client created with the CPF of an active lead not yet converted is that lead's conversion, as on the Leads screen:
 * the client keeps lead_id (the database then marks the lead's documentation complete) and takes from the lead what the
 * person did not give. With repeated CPFs, the most recent lead. One query for the whole batch.
 */
async function convertLeads(db:RecordDatabase,items:EnrichItem[]){
  const cpfs=[...new Set(items.flatMap(item=>item.values.document?.length===11?[item.values.document]:[]))];
  const converted=new Set<string>();
  if(!cpfs.length)return converted;
  const {rows}=await db.query<{id:string;cpf:string;fields:Record<string,string|null>;labels:Record<string,string|null>}>(`SELECT DISTINCT ON (l.cpf) l.id,l.cpf,d.fields,d.labels
    FROM customers.leads_overview l JOIN customers.lead_edit_details d USING(id)
    WHERE l.cpf=ANY($1::text[]) AND l.status='active' AND l.client_id IS NULL ORDER BY l.cpf,l.updated_at DESC`,[cpfs]);
  const leads=new Map(rows.map(row=>[row.cpf,row]));
  const taken=new Set<string>();
  for(const item of items){
    const lead=leads.get(item.values.document??'');
    // lead_id is unique: a CPF repeated in the batch converts the lead only once.
    if(!lead||taken.has(lead.id))continue;
    taken.add(lead.id);converted.add(item.key);
    item.values.lead_id=lead.id;
    const set=(column:string,label:string,value:string|null|undefined,shown?:string|null)=>{
      if(!value)return;
      item.values[column]=value;
      const detail={label,value:shown??value},index=item.details.findIndex(entry=>entry.label===label);
      if(index>=0)item.details[index]=detail;else item.details.push(detail);
    };
    if(!item.given.has('phone'))set('phone','Telefone',lead.fields.phone,lead.fields.phone?formatPhone(lead.fields.phone):null);
    if(!item.given.has('address'))set('address','Endereço',lead.fields.address);
    if(!item.given.has('neighborhood'))set('neighborhood','Bairro',lead.fields.neighborhood);
    if(!item.given.has('city')&&!item.given.has('city_name')){
      if(lead.fields.city_id)set('city_id','Cidade',lead.fields.city_id,lead.labels.city);
      else set('city_name','Cidade (texto livre)',lead.fields.city_name);
    }
    // The unit of the lead wins over the requester's default unit.
    if(!item.given.has('unit'))set('unit_id','Unidade',lead.fields.unit_id,lead.labels.unit);
    if(!item.given.has('origin'))set('origin_id','Origem',lead.fields.origin_id,lead.labels.origin);
    if(!item.given.has('notes'))set('notes','Anotações',lead.fields.notes);
  }
  return converted;
}

/** Clients under the universal record contract (docs/application/25-contrato-universal-de-cadastros.md). */
export function clientDefinition(defaultUnit:DefaultUnit|null=null,removeObjects?:RemoveObjects):EntityDefinition{
  return {
    entity:'client',noun:['cliente','clientes'],summary:'pessoa física ou jurídica, inclusive a conversão de leads em clientes',
    table:'customers.clients',overview:'customers.clients_overview',details:'customers.client_edit_details',options:'customers.client_options',
    document:{column:'document',label:'CPF/CNPJ',format:formatDocument},
    fields:[
      {key:'name',label:'Nome',column:'name',kind:{type:'text',limit:160},required:true},
      {key:'document',label:'CPF/CNPJ',column:'document',kind:{type:'digits',pattern:/^(\d{11}|\d{14})$/,invalid:'CPF ou CNPJ inválido: 11 ou 14 dígitos',format:formatDocument},required:true},
      {key:'identity_number',label:'RG',column:'identity_number',kind:{type:'text',limit:20}},
      {key:'phone',label:'Telefone',column:'phone',kind:{type:'digits',pattern:/^\d{10,13}$/,invalid:'Telefone inválido: DDD e número',format:formatPhone}},
      {key:'postal_code',label:'CEP',column:'postal_code',kind:{type:'digits',pattern:/^\d{8}$/,invalid:'CEP inválido: são 8 dígitos',format:formatPostalCode}},
      {key:'address',label:'Endereço',column:'address',kind:{type:'text',limit:200}},
      {key:'neighborhood',label:'Bairro',column:'neighborhood',kind:{type:'text',limit:120}},
      {key:'city',label:'Cidade',column:'city_id',kind:{type:'reference',option:'city',labelKey:'city'},clears:['city_name','state_id']},
      {key:'city_name',label:'Cidade (texto livre)',column:'city_name',kind:{type:'text',limit:120},clears:['city_id']},
      {key:'state',label:'UF',column:'state_id',kind:{type:'reference',option:'state',labelKey:'state'}},
      {key:'unit',label:'Unidade',column:'unit_id',kind:{type:'reference',option:'unit',labelKey:'unit'},required:true},
      {key:'origin',label:'Origem',column:'origin_id',kind:{type:'reference',option:'origin',labelKey:'origin',partial:true}},
      {key:'notes',label:'Anotações',column:'notes',kind:{type:'text',limit:3000}},
    ],
    async defaults(){
      const values:Record<string,{value:string;label:string}>={};
      if(defaultUnit)values.unit={value:defaultUnit.id,label:defaultUnit.name};
      return values;
    },
    derive(values){if(values.document)values.person_type=values.document.length===11?'individual':'company';},
    derivedColumns:{person_type:'text',lead_id:'uuid'},
    enrich:{run:convertLeads,action:'Converter em cliente',notice:'Converte o lead.'},
    // One client per document; RG only for individuals; the state comes from an IBGE city.
    async checks(db,items){
      const result=new Map<string,{blocked?:string;notice?:string}>();
      const documents=[...new Set(items.flatMap(item=>item.values.document?[item.values.document]:[]))];
      const existing=documents.length?(await db.query<{id:string;name:string;document:string;status:string}>('SELECT id,name,document,status FROM customers.clients_overview WHERE document=ANY($1::text[])',[documents])).rows:[];
      for(const item of items){
        const document=item.values.document??(item.target?.fields?.document as string|undefined);
        const other=item.values.document?existing.find(row=>row.document===item.values.document&&row.id!==item.target?.id):undefined;
        if(other)result.set(item.key,{blocked:`Já existe cliente com este CPF/CNPJ: ${other.name}${other.status==='inactive'?' (inativo; reative o cadastro em vez de criar outro)':''}.`});
        else if(item.values.identity_number&&document?.length===14)result.set(item.key,{blocked:'RG só pode ser registrado para pessoa física.'});
        else if(item.values.state_id&&item.values.city_id)result.set(item.key,{blocked:'A UF vem da cidade do IBGE; informe só a cidade.'});
      }
      return result;
    },
    errors:error=>error.code!=='23505'?null:error.message?.includes('clients_document_key')?'Já existe cliente com este CPF/CNPJ.':'Esse lead já foi convertido em cliente.',
    removeOne:async(db,id,revision)=>{
      try{await deleteClient(db,id,revision,removeObjects);return true;}
      catch(error){if((error as {code?:string}).code==='record_changed')return false;throw error;}
    },
    async targetDetails(db,operation,target){
      return operation==='delete'?[{label:'Apaga também',value:removalText(await clientRemoval(db,target.id))}]:[];
    },
    description:`Clientes (pessoa física ou jurídica): criar, atualizar, inativar, reativar ou excluir definitivamente, de 1 a ${RECORD_BATCH_LIMIT} numa proposta (uma operação por proposta). shared: dados comuns a todos os itens; items: um por cliente. Criação: target null; nome e CPF/CNPJ obrigatórios; unidade fica a do solicitante. Converter lead em cliente é criar o cliente com o nome e o CPF do lead e só o que a pessoa disse nesta conversa: o sistema vincula o lead e copia dele telefone, endereço, bairro, cidade, unidade, origem e anotações; não copie campos do lead. Atualização: target do cliente e só os campos pedidos (value null remove um campo opcional). Inativar, reativar e excluir: só target, sem campos. target por id (referência da consulta record_search, preferível), document (CPF/CNPJ) ou name (nome completo). Cidade oficial em city como Cidade - UF; city_name é texto livre (com state, a UF). RG só para pessoa física. Prepara a proposta sem gravar.`,
  };
}

export const ClientRecordRequest=contractRequest(clientDefinition());
export function clientRecordAdapter(defaultUnit:DefaultUnit|null=null,removeObjects?:RemoveObjects):RecordAdapter{
  return contractAdapter(clientDefinition(defaultUnit,removeObjects));
}
