import {documentTypeRequest,documentType as documentTypeRow,documentTypePage,documentTypeHistory,documentTypeFailure,type DocumentTypeOperation,type DocumentTypeResult,type DocumentTypeFailure} from '../shared/document-types.js';
import {rowQuery as documentTypeRowQueryBase} from '../shared/table-write.js';
const documentTypeRowQuery=()=>documentTypeRowQueryBase('documents','document_types_overview','id,name,description,status,updated_at,aliases,markers,settings_id,category,title_pattern,review_back_side,review_valid_days');
import type {TableWrite} from '../shared/table-write.js';
import {readView} from './read-view.cjs';
import {catalogRequest,catalogRow,catalogPage,type CatalogOperation,type CatalogFailure,type CatalogResult,type CatalogRow,type CatalogPage,type CatalogOptions,type CatalogWriteResult} from '../shared/catalogs.js';
import {lookupPostalAddress} from './postal-code.cjs';
import {postalDigits,type PostalResult} from '../shared/postal-code.js';
import {documentListRequest,referencesRequest,casesRequest,documentPage,clientCase,clientDocument,uuid as isUuid,type DocumentFailure,type DocumentResult,clientFolder,folderWrite,foldersRequest} from '../shared/client-documents.js';
import {clientRequest,clientPage,clientDetail,client as clientRow,originRequest,originPage,origin as originRow,type ClientOperation,type ClientFailure,type ClientResult,type OriginOperation} from '../shared/clients.js';
import {auditRequest,auditResponse,type AuditOperation,type AuditResult} from '../shared/audit.js';
import {aiRequest,aiResponse,type AiOperation,type AiResult} from '../shared/ai.js';
import {notificationRequest,notificationResponse,type NotificationOperation,type NotificationResult} from '../shared/notifications.js';
import {newTraceId,traceparentOf,type DesktopFailureReport} from '../shared/failures.js';
import {callTrace} from './correlation.cjs';
import {failureRequest,failureResponse,type FailureOperation,type FailureResult} from '../shared/failure-issues.js';
import {findRunPod,registerRunPod,remoteId,runPodCreation,runPodCatalog,runPodRequest,runPodPod,runPodPods,runPodState,runPodBilling,runPodInventory,runPodBackendFailure,uuid as isRunPodId,type RunPodOperation,type RunPodResult} from '../shared/runpod.js';
import {followerDelta,taskRequest,taskResponse,taskRowQuery,taskValues,type TaskFields,type TaskOperation,type TaskResult} from '../shared/tasks.js';
import {caseRequest,caseResponse,caseRowQuery,caseValues,secondaryDelta,type CaseOperation,type CaseFailure,type CaseResult,type CaseFields} from '../shared/cases.js';
import {applyWrite,writeTable} from './write-table.cjs';
import {timelineRequest,timelinePage,type ContextResult,type TimelineEvent} from '../shared/context.js';
import {leadRequest,leadPage,leadDetail,lead,type LeadOperation,type LeadFailure,type LeadResult,type Lead,type LeadDetail,type LeadPage,type LeadOptionPage} from '../shared/leads.js';
import {userRequest,userPage,userDetail,managedUser,type UserOperation,type UserFailure,type UserResult,type UserWriteResult,type UserDetail,type UserPage,type UserOptionPage} from '../shared/users.js';
import { backendAddress } from './backend-config.cjs';
import { sophiaRequest, type SophiaOperation, type SophiaResult } from '../shared/sophia.js';
import {messagingBriefing,messagingContext,messagingRequest,type MessagingOperation,type MessagingResult} from '../shared/messaging.js';
import {pleadingRequest,type PleadingOperation,type PleadingResult} from '../shared/pleadings.js';
import { createReadStream, readFileSync } from 'node:fs';
import { Readable, Transform } from 'node:stream';
import { stat } from 'node:fs/promises';
import { join } from 'node:path';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { Account, SignInResult } from '../shared/auth.js';
import { LoginMemory } from './login-memory.cjs';
import { readUserProfile } from '../shared/profile.js';
import { personalProfileColumns, personalProfileUpdate, readPersonalProfile, type PersonalProfileResult } from '../shared/personal-profile.js';
import { integrationRequest, integrationPage, secretSummary, secretBatchSummary, type IntegrationAction, type IntegrationResult, type SecretSummary, type SecretPage, type FilterOptionsPage, type SecretBatchSummary } from '../shared/integrations.js';

interface PublicConfiguration { supabaseUrl: string; supabasePublishableKey: string }

export class DesktopAuth {
  /** Bytes of a chat attachment sent so far; the main window forwards them to the movements panel. */
  documentProgress?:(documentId:string,sent:number,total:number)=>void;
  private client: SupabaseClient | null = null;
  private account: Account | null = null;
  private pending = false;
  private sessionVersion = 0;

  constructor(private readonly appDirectory: string, private readonly changed: (account: Account | null) => void, private readonly loginMemory: LoginMemory,private readonly waitForBackend:()=>Promise<void>=async()=>{}) {}

  getAccount() { return this.account; }

  private getClient() {
    if (this.client) return this.client;
    let configuration: PublicConfiguration;
    try {
      configuration = JSON.parse(readFileSync(join(this.appDirectory, '.generated/public-config.json'), 'utf8'));
    } catch { return null; }
    const url = process.env.SUPABASE_URL || configuration.supabaseUrl;
    const key = process.env.SUPABASE_PUBLISHABLE_KEY || configuration.supabasePublishableKey;
    try {
      const parsed = new URL(url);
      const local = parsed.protocol === 'http:' && ['127.0.0.1', 'localhost'].includes(parsed.hostname);
      if ((parsed.protocol !== 'https:' && !local) || parsed.username || parsed.password || !key.startsWith('sb_publishable_')) return null;
      const client = createClient(url, key, {
        auth: { persistSession: false, autoRefreshToken: true, detectSessionInUrl: false },
        global: {
          fetch: (input, init) => fetch(input, {
            ...init,
            signal: init?.signal
              ? AbortSignal.any([init.signal, AbortSignal.timeout(15_000)])
              : AbortSignal.timeout(15_000),
          }),
        },
      });
      this.client = client;
      client.auth.onAuthStateChange((event) => {
        if (this.client !== client) return;
        if (event === 'SIGNED_OUT') {
          this.sessionVersion++;
          this.account = null;
          this.changed(null);
        }
      });
      return client;
    } catch { return null; }
  }

