import {z} from 'zod';
import {ServiceError} from './errors.js';
import {RECORD_BATCH_LIMIT,type RecordAdapter,type RecordChange,type RecordDatabase,type RecordItem,type RecordItemOutcome,type RecordPreparation} from './record-management.js';

const labels={name:'Nome',cpf:'CPF',phone:'Telefone',address:'Endereço',neighborhood:'Bairro',city:'Cidade (IBGE)',city_name:'Cidade (texto livre)',
  unit:'Unidade',matter_type:'Tipo de ação',situation:'Situação',guide:'Guia',origin:'Origem',notes:'Anotações'};
type Field=keyof typeof labels;
const FieldSchema=z.object({field:z.enum(Object.keys(labels) as Field[]),value:z.string().max(3000)}).strict();
const fields=z.array(FieldSchema).max(13);
export const LeadRecordRequest=z.object({
  operation:z.literal('create'),
  channel:z.enum(['external','online']).nullable(),
  shared:fields,
  leads:z.array(z.object({fields:fields.min(1)}).strict()).min(1).max(RECORD_BATCH_LIMIT),
}).strict();
type Request=z.infer<typeof LeadRecordRequest>;

const text=(limit:number)=>z.string().trim().min(1).max(limit);
const valuesSchema=z.object({
  name:text(120),cpf:z.string().regex(/^\d{11}$/),phone:z.string().regex(/^\d{10,13}$/).nullable(),
  address:text(200).nullable(),neighborhood:text(120).nullable(),city_id:z.uuid().nullable(),city_name:text(120).nullable(),
  unit_id:z.uuid(),matter_type_id:z.uuid(),situation_id:z.uuid(),guide_id:z.uuid().nullable(),origin_id:z.uuid().nullable(),notes:text(3000).nullable(),
}).strict();
type Values=z.infer<typeof valuesSchema>;
const storedCommand=z.object({
  channel:z.enum(['external','online']),
  items:z.array(z.object({key:z.string().min(1).max(8),values:valuesSchema.nullable()}).strict()).min(1).max(RECORD_BATCH_LIMIT),
}).strict();
type DefaultUnit={id:string;name:string};
type Option={value:string;label:string};
type Reference='unit'|'matter_type'|'situation'|'guide'|'origin'|'city';
const references:Record<Reference,keyof Values>={unit:'unit_id',matter_type:'matter_type_id',situation:'situation_id',guide:'guide_id',origin:'origin_id',city:'city_id'};
const partial=new Set<Reference>(['matter_type','guide','origin']);
const channels={external:'Comercial externo',online:'Comercial online'};
const CLIENT_EXISTS='Já é cliente: o cadastro completo está na página Clientes.';

const digits=(value:string)=>value.replace(/[\s.()/+-]/g,'');
export const formatCpf=(cpf:string)=>cpf.replace(/^(\d{3})(\d{3})(\d{3})(\d{2})$/,'$1.$2.$3-$4');
const formatPhone=(phone:string)=>phone.length===11?phone.replace(/^(\d{2})(\d{5})(\d{4})$/,'($1) $2-$3'):phone.length===10?phone.replace(/^(\d{2})(\d{4})(\d{4})$/,'($1) $2-$3'):phone;
const brief=(value:string)=>value.length>160?value.slice(0,159)+'…':value;

type Resolved={values:Partial<Values>;details:RecordItem['details']};
type Options=(field:Reference,label:string)=>Promise<Option|string>;

/** Catalog lookups by visible name: exact first; matter type, guide and origin also accept a single partial match. */
function optionLookup(db:RecordDatabase):Options{
  const cache=new Map<string,Promise<Option|string>>();
  return (field,label)=>{
    const key=field+'\u0000'+label.toLowerCase();
    if(!cache.has(key))cache.set(key,(async()=>{
      const exact=await db.query<Option>('SELECT value,label FROM customers.lead_options WHERE field=$1 AND lower(label)=lower($2) ORDER BY sort_order,label LIMIT 6',[field,label]);
      if(exact.rows.length===1)return exact.rows[0]!;
      if(exact.rows.length>1)return `${labels[field]} “${label}” corresponde a mais de um cadastro.`;
      if(partial.has(field)){
        const term='%'+label.replace(/[\\%_]/g,'\\$&')+'%';
        const similar=await db.query<Option>('SELECT value,label FROM customers.lead_options WHERE field=$1 AND label ILIKE $2 ORDER BY sort_order,label LIMIT 6',[field,term]);
        if(similar.rows.length===1)return similar.rows[0]!;
        if(similar.rows.length>1)return `${labels[field]} “${label}” pode ser: ${similar.rows.map(item=>item.label).join(' | ')}.`;
      }
      return field==='city'?`Cidade “${label}” não encontrada no IBGE. Informe Cidade - UF ou registre como texto livre.`:`${labels[field]} “${label}” não encontrado.`;
    })());
    return cache.get(key)!;
  };
}

