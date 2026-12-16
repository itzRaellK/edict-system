import {timelinePage,type TimelineEvent} from './context.js';

export interface MessagingQueue {id:string;name:string}
export interface MessagingView {id:string;name:string;total:number;queues:MessagingQueue[]}
export interface MessagingConversation {
  id:string;contactName:string;channelName:string;provider:'simulated'|'meta'|'twilio';lastMessageAt:string;
  preview:string|null;
  /** Número do contato (dígitos, com DDI), CPF/CNPJ do cadastro vinculado e o tipo do vínculo (dono do número). */
  phone:string|null;document:string|null;link:'client'|'lead'|'collaborator'|null;
}
export type MessagingPersonKind='client'|'lead';
/** Pessoa com quem iniciar conversa: cliente ou lead ainda não convertido, com telefone válido. */
export interface MessagingPerson {kind:MessagingPersonKind;id:string;name:string;document:string;phone:string}
/**
 * Dono do número: linked (já vinculado ou vinculado agora por haver um único cadastro), ambiguous (candidatos para
 * escolher) ou unknown (nenhum cadastro com o número: a tela oferece o cadastro).
 */
export interface MessagingIdentity {
  state:'linked'|'ambiguous'|'unknown';
  candidates:{kind:MessagingPersonKind;id:string;name:string;document:string}[];
  conversation:MessagingConversation;
}
export interface MessagingMessage {
  id:string;direction:'inbound'|'outbound'|'internal';body:string;occurredAt:string;
  deliveryStatus:'queued'|'sending'|'sent'|'delivered'|'read'|'failed'|null;deliveryCode:string|null;
  /** Descrição do código de falha no cadastro do provedor (twilio.error_codes); null quando o código não está cadastrado. */
  deliveryReason?:string|null;
}
/**
 * Atualização da página enquanto ela está aberta e visível: a lista relê a primeira página e a conversa aberta relê as
 * mensagens mais recentes, reconciliando só o que mudou (mensagens novas e estados de entrega).
 */
export const messagingRefresh={listMs:10_000,threadMs:5_000} as const;
/**
 * Telefone nacional (DDD + número) a partir do número do WhatsApp: tira o 55 e devolve o 9 do celular quando o WhatsApp
 * informa o número sem ele (DDD + 8 dígitos começando por 6 a 9). Fixo continua com 8 dígitos.
 */
export function nationalPhone(digits:string|null|undefined){
  let local=(digits??'').replace(/\D/g,'');
  if((local.length===12||local.length===13)&&local.startsWith('55'))local=local.slice(2);
  if(local.length===10&&/[6-9]/.test(local[2]!))local=local.slice(0,2)+'9'+local.slice(2);
  return local;
}
/** Canais em que a pessoa responde pelo Edict. */
export const messagingCanSend=(provider:MessagingConversation['provider'])=>provider==='simulated'||provider==='twilio';
/**
 * Erro de uma falha de entrega: o código do provedor (na frente, em fonte menor) e a descrição cadastrada em
 * twilio.error_codes. Sem cadastro, o texto pede a inclusão do código; sem código, só a recusa.
 */
export function deliveryError(code:string|null,reason?:string|null):{code:string|null;text:string}|null{
  if(!code&&!reason)return null;
  const number=code?/^twilio_(\d+)$/.exec(code)?.[1]??null:null;
  return {code:number,text:reason??(number?'Código ainda sem descrição cadastrada.':'Recusada pela Twilio.')};
}
export interface MessagingRegistration {
  kind:'client'|'lead';name:string;document:string;status:'ativo'|'inativo';
  city:string|null;unit:string|null;origin:string|null;situation:string|null;matterType:string|null;updatedAt:string;
}
export interface MessagingContext {
  link:'client'|'lead'|'collaborator'|null;
  registration:MessagingRegistration|null;
  summary:{demand:number;interaction:number;document:number;process:number}|null;
  events:TimelineEvent[];
  processes:{id:string;action:string;stage:string|null;activity:string|null;situation:string|null;number:string|null;updatedAt:string}[];
}
export interface MessagingBriefing {
  points:{category:'registration'|'processes'|'documents'|'records';text:string;sources:{title:string;date:string}[]}[];
}
interface Page<T> {rows:T[];nextCursor:string|null}
export type MessagingResult<T>={ok:true;data:T}|{ok:false;code:string};
export interface MessagingBridge {
  views():Promise<MessagingResult<{views:MessagingView[]}>>;
  list(input:{viewId:string;after?:string;search?:string}):Promise<MessagingResult<Page<MessagingConversation>>>;
  history(input:{conversationId:string;before?:string}):Promise<MessagingResult<Page<MessagingMessage>>>;
  context(input:{conversationId:string}):Promise<MessagingResult<MessagingContext>>;
  briefing(input:{conversationId:string}):Promise<MessagingResult<MessagingBriefing>>;
  send(input:{conversationId:string;id:string;body:string}):Promise<MessagingResult<{message:MessagingMessage;conversation:MessagingConversation}>>;
  identity(input:{conversationId:string}):Promise<MessagingResult<MessagingIdentity>>;
  link(input:{conversationId:string;kind:MessagingPersonKind;personId:string}):Promise<MessagingResult<{conversation:MessagingConversation}>>;
  people(input:{search?:string;after?:string}):Promise<MessagingResult<Page<MessagingPerson>>>;
  start(input:{viewId:string;kind:MessagingPersonKind;personId:string;id:string;body:string}):Promise<MessagingResult<{message:MessagingMessage;conversation:MessagingConversation}>>;
}
export const messagingOperations=['views','list','history','context','briefing','send','identity','link','people','start'] as const;
export type MessagingOperation=typeof messagingOperations[number];

