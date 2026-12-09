import {z} from 'zod';
import {ServiceError} from './errors.js';
import type {RecordAdapter,RecordChange,RecordDatabase,RecordPreparation} from './record-management.js';

const labels={name:'Nome',document:'CPF/CNPJ',identity_number:'RG',phone:'Telefone',postal_code:'CEP',address:'Endereço',
  neighborhood:'Bairro',city:'Cidade (IBGE)',city_name:'Cidade (texto livre)',state:'UF',unit:'Unidade',origin:'Origem',notes:'Anotações'};
const FieldSchema=z.object({field:z.enum(Object.keys(labels) as (keyof typeof labels)[]),value:z.string().max(3000).nullable()}).strict();
const fields=z.array(FieldSchema).min(1).max(13);
const target=z.object({by:z.enum(['document','name']),value:z.string().trim().min(2).max(160)}).strict();
export const ClientRecordRequest=z.discriminatedUnion('operation',[
  z.object({operation:z.literal('create'),fields}).strict(),
  z.object({operation:z.literal('update'),target,fields}).strict(),
  z.object({operation:z.literal('inactivate'),target}).strict(),
  z.object({operation:z.literal('delete'),target}).strict(),
]);

const requiredText=(limit:number)=>z.string().trim().min(1).max(limit);
const digits=(pattern:RegExp)=>z.string().transform(value=>value.replace(/[ .()/+-]/g,'')).pipe(z.string().regex(pattern));
const valuesSchema=z.object({
  name:requiredText(160),document:z.string().regex(/^(\d{11}|\d{14})$/),person_type:z.enum(['individual','company']),
  identity_number:requiredText(20).nullable(),phone:z.string().regex(/^\d{10,13}$/).nullable(),postal_code:z.string().regex(/^\d{8}$/).nullable(),
  address:requiredText(200).nullable(),neighborhood:requiredText(120).nullable(),notes:requiredText(3000).nullable(),
  city_id:z.uuid().nullable(),city_name:requiredText(120).nullable(),state_id:z.uuid().nullable(),unit_id:z.uuid(),origin_id:z.uuid().nullable(),
}).strict();
const storedTarget=z.object({id:z.uuid(),revision:z.string().min(1).max(64)}).strict();
const storedValues=valuesSchema.partial();
const allowedInputs={...valuesSchema.shape,document:digits(/^(\d{11}|\d{14})$/),phone:digits(/^\d{10,13}$/).nullable(),postal_code:digits(/^\d{8}$/).nullable()};
type Values=z.infer<typeof storedValues>;
type ClientTarget={id:string;name:string;document:string;status:'active'|'inactive';city:string|null;revision:string;unit:string;hasOfficialCity:boolean;hasIdentityNumber:boolean};
type Target=z.infer<typeof target>;
type Option={value:string;label:string};
type DefaultUnit={id:string;name:string};
type Request=z.infer<typeof ClientRecordRequest>;

function identifier(client:ClientTarget){
  return [client.name,'documento final '+client.document.slice(-4),client.city,client.unit,client.status==='inactive'?'inativo':null].filter(Boolean).join(' · ');
}

async function findClient(db:RecordDatabase,target:Target){
  const document=target.by==='document';
  const value=document?(allowedInputs.document.safeParse(target.value).data??''):target.value;
  if(!value)return {clarification:'Informe o CPF ou CNPJ completo do cliente.'};
  const lookup=document?'v.document=$1':'lower(v.name)=lower($1)';
  const {rows}=await db.query<ClientTarget>(`SELECT v.id,v.name,v.document,v.status,v.city,v.updated_at::text AS revision,
      d.labels->>'unit' AS unit,(d.fields->>'city_id') IS NOT NULL AS "hasOfficialCity",(d.fields->>'identity_number') IS NOT NULL AS "hasIdentityNumber"
    FROM customers.clients_overview v JOIN customers.client_edit_details d USING(id) WHERE ${lookup} ORDER BY v.id LIMIT 6`,[value]);
  if(rows.length===1)return rows[0]!;
  if(rows.length>1)return {clarification:'Há mais de um cadastro correspondente. Peça o CPF/CNPJ, se pesquisou pelo nome. Se o documento estiver repetido, oriente a conferir os cadastros na página Clientes. Registros encontrados: '+rows.slice(0,5).map(identifier).join(' | ')};
  if(!document){
    const term=value.replace(/[\\%_]/g,'\\$&');
    const candidates=await db.query<{name:string}>(`SELECT DISTINCT name FROM customers.clients_overview WHERE name ILIKE $1 ORDER BY name LIMIT 5`,['%'+term+'%']);
    if(candidates.rowCount)return {clarification:'Peça o nome completo ou o CPF/CNPJ. Nomes encontrados: '+candidates.rows.map(item=>item.name).join(' | ')};
  }
  return {clarification:'Nenhum cliente corresponde a esse identificador. Peça para a pessoa conferir o nome completo ou o CPF/CNPJ.'};
}

