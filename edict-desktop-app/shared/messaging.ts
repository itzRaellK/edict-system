import {timelinePage,type TimelineEvent} from './context.js';

export interface MessagingQueue {id:string;name:string}
export interface MessagingView {id:string;name:string;total:number;queues:MessagingQueue[]}
export interface MessagingConversation {
  id:string;contactName:string;channelName:string;provider:'simulated'|'meta'|'twilio';lastMessageAt:string;
  preview:string|null;messageCount:number;
}
export interface MessagingMessage {
  id:string;direction:'inbound'|'outbound'|'internal';body:string;occurredAt:string;
  deliveryStatus:'queued'|'sending'|'sent'|'delivered'|'read'|'failed'|null;deliveryCode:string|null;
}
/**
 * Atualização da página enquanto ela está aberta e visível: a lista relê a primeira página e a conversa aberta relê as
 * mensagens mais recentes, reconciliando só o que mudou (mensagens novas e estados de entrega).
 */
export const messagingRefresh={listMs:10_000,threadMs:5_000} as const;
/** Canais em que a pessoa responde pelo Edict. */
export const messagingCanSend=(provider:MessagingConversation['provider'])=>provider==='simulated'||provider==='twilio';
/** Motivo de uma falha de entrega da Twilio (delivery_code twilio_<código>), em linguagem da equipe. */
export function deliveryFailure(code:string|null):string|null{
  const known:Record<string,string>={
    twilio_63016:'fora da janela de 24 h desde a última mensagem do cliente',
    twilio_63015:'o contato não entrou no ambiente de teste da Twilio',
    twilio_21608:'número não verificado na conta de teste da Twilio',
    twilio_63003:'número de destino inválido no WhatsApp',
    twilio_63024:'número de destino inválido no WhatsApp',
    twilio_63032:'o contato bloqueou ou não recebe mensagens desta empresa',
    twilio_63049:'a Meta não entregou a mensagem',
    twilio_21211:'número de destino inválido',
    twilio_20429:'muitas mensagens em pouco tempo',
  };
  if(!code)return null;
  return known[code]??(code.startsWith('twilio_')?'recusada pela Twilio (código '+code.slice(7)+')':null);
}
export interface MessagingContext {
  link:'client'|'lead'|'collaborator'|null;
  events:TimelineEvent[];
  processes:{id:string;action:string;stage:string|null;activity:string|null;situation:string|null;number:string|null;updatedAt:string}[];
}
export interface MessagingBriefing {
  points:{category:'processes'|'documents'|'records';text:string;sources:{title:string;date:string}[]}[];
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
  simulate(input:{queueId:string;id:string;name:string;body:string}):Promise<MessagingResult<{conversation:MessagingConversation}>>;
}
export const messagingOperations=['views','list','history','context','briefing','send','simulate'] as const;
export type MessagingOperation=typeof messagingOperations[number];

const uuid=(value:unknown):value is string=>typeof value==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
const cursor=(value:unknown):value is string=>typeof value==='string'&&/^[A-Za-z0-9_-]{1,160}$/.test(value);
const text=(value:unknown,limit:number):value is string=>typeof value==='string'&&!!value.trim()&&value.length<=limit;
const date=(value:unknown):value is string=>typeof value==='string'&&Number.isFinite(Date.parse(value));

export function messagingContext(value:unknown):MessagingContext|null{
  if(!value||typeof value!=='object')return null;
  const {link,events,processes}=value as MessagingContext;
  if(link!==null&&link!=='client'&&link!=='lead'&&link!=='collaborator')return null;
  if(!Array.isArray(processes)||processes.length>6||!processes.every(item=>item&&uuid(item.id)&&text(item.action,300)&&date(item.updatedAt)
    &&[item.stage,item.activity,item.situation,item.number].every(value=>value===null||typeof value==='string')))return null;
  const timeline=timelinePage(events);
  return timeline&&timeline.length<=12?{link,events:timeline,processes}:null;
}

export function messagingBriefing(value:unknown):MessagingBriefing|null{
  if(!value||typeof value!=='object')return null;
  const {points}=value as MessagingBriefing;
  if(!Array.isArray(points)||points.length>7||!points.every(point=>point&&['processes','documents','records'].includes(point.category)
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
  if(operation==='simulate'){
    if(!allows(['queueId','id','name','body'])||!uuid(value.queueId)||!uuid(value.id)||!text(value.name,160)||!text(value.body,4096))return null;
    return {path:base+'/simulations',method:'POST',body:JSON.stringify(value)};
  }
  if(!uuid(value.conversationId))return null;
  if(operation==='context')return allows(['conversationId'])?{path:base+'/conversations/'+value.conversationId+'/context',method:'GET'}:null;
  if(operation==='briefing')return allows(['conversationId'])?{path:base+'/conversations/'+value.conversationId+'/briefing',method:'POST'}:null;
  const path=base+'/conversations/'+value.conversationId+'/messages';
  if(operation==='history'){
    if(!allows(['conversationId','before'])||value.before!==undefined&&!cursor(value.before))return null;
    return {path:path+(value.before?'?'+new URLSearchParams({before:String(value.before)}):''),method:'GET'};
  }
  if(!allows(['conversationId','id','body'])||!uuid(value.id)||!text(value.body,4096))return null;
  return {path,method:'POST',body:JSON.stringify({id:value.id,body:value.body})};
}