const uuid=(value:unknown):value is string=>typeof value==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
const cursor=(value:unknown):value is string=>typeof value==='string'&&/^[A-Za-z0-9_-]{1,160}$/.test(value);
const text=(value:unknown,limit:number):value is string=>typeof value==='string'&&!!value.trim()&&value.length<=limit;
const date=(value:unknown):value is string=>typeof value==='string'&&Number.isFinite(Date.parse(value));

export function messagingContext(value:unknown):MessagingContext|null{
  if(!value||typeof value!=='object')return null;
  const {link,registration=null,summary=null,events,processes}=value as MessagingContext;
  if(link!==null&&link!=='client'&&link!=='lead'&&link!=='collaborator')return null;
  if(registration!==null){
    if(!registration||typeof registration!=='object'||!['client','lead'].includes(registration.kind)||registration.kind!==link
      ||!text(registration.name,300)||!text(registration.document,32)||!['ativo','inativo'].includes(registration.status)||!date(registration.updatedAt)
      ||![registration.city,registration.unit,registration.origin,registration.situation,registration.matterType].every(item=>item===null||typeof item==='string'))return null;
  }
  if(summary!==null&&(!summary||typeof summary!=='object'||![summary.demand,summary.interaction,summary.document,summary.process]
    .every(count=>Number.isSafeInteger(count)&&count>=0)))return null;
  if(!Array.isArray(processes)||processes.length>60||!processes.every(item=>item&&uuid(item.id)&&text(item.action,300)&&date(item.updatedAt)
    &&[item.stage,item.activity,item.situation,item.number].every(value=>value===null||typeof value==='string')))return null;
  const timeline=timelinePage(events);
  return timeline?{link,registration,summary,events:timeline,processes}:null;
}

export function messagingBriefing(value:unknown):MessagingBriefing|null{
  if(!value||typeof value!=='object')return null;
  const {points}=value as MessagingBriefing;
  if(!Array.isArray(points)||points.length>7||!points.every(point=>point&&['registration','processes','documents','records'].includes(point.category)
    &&text(point.text,475)&&Array.isArray(point.sources)&&point.sources.length>0&&point.sources.length<=3
    &&point.sources.every(source=>source&&text(source.title,1000)&&date(source.date))))return null;
  return {points};
}

export function messagingRequest(operation:MessagingOperation,input:unknown):{path:string;method:'GET'|'POST';body?:string}|null{
  const base='/v1/messaging';
  if(operation==='views')return input===undefined?{path:base+'/views',method:'GET'}:null;
  if(!input||typeof input!=='object'||Array.isArray(input))return null;
  const value=input as Record<string,unknown>;
  const allows=(keys:string[])=>Object.keys(value).every(key=>keys.includes(key));
  if(operation==='list'){
    if(!allows(['viewId','after','search'])||!uuid(value.viewId)||value.after!==undefined&&!cursor(value.after)
      ||value.search!==undefined&&(typeof value.search!=='string'||value.search.length>120))return null;
    const query=new URLSearchParams({viewId:value.viewId});
    if(value.after)query.set('after',String(value.after));
    if(value.search)query.set('search',String(value.search));
    return {path:base+'/conversations?'+query,method:'GET'};
  }
  const kind=(value:unknown)=>value==='client'||value==='lead';
  if(operation==='people'){
    if(!allows(['search','after'])||value.after!==undefined&&!cursor(value.after)
      ||value.search!==undefined&&(typeof value.search!=='string'||value.search.length>120))return null;
    const query=new URLSearchParams();
    if(value.search)query.set('search',String(value.search));
    if(value.after)query.set('after',String(value.after));
    return {path:base+'/people'+(query.size?'?'+query:''),method:'GET'};
  }
  if(operation==='start'){
    if(!allows(['viewId','kind','personId','id','body'])||!uuid(value.viewId)||!kind(value.kind)||!uuid(value.personId)
      ||!uuid(value.id)||!text(value.body,4096))return null;
    return {path:base+'/conversations',method:'POST',body:JSON.stringify(value)};
  }
  if(!uuid(value.conversationId))return null;
  if(operation==='context')return allows(['conversationId'])?{path:base+'/conversations/'+value.conversationId+'/context',method:'GET'}:null;
  if(operation==='identity')return allows(['conversationId'])?{path:base+'/conversations/'+value.conversationId+'/identity',method:'GET'}:null;
  if(operation==='link'){
    if(!allows(['conversationId','kind','personId'])||!kind(value.kind)||!uuid(value.personId))return null;
    return {path:base+'/conversations/'+value.conversationId+'/link',method:'POST',body:JSON.stringify({kind:value.kind,personId:value.personId})};
  }
  if(operation==='briefing')return allows(['conversationId'])?{path:base+'/conversations/'+value.conversationId+'/briefing',method:'POST'}:null;
  const path=base+'/conversations/'+value.conversationId+'/messages';
  if(operation==='history'){
    if(!allows(['conversationId','before'])||value.before!==undefined&&!cursor(value.before))return null;
    return {path:path+(value.before?'?'+new URLSearchParams({before:String(value.before)}):''),method:'GET'};
  }
  if(!allows(['conversationId','id','body'])||!uuid(value.id)||!text(value.body,4096))return null;
  return {path,method:'POST',body:JSON.stringify({id:value.id,body:value.body})};
}
