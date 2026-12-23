import {z} from 'zod';
import {ServiceError} from './errors.js';
import {RECORD_BATCH_LIMIT,type RecordAdapter,type RecordChange,type RecordDatabase,type RecordItem,type RecordItemOutcome,type RecordPreparation} from './record-management.js';

/**
 * Universal record contract (docs/application/25-contrato-universal-de-cadastros.md): every entity declares its fields and
 * rules; proposals, targets, batches, versions, writing and per-item results are the same for all of them.
 */
export const OPERATIONS=['create','update','inactivate','reactivate','delete'] as const;
export type Operation=typeof OPERATIONS[number];

export type FieldKind=
  |{type:'text';limit:number}
  |{type:'digits';pattern:RegExp;invalid:string;format?:(value:string)=>string}
  |{type:'reference';option:string;labelKey:string;partial?:boolean}
  |{type:'choice';choices:Record<string,string>}
  /** A person by name or CPF/CNPJ: the client when there is one, otherwise the lead (columns client_id or lead_id). */
  |{type:'person';clientsOnly?:boolean}
  |{type:'datetime'}
  /** Resolved and written by the entity alongside the record; never a column. */
  |{type:'virtual'};
export interface FieldDefinition {
  key:string;label:string;column:string;kind:FieldKind;
  required?:boolean;
  /** Written only on creation (the database refuses changing it). */
  createOnly?:boolean;
  /** Set by the database on creation. */
  updateOnly?:boolean;
  /** Never defaulted or supposed: without it the proposal asks the person. */
  mustBeStated?:boolean;
  /** Columns cleared when this field gets a value (IBGE city or free text, never both). */
  clears?:string[];
}
export type Values=Record<string,string|null>;
/** Columns of a person field. */
export const PERSON_COLUMNS=['client_id','lead_id'] as const;
export interface Target {id:string;name:string;document:string;status:'active'|'inactive';revision:string;fields:Record<string,unknown>;labels:Record<string,unknown>}
export interface CheckItem {key:string;operation:Operation;values:Values;target:Target|null}
export interface EntityDefinition {
  entity:string;noun:[string,string];
  table:string;overview:string;details:string;options:string;
  document:{column:string;label:string;format:(value:string)=>string};
  fields:FieldDefinition[];
  /** Creation defaults when neither the shared data nor the item have the field (value and visible label). */
  defaults?:(lookup:Lookup)=>Promise<Record<string,{value:string;label:string}|string>>;
  /** Entity rules per item: a blocked reason or a notice. Runs on the proposal and again before writing. */
  checks?:(db:RecordDatabase,items:CheckItem[])=>Promise<Map<string,{blocked?:string;notice?:string}>>;
  /** Database refusals of one item translated to its reason (null: not an item problem, the batch fails). */
  errors?:(error:{code?:string;message?:string})=>string|null;
  /** Column with the visible name in the overview (targets by name and card titles); default name. */
  nameColumn?:string;
  /** A process is identified by reference or one of its registered numbers. */
  caseNumbers?:boolean;
  /** Card title of a created item, from its details (default: the name given). */
  itemTitle?:(details:RecordItem['details'])=>string|undefined;
  /** Virtual fields are resolved with the other values of the item and stored under '@'+key. */
  resolveVirtual?:(db:RecordDatabase,field:FieldDefinition,raw:string,values:Values)=>Promise<{stored:string;shown:string}|string>;
  afterCreate?:(db:RecordDatabase,id:string,values:Values)=>Promise<void>;
  afterUpdate?:(db:RecordDatabase,id:string,values:Values)=>Promise<void>;
  /** Columns computed from the others (person type from the document), on create and update; listed in derivedColumns with their SQL type. */
  derive?:(values:Values)=>void;
  derivedColumns?:Record<string,'text'|'uuid'>;
  /**
   * Creation completed from data already registered, for the whole batch (a client from its lead): it may fill columns the
   * person did not give (given holds the field keys she gave) and replace their details. Returns the keys it completed.
   */
  enrich?:{run:(db:RecordDatabase,items:EnrichItem[])=>Promise<Set<string>>;action:string;notice:string};
  /** Deletion with what goes along (a client's folder): one record at a time; false when the version read changed. */
  removeOne?:(db:RecordDatabase,id:string,revision:string)=>Promise<boolean>;
  /** Extra lines of a target in inactivate/reactivate/delete cards (what a deletion takes along). */
  targetDetails?:(db:RecordDatabase,operation:Operation,target:Target)=>Promise<RecordItem['details']>;
  description:string;
  /** What the records are about, in a few words, for the Sophia to know when to delegate (after the plural noun). */
  summary?:string;
}
export interface EnrichItem {key:string;values:Values;details:RecordItem['details'];given:Set<string>}
type CatalogOption={value:string;label:string};
export type Lookup=(field:FieldDefinition,label:string)=>Promise<CatalogOption|string>;

