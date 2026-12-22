import type {KnowledgeFiles,KnowledgeTarget} from './knowledge-files.js';
import type {Instructions} from './instructions.js';
import type {PreparedDocuments} from './document-processing/prepared.js';
import type {DocumentArchive} from './document-processing/archive.js';
import Fastify, { LogController } from 'fastify';
import cors from '@fastify/cors';
import multipart from '@fastify/multipart';
import rateLimit from '@fastify/rate-limit';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { backgroundDocumentRun,RunInputSchema,type Actor } from './contracts.js';
import { ServiceError,publicError } from './errors.js';
import type { Runs } from './jobs.js';
import type { Documents } from './documents.js';
import {ClientUploadQuery,ClientChangeBody,type ClientDocuments} from './client-documents.js';
import {type Workspace} from './workspace.js';
import type {Conversations} from './conversations.js';
import type {Trainings} from './trainings.js';
import { CHAT_PROVIDERS, executionSettings, MODEL_PROVIDER, PROVIDER_LABELS } from './settings.js';
import type { Voice } from './voice.js';
import type { RunPodControl } from './integrations/runpod.js';
import {RecordDecisionSchema,RecordSkipSchema,type RecordManagement} from './record-management.js';
import {MessagingHistoryQuery,MessagingLinkBody,MessagingListQuery,MessagingPeopleQuery,MessagingSendBody,MessagingSimulationBody,MessagingStartBody,type Messaging} from './messaging.js';
import {PleadingEditorBody,type PleadingEditing} from './pleadings/editing.js';
import {PresenceBody,presenceKinds,type Presence} from './presence.js';
import {PleadingCasesQuery,PleadingCorrectBody,PleadingCreateBody,PleadingListQuery,PleadingOptionsQuery,type Pleadings} from './pleadings/service.js';

declare module 'fastify' {interface FastifyRequest {actor:Actor|null}}
export const DesktopFailureSchema=z.object({
  where:z.enum(['screen','main','bridge']),place:z.string().trim().min(1).max(200),code:z.string().max(60),
  message:z.string().max(500).optional(),stack:z.string().max(2000).optional(),
  client:z.enum(['desktop','web','mobile']).optional(),appVersion:z.string().max(40).optional(),correlationId:z.string().max(120).optional(),
}).strict();
export type DesktopFailure=z.infer<typeof DesktopFailureSchema>;
export interface RequestFailure {requestId:string;actorId:string|null;method:string;route:string;status:number;code:string;detail:string|null;cause:string|null}
export interface AppServices {
  archive?:Pick<DocumentArchive,'upload'|'original'> & Partial<Pick<DocumentArchive,'prune'|'listByCpf'>>;
  preparedDocuments?:Pick<PreparedDocuments,'locate'|'read'|'forDeletion'|'remove'>;
  workspace?:Workspace;
  trainings?:Pick<Trainings,'list'|'get'|'edit'|'create'|'remove'>;
  knowledgeFiles?:Pick<KnowledgeFiles,'list'|'upload'|'remove'|'refresh'>;
  instructions?:Pick<Instructions,'list'|'get'|'create'|'edit'|'remove'>;
  authenticate(header:unknown):Promise<Actor>;
  runs:Runs;
  conversations:Pick<Conversations,'list'|'get'|'register'|'storedResult'|'fail'|'inactivate'|'inactivateMany'>&Partial<Pick<Conversations,'documentTasks'>>;
  documents:Pick<Documents,'upload'|'assertAvailable'>;
  ready():Promise<void>;
  documentUploaded(actor:Actor,id:string):Promise<void>;
  clientDocuments?:Pick<ClientDocuments,'upload'|'download'|'remove'|'change'|'thumbnailOf'>;
  voice?:Pick<Voice,'transcriptionToken'|'speech'>;
  messaging?:Messaging;
  presence?:Pick<Presence,'touch'>;
  editing?:Pick<PleadingEditing,'open'|'file'|'callback'|'settle'>;
  pleadings?:Pick<Pleadings,'list'|'options'|'cases'|'get'|'create'|'fromTask'|'generate'|'correct'|'resolve'|'draft'|'saveDraft'|'conclude'|'remove'>;
  records?:Pick<RecordManagement,'decide'>&Partial<Pick<RecordManagement,'clientRemoval'|'deleteClient'>>;
  /** GPU pods of Integrações → RunPod: the RunPod key never leaves the backend; each start and stop goes to audit. */
  pods?:Pick<RunPodControl,'inventory'|'stateOf'|'startByHand'|'stopByHand'|'billing'>&Partial<Pick<RunPodControl,'catalog'|'createDocumentPod'>>;
  podChanged?(actor:Actor,event:'runpod.pod_start'|'runpod.pod_stop',podId:string):Promise<void>;
  /** Every failed request becomes an immutable event in audit (route, status, code and, when known, what the outside service answered). */
  requestFailed?(failure:RequestFailure):Promise<void>;
  /**
   * Webhook da Twilio (mensagem recebida e status de entrega): com o caminho chamado (e a query), monta o endereço público
   * e repassa a assinatura e os parâmetros ao banco, que confere com o Auth Token do Vault e grava. Devolve o resultado de
   * twilio.receive_webhook, ou not_configured sem endereço público.
   */
  twilioWebhook?(path:string,signature:string,pairs:[string,string][]):Promise<string>;
  /** A failure of the desktop (screen, main process or bridge), recorded by the global failure record. */
  desktopFailure?(actorId:string|null,failure:DesktopFailure):Promise<void>;
}
/**
 * The id of a request, end to end (skill edict-observability): the trace id of the client's W3C traceparent when it sends
 * one, so the failure of the screen, of the API and of the trace of the same request share it; otherwise a new one, in
 * the same 32-hex shape.
 */
