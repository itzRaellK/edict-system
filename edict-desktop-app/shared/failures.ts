/**
 * Client failure package of the Edict (skill docs/skills/edict-observability): the same contract for every client
 * (desktop today; web and mobile reuse this file as it is). Nothing here depends on a platform: each client plugs in its
 * own transport and its single exit to the backend.
 *
 * - Report: names, codes, the message and a short stack; never the data on screen, a document or a credential.
 * - Limit: the same failure once a minute, at most 30 a minute (FailureReporter).
 * - Correlation: every call to the backend carries a W3C traceparent; its trace id is the id of the request end to end,
 *   and a failure of that call carries it too (newTraceId / traceparentOf).
 * - Capture at the entry (page errors, promises nobody handled, React) and at the single exit to the backend
 *   (the IPC bridge on the desktop; failureFetch on web and mobile). validation, denied and not_found are expected answers.
 * The backend receives them at POST /v1/failures and records them in the schema failures.
 */
export type DesktopFailureWhere='screen'|'main'|'bridge';
export type ClientKind='desktop'|'web'|'mobile';
export interface DesktopFailureReport {where:DesktopFailureWhere;place:string;code:string;message?:string;stack?:string;correlationId?:string}
export interface FailuresBridge {report(input:Omit<DesktopFailureReport,'where'>):Promise<void>}

const places:DesktopFailureWhere[]=['screen','main','bridge'];
/** Results of the bridge that mean something broke (validation, denial and "not found" are expected answers). */
export const BRIDGE_FAILURE_CODES=['unavailable','failed'];
export const failureCodeOf=(value:unknown)=>typeof value==='string'&&/^[a-z][a-z0-9_]{2,59}$/.test(value)?value:null;
/** TypeError → type_error; anything without a usable name → unexpected_error. */
const codeOfName=(name:unknown)=>typeof name==='string'&&/^[A-Za-z]{3,40}$/.test(name)?name.replace(/([a-z])([A-Z])/g,'$1_$2').toLowerCase():'unexpected_error';
const traceIdPattern=/^[0-9a-f]{32}$/;
/** Only the first lines of a stack, with file names instead of full paths. */
function shortStack(stack:unknown){
 if(typeof stack!=='string')return undefined;
 return stack.split('\n').slice(0,6).map(line=>line.replace(/(?:file:\/\/\/?|https?:\/\/[^/\s]+\/|[A-Za-z]:[\\/]|\/)(?:[^\s:()]+[\\/])*([^\s:()\\/]+)/g,'$1').trim()).join('\n').slice(0,2000);
}
export function failureReport(value:unknown):DesktopFailureReport|null {
 if(!value||typeof value!=='object')return null;
 const item=value as Record<string,unknown>;
 if(!places.includes(item.where as DesktopFailureWhere)||typeof item.place!=='string'||!item.place.trim())return null;
 return {where:item.where as DesktopFailureWhere,place:item.place.trim().slice(0,200),code:failureCodeOf(item.code)??'other',
  ...(typeof item.message==='string'&&item.message?{message:item.message.slice(0,500)}:{}),
  ...(typeof item.stack==='string'&&item.stack?{stack:item.stack.slice(0,2000)}:{}),
  ...(typeof item.correlationId==='string'&&traceIdPattern.test(item.correlationId)?{correlationId:item.correlationId}:{})};
}
/** A report from anything thrown (Error, rejection value, string). */
export function errorReport(where:DesktopFailureWhere,place:string,error:unknown,correlationId?:string):DesktopFailureReport {
 const thrown=error as {name?:unknown;message?:unknown;stack?:unknown;code?:unknown}|null;
 const code=failureCodeOf(thrown?.code)??codeOfName(thrown?.name);
 const message=typeof thrown?.message==='string'?thrown.message:typeof error==='string'?error:undefined;
 return {where,place:place.slice(0,200),code,...(message?{message:message.slice(0,500)}:{}),...(shortStack(thrown?.stack)?{stack:shortStack(thrown?.stack)}:{}),
  ...(correlationId&&traceIdPattern.test(correlationId)?{correlationId}:{})};
}
/** A bridge answer that should be recorded: {ok:false, code:'unavailable'|'failed'}. */
export function failedBridgeResult(result:unknown):string|null {
 const answer=result as {ok?:unknown;code?:unknown}|null;
 return answer&&typeof answer==='object'&&answer.ok===false&&BRIDGE_FAILURE_CODES.includes(answer.code as string)?answer.code as string:null;
}

