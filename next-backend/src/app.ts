import Fastify, { LogController } from 'fastify';
import cors from '@fastify/cors';
import multipart from '@fastify/multipart';
import rateLimit from '@fastify/rate-limit';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { canUseNav } from './auth.js';
import { RunInputSchema,type Actor } from './contracts.js';
import { ServiceError,publicError } from './errors.js';
import type { Runs } from './jobs.js';
import type { Documents } from './documents.js';

declare module 'fastify' {interface FastifyRequest {actor:Actor|null}}
export interface AppServices {
  authenticate(header:unknown):Promise<Actor>;
  runs:Runs;
  documents:Pick<Documents,'upload'|'assertAvailable'>;
  ready():Promise<void>;
  documentUploaded(actor:Actor,id:string):Promise<void>;
}
export async function createApp(services:AppServices,origins:readonly string[]=[]) {
  const app=Fastify({
    logger:{level:'info',redact:['req.headers.authorization','req.headers.apikey','res.headers["set-cookie"]']},
    logController:new LogController({disableRequestLogging:true}),genReqId:()=>randomUUID(),bodyLimit:256*1024,
    requestTimeout:30000,connectionTimeout:30000,
  });
  app.decorateRequest('actor',null);
  await app.register(cors,{origin:[...origins],methods:['GET','POST'],allowedHeaders:['Authorization','Content-Type']});
  await app.register(multipart,{limits:{files:1,fields:0,fileSize:10*1024*1024,parts:1}});
  await app.register(rateLimit,{global:true,max:240,timeWindow:'1 minute',hook:'preHandler',keyGenerator:request=>request.actor?.id??request.ip});
  app.setErrorHandler((error,request,reply)=>{
    const known=publicError(error);
    const status=(error as {statusCode?:number}).statusCode;
    const code=status===413?'request_too_large':status===429?'rate_limited':status===400||status===415?'invalid_request':known.code;
    const http=status===400||status===413||status===415||status===429?status:known.status;
    request.log.warn({event:'request.failed',requestId:request.id,code,status:http});
    return reply.code(http).send({error:code,requestId:request.id});
  });
  app.addHook('onRequest',async request=>{
    if(request.method==='OPTIONS'||request.routeOptions.url==='/health/live')return;
    const origin=request.headers.origin;
    if(origin&&!origins.includes(origin))throw new ServiceError('origin_denied',403);
    request.actor=await services.authenticate(request.headers.authorization);
    if(!canUseNav(request.actor))throw new ServiceError('access_denied',403);
  });
  app.get('/health/live',async()=>({status:'ok'}));
  app.get('/health/ready',async()=>{await services.ready();return {status:'ok'};});
  app.post('/v1/documents',{config:{rateLimit:{max:10,timeWindow:'1 minute'}}},async(request,reply)=>{
    const part=await request.file();
    if(!part)throw new ServiceError('pdf_required',400);
    const result=await services.documents.upload(request.actor!.id,part);
    await services.documentUploaded(request.actor!,result.id);
    return reply.code(201).send(result);
  });
  app.post('/v1/nav/runs',{config:{rateLimit:{max:20,timeWindow:'1 minute'}}},async(request,reply)=>{
    const parsed=RunInputSchema.safeParse(request.body);
    if(!parsed.success)throw new ServiceError('invalid_request',400);
    await services.documents.assertAvailable(request.actor!.id,parsed.data.documents);
    const run=await services.runs.submit(request.actor!,parsed.data);
    return reply.code(202).send(run);
  });
  app.get('/v1/nav/runs/:id',async request=>{
    const parsed=z.uuid().safeParse((request.params as {id:string}).id);
    if(!parsed.success)throw new ServiceError('invalid_request',400);
    return services.runs.get(request.actor!,parsed.data);
  });
  app.setNotFoundHandler((_request,reply)=>reply.code(404).send({error:'not_found'}));
  return app;
}
