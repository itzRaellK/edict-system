import type pg from 'pg';
import {z} from 'zod';
import {OrganizationSchema,ProfessionalSchema,OrganizationReferenceSchema,organizationFacts,professionalFacts,type OrganizationContext,type Professional} from './organization.js';
import type {ContextEvidence,ConversationContext,SourceReference} from './agents/sophia-contract.js';
import {ServiceError} from './errors.js';

const reference=z.object({kind:z.enum(['self','name','context','reference']),value:z.string().min(1).max(120).nullable()}).strict();
export const OrganizationRequestSchema=z.object({
 operation:z.enum(['profile','members','leaders','units','sectors']),person:reference.nullable(),unit:reference.nullable(),sector:reference.nullable(),
 leadership:z.enum(['all','sector','unit']),projection:z.enum(['list','count']),limit:z.number().int().min(1).max(20),after:z.string().max(40).nullable(),
}).strict();
export type OrganizationRequest=z.infer<typeof OrganizationRequestSchema>;
export const DirectoryQuerySchema=z.object({operation:z.enum(['profile','people','units','sectors']),
 personId:z.uuid().nullable(),unitId:z.uuid().nullable(),sectorId:z.uuid().nullable(),leadership:z.enum(['all','sector','unit']).nullable(),
 query:z.string().max(120).nullable(),projection:z.enum(['list','count']),limit:z.number().int().min(1).max(20),after:z.uuid().nullable(),
}).strict();
export type DirectoryQuery=z.infer<typeof DirectoryQuerySchema>;
const resultBase=z.object({version:z.literal(1),totalCount:z.number().int().nonnegative(),complete:z.boolean(),nextCursor:z.uuid().nullable()});
export const DirectoryResultSchema=z.discriminatedUnion('operation',[
 resultBase.extend({operation:z.literal('profile'),rows:z.array(ProfessionalSchema).max(0),profile:OrganizationSchema.nullable()}).strict(),
 resultBase.extend({operation:z.literal('people'),rows:z.array(ProfessionalSchema).max(20),profile:z.null()}).strict(),
 resultBase.extend({operation:z.enum(['units','sectors']),rows:z.array(OrganizationReferenceSchema).max(20),profile:z.null()}).strict(),
]);
export type DirectoryResult=z.infer<typeof DirectoryResultSchema>;
export interface OrganizationReader {query(authId:string,query:DirectoryQuery):Promise<DirectoryResult>}
export class OrganizationDirectory implements OrganizationReader {
 constructor(private readonly database:Pick<pg.Pool,'query'>){}
 async query(authId:string,query:DirectoryQuery){
  const filters=DirectoryQuerySchema.parse(query);
  const result=await this.database.query('SELECT users.query_organization($1,$2::jsonb) AS data',[authId,filters]);
  const parsed=DirectoryResultSchema.safeParse(result.rows[0]?.data);
  if(!parsed.success||parsed.data.operation!==filters.operation)throw new ServiceError('organizational_context_unavailable');
  const data=parsed.data;
  if(data.operation==='profile'&&data.profile&&data.profile.userId!==filters.personId)throw new ServiceError('organizational_context_unavailable');
  const last=data.rows.at(-1),lastId=last?('userId' in last?last.userId:last.id):null;
  if(data.rows.length>filters.limit||new Set(data.rows.map(r=>'userId' in r?r.userId:r.id)).size!==data.rows.length||
   data.totalCount<data.rows.length||data.complete!==!data.nextCursor||
   (data.nextCursor&&lastId!==data.nextCursor))
   throw new ServiceError('organizational_context_unavailable');
  return data;
 }
}
const defaults:DirectoryQuery={operation:'people',personId:null,unitId:null,sectorId:null,leadership:null,query:null,projection:'list',limit:20,after:null};
type Kind='person'|'unit'|'sector';
type Entity={kind:Kind;id:string;name:string;reference:string};
class QueryIssue extends Error {constructor(readonly status:'clarify'|'scope_unavailable'|'not_found',readonly details:unknown,readonly entities:Entity[]=[]){super(status);}}

