import type {NavRun} from './nav.js';
import type {NavConversation} from './nav-workspace.js';
export type ReplyCue='reply'|'error';
/** Session-local acknowledgements: retries/history must not replay arrival effects. */
export class NavFeedbackTracker {
 private completed=new Set<string>();private connectionErrors=new Set<string>();
 completion(chat:Pick<NavConversation,'id'|'status'|'pending'|'messages'>,run:NavRun):ReplyCue|null {
  if(!['completed','failed'].includes(run.status)||chat.status!=='active'||chat.pending!==run.requestId)return null;
  const key=chat.id+':'+run.requestId;
  if(this.completed.has(key))return null;
  this.completed.add(key);this.connectionErrors.delete(key);
  if(chat.messages.some(m=>m.role==='assistant'&&m.requestId===run.requestId))return null;
  return run.status==='failed'||!run.result||run.result.reply?.kind==='error'?'error':'reply';
 }
 connectionFailure(id:string,requestId:string){const key=id+':'+requestId;if(this.completed.has(key)||this.connectionErrors.has(key))return false;this.connectionErrors.add(key);return true;}
 retry(id:string,requestId:string){this.connectionErrors.delete(id+':'+requestId);}
}