async function option(db:RecordDatabase,field:'unit'|'origin'|'city'|'state',label:string){
  const {rows}=await db.query<Option>(`SELECT value,label FROM customers.client_options WHERE field=$1
    AND (lower(label)=lower($2) OR ($1='state' AND right(label,2)=upper($2))) LIMIT 2`,[field,label]);
  return rows.length===1?rows[0]:undefined;
}

async function prepareValues(db:RecordDatabase,changes:z.infer<typeof fields>,creating:boolean,client:ClientTarget|undefined,defaultUnit:DefaultUnit|null){
  const requested=new Map(changes.map(({field,value})=>[field,value]));
  if(requested.size!==changes.length)return {clarification:'Cada campo deve aparecer só uma vez na proposta.'};
  if(requested.has('city')&&requested.has('city_name'))return {clarification:'Confirme se a cidade deve ser cadastrada pelo IBGE ou em texto livre.'};
  if(requested.get('city')&&requested.get('state'))return {clarification:'Informe o município já com a UF no campo Cidade. O cadastro obtém a UF da cidade oficial.'};
  const values:Values={};
  const details:RecordChange['details']=[];
  for(const [field,input] of requested){
    const raw=input?.trim()||null;
    if(field==='unit'||field==='origin'||field==='city'||field==='state'){
      const resolved=raw?await option(db,field,raw):undefined;
      if(raw&&!resolved||field==='unit'&&!resolved)return {clarification:`Confirme ${labels[field]} com o nome cadastrado. Para cidade oficial, informe Cidade - UF.`};
      const reference=resolved?.value??null;
      if(field==='unit')values.unit_id=resolved!.value;
      else if(field==='origin')values.origin_id=reference;
      else if(field==='city'){
        values.city_id=reference;
        values.city_name=null;
        if(reference)values.state_id=null;
      }else values.state_id=reference;
      details.push({label:field==='city'&&!raw?'Cidade':labels[field],value:resolved?.label??'Remover'});
      continue;
    }
    const parsed=allowedInputs[field].safeParse(raw);
    if(!parsed.success)return {clarification:`Confira o valor de ${labels[field]}.`};
    Object.assign(values,{[field]:parsed.data});
    if(field==='city_name'&&parsed.data)values.city_id=null;
    details.push({label:labels[field],value:parsed.data??'Remover'});
  }
  const document=values.document??client?.document;
  if(values.document){
    values.person_type=values.document.length===11?'individual':'company';
    details.push({label:'Tipo de pessoa',value:values.person_type==='individual'?'Pessoa física':'Pessoa jurídica'});
  }
  const hasIdentityNumber=values.identity_number===undefined?client?.hasIdentityNumber:Boolean(values.identity_number);
  if(document?.length===14&&hasIdentityNumber)
    return {clarification:'RG só pode ser registrado para pessoa física. Se estiver mudando o cadastro para CNPJ, confirme a remoção do RG.'};
  if(values.state_id&&client?.hasOfficialCity&&values.city_id!==null)
    return {clarification:'A UF deste cadastro vem da cidade do IBGE. Informe a nova Cidade - UF ou peça para substituir a cidade oficial por texto livre.'};
  if(creating){
    if(!values.name||!values.document){
      const missing=[!values.name?'nome completo ou razão social':null,!values.document?'CPF/CNPJ':null].filter(Boolean);
      return {clarification:'Para criar o cliente, peça '+missing.join(' e ')+'.'};
    }
    if(!values.unit_id){
      if(!defaultUnit)return {clarification:'Para criar o cliente, confirme a unidade que deve receber o cadastro.'};
      values.unit_id=defaultUnit.id;
      details.push({label:'Unidade',value:defaultUnit.name});
    }
  }
  return {values,details};
}

async function prepare(db:RecordDatabase,request:Request,defaultUnit:DefaultUnit|null):Promise<RecordPreparation>{
  const client='target' in request?await findClient(db,request.target):undefined;
  if(client&&'clarification' in client)return client;
  if(request.operation==='inactivate'&&client?.status==='inactive')return {clarification:'Esse cliente já está inativo. Informe a situação atual.'};
  const draft='fields' in request?await prepareValues(db,request.fields,request.operation==='create',client,defaultUnit):{details:[],values:{}};
  if('clarification' in draft)return {clarification:draft.clarification!};
  const {details,values}=draft;
  if(client)details.unshift({label:'Cadastro',value:identifier(client)});
  // Deleting for good: the proposal says what goes with the client.
  if(request.operation==='delete'&&client)details.push({label:'Apaga também',value:removalText(await clientRemoval(db,client.id))});
  const title=client?.name??values.name!;
  return {change:{entity:'client',operation:request.operation,title,details,state:'pending'},
    data:{values,target:client?{id:client.id,revision:client.revision}:null}};
}

const storedCommand=z.object({target:storedTarget.nullable(),values:storedValues}).strict();

