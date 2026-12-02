/** Public transport contract. Credentials remain in Electron's main process. */
export interface NavReply {
  version: 1; conversationId: string; requestId: string;
  kind: 'reply' | 'clarify' | 'unavailable' | 'handoff_draft' | 'error';
  text: string; sources: {id:string;label:string}[];
  handoff: {status:'draft';recipientName:string;summary:string;sourceMessageIds:string[]}|null;
}
export interface StoredNavMessage {id:string;requestId:string;turn:number;role:'user'|'assistant';text:string;createdAt:string;reply:NavReply|null}
export interface ConversationPage {items:{id:string;title:string;updatedAt:string}[];nextCursor:string|null}
export interface ConversationDetail {id:string;title:string;updatedAt:string;activeRequestId:string|null;messages:StoredNavMessage[];beforeTurn:number|null}
export interface NavRun {requestId:string;status:'waiting'|'active'|'completed'|'failed';result?:{text:string;reply?:NavReply};error?:string}
export type NavResult<T> = {ok:true;data:T}|{ok:false;code:string};
export interface NavBridge {
  list(input?:{after?:string}):Promise<NavResult<ConversationPage>>;
  get(input:{conversationId:string;beforeTurn?:number}):Promise<NavResult<ConversationDetail>>;
  submit(input:{conversationId:string;requestId:string;message:string}):Promise<NavResult<NavRun>>;
  status(input:{conversationId:string;requestId:string}):Promise<NavResult<NavRun>>;
  inactivate(input:{conversationId:string}|{conversationIds:string[]}):Promise<NavResult<null>>;
}
export type NavOperation = keyof NavBridge;
const uuid = (value:unknown):value is string => typeof value==='string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
export function navRequest(operation:NavOperation,input:unknown):{path:string;method:'GET'|'POST';body?:string}|null {
  if(input!==undefined && (!input || typeof input!=='object' || Array.isArray(input)))return null;
  const value=(input??{}) as Record<string,unknown>;
  const allowed:Record<NavOperation,string[]>={list:['after'],get:['conversationId','beforeTurn'],submit:['conversationId','requestId','message'],status:['conversationId','requestId'],inactivate:['conversationId','conversationIds']};
  if(!allowed[operation] || Object.keys(value).some(key=>!allowed[operation].includes(key)))return null;
  if(operation==='list') {
    if(value.after!==undefined && (typeof value.after!=='string' || value.after.length>300))return null;
    return {path:'/v1/nav/conversations'+(value.after?'?after='+encodeURIComponent(value.after as string):''),method:'GET'};
  }
  if(operation==='inactivate'&&value.conversationIds!==undefined){
    const ids=value.conversationIds;
    if(value.conversationId!==undefined||!Array.isArray(ids)||!ids.length||ids.length>1000||ids.some(id=>!uuid(id))||new Set(ids).size!==ids.length)return null;
    return {path:'/v1/nav/conversations/inactivate',method:'POST',body:JSON.stringify({conversationIds:ids})};
  }
  if(!uuid(value.conversationId))return null;
  if(operation==='get') {
    if(value.beforeTurn!==undefined && (!Number.isSafeInteger(value.beforeTurn) || (value.beforeTurn as number)<1))return null;
    return {path:'/v1/nav/conversations/'+value.conversationId+(value.beforeTurn?'?beforeTurn='+value.beforeTurn:''),method:'GET'};
  }
  if(operation==='inactivate')return {path:'/v1/nav/conversations/'+value.conversationId+'/inactivate',method:'POST'};
  if(!uuid(value.requestId))return null;
  if(operation==='status')return {path:'/v1/nav/runs/'+value.requestId+'?conversationId='+value.conversationId+'&wait=true',method:'GET'};
  if(typeof value.message!=='string' || !value.message.trim() || value.message.trim().length>12000)return null;
  return {path:'/v1/nav/runs',method:'POST',body:JSON.stringify({...value,message:value.message.trim()})};
}