export function correlationId(traceparent:unknown):string{
  const match=typeof traceparent==='string'?/^00-([0-9a-f]{32})-[0-9a-f]{16}-[0-9a-f]{2}$/.exec(traceparent.trim()):null;
  return match&&!/^0+$/.test(match[1]!)?match[1]!:randomUUID().replace(/-/g,'');
}
export async function createApp(services:AppServices,origins:readonly string[]=[]) {
  const app=Fastify({
    logger:{level:'info',redact:['req.headers.authorization','req.headers.apikey','res.headers["set-cookie"]']},
    logController:new LogController({disableRequestLogging:true}),genReqId:request=>correlationId(request.headers.traceparent),bodyLimit:executionSettings.server.bodyLimitBytes,
    requestTimeout:executionSettings.server.requestTimeoutMs,connectionTimeout:executionSettings.server.connectionTimeoutMs,
  });
  app.decorateRequest('actor',null);
  app.addHook('onSend',async(request,reply)=>{reply.header('x-correlation-id',request.id);});
  await app.register(cors,{origin:[...origins],methods:['GET','POST'],allowedHeaders:['Authorization','Content-Type','traceparent'],exposedHeaders:['x-correlation-id']});
  // Chat attachments go up to the storage limit; material read by the Sophia keeps the reading limit in the archive.
  await app.register(multipart,{limits:{files:1,fields:0,fileSize:executionSettings.documents.maxStoredFileBytes,parts:1}});
  // Client files arrive as a raw stream and go straight to storage, so large files never sit in memory.
  app.addContentTypeParser('application/octet-stream',(_request,payload,done)=>done(null,payload));
  // Só o webhook da Twilio usa formulário: o texto cru segue para a conferência da assinatura, sem reinterpretar.
  app.addContentTypeParser('application/x-www-form-urlencoded',{parseAs:'string',bodyLimit:executionSettings.integrations.twilio.webhookBodyLimitBytes},
    (_request,body,done)=>done(null,body));
  await app.register(rateLimit,{global:true,max:executionSettings.server.requestsPerMinute,timeWindow:'1 minute',hook:'preHandler',keyGenerator:request=>request.actor?.id??request.ip});
  app.setErrorHandler(async(error,request,reply)=>{
    const known=publicError(error);
    const status=(error as {statusCode?:number}).statusCode;
    const code=status===413?'request_too_large':status===429?'rate_limited':status===400||status===415?'invalid_request':known.code;
    const http=status===400||status===413||status===415||status===429?status:known.status;
    // For unexpected failures, the kind and driver code of the original error (never its message or data) say where it broke.
    const origin:{cause?:string;causeCode?:string|null;causeMessage?:string}=code==='unavailable'&&!(error instanceof ServiceError)?{cause:(error as Error)?.constructor?.name??'unknown',causeCode:typeof (error as {code?:unknown})?.code==='string'?(error as {code:string}).code.slice(0,40):null,
      // Errors without a code come from libraries (such as the multipart reader), whose messages carry no data.
      ...(typeof (error as {code?:unknown})?.code!=='string'?{causeMessage:String((error as Error)?.message??'').slice(0,120)}:{})}:{};
    const detail=error instanceof ServiceError&&error.detail?error.detail.slice(0,500):null;
    request.log.warn({event:'request.failed',requestId:request.id,code,status:http,...origin,...(detail?{detail}:{})});
    // Kept for good in audit, so a failure can be looked at later; writing it never changes the answer.
    const cause=origin.cause?[origin.cause,origin.causeCode,origin.causeMessage].filter(Boolean).join(' · '):null;
    await services.requestFailed?.({requestId:request.id,actorId:request.actor?.id??null,method:request.method,route:request.routeOptions.url??'unknown',status:http,code,detail,cause}).catch(()=>{});
    return reply.code(http).send({error:code,requestId:request.id});
  });
  app.addHook('onRequest',async request=>{
    if(request.method==='OPTIONS'||request.routeOptions.url==='/health/live')return;
    const origin=request.headers.origin;
    if(origin&&!origins.includes(origin))throw new ServiceError('origin_denied',403);
    // A failure of the desktop is recorded even without a session (login screen, expired session): its author is then the Edict.
    // A Twilio não tem sessão: a autenticidade vem da assinatura, conferida na própria rota.
    if(request.routeOptions.url===executionSettings.integrations.twilio.webhookPath)return;
    // O editor Word também não tem sessão: cada endereço dele é assinado e conferido na própria rota.
    if(request.routeOptions.url==='/v1/editor/file'||request.routeOptions.url==='/v1/editor/callback')return;
    if(request.routeOptions.url==='/v1/failures'){request.actor=request.headers.authorization?await services.authenticate(request.headers.authorization).catch(()=>null):null;return;}
    request.actor=await services.authenticate(request.headers.authorization);
  });
  app.get('/health/live',async()=>({status:'ok'}));
  app.get('/health/ready',async()=>{await services.ready();return {status:'ok'};});
  if(services.messaging){
    const messaging=services.messaging;
    const parse=<T>(schema:z.ZodType<T>,value:unknown)=>{
      const result=schema.safeParse(value);
      if(!result.success)throw new ServiceError('invalid_request',400);
      return result.data;
    };
    const conversationParam=z.object({conversationId:z.uuid()});
    app.get('/v1/messaging/views',request=>messaging.views(request.actor!));
    app.get('/v1/messaging/conversations',request=>messaging.list(request.actor!,parse(MessagingListQuery,request.query)));
    app.get('/v1/messaging/conversations/:conversationId/context',(request,reply)=>{
      reply.header('Cache-Control','private, no-store');
      return messaging.context(request.actor!,parse(conversationParam,request.params).conversationId);
    });
    app.post('/v1/messaging/conversations/:conversationId/briefing',(request,reply)=>{
      reply.header('Cache-Control','private, no-store');
      return messaging.briefing(request.actor!,parse(conversationParam,request.params).conversationId,request.id);
    });
    app.get('/v1/messaging/conversations/:conversationId/messages',request=>messaging.history(request.actor!,
      parse(conversationParam,request.params).conversationId,parse(MessagingHistoryQuery,request.query)));
    app.post('/v1/messaging/conversations/:conversationId/messages',request=>messaging.send(request.actor!,
      parse(conversationParam,request.params).conversationId,parse(MessagingSendBody,request.body)));
    // Dono do número: identifica (vincula sozinho quando há um único cadastro) e troca o vínculo.
    app.get('/v1/messaging/conversations/:conversationId/identity',request=>messaging.identity(request.actor!,parse(conversationParam,request.params).conversationId));
    app.post('/v1/messaging/conversations/:conversationId/link',request=>messaging.link(request.actor!,
      parse(conversationParam,request.params).conversationId,parse(MessagingLinkBody,request.body)));
    // Nova conversa: pessoas (clientes e leads) e envio da primeira mensagem pelo número da aba.
    app.get('/v1/messaging/people',request=>messaging.people(request.actor!,parse(MessagingPeopleQuery,request.query)));
    app.post('/v1/messaging/conversations',request=>messaging.start(request.actor!,parse(MessagingStartBody,request.body)));
    app.post('/v1/messaging/simulations',async request=>({conversation:await messaging.simulate(request.actor!,parse(MessagingSimulationBody,request.body))}));
  }
  const checked=<T>(schema:z.ZodType<T>,value:unknown)=>{const result=schema.safeParse(value);if(!result.success)throw new ServiceError('invalid_request',400);return result.data;};
  if(services.presence){
    const presence=services.presence,target=z.object({kind:z.enum(presenceKinds),id:z.uuid()});
    app.post('/v1/presence/:kind/:id',async request=>{
      const {kind,id}=checked(target,request.params);
      return {people:await presence.touch(kind,id,request.actor!,checked(PresenceBody,request.body))};
    });
  }
  if(services.editing){
    const editing=services.editing,id=(params:unknown)=>checked(z.object({id:z.uuid()}),params).id,token=(query:unknown)=>(query as {token?:unknown}).token;
    app.post('/v1/pleadings/:id/editor',(request,reply)=>{reply.header('Cache-Control','private, no-store');return editing.open(request.actor!,id(request.params),checked(PleadingEditorBody,request.body));});
    app.post('/v1/pleadings/:id/editor/save',async(request,reply)=>{await editing.settle(request.actor!,id(request.params),{alone:false});return reply.code(204).send();});
    app.get('/v1/editor/file',async(request,reply)=>{const file=await editing.file(token(request.query));return reply.header('Cache-Control','private, no-store').type(file.mime).send(file.body);});
    app.post('/v1/editor/callback',request=>editing.callback(token(request.query),request.headers.authorization));
  }
  if(services.pleadings){
    const pleadings=services.pleadings;
    const parse=<T>(schema:z.ZodType<T>,value:unknown)=>{
      const result=schema.safeParse(value);
      if(!result.success)throw new ServiceError('invalid_request',400);
      return result.data;
    };
    const id=(params:unknown)=>parse(z.object({id:z.uuid()}),params).id,runs={config:{rateLimit:{max:executionSettings.server.runsPerMinute,timeWindow:'1 minute'}}};
    app.get('/v1/pleadings',request=>pleadings.list(request.actor!,parse(PleadingListQuery,request.query)));
    app.get('/v1/pleadings/options',request=>pleadings.options(request.actor!,parse(PleadingOptionsQuery,request.query)));
    app.get('/v1/pleadings/cases',request=>pleadings.cases(request.actor!,parse(PleadingCasesQuery,request.query)));
    app.post('/v1/pleadings',runs,async(request,reply)=>reply.code(201).send(await pleadings.create(request.actor!,parse(PleadingCreateBody,request.body))));
    // Correction of the current draft, guided by what is asked now (from the page or the Sophia), without a task.
    app.post('/v1/pleadings/:id/correct',runs,async(request,reply)=>{await pleadings.correct(request.actor!,id(request.params),{instructions:parse(PleadingCorrectBody,request.body).instructions});return reply.code(204).send();});
    app.post('/v1/pleadings/tasks/:id',runs,async(request,reply)=>reply.code(201).send(await pleadings.fromTask(request.actor!,id(request.params))));
    app.get('/v1/pleadings/:id',(request,reply)=>{reply.header('Cache-Control','private, no-store');return pleadings.get(request.actor!,id(request.params));});
    for(const [path,work] of [['generate','generate'],['conclude','conclude'],['delete','remove']] as const)
      app.post('/v1/pleadings/:id/'+path,runs,async(request,reply)=>{await pleadings[work](request.actor!,id(request.params));return reply.code(204).send();});
    app.post('/v1/pleadings/pending/:id',async(request,reply)=>{
      await pleadings.resolve(request.actor!,id(request.params),parse(z.object({resolved:z.boolean()}).strict(),request.body).resolved);return reply.code(204).send();
    });
    app.get('/v1/pleadings/drafts/:id/content',async(request,reply)=>{
      const file=await pleadings.draft(request.actor!,id(request.params));
      return reply.header('Cache-Control','private, no-store').header('X-Content-Type-Options','nosniff')
        .header('Content-Disposition',"attachment; filename*=UTF-8''"+encodeURIComponent(file.name)).type(file.mime).send(file.body);
    });
    app.post('/v1/pleadings/:id/drafts',{bodyLimit:executionSettings.documents.maxFileBytes+1},async(request,reply)=>{
      const {after}=parse(z.object({after:z.coerce.number().int().min(0)}).strict(),request.query);
      if(!request.body||typeof (request.body as AsyncIterable<Uint8Array>)[Symbol.asyncIterator]!=='function')throw new ServiceError('invalid_request',400);
      await pleadings.saveDraft(request.actor!,id(request.params),after,request.body as AsyncIterable<Uint8Array>);return reply.code(204).send();
    });
  }
  app.get('/v1/documents/:id/original',async(request,reply)=>{
    const id=z.uuid().safeParse((request.params as {id:string}).id);if(!id.success||!services.archive)throw new ServiceError('document_not_found',404);
    const {item,bytes}=await services.archive.original(request.actor!,id.data);
    return reply.header('Cache-Control','private, no-store').header('X-Content-Type-Options','nosniff').header('Content-Disposition',"attachment; filename*=UTF-8''"+encodeURIComponent(item.name)).type(item.mime_type).send(bytes);
  });
  const preparedLocator=z.object({conversationId:z.uuid(),requestId:z.uuid()}).strict();
  app.route({
    method:'GET',url:'/v1/documents/:id/prepared',
    config:{rateLimit:{max:executionSettings.server.uploadsPerMinute,timeWindow:'1 minute'}},
    handler:async(request,reply)=>{
      const id=z.uuid().safeParse((request.params as {id:string}).id);
      const query=preparedLocator.safeParse(request.query);
      if(!id.success||!query.success)throw new ServiceError('invalid_request',400);
      if(!services.preparedDocuments||!services.archive)throw new ServiceError('document_not_found',404);
      const actor=request.actor!;
      const document=await services.preparedDocuments.locate(actor,{...query.data,id:id.data});
      const bytes=document.saved?(await services.archive.original(actor,id.data)).bytes:await services.preparedDocuments.read(actor,document);
      return reply.header('Cache-Control','private, no-store').header('X-Content-Type-Options','nosniff')
        .header('Content-Disposition',"attachment; filename*=UTF-8''"+encodeURIComponent(document.name)).type('application/pdf').send(bytes);
    },
  });
  async function deleteWithPreparedFiles(actor:Actor,scope:{conversationIds?:readonly string[];folderId?:string},remove:()=>Promise<void>){
    const staged=await services.preparedDocuments?.forDeletion(actor,scope);
    await remove();
    if(staged?.length)await services.preparedDocuments?.remove(actor,staged).catch(()=>{});
    await services.archive?.prune?.(actor);
  }
  app.post('/v1/clients/:clientId/documents',{bodyLimit:executionSettings.documents.maxStoredFileBytes,config:{rateLimit:{max:executionSettings.server.clientUploadsPerMinute,timeWindow:'1 minute'}}},async(request,reply)=>{
    const clientId=z.uuid().safeParse((request.params as {clientId:string}).clientId),query=ClientUploadQuery.safeParse(request.query);
    const body=request.body as AsyncIterable<Uint8Array>|undefined;
    if(!clientId.success||!query.success||!body||typeof (body as {[Symbol.asyncIterator]?:unknown})[Symbol.asyncIterator]!=='function')throw new ServiceError('invalid_request',400);
    if(!services.clientDocuments)throw new ServiceError('unavailable');
    return reply.code(201).send(await services.clientDocuments.upload(request.actor!,clientId.data,query.data,body));
  });
  // A client deleted for good takes everything that is only theirs; the screen shows what goes before confirming.
  app.get('/v1/clients/:id/removal',async request=>{
    const id=z.uuid().safeParse((request.params as {id:string}).id);
    if(!id.success||!services.records?.clientRemoval)throw new ServiceError('client_not_found',404);
    return services.records.clientRemoval(request.actor!,id.data);
  });
  app.post('/v1/clients/:id/delete',async(request,reply)=>{
    const id=z.uuid().safeParse((request.params as {id:string}).id);
    if(!id.success||!services.records?.deleteClient)throw new ServiceError('client_not_found',404);
    await services.records.deleteClient(request.actor!,id.data);
    return reply.code(204).send();
  });
  app.get('/v1/clients/documents/:id/content',async(request,reply)=>{
    const id=z.uuid().safeParse((request.params as {id:string}).id);
    if(!id.success||!services.clientDocuments)throw new ServiceError('document_not_found',404);
    const file=await services.clientDocuments.download(request.actor!,id.data);
    return reply.header('Cache-Control','private, no-store').header('X-Content-Type-Options','nosniff').header('Content-Length',String(file.byte_size))
      .header('Content-Disposition',"attachment; filename*=UTF-8''"+encodeURIComponent(file.name)).type(file.mime_type).send(file.body);
  });
  app.get('/v1/clients/documents/:id/thumbnail',async(request,reply)=>{
    const id=z.uuid().safeParse((request.params as {id:string}).id);
    if(!id.success||!services.clientDocuments)throw new ServiceError('document_not_found',404);
    return reply.header('Cache-Control','private, max-age=300').header('X-Content-Type-Options','nosniff').type('image/jpeg').send(await services.clientDocuments.thumbnailOf(request.actor!,id.data));
  });
  app.post('/v1/clients/documents/:id/change',async request=>{
    const id=z.uuid().safeParse((request.params as {id:string}).id),body=ClientChangeBody.safeParse(request.body);
    if(!id.success||!body.success)throw new ServiceError('invalid_request',400);
    if(!services.clientDocuments)throw new ServiceError('unavailable');
    return services.clientDocuments.change(request.actor!,id.data,body.data);
  });
  // Voice of the Sophia: a single-use token for the desktop's realtime transcription, and the speech of a reply.
  app.post('/v1/voice/transcription-token',{config:{rateLimit:{max:executionSettings.voice.requestsPerMinute,timeWindow:'1 minute'}}},async()=>{
    if(!services.voice)throw new ServiceError('voice_unavailable',503);
    return services.voice.transcriptionToken();
  });
  app.post('/v1/voice/speech',{config:{rateLimit:{max:executionSettings.voice.requestsPerMinute,timeWindow:'1 minute'}}},async(request,reply)=>{
    if(!services.voice)throw new ServiceError('voice_unavailable',503);
    const body=z.object({text:z.string().min(1).max(executionSettings.voice.maxSpeechCharacters),voice:z.enum(Object.keys(executionSettings.voice.voices) as [string,...string[]]).optional(),
      previous:z.string().max(executionSettings.voice.maxSpeechCharacters).optional(),next:z.string().max(executionSettings.voice.maxSpeechCharacters).optional(),
      expressive:z.boolean().optional()}).strict().safeParse(request.body);
    if(!body.success)throw new ServiceError('invalid_request',400);
    const audio=await services.voice.speech(body.data.text,body.data.voice,{previous:body.data.previous,next:body.data.next,expressive:body.data.expressive});
    return reply.header('content-type','audio/mpeg').header('cache-control','no-store').send(audio);
  });
  app.post('/v1/clients/documents/:id/delete',async(request,reply)=>{
    const id=z.uuid().safeParse((request.params as {id:string}).id);
    if(!id.success||!services.clientDocuments)throw new ServiceError('document_not_found',404);
    await services.clientDocuments.remove(request.actor!,id.data);
    return reply.code(204).send();
  });
  app.post('/v1/documents/by-cpf',async(request,reply)=>{
    const query=z.object({cpf:z.string().trim().max(14),offset:z.number().int().min(0).max(100000).optional()}).strict().safeParse(request.body);
    if(!query.success)throw new ServiceError('invalid_request',400);
    if(!services.archive?.listByCpf)throw new ServiceError('unavailable');
    const result=await services.archive.listByCpf(request.actor!,query.data.cpf,{offset:query.data.offset});
    return reply.header('Cache-Control','private, no-store').send(result);
  });
  app.post('/v1/documents',{config:{rateLimit:{max:executionSettings.server.uploadsPerMinute,timeWindow:'1 minute'}}},async(request,reply)=>{
    const part=await request.file();
    if(!part)throw new ServiceError('pdf_required',400);
    let result;
    if(services.archive){const ids=z.object({documentId:z.uuid(),versionId:z.uuid().optional(),mode:z.literal('chat').default('chat'),conversationId:z.uuid()}).strict().safeParse(request.query);if(!ids.success){part.file.resume();throw new ServiceError('invalid_request',400);}
      result=await services.archive.upload(request.actor!,part,ids.data.versionId??ids.data.documentId,{mode:ids.data.mode,conversationId:ids.data.conversationId});
    }else{result=await services.documents.upload(request.actor!.id,part);await services.documentUploaded(request.actor!,result.id);}
    return reply.code(201).send(result);
  });
  app.post('/v1/sophia/conversations/:conversationId/record-changes/:requestId',async(request,reply)=>{
    const params=z.object({conversationId:z.uuid(),requestId:z.uuid()}).strict().safeParse(request.params);
    const body=z.object({decision:RecordDecisionSchema,skip:RecordSkipSchema.optional()}).strict().safeParse(request.body);
    if(!params.success||!body.success)throw new ServiceError('invalid_request',400);
    if(!services.records)throw new ServiceError('unavailable',503);
    const result=await services.records.decide(request.actor!,params.data.conversationId,params.data.requestId,body.data.decision,body.data.skip??[]);
    return reply.header('Cache-Control','private, no-store').send(result);
  });
  // Providers the chat can choose for a request, and the default one (no credential or model id leaves the server).
  app.get('/v1/sophia/providers',async()=>({default:MODEL_PROVIDER,providers:CHAT_PROVIDERS.map(id=>({id,label:PROVIDER_LABELS[id]}))}));
  app.get('/v1/sophia/document-tasks',async(request,reply)=>{
    if(!services.conversations.documentTasks)throw new ServiceError('not_found',404);
    const actor=request.actor!;
    const tasks=await services.conversations.documentTasks(actor);
    const items=await Promise.all(tasks.map(async ({finishedAt,failed,...task})=>{
      const identity={...task,kind:'document_processing' as const,finishedAt};
      if(finishedAt)return {...identity,status:failed?'failed':'completed'};
      const run=await services.runs.get(actor,task.requestId,task.conversationId).catch(error=>{
        if(!(error instanceof ServiceError)||error.code!=='run_not_found')throw error;
        return null;
      });
      return {...identity,status:run?.status==='failed'?'failed':run?.status==='active'||run?.status==='completed'?'active':'waiting',progress:run?.progress};
    }));
    return reply.header('Cache-Control','private, no-store').send({items});
  });
  app.post('/v1/sophia/runs',{config:{rateLimit:{max:executionSettings.server.runsPerMinute,timeWindow:'1 minute'}}},async(request,reply)=>{
    const parsed=RunInputSchema.safeParse(request.body);
    if(!parsed.success)throw new ServiceError('invalid_request',400);
    const actor=request.actor!,input=parsed.data;
    const stored=await services.conversations.register(actor,input);
    const created=stored.created;
    const background=backgroundDocumentRun(input)?{background:true as const}:{};
    if(stored.result)return reply.code(202).send({requestId:input.requestId,status:stored.result.reply?.kind==='error'?'failed':'completed',result:stored.result,...background});
    if(!created&&stored.activeUntil&&stored.activeUntil>Date.now())
      return reply.code(202).send({requestId:input.requestId,status:'active',...background});
    try{
      const run=await services.runs.submit(actor,input);
      if(run.background&&(run.status==='completed'||run.status==='failed')){
        // A document job can settle during submission. Redis keeps its status, while the reply belongs to the conversation.
        const latest=await services.conversations.storedResult(actor,input.conversationId,input.requestId);
        if(latest.result)return reply.code(202).send({requestId:input.requestId,status:latest.result.reply?.kind==='error'?'failed':'completed',result:latest.result,...background});
        return reply.code(202).send({requestId:input.requestId,status:'active',...background});
      }
      return reply.code(202).send(run);
    }
    catch(error){if(created)await services.conversations.fail(actor,input,null,publicError(error).code);throw error;}
  });
  app.get('/v1/sophia/runs/:id',async request=>{
    const idParsed=z.object({id:z.uuid()}).strict().safeParse(request.params);
    const queryParsed=z.object({conversationId:z.uuid(),wait:z.literal('true').optional(),after:z.string().regex(/^\d{1,10}$/).transform(Number).optional()}).strict().safeParse(request.query);
    const parsed=idParsed.success&&queryParsed.success?{success:true as const,data:{...idParsed.data,...queryParsed.data}}:{success:false as const};
    if(!parsed.success)throw new ServiceError('invalid_request',400);
    const actor=request.actor!,{id,conversationId}=parsed.data;
    const stored=await services.conversations.storedResult(actor,conversationId,id);
    if(stored.result)return {requestId:id,status:stored.result.reply?.kind==='error'?'failed':'completed',result:stored.result};
    if(stored.activeUntil&&stored.activeUntil<=Date.now()) {
      await services.conversations.fail(actor,{requestId:id,conversationId,message:''},null,'run_timeout');
      return {requestId:id,status:'failed',result:(await services.conversations.storedResult(actor,conversationId,id)).result,error:'run_timeout'};
    }
    try{
      const run=parsed.data.wait&&services.runs.wait?await services.runs.wait(actor,id,conversationId,parsed.data.after):await services.runs.get(actor,id,conversationId);
      if(run.status==='completed'){
        // An event wakes the HTTP request; the database revalidates current access before returning content.
        const latest=await services.conversations.storedResult(actor,conversationId,id);
        if(latest.result)return {requestId:id,status:latest.result.reply?.kind==='error'?'failed':'completed',result:latest.result};
        throw new ServiceError('run_not_found',404);
      }
      if(parsed.data.wait&&run.progress){
        const latest=await services.conversations.storedResult(actor,conversationId,id);
        if(latest.result)return {requestId:id,status:latest.result.reply?.kind==='error'?'failed':'completed',result:latest.result};
      }
      if(run.status!=='failed')return run;
    }catch(error){if(!(error instanceof ServiceError)||error.code!=='run_not_found')throw error;
      if(stored.activeUntil&&stored.activeUntil>Date.now())return {requestId:id,status:'active'};
    }
    await services.conversations.fail(actor,{requestId:id,conversationId,message:''},null,'run_failed');
    return {requestId:id,status:'failed',result:(await services.conversations.storedResult(actor,conversationId,id)).result,error:'run_failed'};
  });
  app.get('/v1/sophia/conversations',async request=>{
    const parsed=z.object({after:z.string().max(300).optional()}).strict().safeParse(request.query);
    if(!parsed.success)throw new ServiceError('invalid_request',400);
    return services.conversations.list(request.actor!,parsed.data.after);
  });
  app.get('/v1/sophia/conversations/:id',async request=>{
    const parsed=z.object({id:z.uuid(),beforeTurn:z.coerce.number().int().positive().optional()}).strict().safeParse({...(request.params as object),...(request.query as object)});
    if(!parsed.success)throw new ServiceError('invalid_request',400);
    return services.conversations.get(request.actor!,parsed.data.id,parsed.data.beforeTurn);
  });
  // Legacy /inactivate paths remain aliases for installed desktop bridges.
  for(const path of ['/v1/sophia/conversations/delete','/v1/sophia/conversations/inactivate'])app.post(path,async(request,reply)=>{
    const parsed=z.object({conversationIds:z.array(z.uuid()).min(1).max(1000)}).strict().safeParse(request.body);
    if(!parsed.success||new Set(parsed.data.conversationIds).size!==parsed.data.conversationIds.length)throw new ServiceError('invalid_request',400);
    const actor=request.actor!,conversationIds=parsed.data.conversationIds;
    await deleteWithPreparedFiles(actor,{conversationIds},()=>services.conversations.inactivateMany(actor,conversationIds));
    return reply.code(204).send();
  });
  for(const path of ['/v1/sophia/conversations/:id/delete','/v1/sophia/conversations/:id/inactivate'])app.post(path,async(request,reply)=>{
    const id=z.uuid().safeParse((request.params as {id:string}).id);
    if(!id.success)throw new ServiceError('invalid_request',400);
    const actor=request.actor!;
    await deleteWithPreparedFiles(actor,{conversationIds:[id.data]},()=>services.conversations.inactivate(actor,id.data));
    return reply.code(204).send();
  });
  const workspace=()=>{if(!services.workspace)throw new ServiceError('unavailable');return services.workspace;};
  const pageQuery=z.object({after:z.string().max(300).optional()}).strict();
  const folderInput=z.object({id:z.uuid(),name:z.string().trim().min(1).max(60)}).strict();
  const workspaceInput=z.object({folderId:z.uuid().nullable().optional()}).strict();
  const memoryInput=z.object({id:z.uuid(),content:z.string().trim().min(1).max(32000),scope:z.enum(['personal','organization']).optional(),sourceConversationId:z.uuid().nullable().optional(),previousContent:z.string().max(32000).optional()}).strict();
  const parse=<T>(schema:z.ZodType<T>,value:unknown):T=>{const result=schema.safeParse(value);if(!result.success)throw new ServiceError('invalid_request',400);return result.data;};
  const recordId=(params:unknown)=>parse(z.object({id:z.uuid()}).strict(),params).id;
  app.get('/v1/sophia/folders',async request=>{const input=parse(pageQuery.extend({search:z.string().max(200).optional(),offset:z.coerce.number().int().min(0).max(100000).optional()}).refine(value=>!value.after||value.search===undefined),request.query);return workspace().folders(request.actor!,input.after,input.search,input.offset);});
  app.post('/v1/sophia/folders',async request=>{const input=parse(folderInput,request.body);return workspace().saveFolder(request.actor!,input.id,input.name);});
  for(const path of ['/v1/sophia/folders/:id/delete','/v1/sophia/folders/:id/inactivate'])app.post(path,async(request,reply)=>{const actor=request.actor!,folderId=recordId(request.params);await deleteWithPreparedFiles(actor,{folderId},()=>workspace().deleteFolder(actor,folderId));return reply.code(204).send();});
  app.post('/v1/sophia/conversations/:id/workspace',async request=>workspace().saveConversation(request.actor!,recordId(request.params),parse(workspaceInput,request.body)));
    app.get('/v1/sophia/memories',async request=>{
    const input=parse(pageQuery.extend({search:z.string().max(200).optional(),scope:z.enum(['personal','organization']).optional(),state:z.enum(['confirmed','pending']).optional()}),request.query);
    return workspace().memories(request.actor!,input.after,input.search,false,input.scope,input.state);
  });
  app.get('/v1/sophia/memories/:id',async request=>workspace().getMemory(request.actor!,recordId(request.params)));
  app.post('/v1/sophia/memories',async request=>workspace().saveMemory(request.actor!,parse(memoryInput,request.body),true));
  app.post('/v1/sophia/memories/:id/state',async request=>{const input=parse(z.object({action:z.enum(['confirm','forget'])}).strict(),request.body);return workspace().setMemory(request.actor!,recordId(request.params),input.action);});
  const trainings=()=>{if(!services.trainings)throw new ServiceError('unavailable');return services.trainings;};
  const catalogQuery=z.object({offset:z.coerce.number().int().nonnegative().max(2147483647).optional(),
    search:z.string().max(200).optional(),state:z.enum(['confirmed','pending']).optional()}).strict();
  const editKnowledge=z.object({name:z.string().trim().min(1).max(120).optional(),content:z.string().trim().min(1).optional(),
    revision:z.iso.datetime({offset:true})}).strict().refine(value=>value.name!==undefined||value.content!==undefined);
  app.get('/v1/sophia/trainings',async(request,reply)=>{
    const actor=request.actor!,{offset,search,state}=parse(catalogQuery,request.query);
    reply.header('Cache-Control','private, no-store');
    return trainings().list(actor,offset,search,state);
  });
  app.post('/v1/sophia/trainings',async(request,reply)=>{
    const actor=request.actor!;
    const input=parse(z.object({id:z.uuid(),name:z.string().trim().min(1).max(120),content:z.string().trim().min(1).max(32000)}).strict(),request.body);
    const created=await trainings().create(actor,input);
    await services.knowledgeFiles?.refresh(actor,{kind:'training',id:input.id});
    return reply.code(201).send(created);
  });
  app.post('/v1/sophia/trainings/:id/delete',async(request,reply)=>{
    const actor=request.actor!;
    await trainings().remove(actor,recordId(request.params));
    return reply.code(204).send();
  });
  app.get('/v1/sophia/trainings/:id',async(request,reply)=>{
    const actor=request.actor!,id=recordId(request.params);
    reply.header('Cache-Control','private, no-store');
    return trainings().get(actor,id,true);
  });
  app.post('/v1/sophia/trainings/:id',async request=>{
    const actor=request.actor!,id=recordId(request.params),changes=parse(editKnowledge,request.body);
    const edited=await trainings().edit(actor,id,changes);
    await services.knowledgeFiles?.refresh(actor,{kind:'training',id});
    return edited;
  });
  // Instructions for the agents: only the text (may be empty when the files say it all); delete inactivates.
  const instructions=()=>{if(!services.instructions)throw new ServiceError('unavailable');return services.instructions;};
  const instructionNotes=z.string().trim().max(32000).transform(value=>value||null);
  app.get('/v1/sophia/instructions',async(request,reply)=>{
    const {offset,search}=parse(z.object({offset:z.coerce.number().int().nonnegative().max(2147483647).optional(),search:z.string().max(200).optional()}).strict(),request.query);
    reply.header('Cache-Control','private, no-store');
    return instructions().list(request.actor!,offset,search);
  });
  app.get('/v1/sophia/instructions/:id',async(request,reply)=>{reply.header('Cache-Control','private, no-store');return instructions().get(request.actor!,recordId(request.params));});
  app.post('/v1/sophia/instructions',async(request,reply)=>{
    const actor=request.actor!,input=parse(z.object({id:z.uuid(),notes:instructionNotes}).strict(),request.body);
    const created=await instructions().create(actor,input);
    await services.knowledgeFiles?.refresh(actor,{kind:'instruction',id:input.id});
    return reply.code(201).send(created);
  });
  app.post('/v1/sophia/instructions/:id/delete',async(request,reply)=>{await instructions().remove(request.actor!,recordId(request.params));return reply.code(204).send();});
  app.post('/v1/sophia/instructions/:id',async request=>{
    const actor=request.actor!,id=recordId(request.params),input=parse(z.object({notes:instructionNotes,revision:z.iso.datetime({offset:true})}).strict(),request.body);
    const edited=await instructions().edit(actor,id,input);
    await services.knowledgeFiles?.refresh(actor,{kind:'instruction',id});
    return edited;
  });
  // Reference files of a training or an instruction: up to 10 PDF or DOCX, up to 10 MB each (knowledge-files.ts).
  const knowledgeFiles=()=>{if(!services.knowledgeFiles)throw new ServiceError('unavailable');return services.knowledgeFiles;};
  const knowledgeTarget=z.union([z.object({trainingId:z.uuid()}).strict(),z.object({instructionId:z.uuid()}).strict()])
    .transform((value):KnowledgeTarget=>'trainingId' in value?{kind:'training',id:value.trainingId}:{kind:'instruction',id:value.instructionId});
  app.get('/v1/sophia/knowledge-files',async(request,reply)=>{
    reply.header('Cache-Control','private, no-store');
    return knowledgeFiles().list(request.actor!,parse(knowledgeTarget,request.query));
  });
  app.post('/v1/sophia/knowledge-files',{config:{rateLimit:{max:executionSettings.server.uploadsPerMinute,timeWindow:'1 minute'}}},async(request,reply)=>{
    const part=await request.file();
    if(!part)throw new ServiceError('invalid_request',400);
    const query=z.object({trainingId:z.uuid().optional(),instructionId:z.uuid().optional(),documentId:z.uuid(),replaces:z.uuid().optional()}).strict()
      .refine(value=>!!value.trainingId!==!!value.instructionId).safeParse(request.query);
    if(!query.success){part.file.resume();throw new ServiceError('invalid_request',400);}
    const {documentId,replaces,trainingId,instructionId}=query.data;
    const target:KnowledgeTarget=trainingId?{kind:'training',id:trainingId}:{kind:'instruction',id:instructionId!};
    return reply.code(201).send(await knowledgeFiles().upload(request.actor!,target,part,documentId,replaces));
  });
  app.post('/v1/sophia/knowledge-files/:id/delete',async(request,reply)=>{
    await knowledgeFiles().remove(request.actor!,parse(knowledgeTarget,request.body),recordId(request.params));
    return reply.code(204).send();
  });
  const twilio=executionSettings.integrations.twilio;
  app.post(twilio.webhookPath,{bodyLimit:twilio.webhookBodyLimitBytes,config:{rateLimit:{max:twilio.webhookRequestsPerMinute,timeWindow:'1 minute'}}},async(request,reply)=>{
    if(!services.twilioWebhook)throw new ServiceError('twilio_webhook_unconfigured',503);
    const signature=request.headers['x-twilio-signature'];
    if(typeof signature!=='string'||!signature||typeof request.body!=='string')throw new ServiceError('twilio_signature_invalid',403);
    // A Twilio assina o endereço público exato, com a query (o id da mensagem nos status de entrega).
    const result=await services.twilioWebhook(request.url,signature,[...new URLSearchParams(request.body).entries()]);
    if(result==='invalid_signature')throw new ServiceError('twilio_signature_invalid',403);
    if(result==='invalid_request')throw new ServiceError('invalid_request',400);
    if(result==='not_configured')throw new ServiceError('twilio_webhook_unconfigured',503);
    return reply.type('text/xml').send('<?xml version="1.0" encoding="UTF-8"?><Response></Response>');
  });
  const pods=()=>{if(!services.pods)throw new ServiceError('unavailable');return services.pods;};
  app.post('/v1/failures',{config:{rateLimit:{max:60,timeWindow:'1 minute'}}},async(request,reply)=>{
    const failure=DesktopFailureSchema.safeParse(request.body);
    if(!failure.success)throw new ServiceError('invalid_request',400);
    await services.desktopFailure?.(request.actor?.id??null,failure.data);
    return reply.code(204).send();
  });
  app.get('/v1/runpod/billing',async(_request,reply)=>{
    reply.header('Cache-Control','private, no-store');
    return pods().billing(AbortSignal.timeout(15000));
  });
  app.get('/v1/runpod/catalog',async(_request,reply)=>{
    reply.header('Cache-Control','private, no-store');
    const control=pods();if(!control.catalog)throw new ServiceError('unavailable');
    return control.catalog(AbortSignal.timeout(15000));
  });
  app.post('/v1/runpod/pods',async(request,reply)=>{
    const selection=z.object({requestId:z.uuid(),gpuId:z.string().min(1).max(160),dataCenterId:z.string().regex(/^[A-Z0-9-]{3,40}$/),
      maxPricePerHour:z.number().positive()}).strict().safeParse(request.body);
    if(!selection.success)throw new ServiceError('invalid_request',400);
    const control=pods();if(!control.createDocumentPod)throw new ServiceError('unavailable');
    const state=await control.createDocumentPod(selection.data,AbortSignal.timeout(45000));
    return reply.code(201).send(state);
  });
  app.get('/v1/runpod/pods',async(request,reply)=>{
    const query=z.object({cursor:z.string().min(1).max(2048).optional()}).safeParse(request.query);
    if(!query.success)throw new ServiceError('invalid_request',400);
    reply.header('Cache-Control','private, no-store');
    return pods().inventory(query.data.cursor,AbortSignal.timeout(15000));
  });
  app.get('/v1/runpod/pods/:id',async(request,reply)=>{
    reply.header('Cache-Control','private, no-store');
    return pods().stateOf(recordId(request.params),AbortSignal.timeout(15000));
  });
  for(const action of ['start','stop'] as const)app.post('/v1/runpod/pods/:id/'+action,async request=>{
    const actor=request.actor!,id=recordId(request.params);
    const state=action==='start'?await pods().startByHand(id,AbortSignal.timeout(30000)):await pods().stopByHand(id,AbortSignal.timeout(30000));
    await services.podChanged?.(actor,action==='start'?'runpod.pod_start':'runpod.pod_stop',id);
    return state;
  });
  app.setNotFoundHandler((_request,reply)=>reply.code(404).send({error:'not_found'}));
  return app;
}