async function resolve(list:z.infer<typeof fields>,options:Options):Promise<Resolved|string>{
  const seen=new Set<Field>();
  const values:Partial<Values>={},details:RecordItem['details']=[];
  for(const {field,value} of list){
    if(seen.has(field))return `${labels[field]} aparece mais de uma vez.`;
    seen.add(field);
    const raw=value.trim();
    if(!raw)continue;
    if(field in references){
      const option=await options(field as Reference,raw);
      if(typeof option==='string')return option;
      Object.assign(values,{[references[field as Reference]]:option.value});
      details.push({label:field==='city'?'Cidade':labels[field],value:option.label});
      continue;
    }
    const parsed=field==='cpf'?z.string().regex(/^\d{11}$/).safeParse(digits(raw)):field==='phone'?z.string().regex(/^\d{10,13}$/).safeParse(digits(raw)):
      valuesSchema.shape[field as 'name'|'address'|'neighborhood'|'city_name'|'notes'].safeParse(raw);
    if(!parsed.success||!parsed.data)return field==='cpf'?`CPF inválido (“${raw}”): são 11 dígitos.`:`Confira ${labels[field]}.`;
    Object.assign(values,{[field]:parsed.data});
    const shown=field==='cpf'?formatCpf(parsed.data):field==='phone'?formatPhone(parsed.data):brief(parsed.data);
    details.push({label:field==='city_name'?'Cidade':labels[field],value:shown});
  }
  if(values.city_id&&values.city_name)return 'Informe a cidade pelo IBGE ou em texto livre, não os dois.';
  return {values,details};
}

async function prepare(db:RecordDatabase,request:Request,defaultUnit:DefaultUnit|null):Promise<RecordPreparation>{
  if(!request.channel)return {clarification:'Confirme com a pessoa se os leads são do Comercial externo ou do Comercial online. O canal não muda depois de criado.'};
  const options=optionLookup(db);
  const shared=await resolve(request.shared,options);
  if(typeof shared==='string')return {clarification:'Nos dados comuns a todos os leads: '+shared};
  const pending=await options('situation','Pendente');
  const items:(RecordItem&{values:Values|null})[]=[];
  for(const [index,lead] of request.leads.entries()){
    const key=String(index+1);
    const resolved=await resolve(lead.fields,options);
    const name=lead.fields.find(item=>item.field==='name')?.value.trim()||`Lead ${key}`;
    if(typeof resolved==='string'){items.push({key,title:name,details:[],blocked:resolved,notice:null,result:null,error:null,values:null});continue;}
    const values:Partial<Values>={...shared.values,...resolved.values},details=resolved.details.filter(detail=>detail.label!==labels.name);
    if(resolved.values.city_id)values.city_name=null;
    if(resolved.values.city_name)values.city_id=null;
    if(!values.situation_id){
      if(typeof pending==='string')return {clarification:'Não encontrei a situação Pendente. Peça a situação dos leads.'};
      values.situation_id=pending.value;details.push({label:'Situação',value:pending.label});
    }
    if(!values.unit_id&&defaultUnit){values.unit_id=defaultUnit.id;details.push({label:'Unidade',value:defaultUnit.name});}
    const missing=[!values.name?'nome':null,!values.cpf?'CPF':null,!values.matter_type_id?'tipo de ação':null,!values.unit_id?'unidade':null].filter(Boolean);
    const complete=valuesSchema.safeParse({phone:null,address:null,neighborhood:null,city_id:null,city_name:null,guide_id:null,origin_id:null,notes:null,...values});
    const blocked=missing.length?'Falta '+missing.join(', ')+'.':complete.success?null:'Confira os dados deste lead.';
    items.push({key,title:name,details,blocked,notice:null,result:null,error:null,values:blocked?null:complete.data!});
  }

  // Leads may repeat a CPF (only a notice); a CPF that is already a client blocks the lead.
  const cpfs=[...new Set(items.flatMap(item=>item.values?[item.values.cpf]:[]))];
  if(cpfs.length){
    const clients=new Set((await db.query<{document:string}>('SELECT document FROM customers.clients_overview WHERE document=ANY($1::text[])',[cpfs])).rows.map(row=>row.document));
    const leads=new Map((await db.query<{cpf:string;total:number}>('SELECT cpf,count(*)::int AS total FROM customers.leads_overview WHERE cpf=ANY($1::text[]) GROUP BY cpf',[cpfs])).rows.map(row=>[row.cpf,row.total]));
    const inBatch=new Map<string,number>();
    for(const item of items)if(item.values)inBatch.set(item.values.cpf,(inBatch.get(item.values.cpf)??0)+1);
    for(const item of items){
      if(!item.values)continue;
      const cpf=item.values.cpf;
      if(clients.has(cpf)){item.blocked=CLIENT_EXISTS;item.values=null;continue;}
      const notes=[leads.get(cpf)?`CPF já está em ${leads.get(cpf)} lead${leads.get(cpf)===1?'':'s'}.`:null,(inBatch.get(cpf)??0)>1?'CPF repetido neste lote.':null].filter(Boolean);
      item.notice=notes.length?notes.join(' '):null;
    }
  }
  const ready=items.filter(item=>item.values);
  if(!ready.length)return {clarification:'Nenhum lead pode ser criado: '+items.map(item=>`${item.title}: ${item.blocked}`).join(' | ')};

  // Details equal in every lead move to the header of the card.
  const header:RecordChange['details']=[{label:'Canal',value:channels[request.channel]},...shared.details];
  if(items.length>1)for(const detail of items[0]!.details){
    if(items.every(item=>item.details.some(entry=>entry.label===detail.label&&entry.value===detail.value))){
      header.push(detail);
      for(const item of items)item.details=item.details.filter(entry=>entry.label!==detail.label);
    }
  }
  const title=items.length===1?items[0]!.title:`${items.length} leads`;
  return {
    change:{entity:'lead',operation:'create',title,details:header.slice(0,20),state:'pending',
      items:items.map(({values:_,...item})=>({...item,details:item.details.slice(0,20)}))},
    data:{channel:request.channel,items:items.map(item=>({key:item.key,values:item.values}))},
  };
}