const plain=(sql:string)=>`translate(lower(${sql}),'áàâãäéèêëíìîïóòôõöúùûüç','aaaaaeeeeiiiiooooouuuuc')`;
export const caseNumberMatch=(alias:string,value:string)=>`(${plain(alias+'.protocol_number')}=${plain(value)}
  OR (${value} ~ '^[0-9. -]+$' AND ${alias}.lawsuit_number=regexp_replace(${value},'[^0-9]','','g')))`;
const brief=(value:string)=>value.length>160?value.slice(0,159)+'…':value;
const digitsOf=(value:string)=>value.replace(/[\s.()/+-]/g,'');
const verbs:Record<Operation,string>={create:'Criar',update:'Atualizar',inactivate:'Inativar',reactivate:'Reativar',delete:'Excluir definitivamente'};

export function contractRequest(definition:EntityDefinition){
  const keys=definition.fields.map(field=>field.key) as [string,...string[]];
  const field=z.object({field:z.enum(keys),value:z.string().max(20000).nullable()}).strict();
  const target=z.object({by:definition.caseNumbers?z.enum(['id','number']):z.enum(['id','document','name']),value:z.string().trim().min(definition.caseNumbers?1:2).max(160)}).strict();
  return z.object({
    operation:z.enum(OPERATIONS),
    shared:z.array(field).max(keys.length),
    items:z.array(z.object({target:target.nullable(),fields:z.array(field).max(keys.length)}).strict()).min(1).max(RECORD_BATCH_LIMIT),
  }).strict();
}
type Request=z.infer<ReturnType<typeof contractRequest>>;
type FieldInput=Request['shared'][number];

const normalize=(text:string)=>text.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase();
const connectors=new Set(['a','as','o','os','ao','aos','da','das','de','do','dos','e','em','na','nas','no','nos','para','por','com']);
const processWords=(label:string)=>[...new Set((normalize(label).match(/[\p{L}\p{N}]+/gu)??[])
  .filter(word=>!connectors.has(word)).map(word=>word.replace(/ari[ao]$/u,'ari')))];

function matchProcessType(fieldLabel:string,label:string,options:CatalogOption[]):CatalogOption|string{
  const describe=(matches:CatalogOption[])=>matches.slice(0,6).map(option=>option.label).join(' | ');
  const exact=options.filter(option=>normalize(option.label)===normalize(label));
  if(exact.length===1)return exact[0]!;
  const words=processWords(label);
  const scores=options.map(option=>{
    const registered=processWords(option.label);
    const score=words.filter(word=>registered.some(term=>term===word||(word.length>=3&&term.startsWith(word)))).length;
    return {option,score};
  });
  const matches=exact.length||!words.length?exact:scores.filter(entry=>entry.score===words.length).map(entry=>entry.option);
  if(matches.length===1)return matches[0]!;
  if(matches.length>1)return `${fieldLabel} “${label}” pode ser: ${describe(matches)}. Qual deles corresponde ao pedido?`;
  const best=Math.max(0,...scores.map(entry=>entry.score));
  const suggestions=scores.filter(entry=>entry.score===best).map(entry=>entry.option);
  return `${fieldLabel} “${label}” não encontrado.${suggestions.length?` Opções cadastradas: ${describe(suggestions)}.`:''}`;
}