/** Storage of the client folders: files of the deleted documents are removed after the deletion commits. */
export type RemoveObjects=(keys:string[])=>Promise<void>;
/** The list of what goes with the client, in words ("2 documentos, 1 processo..."), or that nothing else goes. */
export function removalText(removal:{documents:number;cases:number;interactions:number;demands:number}){
  const parts=[[removal.documents,'documento','documentos'],[removal.cases,'processo','processos'],[removal.interactions,'movimentação','movimentações'],[removal.demands,'demanda','demandas']] as const;
  const listed=parts.filter(([count])=>count>0).map(([count,one,many])=>count+' '+(count===1?one:many));
  return listed.length?listed.join(', '):'nada além do cadastro';
}
/** What goes with a client deleted for good (shown before confirming). */
export async function clientRemoval(db:RecordDatabase,clientId:string){
  const {rows}=await db.query<{name:string;documents:number;cases:number;interactions:number;demands:number}>(`SELECT c.name,
    (SELECT count(*)::int FROM documents.documents d WHERE d.client_id=c.id) AS documents,
    (SELECT count(*)::int FROM matters.cases k WHERE k.client_id=c.id) AS cases,
    (SELECT count(*)::int FROM context.interactions i WHERE i.client_id=c.id AND i.lead_id IS NULL) AS interactions,
    (SELECT count(*)::int FROM context.demands m WHERE m.client_id=c.id AND m.lead_id IS NULL) AS demands
    FROM customers.clients c WHERE c.id=$1`,[clientId]);
  if(!rows[0])throw new ServiceError('client_not_found',404);
  return rows[0];
}
/**
 * Deletes a client for good, with everything that is only theirs: the documents of the folder (rows here, files after
 * the commit), the processes and the context registered only on the client (database cascade and trigger). The lead
 * stays. The same path for the screen and for the Sophia. With a revision, only the version read is deleted.
 */
export async function deleteClient(db:RecordDatabase,clientId:string,revision:string|null,removeObjects?:RemoveObjects){
  const {rows:documents}=await db.query<{id:string}>('SELECT id FROM documents.documents WHERE client_id=$1 ORDER BY id',[clientId]);
  const keys:string[]=[];
  for(const document of documents){
    const {rows}=await db.query<{data:{key:string;thumbnail_key:string|null;context_key:string|null}}>(
      "SELECT documents.delete_client_document(current_setting('request.jwt.claim.sub')::uuid,users.current_actor_id(),$1) AS data",[document.id]);
    const removed=rows[0]!.data;keys.push(...[removed.key,removed.thumbnail_key,removed.context_key].filter((key):key is string=>!!key));
  }
  const result=revision?await db.query('DELETE FROM customers.clients WHERE id=$1 AND updated_at=$2::timestamptz',[clientId,revision])
    :await db.query('DELETE FROM customers.clients WHERE id=$1',[clientId]);
  if(!result.rowCount)throw new ServiceError(revision?'record_changed':'client_not_found',revision?409:404);
  if(keys.length&&removeObjects)db.onCommit?.(()=>removeObjects(keys));
  return {documents:documents.length};
}

async function apply(db:RecordDatabase,operation:RecordChange['operation'],data:unknown,removeObjects?:RemoveObjects){
  const parsed=storedCommand.safeParse(data);
  if(!parsed.success)throw new ServiceError('invalid_record_proposal',409);
  const {target,values}=parsed.data;
  const entries=Object.entries(values),parameters=entries.map(([,value])=>value);
  if(operation==='create'){
    if(target||!values.name||!values.document||!values.unit_id)throw new ServiceError('invalid_record_proposal',409);
    await db.query(`INSERT INTO customers.clients (${entries.map(([column])=>column).join(',')}) VALUES (${entries.map((_,index)=>'$'+(index+1)).join(',')})`,parameters);
    return;
  }
  if(!target||operation==='update'&&!entries.length)throw new ServiceError('invalid_record_proposal',409);
  const revision=' WHERE id=$1 AND updated_at=$2::timestamptz';
  const identity=[target.id,target.revision];
  if(operation==='delete'){await deleteClient(db,target.id,target.revision,removeObjects);return;}
  const result=operation==='inactivate'?await db.query("UPDATE customers.clients SET status='inactive'"+revision+" AND status='active'",identity):
    await db.query('UPDATE customers.clients SET '+entries.map(([column],index)=>column+'=$'+(index+3)).join(',')+revision,[...identity,...parameters]);
  if(!result.rowCount)throw new ServiceError('record_changed',409);
}

export function clientRecordAdapter(defaultUnit:DefaultUnit|null=null,removeObjects?:RemoveObjects):RecordAdapter{
  return {entity:'client',requestSchema:ClientRecordRequest,prepare:(db,request)=>prepare(db,ClientRecordRequest.parse(request),defaultUnit),apply:(db,operation,data)=>apply(db,operation,data,removeObjects),
    proposalDescription:'Preparar uma única criação, atualização, inativação ou exclusão definitiva de cliente. Para cadastro existente, use nome completo ou CPF/CNPJ informado. Para criar, name e document são obrigatórios; unit usa por padrão a unidade do solicitante. Para atualizar, passe só os campos pedidos. Use null para remover um campo somente se isso foi pedido. Cidade oficial requer Cidade - UF; city_name é texto livre. Devolva dúvidas ao usuário. A ferramenta prepara a proposta sem gravar.'};
}