// Correlation (W3C Trace Context) ----------------------------------------------------------------------------------
const hex=(bytes:number)=>Array.from(crypto.getRandomValues(new Uint8Array(bytes)),byte=>byte.toString(16).padStart(2,'0')).join('');
/** A new trace id, or the one of a request id the client already has (a Sophia request UUID loses its dashes). */
export function newTraceId(requestId?:unknown):string {
 const compact=typeof requestId==='string'?requestId.trim().toLowerCase().replace(/-/g,''):'';
 return traceIdPattern.test(compact)&&!/^0+$/.test(compact)?compact:hex(16);
}
/** The traceparent header of a call: version 00, the trace id, a new span id, sampled. */
export const traceparentOf=(traceId:string)=>`00-${traceId}-${hex(8)}-01`;

// Limit ------------------------------------------------------------------------------------------------------------
/**
 * Sends the client's failures. The same failure (place and code) is sent once a minute, and at most 30 per minute in
 * all, so a loop never floods the record. Sending never throws.
 */
export class FailureReporter {
 private readonly recent=new Map<string,number>();
 private sent:number[]=[];
 constructor(private readonly send:(report:DesktopFailureReport)=>Promise<void>,private readonly now=()=>Date.now()){}
 report(report:DesktopFailureReport):void {
  const at=this.now(),key=`${report.where}|${report.place}|${report.code}`;
  if((this.recent.get(key)??-Infinity)>at-60000)return;
  this.sent=this.sent.filter(time=>time>at-60000);
  if(this.sent.length>=30)return;
  this.recent.set(key,at);this.sent.push(at);
  if(this.recent.size>500)for(const [entry,time] of this.recent)if(time<=at-60000)this.recent.delete(entry);
  void this.send(report).catch(()=>{});
 }
}

// Entry capture (browser-like clients: the desktop page, web) ----------------------------------------------------------
type Report=(report:DesktopFailureReport)=>void;
interface EventTarget {addEventListener(type:string,listener:(event:any)=>void):void}
/** Page errors and promises nobody handled, with the screen where they happened. */
export function installFailureCapture(target:EventTarget,report:Report,place:()=>string){
 const safe=(error:unknown)=>{try{report(errorReport('screen',place(),error));}catch{ /* Never breaks the page. */ }};
 target.addEventListener('error',event=>safe(event?.error??event?.message));
 target.addEventListener('unhandledrejection',event=>safe(event?.reason));
}
/** React 19 root options (createRoot(element, options)): every render error reaches the record. */
export function reactFailureOptions(report:Report,place:()=>string){
 const safe=(label:string,error:unknown)=>{try{report(errorReport('screen',`${label} · ${place()}`,error));}catch{ /* Never breaks the page. */ }};
 return {onUncaughtError:(error:unknown)=>safe('React',error),onCaughtError:(error:unknown)=>safe('React (tratado)',error)};
}

// Exit capture for HTTP clients (web, mobile) --------------------------------------------------------------------------
/**
 * The single exit to the backend of a client that calls it over HTTP: every call carries a traceparent; a network
 * error or a 5xx answer is recorded with the call's route and trace id (the backend records its side with the same id).
 * place names the call without values (for example 'GET /v1/runpod/pods/:id').
 */
export function failureFetch(request:typeof fetch,report:Report){
 return async(input:string,init:RequestInit&{place:string;requestId?:string})=>{
  const traceId=newTraceId(init.requestId),headers=new Headers(init.headers);headers.set('traceparent',traceparentOf(traceId));
  try{
   const response=await request(input,{...init,headers});
   if(response.status>=500)report({where:'bridge',place:init.place,code:`http_${response.status}`,correlationId:traceId});
   return response;
  }catch(error){report(errorReport('bridge',init.place,error,traceId));throw error;}
 };
}
