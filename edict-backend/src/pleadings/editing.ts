import {randomUUID} from 'node:crypto';
import type {Redis} from 'ioredis';
import {z} from 'zod';
import type {Actor} from '../contracts.js';
import type {DocumentEditor} from '../editor.js';
import {ServiceError} from '../errors.js';
import {reportFailure} from '../failures.js';
import type {Presence} from '../presence.js';
import {executionSettings} from '../settings.js';
import type {Pleadings} from './service.js';

export const PleadingEditorBody=z.object({session:z.uuid(),theme:z.enum(['dark','light'])}).strict();
const person={user:z.uuid(),auth:z.uuid()},FileClaims=z.object({draft:z.uuid(),...person}),CallbackClaims=z.object({pleading:z.uuid(),draft:z.uuid(),...person});
const actorOf=({user,auth}:{user:string;auth:string}):Actor=>({id:user,authId:auth,name:'',role:''});
const openKey=(pleading:string)=>'edict:editor:open:'+pleading,closedKey=(document:string)=>'edict:editor:closed:'+document,KEPT_SECONDS=30*86400;
interface Services {pleadings:Pick<Pleadings,'current'|'draft'|'keep'>;editor:Pick<DocumentEditor,'healthy'|'config'|'claims'|'notice'|'save'|'download'>;
  presence:Pick<Presence,'editor'>;redis:Pick<Redis,'get'|'set'>}

/**
 * The editor has a fresh document key for each session. Saves replace the temporary draft without retaining versions.
 */
export class PleadingEditing {
  // One API process: the notice of a save arrives at the process that asked for it.
  private readonly waiting=new Map<string,{done():void;failed(error:unknown):void}>();
  constructor(private readonly services:Services){}

  async open(actor:Actor,id:string,input:z.infer<typeof PleadingEditorBody>){
    const {pleadings,editor,presence,redis}=this.services,[pleading,holder,healthy]=await Promise.all([pleadings.current(actor,id),presence.editor('pleading',id),editor.healthy()]);
    if(!pleading.draftId)throw new ServiceError('pleading_without_draft',409);
    if(pleading.situation==='generating')throw new ServiceError('pleading_running',409);
    if(!healthy)throw new ServiceError('editor_unavailable');
    const editing=pleading.situation!=='concluded'&&holder?.session===input.session&&holder.userId===actor.id;
    const document=await this.document(id)??randomUUID(),signed={user:actor.id,auth:actor.authId};
    if(editing)await redis.set(openKey(id),document,'EX',KEPT_SECONDS);
    return {key:document,editing,config:await editor.config({key:document,title:pleading.name,editing,theme:input.theme,user:{id:actor.id,name:actor.name},
      file:{draft:pleading.draftId,...signed},callback:{pleading:id,draft:pleading.draftId,...signed}})};
  }
  /** The document still open, when what was edited in it has not become the newest draft yet. */
  private async document(id:string){
    const document=await this.services.redis.get(openKey(id));
    return document&&!await this.services.redis.get(closedKey(document))?document:null;
  }
  async file(token:unknown){
    const claims=FileClaims.safeParse(await this.services.editor.claims(token,'file'));
    if(!claims.success)throw new ServiceError('unauthorized',401);
    return this.services.pleadings.draft(actorOf(claims.data),claims.data.draft);
  }
  /** Answers the document server only after what was edited is kept; when it fails, the change stays there. */
  async callback(token:unknown,header:unknown){
    const {editor,pleadings,redis}=this.services,claims=CallbackClaims.safeParse(await editor.claims(token,'callback'));
    if(!claims.success)throw new ServiceError('unauthorized',401);
    const notice=await editor.notice(header),{status}=notice,id=claims.data.pleading,actor=actorOf(claims.data);
    const waiting=notice.userdata?this.waiting.get(notice.userdata):undefined;
    try{
      if(await this.document(id)!==notice.key){waiting?.done();return {error:0};}
      // 2 and 6 bring the file (everyone left, or a save was asked for); 3 and 7 are the same after an error on their side.
      if(status===3||status===7)reportFailure({origin:'request',where:'Peças · editor Word',code:'editor_save_failed',actorId:actor.id,detail:`Situação ${status} do editor`});
      if([2,3,6,7].includes(status)&&notice.url&&!notice.notmodified)await pleadings.keep(actor,id,await editor.download(notice.url),claims.data.draft);
      if([2,3,4].includes(status))await redis.set(closedKey(notice.key),'1','EX',KEPT_SECONDS);
      waiting?.done();
    }catch(error){
      waiting?.failed(error);
      // A pleading deleted while it was open has nowhere to keep the change.
      if(!(error instanceof ServiceError&&error.code==='pleading_not_found'))throw error;
    }
    return {error:0};
  }
  async ensureAvailable(actor:Actor,id:string){
    const holder=await this.services.presence.editor('pleading',id);
    if(holder&&holder.userId!==actor.id)throw new ServiceError('pleading_in_use',409);
  }
  /** Before correction, conclusion or download, keep what is open. */
  async settle(actor:Actor,id:string,{alone=true}:{alone?:boolean}={}){
    if(alone)await this.ensureAvailable(actor,id);
    const document=await this.document(id);
    if(!document)return;
    if(!(await this.services.pleadings.current(actor,id)).draftId){await this.close(id);return;}
    const save=randomUUID(),kept=new Promise<void>((resolve,reject)=>{
      const finish=(end:()=>void)=>{clearTimeout(timer);this.waiting.delete(save);end();};
      const timer=setTimeout(()=>finish(()=>reject(new ServiceError('editor_unavailable',503,'O editor não entregou o arquivo a tempo.'))),executionSettings.editor.saveTimeoutMs);
      this.waiting.set(save,{done:()=>finish(resolve),failed:error=>finish(()=>reject(error))});
    });
    kept.catch(()=>{});
    try{if(!await this.services.editor.save(document,save))this.waiting.get(save)?.done();}catch(error){this.waiting.get(save)?.failed(error);}
    await kept;
  }
  /** Whoever opens next starts from the newest draft, not from the document that was open. */
  async close(id:string){const document=await this.document(id);if(document)await this.services.redis.set(closedKey(document),'1','EX',KEPT_SECONDS);}
}
