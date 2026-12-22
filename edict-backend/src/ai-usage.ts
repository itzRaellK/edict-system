import {AsyncLocalStorage} from 'node:async_hooks';
import type pg from 'pg';
import {reportFailure,describeError} from './failures.js';
import {MODEL_PRICES,type ModelProviderName,type ModelTier} from './settings.js';

/**
 * Use and cost of AI (schema ai, docs/database/supabase/ai/readme.md): one immutable row per model or embeddings call.
 * The feature is set where the work starts (a Sophia request, a pleading, a briefing) and the agent where an agent runs;
 * the ModelRouter, the single way to a model, records each call. Rows are written in batches and a failed write only
 * becomes a failure: it never breaks the work.
 */

/** The features that use AI. The code is the source: the worker copies the list to ai.features when it starts. */
export const AI_FEATURES={
  chat:'Chat da Sophia',
  voice:'Voz da Sophia',
  documents:'Leitura e tratamento de documentos',
  trainings:'Treinamentos',
  knowledge:'Fichas de treinamentos e instruções',
  pleadings:'Peças',
  messaging:'Conversas',
  other:'Outros',
} as const satisfies Record<string,string>;
export type AiFeature=keyof typeof AI_FEATURES;

interface UsageScope {feature:AiFeature;actorId:string|null;requestId:string|null;agent:string|null}
const scope=new AsyncLocalStorage<UsageScope>();

/** Runs a piece of work under a feature, for the person and request in course. */
export const withUsage=<T>(feature:AiFeature,context:{actorId?:string|null;requestId?:string|null;agent?:string|null},work:()=>Promise<T>)=>
  scope.run({feature,actorId:context.actorId??null,requestId:context.requestId??null,agent:context.agent??null},work);
/** Runs an agent: its calls are counted for it, inside the feature in course. */
export const withAgent=<T>(agent:string,work:()=>Promise<T>)=>{
  const current=scope.getStore();
  return scope.run({feature:current?.feature??'other',actorId:current?.actorId??null,requestId:current?.requestId??null,agent},work);
};

export interface ModelUsage {
  provider:ModelProviderName;model:string;tier:ModelTier|null;kind:'response'|'embedding';
  inputTokens:number;cachedInputTokens?:number;outputTokens?:number;
}
interface UsageRow {
  occurred_at:string;provider:string;model:string;tier:string|null;kind:string;feature:string;agent:string|null;actor_id:string|null;
  request_id:string|null;input_tokens:number;cached_input_tokens:number;output_tokens:number;
}
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const requestIdOf=(id:string|null)=>id&&/^[0-9a-f-]{32,36}$/i.test(id)?id.toLowerCase():null;
const tokens=(value:number|undefined)=>Number.isFinite(value)&&value!>0?Math.round(value!):0;

const BATCH=500,FLUSH_MS=3000;
let database:Pick<pg.Pool,'query'>|null=null,pending:UsageRow[]=[],timer:NodeJS.Timeout|null=null,writing:Promise<void>=Promise.resolve();

/** Starts recording (API and worker). Without it, calls are not recorded (tests and scripts). */
export function installUsageRecorder(pool:Pick<pg.Pool,'query'>){database=pool;}

/** Counts one call of a model, under the feature and agent in course. */
export function recordModelUsage(usage:ModelUsage){
  if(!database)return;
  const current=scope.getStore();
  const input=tokens(usage.inputTokens);
  pending.push({occurred_at:new Date().toISOString(),provider:usage.provider,model:usage.model.slice(0,120)||'unknown',tier:usage.kind==='embedding'?null:usage.tier,kind:usage.kind,
    feature:current?.feature??'other',agent:current?.agent??null,actor_id:current?.actorId&&UUID.test(current.actorId)?current.actorId:null,
    request_id:requestIdOf(current?.requestId??null),input_tokens:input,cached_input_tokens:Math.min(input,tokens(usage.cachedInputTokens)),
    output_tokens:usage.kind==='embedding'?0:tokens(usage.outputTokens)});
  if(pending.length>=BATCH)void flushUsage();
  else if(!timer){timer=setTimeout(()=>{timer=null;void flushUsage();},FLUSH_MS);timer.unref();}
}

/** Writes what is pending; called by the timer, by a full batch and when the process closes. */
export function flushUsage():Promise<void>{
  if(timer){clearTimeout(timer);timer=null;}
  const rows=pending.splice(0,pending.length);
  if(!rows.length||!database)return writing;
  const pool=database;
  writing=writing.then(async()=>{
    for(let start=0;start<rows.length;start+=BATCH){
      try{await pool.query('SELECT ai.record_usage($1::jsonb)',[JSON.stringify(rows.slice(start,start+BATCH))]);}
      catch(error){const {code,detail}=describeError(error);reportFailure({origin:'process',code,where:'IA · registro de uso',detail:detail??`${rows.length} chamadas não registradas`});}
    }
  });
  return writing;
}

/** Copies the features and the prices of the code to ai.features and ai.prices when the worker starts: only what changed is written. */
export async function syncAiCatalog(pool:Pick<pg.Pool,'query'>){
  const features=Object.entries(AI_FEATURES).map(([code,name])=>({code,name}));
  const prices=MODEL_PRICES.map(price=>({provider:price.provider,model:price.model,input_price:price.input,cached_input_price:price.cachedInput,
    output_price:price.output,currency:'USD',valid_from:price.validFrom}));
  const synced=await pool.query<{features:number;prices:number}>('SELECT ai.sync_features($1::jsonb) AS features,ai.sync_prices($2::jsonb) AS prices',
    [JSON.stringify(features),JSON.stringify(prices)]);
  const changed=(synced.rows[0]?.features??0)+(synced.rows[0]?.prices??0);
  if(changed)console.info(JSON.stringify({event:'ai.catalog.synced',changed}));
  return changed;
}