/** One turn, one conversation. UUIDs are resolved by server code, never accepted from tool input. */
export class OrganizationResearch {
 private entities:Entity[]=[];
 private previous:Partial<Record<Kind,Entity[]>>={};
 private cache=new Map<string,Promise<DirectoryResult>>();
 private cursors=new Map<string,{query:DirectoryQuery;cursor:string;signature:string;sources:SourceReference[]}>();
 constructor(private readonly reader:OrganizationReader,private readonly authId:string,private readonly self:OrganizationContext,history:ConversationContext){
  // Only canonical assistant sources are references. Message text/summary never supplies trusted IDs.
  for(const message of [...history.messages].reverse()){
   if(message.role!=='assistant'||!message.reply)continue;
   const groups:Partial<Record<Kind,Entity[]>>={};
   for(const source of message.reply.sources){
    if(source.id==='organization:current_user'){
     if(!this.previous.person)(groups.person??=[]).push(this.remember('person',{id:this.self.userId,name:this.self.name}));
     for(const kind of ['unit','sector'] as const)if(this.self[kind]&&!this.previous[kind])(groups[kind]??=[]).push(this.remember(kind,this.self[kind]!));
     continue;
    }
    const match=/^organization:(person|unit|sector):([0-9a-f-]{36})$/i.exec(source.id);
    if(!match||!z.uuid().safeParse(match[2]).success)continue;
    const kind=match[1] as Kind;
    if(!this.previous[kind])(groups[kind]??=[]).push(this.remember(kind,{id:match[2],name:source.label}));
   }
   for(const kind of Object.keys(groups) as Kind[])this.previous[kind]=[...new Map(groups[kind]!.map(e=>[e.id,e])).values()];
   if(this.entities.length>=20)break;
  }
 }
 references(){return this.entities.map(({kind,name,reference})=>({kind,name,reference}));}
 private remember(kind:Kind,value:{id:string;name:string}){
  const found=this.entities.find(item=>item.kind===kind&&item.id===value.id);if(found){found.name=value.name;return found;}
  const entity={kind,...value,reference:`${kind}:${this.entities.filter(item=>item.kind===kind).length+1}`};this.entities.push(entity);return entity;
 }
 private read(query:Partial<DirectoryQuery>){
  const complete=DirectoryQuerySchema.parse({...defaults,...query}),key=JSON.stringify(complete);
  let cached=this.cache.get(key);if(!cached){cached=this.reader.query(this.authId,complete);this.cache.set(key,cached);}return cached;
 }
 private async resolve(kind:Kind,ref:z.infer<typeof reference>,scope:Partial<DirectoryQuery>={}){
  if(['self','context'].includes(ref.kind)&&ref.value!==null)throw new QueryIssue('clarify',{reason:'Referência própria/contextual não recebe um nome.'});
  if(ref.kind==='self'){
   const value=kind==='person'?{id:this.self.userId,name:this.self.name}:this.self[kind];
   if(!value)throw new QueryIssue('scope_unavailable',{kind});return this.remember(kind,value);
  }
  if(ref.kind==='reference'||ref.kind==='context'){
   const candidates=ref.kind==='reference'?this.entities.filter(e=>e.reference===ref.value&&e.kind===kind):this.previous[kind]??[];
   if(candidates.length!==1)throw new QueryIssue('clarify',{kind,reason:'Referência ausente ou ambígua.',candidates:candidates.map(({name,reference})=>({name,reference}))},candidates);
   const selected=candidates[0];
   const result=await this.read(kind==='person'?{operation:'profile',personId:selected.id}:{operation:kind==='unit'?'units':'sectors',query:selected.name});
   const live=result.operation==='profile'?result.profile&&{id:result.profile.userId,name:result.profile.name}:result.rows.find(row=>'id' in row&&row.id===selected.id);
   if(!live)throw new QueryIssue('not_found',{kind,name:selected.name});return this.remember(kind,{id:'userId' in live?live.userId:live.id,name:live.name});
  }
  if(!ref.value?.trim())throw new QueryIssue('clarify',{kind,reason:'Informe um nome.'});
  const result=await this.read({...scope,operation:kind==='person'?'people':kind==='unit'?'units':'sectors',query:ref.value});
  if(result.operation==='profile')throw new ServiceError('organizational_context_unavailable');
  const candidates=result.rows.map(row=>this.remember(kind,{id:'userId' in row?row.userId:row.id,name:row.name}));
  if(result.totalCount===0)throw new QueryIssue('not_found',{kind,name:ref.value});
  if(result.totalCount!==1)throw new QueryIssue('clarify',{kind,name:ref.value,totalCount:result.totalCount,complete:result.complete,
   candidates:result.rows.map((row,index)=>({reference:candidates[index].reference,name:row.name,...('userId' in row?{unit:row.unit?.name??null,sector:row.sector?.name??null}: {})}))},candidates);
  return candidates[0];
 }
 private async profile(id:string){const result=await this.read({operation:'profile',personId:id});return result.operation==='profile'?result.profile:null;}
 private source(entity:Entity):SourceReference{return {id:`organization:${entity.kind}:${entity.id}`,label:entity.name};}
 private facts(row:Professional){
  const person=this.remember('person',{id:row.userId,name:row.name});
  return {...professionalFacts(row),reference:person.reference};
 }
 async query(input:unknown):Promise<ContextEvidence>{
  const request=OrganizationRequestSchema.parse(input),sources:SourceReference[]=[];
  try{
   if(request.after){
    const continuation=this.cursors.get(request.after);
    if(!continuation)throw new QueryIssue('clarify',{reason:'Continuação desconhecida. Refaça a pesquisa.'});
    const signature=(q:OrganizationRequest)=>JSON.stringify({...q,after:null});
    if(continuation.signature!==signature(request))throw new QueryIssue('clarify',{reason:'A continuação pertence a outra pesquisa.'});
    return this.present(await this.read({...continuation.query,after:continuation.cursor}),request,[...continuation.sources],continuation.query);
   }
   const unit=request.unit?await this.resolve('unit',request.unit):null;
   const sector=request.sector?await this.resolve('sector',request.sector):null;
   const person=request.person?await this.resolve('person',request.person,{unitId:unit?.id??null,sectorId:sector?.id??null}):null;
   for(const entity of [unit,sector,person])if(entity)sources.push(this.source(entity));
   if(person&&(unit||sector)){
    const profile=person.id===this.self.userId?this.self:await this.profile(person.id);
    if(!profile||(unit&&profile.unit?.id!==unit.id)||(sector&&profile.sector?.id!==sector.id))throw new QueryIssue('not_found',{person:person.name,reason:'Pessoa fora do local informado.'});
   }
   if(request.operation==='profile'){
    if(!person||request.projection!=='list')throw new QueryIssue('clarify',{reason:'Perfil exige uma pessoa; use unidade/setor na pesquisa do nome.'});
    if(person.id===this.self.userId){
     return this.present({version:1,operation:'profile',profile:this.self,rows:[],totalCount:1,complete:true,nextCursor:null},request,[...sources,...organizationFacts(this.self).sources]);
    }
    return this.present(await this.read({operation:'profile',personId:person.id}),request,sources);
   }
   if((request.operation==='units'&&unit)||(request.operation==='sectors'&&sector)||(['units','sectors'].includes(request.operation)&&person))
    throw new QueryIssue('clarify',{reason:'Informe o local que delimita a pesquisa, sem misturar pessoa e catálogo.'});
   let unitId=unit?.id??null,sectorId=sector?.id??null;
   if(person){
    const result=person.id===this.self.userId?this.self:await this.profile(person.id);
    if(!result)throw new QueryIssue('not_found',{kind:'person',name:person.name});
    if(!result.unit||!result.sector)throw new QueryIssue('scope_unavailable',{person:person.name});
    unitId??=result.unit.id;sectorId??=result.sector.id;
   }
   if(request.operation==='leaders'&&request.leadership==='unit')sectorId=null;
   if(request.operation==='leaders'&&request.leadership==='all'&&sectorId&&unitId){
    const [leaders,managers]=await Promise.all([
     this.read({operation:'people',unitId,sectorId,leadership:'sector',projection:request.projection,limit:request.limit}),
     this.read({operation:'people',unitId,leadership:'unit',projection:request.projection,limit:request.limit}),
    ]);
    const a=await this.present(leaders,{...request,leadership:'sector'},[...sources],{...defaults,operation:'people',unitId,sectorId,leadership:'sector',projection:request.projection,limit:request.limit});
    const b=await this.present(managers,{...request,leadership:'unit'},[...sources],{...defaults,operation:'people',unitId,leadership:'unit',projection:request.projection,limit:request.limit});
    return {text:JSON.stringify({sectorLeaders:JSON.parse(a.text),unitManagers:JSON.parse(b.text),note:'Contagens de grupos distintos; uma pessoa pode integrar ambos.'}),sources:[...new Map([...a.sources,...b.sources].map(s=>[s.id,s])).values()]};
   }
   const query:DirectoryQuery={...defaults,operation:request.operation==='units'?'units':request.operation==='sectors'?'sectors':'people',unitId,sectorId,
    leadership:request.operation==='leaders'?request.leadership:null,projection:request.projection,limit:request.limit};
   return this.present(await this.read(query),request,sources,query);
  }catch(error){
   if(!(error instanceof QueryIssue))throw error;
   sources.push(...error.entities.map(e=>this.source(e)));
   return {text:JSON.stringify({status:error.status,...typeof error.details==='object'?error.details:{details:error.details},references:this.references()}),sources:sources.length?sources:[{id:'organization:query',label:'Pesquisa organizacional'}]};
  }
 }
 private async present(result:DirectoryResult,request:OrganizationRequest,sources:SourceReference[],query?:DirectoryQuery):Promise<ContextEvidence>{
  if(result.operation==='profile'){
   const person=result.profile;if(!person)throw new QueryIssue('not_found',{kind:'person'});
   const entity=this.remember('person',{id:person.userId,name:person.name});this.previous.person=[entity];sources.push(this.source(entity));
   for(const kind of ['unit','sector'] as const)if(person[kind]){const place=this.remember(kind,person[kind]);this.previous[kind]=[place];sources.push(this.source(place));}
   return {text:organizationFacts(person).text,sources:[...new Map(sources.map(s=>[s.id,s])).values()]};
  }
  const kind:Kind=result.operation==='people'?'person':result.operation==='units'?'unit':'sector';
  const entities=result.rows.map(row=>this.remember(kind,{id:'userId' in row?row.userId:row.id,name:row.name}));
  if(entities.length)this.previous[kind]=entities;
  sources.push(...entities.map(entity=>this.source(entity)));
  let next:string|null=null;
  if(result.nextCursor&&query){next=`page:${this.cursors.size+1}`;this.cursors.set(next,{query,cursor:result.nextCursor,signature:JSON.stringify({...request,after:null}),sources:[...sources]});}
  return {text:JSON.stringify({status:'available',operation:request.operation,leadership:request.operation==='leaders'?request.leadership:null,
   rows:result.rows.map((row,index)=>'userId' in row?this.facts(row):{name:row.name,reference:entities[index].reference}),
   totalCount:result.totalCount,complete:result.complete,next,references:this.references()}),
   sources:[...new Map((sources.length?sources:[{id:'organization:query',label:'Pesquisa organizacional atual'}]).map(s=>[s.id,s])).values()]};
 }
}