  async signIn(input: unknown): Promise<SignInResult> {
    if (!input || typeof input !== 'object') return { ok: false, code: 'validation' };
    const { email, password, remember = false } = input as Record<string, unknown>;
    if (typeof email !== 'string' || typeof password !== 'string' || typeof remember !== 'boolean' || email.length > 320 || password.length > 4096 ||
        !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()) || (!password && !remember)) return { ok: false, code: 'validation' };
    if (this.pending) return { ok: false, code: 'rate_limited' };
    const client = this.getClient();
    if (!client) return { ok: false, code: 'configuration' };
    this.pending = true;
    const version = ++this.sessionVersion;
    try {
      let actualPassword=password;
      if(!actualPassword && remember) {
        const saved=await this.loginMemory.read();
        if(!saved || saved.email.toLowerCase()!==email.trim().toLowerCase())return {ok:false,code:'validation'};
        actualPassword=saved.password;
      }
      if(version!==this.sessionVersion || this.client!==client)return {ok:false,code:'unavailable'};
      const { data, error } = await client.auth.signInWithPassword({ email: email.trim(), password:actualPassword });
      if (error) {
        if (error.code === 'email_not_confirmed') return { ok: false, code: 'email_not_confirmed' };
        if (error.status === 429) return { ok: false, code: 'rate_limited' };
        if (!error.status || error.status >= 500) return { ok: false, code: 'unavailable' };
        return { ok: false, code: 'invalid_credentials' };
      }
      if (!data.session || !data.user?.email) return { ok: false, code: 'unavailable' };
      const { data: rawProfile, error: profileError } = await client.schema('users').rpc('get_my_profile');
      if (version !== this.sessionVersion || this.client !== client) return { ok: false, code: 'unavailable' };
      const profile = readUserProfile(rawProfile);
      if (profileError || !profile) {
        await this.signOut();
        return { ok: false, code: profileError ? 'unavailable' : 'access_denied' };
      }
      let remembered=false;
      try {
        if(remember) {await this.loginMemory.save(email.trim(),actualPassword);remembered=true;}
        else await this.loginMemory.clear();
      } catch { /* Authentication remains valid when remembering is unavailable. */ }
      if(version!==this.sessionVersion || this.client!==client)return {ok:false,code:'unavailable'};
      this.account = { id: data.user.id, email: data.user.email, profile };
      this.changed(this.account);
      return { ok: true, account: this.account, remembered };
    } catch {
      return { ok: false, code: 'unavailable' };
    } finally { this.pending = false; }
  }

  async refreshAccount(): Promise<Account | null> {
    const account = this.account, client = this.client, version = this.sessionVersion;
    if (!account || !client) return null;
    const { data: rawProfile, error } = await client.schema('users').rpc('get_my_profile');
    if (version !== this.sessionVersion || this.client !== client) return null;
    if (error) throw new Error('profile_verification_failed');
    const profile = readUserProfile(rawProfile);
    if (!profile) { await this.signOut(); return null; }
    this.account = { ...account, profile };
    if (JSON.stringify(account.profile) !== JSON.stringify(profile)) this.changed(this.account);
    return this.account;
  }

  async personalProfile(save?: { fields: unknown }): Promise<PersonalProfileResult> {
    const client = this.client, account = this.account, version = this.sessionVersion;
    if (!client || !account) return { ok: false, code: 'denied' };
    const changes = save ? personalProfileUpdate(save.fields) : null;
    if (save && !changes) return { ok: false, code: 'validation' };
    try {
      const profile = client.schema('users').from('my_personal_profile');
      const request = changes ? profile.update(changes).select(personalProfileColumns) : profile.select(personalProfileColumns);
      const { data, error } = await request.eq('id', account.profile.id).retry(false).maybeSingle();
      const current = this.account;
      if (client !== this.client || version !== this.sessionVersion || current?.id !== account.id) return { ok: false, code: 'denied' };
      if (error) {
        if (error.code === '42501') return { ok: false, code: 'denied' };
        const invalid = ['22023', '22001', '22007', '22008', '23514', '23502'].includes(error.code);
        return { ok: false, code: invalid ? 'validation' : 'unavailable' };
      }
      if (!data) return { ok: false, code: 'denied' };
      const saved = readPersonalProfile(data);
      if (!saved) return { ok: false, code: 'failed' };
      if (saved.name !== current.profile.name) {
        this.account = { ...current, profile: { ...current.profile, name: saved.name } };
        this.changed(this.account);
      }
      return { ok: true, data: saved };
    } catch { return { ok: false, code: 'unavailable' }; }
  }

  async integration(action: IntegrationAction, input?: unknown): Promise<IntegrationResult<SecretPage | FilterOptionsPage | SecretSummary | SecretBatchSummary | null>> {
    const request = integrationRequest(action, input);
    if (!request) return { ok: false, code: 'validation' };
    const version = this.sessionVersion, client = this.client;
    try {
      const account = this.account;
      if (!account || !client || client !== this.client || version !== this.sessionVersion) return { ok: false, code: 'denied' };
      const { data, error } = 'view' in request?await readView(client,request):await client.schema('integrations').rpc(request.rpc, request.args);
      if (version !== this.sessionVersion || client !== this.client || this.account?.id !== account.id) return { ok: false, code: 'denied' };
      if (error) return { ok: false, code: error.code === '42501' ? 'denied' : ['22023','23505'].includes(error.code) ? 'validation' : error.code === 'P0002' ? 'not_found' : 'unavailable' };
      if(action==='createBatch') {const batch=secretBatchSummary(data);return batch?{ok:true,data:batch}:{ok:false,code:'failed'};}
      if (action === 'remove') return { ok: true, data: null };
      if (action === 'list' || action === 'options') {
        const page = integrationPage(action,data,input);
        return page ? { ok:true,data:page } : { ok:false,code:'failed' };
      }
      const row = secretSummary(data);
      return row ? { ok: true, data: row } : { ok: false, code: 'failed' };
    } catch { return { ok: false, code: 'unavailable' }; }
  }

  async manageUsers(operation:UserOperation,input?:unknown):Promise<UserResult<UserDetail|UserPage|UserOptionPage|null>|UserWriteResult> {
    const request=userRequest(operation,input);
    if(!request)return {ok:false,code:'validation'};
    const version=this.sessionVersion,client=this.client;
    try {
      const account=this.account;
      if(!account||!client||client!==this.client||version!==this.sessionVersion)return {ok:false,code:'denied'};
      const result='view' in request?await readView(client,request):await applyWrite(client,request);
      if(version!==this.sessionVersion||client!==this.client||this.account?.id!==account.id)return {ok:false,code:'denied'};
      const {data,error}=result;
      if('writtenId' in result&&result.writtenId){
        const id=result.writtenId;
        if(id===account.profile.id)await this.refreshAccount().catch(()=>null);
        if(operation==='remove')return {ok:true,data:null};
        return {ok:true,id,data:error?null:managedUser(data)};
      }
      if(error) {
        if(error.code==='42501')await this.refreshAccount().catch(()=>null);
        if(error.code==='P0002'&&'write' in request&&request.write==='update'&&request.expectedUpdatedAt!==undefined){
          const current=await this.refreshAccount();
          if(!current||client!==this.client||version!==this.sessionVersion)return {ok:false,code:'denied'};
          const existing=await client.schema('users').from('users').select('id').eq('id',request.id).retry(false).maybeSingle();
          if(client!==this.client||version!==this.sessionVersion||existing.error?.code==='42501')return {ok:false,code:'denied'};
          return {ok:false,code:existing.error?'unavailable':existing.data?'stale_record':'not_found'};
        }
        const code:UserFailure=error.code==='42501'?'denied':error.code==='P0002'?'not_found':
          error.code==='23505'?'conflict':['23503','23001'].includes(error.code)?'in_use':
          error.message==='email_mismatch'?'email_mismatch':
          error.code==='23514'&&error.message==='last_settings_access'?'last_settings_access':
          ['22023','22P02','22007','22008','22001','23514','23502'].includes(error.code)?'validation':'unavailable';
        return {ok:false,code};
      }
      if(operation==='get'&&data===null)return {ok:false,code:'not_found'};
      const row=operation==='list'||operation==='options'?userPage(operation,data,input):userDetail(data);
      return row?{ok:true,data:row}:{ok:false,code:'failed'};
    } catch {return {ok:false,code:'unavailable'};}
  }

  /** Timeline of a person (schema context), read through the session like the other views. */
  async contextTimeline(input?:unknown):Promise<ContextResult<TimelineEvent[]>> {
    const request=timelineRequest(input);
    if(!request)return {ok:false,code:'validation'};
    const version=this.sessionVersion,client=this.client,account=this.account;
    if(!account||!client)return {ok:false,code:'denied'};
    try {
      const {data,error}=await readView(client,request);
      if(version!==this.sessionVersion||client!==this.client||this.account?.id!==account.id)return {ok:false,code:'denied'};
      if(error)return {ok:false,code:error.code==='42501'?'denied':'unavailable'};
      const events=timelinePage(data);
      return events?{ok:true,data:events}:{ok:false,code:'failed'};
    } catch {return {ok:false,code:'unavailable'};}
  }

  async manageLeads(operation:LeadOperation,input?:unknown):Promise<LeadResult<Lead|LeadDetail|LeadPage|LeadOptionPage|null>> {
    const request=leadRequest(operation,input);
    if(!request)return {ok:false,code:'validation'};
    const version=this.sessionVersion,client=this.client,account=this.account;
    if(!account||!client)return {ok:false,code:'denied'};
    try {
      const {data,error}='view' in request?await readView(client,request):await applyWrite(client,request);
      if(version!==this.sessionVersion||client!==this.client||this.account?.id!==account.id)return {ok:false,code:'denied'};
      if(error){
        if(error.code==='42501'){try{await this.refreshAccount();}catch{ /* Access was already refused. */ }}
        // lead_client_exists: check_lead refuses a lead for a CPF that is already a client.
        const code:LeadFailure=error.code==='42501'?'denied':error.code==='P0002'?'not_found':error.code==='23505'?(error.message==='lead_client_exists'?'client_exists':'conflict'):error.code==='23503'?'in_use':
          ['22023','22P02','22001','23514','23502'].includes(error.code)?'validation':'unavailable';
        return {ok:false,code};
      }
      let result:Lead|LeadDetail|LeadPage|LeadOptionPage|null;
      if(operation==='remove')result=null;
      else if(operation==='list'||operation==='options')result=leadPage(operation,data,input);
      else if(operation==='get'){if(data===null)return {ok:false,code:'not_found'};result=leadDetail(data);}
      else if(operation==='setStatus'&&data===null)return {ok:true,data:null};
      else result=lead(data);
      if(operation!=='remove'&&!result)return {ok:false,code:'failed'};
      return {ok:true,data:result};
    } catch {return {ok:false,code:'unavailable'};}
  }

  private failure(error:{code?:string;message?:string}):ClientFailure {
    // One client per CPF/CNPJ (unique index clients_document_key); the other unique refusal is a lead already converted.
    return error.code==='42501'?'denied':error.code==='P0002'?'not_found':error.code==='23505'?(error.message?.includes('clients_document_key')?'document_exists':'conflict'):error.code==='23503'?'in_use':
      ['22023','22P02','22001','23514','23502'].includes(error.code??'')?'validation':'unavailable';
  }

  /** Clients: any active profile. */
  async manageClients(operation:ClientOperation,input?:unknown):Promise<ClientResult<unknown>> {
    const request=clientRequest(operation,input);
    if(!request)return {ok:false,code:'validation'};
    const version=this.sessionVersion,client=this.client,account=this.account;
    if(!account||!client)return {ok:false,code:'denied'};
    try {
      const {data,error}='view' in request?await readView(client,request):await applyWrite(client,request);
      if(version!==this.sessionVersion||client!==this.client||this.account?.id!==account.id)return {ok:false,code:'denied'};
      if(error)return {ok:false,code:this.failure(error)};
      if(operation==='remove')return {ok:true,data:null};
      if(operation==='setStatus'&&data===null)return {ok:true,data:null};
      if(operation==='get'&&data===null)return {ok:false,code:'not_found'};
      const result=operation==='list'||operation==='options'?clientPage(operation,data,input):operation==='get'?clientDetail(data):clientRow(data);
      return result?{ok:true,data:result}:{ok:false,code:'failed'};
    } catch {return {ok:false,code:'unavailable'};}
  }

  /** Origins are managed in Configurações. */
  async manageOrigins(operation:OriginOperation,input?:unknown):Promise<ClientResult<unknown>> {
    const request=originRequest(operation,input);
    if(!request)return {ok:false,code:'validation'};
    const version=this.sessionVersion,client=this.client,account=this.account;
    if(!account||!client)return {ok:false,code:'denied'};
    try {
      const {data,error}='view' in request?await readView(client,request):await applyWrite(client,request);
      if(version!==this.sessionVersion||client!==this.client||this.account?.id!==account.id)return {ok:false,code:'denied'};
      if(error)return {ok:false,code:this.failure(error)};
      if(operation==='remove')return {ok:true,data:null};
      if(operation==='setStatus'&&data===null)return {ok:true,data:null};
      const result=operation==='list'||operation==='options'?originPage(operation,data,input):originRow(data);
      return result?{ok:true,data:result}:{ok:false,code:'failed'};
    } catch {return {ok:false,code:'unavailable'};}
  }

  /**
   * Configurações → Tipos de documento: the office's catalog (etapa 6). Reads by the views; writes straight to the tables, refused
   * by the database when they break a rule (one name per active type, one marker per active type, the file name pattern). Saving
   * a type and its settings is one transaction (documents.save_document_type): a refusal leaves nothing saved and says which rule.
   */
  async manageDocumentTypes(operation:DocumentTypeOperation,input?:unknown):Promise<DocumentTypeResult<unknown>> {
    const request=documentTypeRequest(operation,input);
    if(!request)return {ok:false,code:'validation'};
    const version=this.sessionVersion,client=this.client,account=this.account;
    if(!account||!client)return {ok:false,code:'denied'};
    const stale=()=>version!==this.sessionVersion||client!==this.client||this.account?.id!==account.id;
    const fail=(error:{code?:string;message?:string}):DocumentTypeResult<never>=>({ok:false,code:documentTypeFailure(error)??this.failure(error) as DocumentTypeFailure});
    const read=async(id:string)=>{
      const {data,error}=await readView(client,{...documentTypeRowQuery(),filters:[{column:'id',operator:'eq',value:id}]});
      if(error)return fail(error);
      const row=documentTypeRow(data);return row?{ok:true as const,data:row}:{ok:false as const,code:'failed' as const};
    };
    try {
      if('read' in request){
        const {data,error}=await readView(client,request.read);
        if(stale())return {ok:false,code:'denied'};
        if(error)return fail(error);
        const result=operation==='history'?documentTypeHistory(data):documentTypePage(data);
        return result?{ok:true,data:result}:{ok:false,code:'failed'};
      }
      if('save' in request){
        // The type and its settings in one transaction: a refused setting leaves no half-saved type.
        const {data,error}=await client.schema('documents').rpc('save_document_type',request.save);
        if(stale())return {ok:false,code:'denied'};
        if(error)return fail(error);
        if(typeof data!=='string')return {ok:false,code:'failed'};
        return await read(data);
      }
      const written=await writeTable(client,request.write);
      if(stale())return {ok:false,code:'denied'};
      if(written.error)return fail(written.error);
      if(!written.data)return {ok:false,code:'not_found'};
      return request.typeId?await read(request.typeId):{ok:true,data:null};
    } catch {return {ok:false,code:'unavailable'};}
  }

  /** Processos (matters.cases): any active profile; reads use the views, writes go straight to the tables (RLS, triggers). */
  /**
   * Integrações → IA: use and cost of every model call (view and options paginated in the database, figures by RPC; the use
   * is immutable). Read only: models and prices come from the backend code.
   */
  async manageAi(operation:AiOperation,input?:unknown):Promise<AiResult<unknown>> {
    const request=aiRequest(operation,input);
    if(!request)return {ok:false,code:'validation'};
    const version=this.sessionVersion,client=this.client,account=this.account;
    if(!account||!client)return {ok:false,code:'denied'};
    try{
      const {data,error}='view' in request?await readView(client,request):await client.schema('ai').rpc(request.rpc,request.args);
      if(version!==this.sessionVersion||client!==this.client||this.account?.id!==account.id)return {ok:false,code:'denied'};
      if(error)return {ok:false,code:error.code==='42501'?'denied':error.code==='22023'?'validation':'unavailable'};
      const result=aiResponse(operation,data,input);
      return result?{ok:true,data:result}:{ok:false,code:'failed'};
    }catch{return {ok:false,code:'unavailable'};}
  }
  /** The bell: the person's own notices (view), the unread count (RPC) and "read" (direct write of read_at, RLS by owner). */
  async manageNotifications(operation:NotificationOperation,input?:unknown):Promise<NotificationResult<unknown>> {
    const request=notificationRequest(operation,input);
    if(!request)return {ok:false,code:'validation'};
    const version=this.sessionVersion,client=this.client,account=this.account;
    if(!account||!client)return {ok:false,code:'denied'};
    try{
      const {data,error}='view' in request?await readView(client,request):'rpc' in request?await client.schema('notifications').rpc(request.rpc,request.args):await applyWrite(client,request);
      if(version!==this.sessionVersion||client!==this.client||this.account?.id!==account.id)return {ok:false,code:'denied'};
      if(error)return {ok:false,code:error.code==='42501'?'denied':error.code==='P0002'?'validation':'unavailable'};
      if(operation==='read')return {ok:true,data:null};
      const result=notificationResponse(operation,data);
      return result===null?{ok:false,code:'failed'}:{ok:true,data:result};
    }catch{return {ok:false,code:'unavailable'};}
  }
  /** Auditoria: read only (view and options paginated in the database, counts by RPC); events are immutable. */
  async readAudit(operation:AuditOperation,input?:unknown):Promise<AuditResult<unknown>> {
    const request=auditRequest(operation,input);
    if(!request)return {ok:false,code:'validation'};
    const version=this.sessionVersion,client=this.client,account=this.account;
    if(!account||!client)return {ok:false,code:'denied'};
    const current=()=>version===this.sessionVersion&&client===this.client&&this.account?.id===account.id;
    try{
      const {data,error}='view' in request?await readView(client,request):await client.schema('audit').rpc(request.rpc,request.args);
      if(!current())return {ok:false,code:'denied'};
      if(error)return {ok:false,code:error.code==='42501'?'denied':'unavailable'};
      const result=auditResponse(operation,data,input);
      if(operation==='snapshot'&&data===null)return {ok:true,data:null};
      return result?{ok:true,data:result}:{ok:false,code:'failed'};
    }catch{return {ok:false,code:'unavailable'};}
  }
  /**
   * Configurações → RunPod: the configuration is read from runpod.pods_overview and written straight to runpod.pods
   * (column grants, audit by trigger); state, start and stop go through the backend, which keeps the RunPod key.
   */
  async manageRunPod(operation:RunPodOperation,input?:unknown):Promise<RunPodResult<unknown>> {
    if(operation==='create')return this.createRunPod(input);
    if(operation==='billing'||operation==='inventory'||operation==='catalog'){
      const cursor=(input as {cursor?:unknown}|undefined)?.cursor;
      if(cursor!==undefined&&(typeof cursor!=='string'||!cursor||cursor.length>2048))return {ok:false,code:'validation'};
      const path=operation==='inventory'?'/v1/runpod/pods'+(cursor?'?'+new URLSearchParams({cursor}):''):`/v1/runpod/${operation}`;
      try{
        const response=await this.backendFetch(path,{method:'GET',signal:AbortSignal.timeout(30000)});
        if(!response)return {ok:false,code:'denied'};
        const body=await response.json().catch(()=>null) as {error?:unknown}|null;
        if(!response.ok)return {ok:false,code:runPodBackendFailure(body?.error)};
        const data=operation==='billing'?runPodBilling(body):operation==='catalog'?runPodCatalog(body):runPodInventory(body);
        return data?{ok:true,data}:{ok:false,code:'failed'};
      }catch{return {ok:false,code:'unavailable'};}
    }
    if(operation==='state'||operation==='start'||operation==='stop'){
      const id=(input as {id?:unknown})?.id;if(!isRunPodId(id))return {ok:false,code:'validation'};
      try{
        const response=await this.backendFetch(`/v1/runpod/pods/${id}`+(operation==='state'?'':'/'+operation),{method:operation==='state'?'GET':'POST',signal:AbortSignal.timeout(45000)});
        if(!response)return {ok:false,code:'denied'};
        const body=await response.json().catch(()=>null) as {error?:unknown}|null;
        if(!response.ok)return {ok:false,code:runPodBackendFailure(body?.error)};
        const state=runPodState(body);
        return state?{ok:true,data:state}:{ok:false,code:'failed'};
      }catch{return {ok:false,code:'unavailable'};}
    }
    const request=runPodRequest(operation,input);
    if(!request)return {ok:false,code:'validation'};
    const version=this.sessionVersion,client=this.client,account=this.account;
    if(!account||!client)return {ok:false,code:'denied'};
    try{
      const {data,error}='view' in request?await readView(client,request):await applyWrite(client,request);
      if(version!==this.sessionVersion||client!==this.client||this.account?.id!==account.id)return {ok:false,code:'denied'};
      if(error){const failure=this.failure(error);return {ok:false,code:failure==='denied'||failure==='not_found'||failure==='validation'?failure:'unavailable'};}
      const result=operation==='list'?runPodPods(data):runPodPod(data);
      return result?{ok:true,data:result}:{ok:false,code:'failed'};
    }catch{return {ok:false,code:'unavailable'};}
  }
  private async createRunPod(input:unknown):Promise<RunPodResult<unknown>> {
    const selection=runPodCreation(input);
    if(!selection)return {ok:false,code:'validation'};
    const client=this.client,version=this.sessionVersion;
    if(!client||!this.account)return {ok:false,code:'denied'};
    let created=false;
    try{
      const {data:secret,error:secretError}=await client.schema('integrations').from('secrets_overview')
        .select('integration_id').eq('name','RUNPOD_API_KEY').eq('status','active').single();
      if(version!==this.sessionVersion||this.client!==client)return {ok:false,code:'denied'};
      if(secretError||!isRunPodId(secret?.integration_id))return {ok:false,code:'not_configured'};
      const response=await this.backendFetch('/v1/runpod/pods',{method:'POST',headers:{'content-type':'application/json'},
        body:JSON.stringify(selection),signal:AbortSignal.timeout(60000)});
      if(!response)return {ok:false,code:'denied'};
      const body=await response.json().catch(()=>null) as {error?:unknown}|null;
      if(!response.ok)return {ok:false,code:runPodBackendFailure(body?.error)};
      const pod=runPodState(body,remoteId);created=true;
      if(version!==this.sessionVersion||this.client!==client)return {ok:false,code:'denied'};
      if(!pod)return {ok:false,code:'register_pending'};
      const registration=await applyWrite(client,registerRunPod(pod.id,secret.integration_id));
      const {data,error}=registration.error?.code==='23505'?await readView(client,findRunPod(pod.id)):registration;
      if(version!==this.sessionVersion||this.client!==client)return {ok:false,code:'denied'};
      const result=error?null:runPodPod(data);
      return result?{ok:true,data:result}:{ok:false,code:'register_pending'};
    }catch{return {ok:false,code:created?'register_pending':'unavailable'};}
  }
  /** Auditoria → Falhas: issues and occurrences by the views, numbers by RPC, and the state of an issue written straight. */
  async readFailures(operation:FailureOperation,input?:unknown):Promise<FailureResult<unknown>> {
    const request=failureRequest(operation,input);
    if(!request)return {ok:false,code:'validation'};
    const version=this.sessionVersion,client=this.client,account=this.account;
    if(!account||!client)return {ok:false,code:'denied'};
    try{
      const {data,error}='view' in request?await readView(client,request):'rpc' in request?await client.schema('failures').rpc(request.rpc,request.args):await applyWrite(client,request);
      if(version!==this.sessionVersion||client!==this.client||this.account?.id!==account.id)return {ok:false,code:'denied'};
      if(error)return {ok:false,code:error.code==='42501'?'denied':error.code==='P0002'?'not_found':'unavailable'};
      const result=failureResponse(operation,data);
      return result?{ok:true,data:result}:{ok:false,code:'failed'};
    }catch{return {ok:false,code:'unavailable'};}
  }
  /** Tarefas (tasks.tasks): any active profile; reads use the view, writes go straight to the tables (RLS, triggers). */
  async manageTasks(operation:TaskOperation,input?:unknown):Promise<TaskResult<unknown>> {
    const request=taskRequest(operation,input);
    if(!request)return {ok:false,code:'validation'};
    const version=this.sessionVersion,client=this.client,account=this.account;
    if(!account||!client)return {ok:false,code:'denied'};
    try{
      const {data,error}='save' in request?await this.saveTask(client,request.id,request.fields):'view' in request?await readView(client,request):await applyWrite(client,request);
      if(version!==this.sessionVersion||client!==this.client||this.account?.id!==account.id)return {ok:false,code:'denied'};
      if(error){const failure=this.failure(error);return {ok:false,code:failure==='denied'||failure==='not_found'||failure==='validation'?failure:error.code==='23503'?'validation':'unavailable'};}
      if(operation==='remove')return {ok:true,data:null};
      const result=taskResponse(operation,data,input);
      return result?{ok:true,data:result}:{ok:false,code:'failed'};
    }catch{return {ok:false,code:'unavailable'};}
  }
  /** Writes the task and then its followers; the row is read back at the end. */
  private async saveTask(client:SupabaseClient,id:string|null,fields:TaskFields):Promise<{data:unknown;error:{code?:string;message?:string}|null}> {
    const written=await writeTable(client,id===null?{write:'insert',schema:'tasks',table:'tasks',values:taskValues(fields,true)}:{write:'update',schema:'tasks',table:'tasks',id,values:taskValues(fields,false)});
    if(written.error)return {data:null,error:written.error};
    if(!written.data)return {data:null,error:{code:'P0002'}};
    const saved=written.data.id as string,links=client.schema('tasks').from('task_followers');
    const existing=await links.select('id,user_id,status').eq('task_id',saved).limit(200);
    if(existing.error)return {data:null,error:existing.error};
    const delta=followerDelta(existing.data,fields.follower_ids);
    if(delta.inactivate.length){const {error}=await links.update({status:'inactive'}).in('id',delta.inactivate);if(error)return {data:null,error};}
    if(delta.reactivate.length){const {error}=await links.update({status:'active'}).in('id',delta.reactivate);if(error)return {data:null,error};}
    if(delta.insert.length){const {error}=await links.insert(delta.insert.map(user=>({task_id:saved,user_id:user})));if(error)return {data:null,error};}
    return await readView(client,taskRowQuery(saved));
  }
  async manageCases(operation:CaseOperation,input?:unknown):Promise<CaseResult<unknown>> {
    const request=caseRequest(operation,input);
    if(!request)return {ok:false,code:'validation'};
    const version=this.sessionVersion,client=this.client,account=this.account;
    if(!account||!client)return {ok:false,code:'denied'};
    const current=()=>version===this.sessionVersion&&client===this.client&&this.account?.id===account.id;
    const failure=(error:{code?:string;message?:string}):CaseFailure=>{
      const known:Record<string,CaseFailure>={case_inactive:'closed',invalid_start_step:'start_closed'};
      if(known[error.message??''])return known[error.message!];
      if(error.code==='23503')return operation==='remove'?'has_documents':'validation';
      return this.failure(error) as CaseFailure;
    };
    try {
      let id:string;
      if('view' in request){
        const {data,error}=await readView(client,request);
        if(!current())return {ok:false,code:'denied'};
        if(error)return {ok:false,code:failure(error)};
        const result=caseResponse(operation,data,input);
        return result?{ok:true,data:result}:{ok:false,code:'failed'};
      }
      if('save' in request){
        const saved=await this.saveCase(client,request.id,request.fields);
        if(!current())return {ok:false,code:'denied'};
        if('error' in saved)return {ok:false,code:saved.error?failure(saved.error):'not_found'};
        id=saved.id;
      } else {
        const {data,error}=await writeTable(client,request);
        if(!current())return {ok:false,code:'denied'};
        if(error)return {ok:false,code:failure(error)};
        if(!data)return {ok:false,code:'not_found'};
        if(operation==='remove')return {ok:true,data:null};
        id=data.id as string;
      }
      const {data,error}=await readView(client,caseRowQuery(id));
      if(!current())return {ok:false,code:'denied'};
      if(error)return {ok:false,code:failure(error)};
      if(data===null&&operation==='setStatus')return {ok:true,data:null};
      const row=caseResponse(operation,data,input);
      return row?{ok:true,data:row}:{ok:false,code:'failed'};
    } catch {return {ok:false,code:'unavailable'};}
  }

  /** Writes the process and then its secondary action types; each step is checked by the database. */
  private async saveCase(client:SupabaseClient,id:string|null,fields:CaseFields):Promise<{id:string}|{error:{code?:string;message?:string}|null}> {
    let saved=id;
    if(saved===null){
      const {data,error}=await writeTable(client,{write:'insert',schema:'matters',table:'cases',values:caseValues(fields,true)});
      if(error||!data)return {error};
      saved=data.id as string;
    } else {
      const {data,error}=await writeTable(client,{write:'update',schema:'matters',table:'cases',id:saved,values:caseValues(fields)});
      if(error||!data)return {error};
    }
    const links=client.schema('matters').from('case_matter_types');
    const existing=await links.select('id,matter_type_id,status').eq('case_id',saved).limit(200);
    if(existing.error)return {error:existing.error};
    const delta=secondaryDelta(existing.data,fields.secondary_matter_type_ids);
    // Inactivate first, so the limit of active secondary types is checked against the final set.
    if(delta.inactivate.length){const {error}=await links.update({status:'inactive'}).in('id',delta.inactivate);if(error)return {error};}
    if(delta.reactivate.length){const {error}=await links.update({status:'active'}).in('id',delta.reactivate);if(error)return {error};}
    if(delta.insert.length){const {error}=await links.insert(delta.insert.map(type=>({case_id:saved,matter_type_id:type})));if(error)return {error};}
    return {id:saved};
  }

  /** Sends a failure of the desktop to the global failure record, with the session when there is one (login screen: without). */
  async reportFailure(report:DesktopFailureReport,appVersion?:string):Promise<void> {
    const headers:Record<string,string>={'content-type':'application/json'};
    try{const session=this.client&&this.account?(await this.client.auth.getSession()).data.session:null;if(session)headers.authorization='Bearer '+session.access_token;}catch{ /* Sent without a session. */ }
    await fetch(backendAddress+'/v1/failures',{method:'POST',headers,body:JSON.stringify({...report,client:'desktop',...(appVersion?{appVersion}:{})}),redirect:'error',signal:AbortSignal.timeout(10000)});
  }
  /** Authenticated call to the local backend with the current session; null when the session changed. */
  async backendFetch(path:string,init:RequestInit&{duplex?:'half'}={}):Promise<Response|null> {
    const client=this.client,account=this.account,version=this.sessionVersion;if(!client||!account)return null;
    await this.waitForBackend();if(this.client!==client||version!==this.sessionVersion)return null;
    const {data,error}=await client.auth.getSession();if(error||!data.session||data.session.user.id!==account.id)return null;
    if(this.client!==client||version!==this.sessionVersion)return null;
    const headers=new Headers(init.headers);headers.set('authorization','Bearer '+data.session.access_token);
    // The request id of the bridge call (main.cts), end to end: the backend adopts it, so both sides of a failure match.
    headers.set('traceparent',traceparentOf(callTrace.getStore()?.traceId??newTraceId()));
    return fetch(backendAddress+path,{...init,headers,redirect:'error'});
  }

  async messaging(operation:MessagingOperation,input:unknown):Promise<MessagingResult<unknown>>{
    const request=messagingRequest(operation,input);
    if(!request)return {ok:false,code:'validation'};
    const version=this.sessionVersion;
    try{
      const response=await this.backendFetch(request.path,{method:request.method,body:request.body,
        headers:request.body?{'content-type':'application/json'}:undefined,signal:AbortSignal.timeout(operation==='briefing'?40_000:15_000)});
      if(!response||version!==this.sessionVersion)return {ok:false,code:'unauthorized'};
      const result=await response.json();
      if(version!==this.sessionVersion)return {ok:false,code:'unauthorized'};
      if(!response.ok)return {ok:false,code:typeof result?.error==='string'&&/^[a-z_]{1,80}$/.test(result.error)?result.error:'unavailable'};
      if(operation==='context'){
        const context=messagingContext(result);
        return context?{ok:true,data:context}:{ok:false,code:'unavailable'};
      }
      if(operation==='briefing'){
        const briefing=messagingBriefing(result);
        return briefing?{ok:true,data:briefing}:{ok:false,code:'unavailable'};
      }
      return {ok:true,data:result};
    }catch{return {ok:false,code:'unavailable'};}
  }

  async pleadings(operation:PleadingOperation,input:unknown):Promise<PleadingResult<unknown>>{
    const request=pleadingRequest(operation,input);
    if(!request)return {ok:false,code:'validation'};
    const version=this.sessionVersion;
    try{
      const response=await this.backendFetch(request.path,{method:request.method,body:request.body,
        headers:request.body?{'content-type':'application/json'}:undefined,signal:AbortSignal.timeout(['conclude','remove','generate','fromTask','keep'].includes(operation)?60_000:20_000)});
      if(!response||version!==this.sessionVersion)return {ok:false,code:'unauthorized'};
      const result=response.status===204?null:await response.json();
      if(version!==this.sessionVersion)return {ok:false,code:'unauthorized'};
      if(!response.ok)return {ok:false,code:typeof result?.error==='string'&&/^[a-z_]{1,80}$/.test(result.error)?result.error:'unavailable'};
      return {ok:true,data:result};
    }catch{return {ok:false,code:'unavailable'};}
  }

  /** A document of another folder referenced by a process: reactivates the link or creates it; deactivating only inactivates. */
  private async setCaseReference(client:SupabaseClient,caseId:string,documentId:string,active:boolean){
    const links=client.schema('documents').from('case_documents');
    const updated=await links.update({status:active?'active':'inactive'}).eq('case_id',caseId).eq('document_id',documentId).eq('status',active?'inactive':'active').select('id');
    if(updated.error)return updated.error;
    if(!active||updated.data.length)return null;
    const inserted=await links.insert({case_id:caseId,document_id:documentId});
    // Already active (another window or a repeated click): nothing to change.
    return inserted.error?.code==='23505'?null:inserted.error;
  }

  /** A folder of Financeiro: created, renamed or, when empty, deleted. */
  private async writeClientFolder(write:TableWrite|null):Promise<DocumentResult<unknown>> {
    const client=this.client,version=this.sessionVersion;
    if(!write)return {ok:false,code:'validation'};
    if(!client||!this.account)return {ok:false,code:'denied'};
    try{
      const {data,error}=await applyWrite(client,write);
      if(version!==this.sessionVersion)return {ok:false,code:'denied'};
      if(error)return {ok:false,code:error.code==='42501'?'denied':error.code==='P0002'?'not_found':error.code==='23505'?'conflict':error.code==='23503'?'in_use':['22023','23514'].includes(error.code)?'validation':'unavailable'};
      if(write.write==='delete')return {ok:true,data:null};
      const row=clientFolder(data);
      return row?{ok:true,data:row}:{ok:false,code:'failed'};
    }catch{return {ok:false,code:'unavailable'};}
  }

  /** Client folder reads (views); the process reference is a direct write; files themselves go through the backend. */
  async manageClientDocuments(operation:'list'|'references'|'cases'|'setReference'|'folders'|'saveFolder'|'removeFolder',input:unknown):Promise<DocumentResult<unknown>> {
    const value=(input&&typeof input==='object'&&!Array.isArray(input)?input:{}) as Record<string,unknown>;
    let request:ReturnType<typeof documentListRequest>=null;
    if(operation==='list')request=documentListRequest(input);
    else if(operation==='references')request=referencesRequest(input);
    else if(operation==='cases'){request=casesRequest(input);if(request)request.limit=200;}
    else if(operation==='folders'){request=foldersRequest(input);if(request)request.limit=200;}
    else if(operation==='saveFolder'||operation==='removeFolder')return this.writeClientFolder(operation==='saveFolder'?folderWrite(input):isUuid(value.id)?{write:'delete',schema:'documents',table:'folders',id:value.id}:null);
    else if(operation==='setReference'&&isUuid(value.caseId)&&isUuid(value.documentId)&&typeof value.active==='boolean'){
      const client=this.client;if(!client||!this.account)return {ok:false,code:'denied'};
      try{
        const error=await this.setCaseReference(client,value.caseId,value.documentId,value.active);
        if(!error)return {ok:true,data:null};
        const code:DocumentFailure=error.code==='42501'?'denied':['22023','23514','23503'].includes(error.code??'')?'validation':'unavailable';
        return {ok:false,code};
      }catch{return {ok:false,code:'unavailable'};}
    }
    if(!request)return {ok:false,code:'validation'};
    const version=this.sessionVersion,client=this.client,account=this.account;
    if(!account||!client)return {ok:false,code:'denied'};
    try {
      const {data,error}=await readView(client,request);
      if(version!==this.sessionVersion||client!==this.client||this.account?.id!==account.id)return {ok:false,code:'denied'};
      if(error){const code:DocumentFailure=error.code==='42501'?'denied':error.code==='P0002'?'not_found':error.code==='23505'?'conflict':['22023','22P02','23514','23502'].includes(error.code)?'validation':'unavailable';return {ok:false,code};}
      if(operation==='list'||operation==='references'){const page=documentPage(data);return page?{ok:true,data:page}:{ok:false,code:'failed'};}
      if(operation==='folders'){if(!Array.isArray(data))return {ok:false,code:'failed'};const rows=data.map(clientFolder);return rows.every(Boolean)?{ok:true,data:rows}:{ok:false,code:'failed'};}
      if(operation==='cases'){if(!Array.isArray(data))return {ok:false,code:'failed'};const rows=data.map(clientCase);return rows.every(Boolean)?{ok:true,data:rows}:{ok:false,code:'failed'};}
      if(data===null)return {ok:true,data:null};
      const row=clientCase(data);
      return row?{ok:true,data:row}:{ok:false,code:'failed'};
    } catch {return {ok:false,code:'unavailable'};}
  }

  async manageCatalogs(operation:CatalogOperation,input:unknown):Promise<CatalogResult<CatalogRow|CatalogPage|CatalogOptions|null>|CatalogWriteResult> {
    const request=catalogRequest(operation,input);if(!request)return {ok:false,code:'validation'};
    const client=this.client,account=this.account,version=this.sessionVersion;
    if(!client||!account)return {ok:false,code:'denied'};
    try {
      const result='view' in request?await readView(client,request):await applyWrite(client,request);
      if(client!==this.client||version!==this.sessionVersion||this.account?.id!==account.id)return {ok:false,code:'denied'};
      const {data,error}=result;
      if('writtenId' in result&&result.writtenId){
        const mutation=input as {catalog?:string};
        const ownId=mutation.catalog==='roles'?account.profile.role.id:mutation.catalog==='units'?account.profile.unit.id:mutation.catalog==='sectors'?account.profile.sector.id:null;
        if(result.writtenId===ownId)await this.refreshAccount().catch(()=>null);
        if(operation==='remove')return {ok:true,data:null};
        return {ok:true,id:result.writtenId,data:error?null:catalogRow(data)};
      }
      if(error){
        if(error.code==='42501'){try{await this.refreshAccount();}catch{ /* Access was already refused. */ }}
        const code:CatalogFailure=error.code==='42501'?'denied':error.code==='P0002'?'not_found':error.code==='23505'?'conflict':
          error.code==='23514'&&error.message==='last_settings_access'?'last_settings_access':
          ['23503','23001'].includes(error.code)?'in_use':['22023','22P02','23514','23502'].includes(error.code)?'validation':'unavailable';
        return {ok:false,code};
      }
      if(operation==='get'&&data===null)return {ok:false,code:'not_found'};
      const row=operation==='list'||operation==='options'?catalogPage(operation,data,input):catalogRow(data);
      return row?{ok:true,data:row}:{ok:false,code:'failed'};
    }catch{return {ok:false,code:'unavailable'};}
  }

  async lookupPostalCode(input:unknown,scope:'users'|'customers'='users'):Promise<PostalResult> {
    if(!input||typeof input!=='object'||!postalDigits((input as {postalCode?:unknown}).postalCode))return {ok:false,code:'validation'};
    const client=this.client,version=this.sessionVersion;
    try {
      const account=await this.refreshAccount();
      if(!account||!client||client!==this.client||version!==this.sessionVersion)return {ok:false,code:'denied'};
      const result=await lookupPostalAddress(client,(input as {postalCode:string}).postalCode,fetch,scope);
      if(client!==this.client||version!==this.sessionVersion)return {ok:false,code:'denied'};
      return result;
    }catch{return {ok:false,code:'unavailable'};}
  }

  async sophia(operation:SophiaOperation,input?:unknown):Promise<SophiaResult<any>> {
    const request=sophiaRequest(operation,input);
    if(!request)return {ok:false,code:'validation'};
    const client=this.client,account=this.account,version=this.sessionVersion;
    if(!client||!account)return {ok:false,code:'unauthorized'};
    try {
      await this.waitForBackend();
      if(this.client!==client||this.sessionVersion!==version)return {ok:false,code:'unauthorized'};
      const {data,error}=await client.auth.getSession();
      if(error||!data.session||data.session.user.id!==account.id)return {ok:false,code:'unauthorized'};
      if(this.client!==client||this.sessionVersion!==version)return {ok:false,code:'unauthorized'};
      const response=await fetch(backendAddress+request.path,{
        method:request.method,redirect:'error',
        headers:{authorization:'Bearer '+data.session.access_token,...(request.body?{'content-type':'application/json'}:{})},
        // Confirming a record card writes the whole batch; it gets more time than the reads.
        body:request.body,signal:AbortSignal.timeout(operation==='decideRecordChange'?60000:15000),
      });
      if(this.client!==client||this.sessionVersion!==version||this.account?.id!==account.id)return {ok:false,code:'unauthorized'};
      if(response.status===204)return {ok:true,data:null};
      const body=await response.json() as Record<string,unknown>;
      if(!response.ok)return {ok:false,code:typeof body.error==='string'&&/^[a-z_]{1,80}$/.test(body.error)?body.error:'unavailable'};
      return {ok:true,data:body};
    } catch {return {ok:false,code:'unavailable'};}
  }

  async document(operation:'upload'|'download'|'listByCpf',input:unknown):Promise<SophiaResult<any>> {
    if(!input||typeof input!=='object'||Array.isArray(input))return {ok:false,code:'validation'};
    const value=input as Record<string,unknown>,uuid=(id:unknown)=>typeof id==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id);
    // Chat attachments: a file on disk goes by path (streamed, up to 2 GB); pasted content without a path goes as bytes (up to 10 MB).
    if(operation==='upload'&&(Object.keys(value).some(key=>!['documentId','name','bytes','path','mode','conversationId'].includes(key))||!uuid(value.documentId)||typeof value.name!=='string'||!value.name||value.name.length>255||/[\/\x00-\x1f]/.test(value.name)
      ||('path' in value)===('bytes' in value)
      ||'bytes' in value&&(!(value.bytes instanceof Uint8Array)||!value.bytes.length||value.bytes.length>10*1024*1024)
      ||'path' in value&&(typeof value.path!=='string'||!value.path||value.path.length>4096)))return {ok:false,code:'validation'};
    if(operation==='upload'&&typeof value.path==='string'){const info=await stat(value.path).catch(()=>null);if(!info?.isFile()||!info.size||info.size>2*1024*1024*1024)return {ok:false,code:'validation'};}
    if(operation==='upload'&&(value.mode!=='chat'||!uuid(value.conversationId)))return {ok:false,code:'validation'};
    const prepared=operation==='download'&&('conversationId' in value||'requestId' in value);
    if(operation==='listByCpf'){
      if(Object.keys(value).some(key=>!['cpf','offset'].includes(key))||typeof value.cpf!=='string'||!/^\d{11}$/.test(value.cpf)||
        (value.offset!==undefined&&(!Number.isInteger(value.offset)||Number(value.offset)<0||Number(value.offset)>100000)))return {ok:false,code:'validation'};
    }
    if(operation==='download'){
      const keys=prepared?['id','conversationId','requestId']:['id'];
      if(Object.keys(value).some(key=>!keys.includes(key))||keys.some(key=>!uuid(value[key])))return {ok:false,code:'validation'};
    }
    const client=this.client,account=this.account,version=this.sessionVersion;if(!client||!account)return {ok:false,code:'unauthorized'};
    try {
      await this.waitForBackend();if(this.client!==client||version!==this.sessionVersion)return {ok:false,code:'unauthorized'};
      const {data,error}=await client.auth.getSession();if(error||!data.session||data.session.user.id!==account.id)return {ok:false,code:'unauthorized'};
      if(this.client!==client||version!==this.sessionVersion)return {ok:false,code:'unauthorized'};
      let body:BodyInit|undefined,path:string,streamed=false;
      const headers:Record<string,string>={authorization:'Bearer '+data.session.access_token};
      if(operation==='upload'){
        path='/v1/documents?documentId='+value.documentId+'&mode='+value.mode+'&conversationId='+value.conversationId;
        // Multipart written as a stream (the file never sits in memory), counting the bytes sent for the movements panel.
        const boundary='edict-'+crypto.randomUUID(),name=(value.name as string).replace(/"/g,'%22');
        const head=Buffer.from('--'+boundary+'\r\nContent-Disposition: form-data; name="file"; filename="'+name+'"\r\nContent-Type: application/octet-stream\r\n\r\n'),
          tail=Buffer.from('\r\n--'+boundary+'--\r\n');
        const size=typeof value.path==='string'?(await stat(value.path)).size:(value.bytes as Uint8Array).length;
        const id=value.documentId as string;let sent=0,reported=0;
        const report=(force=false)=>{const now=Date.now();if(!force&&now-reported<120)return;reported=now;this.documentProgress?.(id,Math.min(sent,size),size);};
        const counter=new Transform({transform(chunk:Buffer,_encoding,done){sent+=chunk.length;report();done(null,chunk);}});
        const source=typeof value.path==='string'?createReadStream(value.path):Readable.from([Buffer.from(value.bytes as Uint8Array)]);
        const parts=Readable.from((async function*(){yield head;for await(const chunk of source.pipe(counter))yield chunk;yield tail;})());
        headers['content-type']='multipart/form-data; boundary='+boundary;headers['content-length']=String(head.length+size+tail.length);
        body=Readable.toWeb(parts) as unknown as BodyInit;streamed=true;
        report(true);
      }
      else if(operation==='listByCpf'){
        path='/v1/documents/by-cpf';
        headers['Content-Type']='application/json';
        body=JSON.stringify(value);
      }
      else if(prepared)path='/v1/documents/'+value.id+'/prepared?conversationId='+value.conversationId+'&requestId='+value.requestId;
      else path='/v1/documents/'+value.id+'/original';
      const response=await fetch(backendAddress+path,{method:operation==='download'?'GET':'POST',redirect:'error',headers,body,
        // Large attachments may take long on a slow connection; other calls keep the short limit.
        signal:AbortSignal.timeout(streamed?30*60*1000:120000),...(streamed?{duplex:'half'}:{})} as RequestInit);
      if(!response.ok){const result=await response.json() as {error?:string};return {ok:false,code:typeof result.error==='string'&&/^[a-z_]{1,80}$/.test(result.error)?result.error:'unavailable'};}
      let result:unknown;
      if(operation!=='download')result=await response.json();else{
        const chunks:Uint8Array[]=[];let length=0;if(!response.body)throw new Error();
        for await(const chunk of response.body){length+=chunk.length;if(length>10*1024*1024)throw new Error();chunks.push(chunk);}
        const bytes=new Uint8Array(length);let offset=0;for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.length;}
        const encoded=response.headers.get('content-disposition')?.split("filename*=UTF-8''")[1];
        result={name:encoded?decodeURIComponent(encoded):'documento',mimeType:response.headers.get('content-type')??'application/octet-stream',bytes};
      }
      if(this.client!==client||version!==this.sessionVersion||this.account?.id!==account.id)return {ok:false,code:'unauthorized'};
      return {ok:true,data:result};
    }catch{return {ok:false,code:'unavailable'};}
  }

  async signOut() {
    this.sessionVersion++;
    this.account = null;
    this.changed(null);
    const client = this.client;
    this.client = null;
    if (client) {
      client.auth.stopAutoRefresh();
      try { await client.auth.signOut({ scope: 'local' }); } catch { /* Local session is already cleared. */ }
    }
  }
}