function itemError(error:unknown){
  const {code,message}=(error??{}) as {code?:string;message?:string};
  if(code==='23505'&&message==='lead_client_exists')return CLIENT_EXISTS;
  if(code==='22023'||code==='23503')return 'Uma referência escolhida não está mais disponível.';
  if(['23514','22001','23502','22P02'].includes(code??''))return 'Dados inválidos para o cadastro.';
  return null;
}

async function apply(db:RecordDatabase,operation:RecordChange['operation'],data:unknown,skip:readonly string[]):Promise<RecordItemOutcome[]>{
  const parsed=storedCommand.safeParse(data);
  if(operation!=='create'||!parsed.success)throw new ServiceError('invalid_record_proposal',409);
  const {channel,items}=parsed.data;
  if(!items.some(item=>item.values&&!skip.includes(item.key)))throw new ServiceError('invalid_request',400);
  const outcomes:RecordItemOutcome[]=[];
  for(const {key,values} of items){
    if(!values)continue;
    if(skip.includes(key)){outcomes.push({key,result:'skipped',error:null});continue;}
    const entries=Object.entries({channel,...values});
    // Each lead in its own savepoint: one refusal does not undo the others.
    await db.query('SAVEPOINT lead_item');
    try{
      await db.query(`INSERT INTO customers.leads (${entries.map(([column])=>column).join(',')}) VALUES (${entries.map((_,index)=>'$'+(index+1)).join(',')})`,entries.map(([,value])=>value));
      await db.query('RELEASE SAVEPOINT lead_item');
      outcomes.push({key,result:'applied',error:null});
    }catch(error){
      await db.query('ROLLBACK TO SAVEPOINT lead_item');
      const reason=itemError(error);
      if(!reason)throw error;
      outcomes.push({key,result:'failed',error:reason});
    }
  }
  return outcomes;
}

export function leadRecordAdapter(defaultUnit:DefaultUnit|null=null):RecordAdapter{
  return {entity:'lead',requestSchema:LeadRecordRequest,prepare:(db,request)=>prepare(db,LeadRecordRequest.parse(request),defaultUnit),apply,
    proposalDescription:`Preparar a criação de um ou mais leads (até ${RECORD_BATCH_LIMIT}) numa única proposta. channel: external (Comercial externo) ou online (Comercial online), somente se a pessoa disse; senão null. shared: dados comuns a todos os leads; leads: um item por pessoa com os próprios dados (nome e CPF são obrigatórios). matter_type é o tipo de ação dito pela pessoa; situation, se não for dita, fica Pendente; unit usa a unidade do solicitante. Cidade oficial em city como Cidade - UF; city_name é texto livre. A ferramenta prepara a proposta sem gravar.`};
}