/** Resolves names against the active catalog available to this record, in batches. */
export async function lookupFor(db:RecordDatabase,definition:Pick<EntityDefinition,'options'>,pairs:{field:FieldDefinition;label:string}[]):Promise<Lookup>{
  const key=(option:string,label:string)=>option+'\u0000'+label.toLowerCase();
  const references=pairs.filter(pair=>pair.field.kind.type==='reference');
  const otherReferences=references.filter(pair=>pair.field.kind.type==='reference'&&pair.field.kind.option!=='matter_type');
  const wanted=[...new Map(otherReferences.map(pair=>[key((pair.field.kind as {option:string}).option,pair.label),pair])).values()];
  const found=new Map<string,CatalogOption[]>();
  const fetch=async(match:string,terms:typeof wanted,pattern:(label:string)=>string)=>{
    if(!terms.length)return;
    const {rows}=await db.query<{field:string;term:string;value:string;label:string}>(`SELECT field,term,value,label FROM (
        SELECT t.field,t.label AS term,o.value,o.label,row_number() OVER (PARTITION BY t.field,t.label ORDER BY o.sort_order,o.label) AS position
        FROM unnest($1::text[],$2::text[],$3::text[]) AS t(field,pattern,label)
        JOIN ${definition.options} o ON o.field=t.field AND ${match}) ranked
      WHERE position<=6 ORDER BY position`,
      [terms.map(item=>(item.field.kind as {option:string}).option),terms.map(item=>pattern(item.label)),terms.map(item=>item.label)]);
    for(const row of rows){const id=key(row.field,row.term);found.set(id,[...found.get(id)??[],{value:row.value,label:row.label}]);}
  };
  const [,processTypes]=await Promise.all([
    fetch(`${plain('o.label')}=${plain('t.pattern')}`,wanted,label=>label),
    references.some(pair=>pair.field.kind.type==='reference'&&pair.field.kind.option==='matter_type')
      ?db.query<CatalogOption>(`SELECT value,label FROM ${definition.options} WHERE field='matter_type' ORDER BY sort_order,label,value`).then(result=>result.rows)
      :[],
  ]);
  // People: by document digits or full name, among active clients and leads, in one query.
  const people=[...new Set(pairs.filter(pair=>pair.field.kind.type==='person').map(pair=>pair.label))];
  const persons=new Map<string,{kind:'client'|'lead';id:string;name:string;document:string}[]>();
  if(people.length){
    const digits=people.map(label=>/\p{L}/u.test(label)?'':digitsOf(label));
    const {rows}=await db.query<{term:string;kind:'client'|'lead';id:string;name:string;document:string}>(`SELECT t.label AS term,'client' AS kind,c.id,c.name,c.document
        FROM unnest($1::text[],$2::text[]) AS t(label,digits) JOIN customers.clients_overview c ON c.status='active'
          AND ((t.digits<>'' AND c.document=t.digits) OR (t.digits='' AND ${plain('c.name')}=${plain('t.label')}))
      UNION ALL SELECT t.label,'lead',l.id,l.name,l.cpf
        FROM unnest($1::text[],$2::text[]) AS t(label,digits) JOIN customers.leads_overview l ON l.status='active'
          AND ((t.digits<>'' AND l.cpf=t.digits) OR (t.digits='' AND ${plain('l.name')}=${plain('t.label')}))`,[people,digits]);
    for(const row of rows)persons.set(row.term,[...persons.get(row.term)??[],row]);
  }
  await fetch(`${plain('o.label')} ~ ${plain('t.pattern')}`,wanted.filter(item=>(item.field.kind as {partial?:boolean}).partial&&!found.has(key((item.field.kind as {option:string}).option,item.label))),
    label=>label.split(/\s+/).filter(Boolean).map(word=>'\\m'+word.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')).join('.*'));
  return async(field,label)=>{
    if(field.kind.type==='reference'&&field.kind.option==='matter_type')return matchProcessType(field.label,label,processTypes);
    if(field.kind.type==='person'){
      const clientsOnly=field.kind.clientsOnly;
      const matches=(persons.get(label)??[]).filter(item=>!clientsOnly||item.kind==='client');
      const clients=matches.filter(item=>item.kind==='client'),leads=matches.filter(item=>item.kind==='lead');
      // The same person is one document: a client wins; otherwise the most recent lead with that CPF.
      const pick=clients.length?clients:leads;
      const documents=[...new Set(pick.map(item=>item.document))];
      if(!pick.length)return `Não encontrei “${label}” entre ${field.kind.clientsOnly?'os clientes ativos':'clientes e leads ativos'}. Confirme o nome completo ou o CPF/CNPJ.`;
      if(documents.length>1)return `“${label}” corresponde a pessoas diferentes: ${pick.slice(0,5).map(item=>item.name+' · '+item.document).join(' | ')}. Use o CPF/CNPJ.`;
      const chosen=pick[0]!;
      return {value:chosen.kind+':'+chosen.id,label:`${chosen.name} · ${chosen.kind==='client'?'cliente':'lead'}`};
    }
    const options=found.get(key((field.kind as {option:string}).option,label))??[];
    if(options.length===1)return options[0]!;
    if(options.length>1)return `${field.label} “${label}” pode ser: ${options.map(item=>item.label).join(' | ')}.`;
    return field.key==='city'?`Cidade “${label}” não encontrada no IBGE. Informe Cidade - UF ou registre como texto livre.`:`${field.label} “${label}” não encontrado.`;
  };
}

/** Resolves the fields of one item: values by column, visible details and the keys given. */
async function resolveFields(definition:EntityDefinition,inputs:FieldInput[],lookup:Lookup,operation:Operation){
  const values:Values={},details:RecordItem['details']=[],given=new Set<string>(),virtuals:{field:FieldDefinition;raw:string}[]=[];
  const problems=new Map<string,string>();
  for(const {field:key,value} of inputs){
    const field=definition.fields.find(item=>item.key===key)!;
    if(given.has(key)){problems.set(key,`${field.label} aparece mais de uma vez.`);continue;}
    given.add(key);
    const raw=value?.trim()??'';
    const kind=field.kind;
    if(operation==='create'&&field.updateOnly&&raw){problems.set(key,`${field.label} só pode ser alterada depois da criação.`);continue;}
    if(!raw){
      if(operation!=='update')continue;
      if(field.required||field.createOnly){problems.set(key,`${field.label} não pode ficar vazio.`);continue;}
      if(kind.type==='virtual'){virtuals.push({field,raw});continue;}
      values[field.column]=null;details.push({label:field.label,value:'Remover'});continue;
    }
    if(operation==='update'&&field.createOnly){problems.set(key,`${field.label} não pode ser alterado depois de criado.`);continue;}
    let stored:string,shown:string;
    if(kind.type==='virtual'){virtuals.push({field,raw});continue;}
    if(kind.type==='person'){
      const option=await lookup(field,raw);
      if(typeof option==='string'){problems.set(key,option);continue;}
      const [type,id]=option.value.split(':');
      values.client_id=type==='client'?id!:null;
      if(!kind.clientsOnly)values.lead_id=type==='lead'?id!:null;
      details.push({label:field.label,value:option.label});continue;
    }
    if(kind.type==='datetime'){
      const date=new Date(raw);
      if(Number.isNaN(date.getTime())){problems.set(key,`${field.label} inválida (“${raw}”): use data e hora completas.`);continue;}
      if(date.getTime()>Date.now()+60_000){problems.set(key,`${field.label} não pode estar no futuro.`);continue;}
      values[field.column]=date.toISOString();
      details.push({label:field.label,value:date.toLocaleString('pt-BR',{timeZone:'America/Sao_Paulo',dateStyle:'short',timeStyle:'short'})});continue;
    }
    if(kind.type==='reference'){
      const option=await lookup(field,raw);
      if(typeof option==='string'){problems.set(key,option);continue;}
      stored=option.value;shown=option.label;
    }else if(kind.type==='choice'){
      // The value, the whole label or a word that only one label has ("externo" for "Comercial externo").
      const fold=(text:string)=>text.normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase().trim();
      const entries=Object.entries(kind.choices),wanted=fold(raw);
      const exact=entries.find(([value,label])=>value===raw||fold(label)===wanted);
      const partial=entries.filter(([,label])=>fold(label).split(/\s+/).includes(wanted));
      const choice=exact??(partial.length===1?partial[0]:undefined);
      if(!choice){problems.set(key,`${field.label}: use ${Object.values(kind.choices).join(' ou ')}.`);continue;}
      [stored,shown]=choice;
    }else if(kind.type==='digits'){
      const digits=digitsOf(raw);
      if(!kind.pattern.test(digits)){problems.set(key,`${kind.invalid} (“${raw}”).`);continue;}
      stored=digits;shown=kind.format?kind.format(digits):digits;
    }else{
      if(raw.length>kind.limit){problems.set(key,`${field.label} passa de ${kind.limit} caracteres.`);continue;}
      stored=raw;shown=brief(raw);
    }
    values[field.column]=stored;
    for(const column of field.clears??[])values[column]=null;
    details.push({label:field.label,value:shown});
  }
  return {values,details,given,virtuals,problems};
}

/** Targets of a batch in one query: by reference, by document digits or by full name (accent/case-insensitive). */
async function findTargets(db:RecordDatabase,definition:EntityDefinition,targets:{key:string;by:string;value:string}[]){
  const found=new Map<string,Target[]>();
  if(!targets.length)return found;
  const doc=definition.document.column,name=definition.nameColumn??'name';
  const numberMatch=`(t.kind='number' AND ${caseNumberMatch('v','t.value')})`;
  const match=definition.caseNumbers?numberMatch:`(t.kind='document' AND v.${doc}=t.value) OR (t.kind='name' AND ${plain('v.'+name)}=${plain('t.value')})`;
  const details=definition.overview===definition.details?'v.fields,v.labels':'d.fields,d.labels';
  const join=definition.overview===definition.details?'':`JOIN ${definition.details} d ON d.id=v.id`;
  const {rows}=await db.query<Target&{key:string}>(`SELECT t.key,v.id,v.${name} AS name,v.${doc} AS document,v.status,v.updated_at::text AS revision,${details}
    FROM unnest($1::text[],$2::text[],$3::text[]) AS t(key,kind,value)
    JOIN ${definition.overview} v ON (t.kind='id' AND v.id::text=t.value) OR ${match}
    ${join}
    ORDER BY v.updated_at DESC`,
    [targets.map(item=>item.key),targets.map(item=>item.by),targets.map(item=>item.by==='document'?digitsOf(item.value):item.value)]);
  for(const row of rows){const {key,...target}=row;found.set(key,[...found.get(key)??[],target]);}
  return found;
}

function currentValue(definition:EntityDefinition,field:FieldDefinition,target:Target){
  if(field.kind.type==='reference')return (target.labels[field.kind.labelKey] as string|null)??'—';
  if(field.kind.type==='virtual')return (target.labels[field.key] as string|null)??'—';
  const value=target.fields[field.column] as string|null;
  if(value===null||value===undefined||value==='')return '—';
  if(field.kind.type==='digits'&&field.kind.format)return field.kind.format(value);
  if(field.kind.type==='choice')return field.kind.choices[value]??value;
  if(field.kind.type==='datetime')return new Date(value).toLocaleString('pt-BR',{timeZone:'America/Sao_Paulo',dateStyle:'short',timeStyle:'short'});
  return brief(value);
}
const identify=(definition:EntityDefinition,target:Target)=>
  [definition.document.format(target.document),target.status==='inactive'?'inativo':null].filter(Boolean).join(' · ');

type Prepared=RecordItem&{values:Values|null;target:Target|null;given?:Set<string>;problems?:Map<string,string>};
const fieldLabel=(field:FieldDefinition)=>field.kind.type==='choice'?`${field.label} (${Object.values(field.kind.choices).join(' ou ')})`:field.label;

async function prepare(db:RecordDatabase,definition:EntityDefinition,request:Request):Promise<RecordPreparation>{
  const {operation}=request;
  const writes=operation==='create'||operation==='update';
  if(!writes&&(request.shared.length||request.items.some(item=>item.fields.length)))
    return {clarification:`Para ${verbs[operation].toLowerCase()}, informe só quais cadastros; os campos não mudam.`};
  if(operation==='create'&&request.items.some(item=>item.target))return {clarification:'Na criação não há cadastro de referência; para alterar um existente, use a atualização.'};
  if(operation!=='create'&&request.items.some(item=>!item.target))return {clarification:definition.caseNumbers?'Indique cada processo pelo CNJ, pelo protocolo ou pela referência da consulta.':'Indique cada cadastro pelo nome completo, pelo documento ou pela referência da consulta.'};

  const all=[...request.shared,...request.items.flatMap(item=>item.fields)];
  const lookup=await lookupFor(db,definition,[
    ...all.flatMap(({field,value})=>{const def=definition.fields.find(item=>item.key===field)!;return value?.trim()?[{field:def,label:value.trim()}]:[];}),
    ...(operation==='create'&&definition.defaults?await pendingDefaults(definition):[]),
  ]);
  const shared=await resolveFields(definition,request.shared,lookup,operation);
  if(operation==='update'&&shared.problems.size)return {clarification:'Nos dados comuns a todos, '+[...shared.problems.values()].join(' '),for:'person'};
  const defaults=operation==='create'&&definition.defaults?await definition.defaults(lookup):{};
  const targets=await findTargets(db,definition,request.items.flatMap((item,index)=>item.target?[{key:String(index+1),...item.target}]:[]));

  const items:Prepared[]=[];
  let needsExplicitInput=false;
  for(const [index,input] of request.items.entries()){
    const key=String(index+1);
    const nameInput=input.fields.find(item=>item.field==='name')?.value?.trim()??request.shared.find(item=>item.field==='name')?.value?.trim();
    const base={key,details:[] as RecordItem['details'],blocked:null as string|null,notice:null,result:null,error:null,values:null as Values|null,target:null as Target|null};
    let target:Target|null=null;
    if(input.target){
      const matches=targets.get(key)??[];
      const label=input.target.by==='id'?'Cadastro indicado':input.target.value;
      if(!matches.length){items.push({...base,title:label,blocked:definition.caseNumbers?'Processo não encontrado. Confira o CNJ ou o protocolo.':`Não encontrei “${input.target.value}”. Confirme pela consulta o nome completo ou o documento.`});continue;}
      if(matches.length>1){items.push({...base,title:label,blocked:`Há ${matches.length} cadastros correspondentes: ${matches.slice(0,5).map(item=>item.name+' · '+identify(definition,item)).join(' | ')}. Indique qual.`});continue;}
      target=matches[0]!;
      if(operation==='inactivate'&&target.status==='inactive'){items.push({...base,title:target.name,target,blocked:'Já está inativo.'});continue;}
      if(operation==='reactivate'&&target.status==='active'){items.push({...base,title:target.name,target,blocked:'Já está ativo.'});continue;}
    }
    const title=target?.name??nameInput??`${definition.noun[0][0]!.toUpperCase()+definition.noun[0].slice(1)} ${key}`;
    if(!writes){
      const extra=definition.targetDetails?await definition.targetDetails(db,operation,target!):[];
      items.push({...base,title,target,values:{},details:[{label:definition.document.label,value:identify(definition,target!)},...extra]});continue;
    }
    const own=await resolveFields(definition,input.fields,lookup,operation);
    const problems=new Map([...shared.problems,...own.problems]);
    if(operation==='update'&&problems.size){items.push({...base,title,target,blocked:[...problems.values()].join(' ')});continue;}
    const values:Values={...shared.values,...own.values};
    if(Object.keys(values).length)definition.derive?.(values);
    let details=[...own.details];
    const given=new Set([...shared.given,...own.given]);
    // Virtual fields need the other values of the item (the person, for example).
    for(const {field,raw} of [...shared.virtuals.filter(entry=>!own.virtuals.some(item=>item.field.key===entry.field.key)),...own.virtuals]){
      const resolved=await definition.resolveVirtual!(db,field,raw,values);
      if(typeof resolved==='string'){problems.set(field.key,resolved);continue;}
      values['@'+field.key]=resolved.stored;details.push({label:field.label,value:resolved.shown});
    }
    if(operation==='update'&&problems.size){items.push({...base,title,target,blocked:[...problems.values()].join(' ')});continue;}
    if(operation==='create'){
      const stated=new Set([...request.shared,...input.fields].filter(entry=>entry.value?.trim()).map(entry=>entry.field));
      for(const field of definition.fields){
        if(!field.mustBeStated||stated.has(field.key))continue;
        needsExplicitInput=true;
        problems.set(field.key,`Informe ${fieldLabel(field)}.`);
      }
      for(const [field,value] of Object.entries(defaults)){
        const def=definition.fields.find(item=>item.key===field)!;
        if(def.column in values||problems.has(field))continue;
        if(typeof value==='string'){problems.set(field,value);continue;}
        values[def.column]=value.value;details.push({label:def.label,value:value.label});
      }
      // Required fields are checked after the enrichment below, which may fill them (a lead's unit).
    }else{
      if(!Object.keys(values).length){items.push({...base,title,target,blocked:'Nenhum dado para alterar.'});continue;}
      // Update: each change shows the current value and the new one.
      const changed=[...shared.details,...details].map(detail=>{
        const field=definition.fields.find(item=>item.label===detail.label)!;
        return {label:detail.label,value:`${currentValue(definition,field,target!)} → ${detail.value}`};
      });
      details=[{label:definition.document.label,value:identify(definition,target!)},...changed];
    }
    const shown=details.filter(detail=>!(operation==='create'&&detail.label==='Nome'));
    items.push({...base,title:operation==='create'&&!nameInput?definition.itemTitle?.([...shared.details,...shown])??title:title,target,values,details:shown,given,problems});
  }

  // Creation completed from registered data (a lead converted into a client), in one pass for the batch.
  let enriched=new Set<string>();
  if(operation==='create'&&definition.enrich){
    // Let a ready item claim the source record before adding hints to an item with known problems.
    const candidates=items.filter(item=>item.values).sort((a,b)=>Number(Boolean(a.problems?.size))-Number(Boolean(b.problems?.size)));
    enriched=await definition.enrich.run(db,candidates.map(item=>({key:item.key,values:item.values!,details:item.details,given:item.given!})));
  }
  if(operation==='create')for(const item of items){
    const values=item.values;
    if(!values)continue;
    const missing=definition.fields.filter(field=>field.required&&!item.problems?.has(field.key)
      &&(field.kind.type==='person'?!values.client_id&&!values.lead_id:!values[field.kind.type==='virtual'?'@'+field.key:field.column]));
    const reasons=[...item.problems?.values()??[],...(missing.length?[`Informe ${missing.map(fieldLabel).join(', ')}.`]:[])];
    if(reasons.length){item.blocked=reasons.join(' ');item.values=null;}
  }

  if(needsExplicitInput)return {clarification:items.filter(item=>item.blocked).map(item=>`${item.title}: ${item.blocked}`).join('\n'),for:'person'};

  // Entity rules (blocked or notice), and repeated documents inside the batch.
  const checks=definition.checks?await definition.checks(db,items.filter(item=>item.values).map(item=>({key:item.key,operation,values:item.values!,target:item.target}))):new Map();
  const documents=new Map<string,number>();
  for(const item of items){const value=item.values?.[definition.document.column];if(value)documents.set(value,(documents.get(value)??0)+1);}
  for(const item of items){
    if(!item.values)continue;
    const check=checks.get(item.key);
    if(check?.blocked){item.blocked=check.blocked;item.values=null;continue;}
    const repeated=(documents.get(item.values[definition.document.column]??'')??0)>1?`${definition.document.label} repetido neste lote.`:null;
    item.notice=[check?.notice,repeated].filter(Boolean).join(' ')||null;
  }
  // Every item completed the same way names the whole card (Converter em cliente); a mixed batch marks each one.
  const readyKeys=items.filter(item=>item.values).map(item=>item.key);
  const action=definition.enrich&&readyKeys.length&&readyKeys.every(key=>enriched.has(key))?definition.enrich.action:undefined;
  if(definition.enrich&&!action)for(const item of items){
    if(item.values&&enriched.has(item.key))item.notice=[definition.enrich.notice,item.notice].filter(Boolean).join(' ');
  }
  const ready=items.filter(item=>item.values);
  if(!ready.length)return {clarification:`Nenhum item pode ser ${operation==='create'?'criado':'alterado'}: `+items.map(item=>`${item.title}: ${item.blocked}`).join(' | '),for:'person'};

  // Details equal in every created item move to the header of the card.
  const header:RecordChange['details']=[...shared.details];
  if(operation==='create'&&items.length>1)for(const detail of items[0]!.details){
    if(items.every(item=>item.details.some(entry=>entry.label===detail.label&&entry.value===detail.value))){
      header.push(detail);
      for(const item of items)item.details=item.details.filter(entry=>entry.label!==detail.label);
    }
  }
  // The header follows the order of the definition, whatever the order the fields came in.
  const order=(label:string)=>definition.fields.findIndex(field=>field.label===label);
  header.sort((a,b)=>order(a.label)-order(b.label));
  const title=items.length===1?items[0]!.title:`${items.length} ${definition.noun[1]}`;
  return {
    change:{entity:definition.entity,operation,title,...(action?{action}:{}),details:header.slice(0,20),state:'pending',
    items:items.map(({values:_,target:__,given:___,problems:____,...item})=>({...item,details:item.details.slice(0,20)}))},
    data:{operation,items:items.map(item=>({key:item.key,values:item.values,id:item.target?.id??null,revision:item.target?.revision??null}))},
  };
}

async function pendingDefaults(definition:EntityDefinition){
  // Defaults named by label are looked up with the rest of the batch.
  const probe:{field:FieldDefinition;label:string}[]=[];
  await definition.defaults!(async(field,label)=>{probe.push({field,label});return '';});
  return probe;
}

const storedItem=z.object({key:z.string().min(1).max(8),values:z.record(z.string(),z.string().nullable()).nullable(),id:z.uuid().nullable(),revision:z.string().max(64).nullable()}).strict();
const storedCommand=z.object({operation:z.enum(OPERATIONS),items:z.array(storedItem).min(1).max(RECORD_BATCH_LIMIT)}).strict();

function baseError(error:{code?:string;message?:string},operation:Operation){
  if(error.code==='23503')return operation==='delete'?'Está vinculado a outros registros; inative em vez de excluir.':'Uma referência escolhida não está mais disponível.';
  if(error.code==='22023')return 'Uma referência escolhida não está mais disponível.';
  if(['23514','22001','23502','22P02'].includes(error.code??''))return 'Dados inválidos para o cadastro.';
  return null;
}

async function apply(db:RecordDatabase,definition:EntityDefinition,operation:Operation,data:unknown,skip:readonly string[]):Promise<RecordItemOutcome[]>{
  const parsed=storedCommand.safeParse(data);
  if(!parsed.success||parsed.data.operation!==operation)throw new ServiceError('invalid_record_proposal',409);
  const person=definition.fields.find(field=>field.kind.type==='person')?.kind;
  const personColumns=person?.type==='person'?(person.clientsOnly?['client_id']:PERSON_COLUMNS):[];
  const columns=new Set([...definition.fields.filter(field=>field.kind.type!=='person'&&field.kind.type!=='virtual').map(field=>field.column),
    ...personColumns,...definition.fields.filter(field=>field.kind.type==='virtual').map(field=>'@'+field.key),...Object.keys(definition.derivedColumns??{})]);
  const sqlType=new Map<string,string>([...definition.fields.filter(field=>field.kind.type==='reference').map(field=>[field.column,'uuid'] as [string,string]),
    ...definition.fields.filter(field=>field.kind.type==='datetime').map(field=>[field.column,'timestamptz'] as [string,string]),
    ...personColumns.map(column=>[column,'uuid'] as [string,string]),...Object.entries(definition.derivedColumns??{})]);
  const selected=parsed.data.items.filter(item=>item.values&&!skip.includes(item.key));
  if(!selected.length)throw new ServiceError('invalid_request',400);
  if(selected.some(item=>Object.keys(item.values!).some(column=>!columns.has(column))||operation!=='create'&&!item.id))throw new ServiceError('invalid_record_proposal',409);
  const skipped=parsed.data.items.filter(item=>item.values&&skip.includes(item.key)).map(({key})=>({key,result:'skipped' as const,error:null}));

  // Entity rules again: the data may have changed since the proposal.
  const refused:RecordItemOutcome[]=[];
  let chosen=selected;
  if(definition.checks&&(operation==='create'||operation==='update')){
    // The target carries only its id here (the rules that need it, like a document repeated in another record, compare ids).
    const checks=await definition.checks(db,selected.map(item=>({key:item.key,operation,values:item.values!,target:item.id?{id:item.id} as Target:null})));
    for(const item of selected){const reason=checks.get(item.key)?.blocked;if(reason)refused.push({key:item.key,result:'failed',error:reason});}
    chosen=selected.filter(item=>!checks.get(item.key)?.blocked);
    if(!chosen.length)return [...refused,...skipped];
  }
  const typed=(column:string)=>column+' '+(sqlType.get(column)??'text');
  const write=async(rows:typeof chosen):Promise<Set<string>>=>{
    if(operation==='create'){
      const insert=async(group:typeof rows)=>{
        const cols=[...new Set(group.flatMap(row=>Object.keys(row.values!).filter(column=>!column.startsWith('@'))))];
        const {rows:created}=await db.query<{id:string}>(`INSERT INTO ${definition.table} (${cols.join(',')}) SELECT ${cols.join(',')} FROM jsonb_to_recordset($1::jsonb) AS r(${cols.map(typed).join(',')}) RETURNING id`,
          [JSON.stringify(group.map(row=>row.values))]);
        return created;
      };
      const written=new Set<string>(),plainRows:typeof rows=[];
      for(const row of rows){
        if(!definition.afterCreate||!Object.keys(row.values!).some(column=>column.startsWith('@'))){plainRows.push(row);continue;}
        const [created]=await insert([row]);
        if(created){await definition.afterCreate(db,created.id,row.values!);written.add(row.key);}
      }
      if(plainRows.length&&(await insert(plainRows)).length===plainRows.length)for(const row of plainRows)written.add(row.key);
      return written;
    }
    // Existing records: only the version read on the proposal is changed; a changed record is left out.
    const keyed=(group:typeof rows)=>JSON.stringify(group.map(row=>({...Object.fromEntries(Object.entries(row.values!).filter(([column])=>!column.startsWith('@'))),id:row.id,revision:row.revision,key:row.key})));
    const identity='id uuid,revision timestamptz,key text',where='t.id=r.id AND t.updated_at=r.revision';
    const run=async(sql:string,group:typeof rows)=>(await db.query<{key:string}>(sql,[keyed(group)])).rows.map(row=>row.key);
    if(operation==='delete'&&definition.removeOne){
      const removed=new Set<string>();
      for(const row of rows)if(await definition.removeOne(db,row.id!,row.revision!))removed.add(row.key);
      return removed;
    }
    if(operation==='delete')return new Set(await run(`DELETE FROM ${definition.table} t USING jsonb_to_recordset($1::jsonb) AS r(${identity}) WHERE ${where} RETURNING r.key`,rows));
    if(operation!=='update')return new Set(await run(`UPDATE ${definition.table} t SET status='${operation==='inactivate'?'inactive':'active'}' FROM jsonb_to_recordset($1::jsonb) AS r(${identity}) WHERE ${where} RETURNING r.key`,rows));
    // Update: one statement per set of changed columns. Each statement only writes, never reads, the record's columns
    // (edict_backend reads just id, status and updated_at of the table).
    const groups=new Map<string,typeof rows>();
    for(const row of rows){const columns=Object.keys(row.values!).filter(column=>!column.startsWith('@')).sort().join(',');groups.set(columns,[...groups.get(columns)??[],row]);}
    const written=new Set<string>();
    for(const [columns,group] of groups){
      const cols=columns?columns.split(','):[];
      const assignments=cols.length?cols.map(column=>`${column}=r.${column}`).join(','):'status=t.status';
      const types=[identity,...cols.map(typed)].join(',');
      for(const key of await run(`UPDATE ${definition.table} t SET ${assignments} FROM jsonb_to_recordset($1::jsonb) AS r(${types}) WHERE ${where} RETURNING r.key`,group))written.add(key);
    }
    if(definition.afterUpdate)for(const row of rows)if(written.has(row.key))await definition.afterUpdate(db,row.id!,row.values!);
    return written;
  };
  const reason=(error:unknown)=>{const value=(error??{}) as {code?:string;message?:string};return definition.errors?.(value)??baseError(value,operation);};
  const changed='O cadastro mudou desde a proposta; peça uma nova.';
  // The whole batch in one statement; a refusal falls back to one savepoint per item to tell which one failed.
  await db.query('SAVEPOINT record_batch');
  try{
    const written=await write(chosen);
    await db.query('RELEASE SAVEPOINT record_batch');
    return [...chosen.map(item=>written.has(item.key)?{key:item.key,result:'applied' as const,error:null}:{key:item.key,result:'failed' as const,error:changed}),...refused,...skipped];
  }catch(error){
    await db.query('ROLLBACK TO SAVEPOINT record_batch');
    if(!reason(error))throw error;
  }
  const outcomes:RecordItemOutcome[]=[];
  for(const item of chosen){
    await db.query('SAVEPOINT record_item');
    try{
      const written=await write([item]);
      await db.query('RELEASE SAVEPOINT record_item');
      outcomes.push(written.has(item.key)?{key:item.key,result:'applied',error:null}:{key:item.key,result:'failed',error:changed});
    }catch(error){
      await db.query('ROLLBACK TO SAVEPOINT record_item');
      const why=reason(error);
      if(!why)throw error;
      outcomes.push({key:item.key,result:'failed',error:why});
    }
  }
  return [...outcomes,...refused,...skipped];
}

/** The adapter of an entity under the contract: one tool for every operation, one executor for every confirmation. */
export function contractAdapter(definition:EntityDefinition):RecordAdapter{
  const schema=contractRequest(definition);
  const required=definition.fields.filter(field=>field.required).map(field=>`${field.key} (${field.label})`);
  const explicit=definition.fields.filter(field=>field.mustBeStated).map(field=>`${field.key}: ${fieldLabel(field)}`);
  const proposalDescription=[definition.description,
    ...(required.length?[`Campos obrigatórios na criação: ${required.join(', ')}. O servidor aplica padrões e dados de origem, quando disponíveis, antes de informar o que falta.`]:[]),
    ...(explicit.length?[`Precisam vir da pessoa: ${explicit.join('; ')}.`]:[]),
  ].join(' ');
  return {entity:definition.entity,noun:definition.noun,summary:definition.summary,requestSchema:schema,proposalDescription,
    prepare:(db,request)=>prepare(db,definition,schema.parse(request)),
    apply:(db,operation,data,skip)=>apply(db,definition,operation as Operation,data,skip)};
}
