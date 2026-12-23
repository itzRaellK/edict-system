import {AsyncLocalStorage} from 'node:async_hooks';
import {randomUUID} from 'node:crypto';
import type pg from 'pg';
import {publicError,ServiceError} from './errors.js';
import {recordFailures,reportFailure} from './failures.js';
import {executionSettings} from './settings.js';
import {currentPersonalData} from './privacy/personal-data.js';

/**
 * Execution traces of the Sophia (schema traces, docs/database/supabase/traces/readme.md): what was asked and answered and
 * every model call, subagent and tool in between, as a tree. Steps are kept in memory during the request and written in one
 * transaction at the end; texts are stored pseudonymized, exactly as the provider received them. A trace never breaks a run.
 */
export type StepKind='model_call'|'subagent'|'tool';
type Outcome='completed'|'failed'|'cancelled';
interface Step {
  id:string;parentId:string|null;sequence:number;kind:StepKind;name:string;model:string|null;inputTokens:number|null;outputTokens:number|null;
  startedAt:Date;durationMs:number;outcome:Outcome;errorCode:string|null;input:string|null;output:string|null;
  /** What an outside service answered (ServiceError.detail); only for the audit event, never stored in traces. */
  errorDetail?:string|null;
}
export interface StepDescription {output:string|null;model?:string;inputTokens?:number;outputTokens?:number}
class Trace {readonly steps:Step[]=[];sequence=0;}
const scope=new AsyncLocalStorage<{trace:Trace;parent:string|null}>();

const TEXT_LIMIT=200000;
/** Pseudonymized with the map of the request (the same markers the provider saw) and limited in size. */
export function traceText(text:string|null|undefined):string|null{
  if(text==null)return null;
  const protectedText=currentPersonalData().protect(text);
  return protectedText.length>TEXT_LIMIT?protectedText.slice(0,TEXT_LIMIT-1)+'…':protectedText;
}
const outcomeOf=(error:unknown):{outcome:Outcome;errorCode:string}=>{
  const code=publicError(error).code;
  return {outcome:code==='run_cancelled'||code==='request_cancelled'?'cancelled':'failed',errorCode:/^[a-z_]{3,60}$/.test(code)?code:'other'};
};

/** Runs one step of the request in course (nothing is recorded outside a traced request). */
export async function traceStep<T>(kind:StepKind,name:string,input:string|null,work:()=>Promise<T>,describe:(result:T)=>StepDescription):Promise<T>{
  const current=scope.getStore();
  if(!current)return work();
  const step:Step={id:randomUUID(),parentId:current.parent,sequence:current.trace.sequence++,kind,name:name.slice(0,120)||'unknown',model:null,inputTokens:null,outputTokens:null,
    startedAt:new Date(),durationMs:0,outcome:'completed',errorCode:null,input:traceText(input),output:null};
  const started=performance.now();
  try{
    const result=await scope.run({trace:current.trace,parent:step.id},work);
    const described=describe(result);
    step.output=traceText(described.output);
    if(kind==='model_call'){step.model=described.model??null;step.inputTokens=described.inputTokens??null;step.outputTokens=described.outputTokens??null;}
    return result;
  }catch(error){
    Object.assign(step,outcomeOf(error),{errorDetail:error instanceof ServiceError?error.detail??null:null});
    throw error;
  }finally{
    step.durationMs=Math.max(0,Math.round(performance.now()-started));
    current.trace.steps.push(step);
  }
}

/** Runs work in a trace that is kept in memory and returned, never written (evaluation runs and tests). */
export async function captureTrace<T>(work:()=>Promise<T>):Promise<{result:T;steps:readonly Readonly<Step>[]}>{
  const trace=new Trace();
  const result=await scope.run({trace,parent:null},work);
  return {result,steps:trace.steps};
}

export interface TraceRun {requestId:string;conversationId:string;actorId:string;provider:string;question:string}
/** Writes the trace of a request; failures only reach the log. */
export class TraceWriter {
  constructor(private readonly database:Pick<pg.Pool,'connect'>,private readonly retryDelayMs=2000){}

  /** Runs the request inside a trace and writes it at the end, completed or not. */
  async record<T extends {text?:string}>(run:TraceRun,work:()=>Promise<T>):Promise<T>{
    const trace=new Trace(),startedAt=new Date();
    const question=traceText(run.question)??'';
    let answer:string|null=null,outcome:Outcome='completed',errorCode:string|null=null;
    try{
      const result=await scope.run({trace,parent:null},work);
      answer=traceText(result.text);
      return result;
    }catch(error){
      ({outcome,errorCode}=outcomeOf(error));
      throw error;
    }finally{
      void this.write(run,trace,{startedAt,finishedAt:new Date(),outcome,errorCode,question,answer});
    }
  }

  private async write(run:TraceRun,trace:Trace,result:{startedAt:Date;finishedAt:Date;outcome:Outcome;errorCode:string|null;question:string;answer:string|null}){
    let client:pg.PoolClient|undefined;
    // A spike of the database or a dropped connection is tried once more; a refusal (permission, constraint) is not.
    const transient=(code:unknown)=>typeof code==='string'&&(['57014','55P03','40001','40P01','ECONNRESET','ETIMEDOUT'].includes(code)||code.startsWith('08'));
    const steps=[...trace.steps].sort((a,b)=>a.sequence-b.sequence);
    for(let attempt=1;;attempt++)try{
      client??=await this.database.connect();
      const id=randomUUID();
      await client.query('BEGIN');
      await client.query("SELECT set_config('statement_timeout',$1,true)",[String(executionSettings.database.traceWriteTimeoutMs)]);
      await client.query(`INSERT INTO traces.runs(id,request_id,conversation_id,actor_id,provider,started_at,finished_at,outcome,error_code,question,answer)
        VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,[id,run.requestId,run.conversationId,run.actorId,run.provider,result.startedAt,result.finishedAt,
        result.outcome,result.errorCode,result.question,result.answer]);
      if(steps.length)await client.query(`INSERT INTO traces.steps(id,run_id,parent_id,sequence,kind,name,model,input_tokens,output_tokens,started_at,duration_ms,outcome,error_code,input,output)
        SELECT s.id,$1,s.parent_id,s.sequence,s.kind,s.name,s.model,s.input_tokens,s.output_tokens,s.started_at,s.duration_ms,s.outcome,s.error_code,s.input,s.output
        FROM unnest($2::uuid[],$3::uuid[],$4::int[],$5::text[],$6::text[],$7::text[],$8::int[],$9::int[],$10::timestamptz[],$11::int[],$12::text[],$13::text[],$14::text[],$15::text[])
          AS s(id,parent_id,sequence,kind,name,model,input_tokens,output_tokens,started_at,duration_ms,outcome,error_code,input,output)`,
        [id,steps.map(s=>s.id),steps.map(s=>s.parentId),steps.map(s=>s.sequence),steps.map(s=>s.kind),steps.map(s=>s.name),steps.map(s=>s.model),
          steps.map(s=>s.inputTokens),steps.map(s=>s.outputTokens),steps.map(s=>s.startedAt),steps.map(s=>s.durationMs),steps.map(s=>s.outcome),
          steps.map(s=>s.errorCode),steps.map(s=>s.input),steps.map(s=>s.output)]);
      await client.query('COMMIT');
      break;
    }catch(error){
      await client?.query('ROLLBACK').catch(()=>{});
      const code=(error as {code?:string})?.code??null;
      // The first attempt was written after all (its answer was lost): the trace is there.
      if(attempt>1&&code==='23505')break;
      if(attempt===1&&transient(code)){
        if(code?.startsWith('08')||code==='ECONNRESET'||code==='ETIMEDOUT'){client?.release(true);client=undefined;}
        await new Promise(resolve=>setTimeout(resolve,this.retryDelayMs));
        continue;
      }
      // Only the code: the trace content stays out of the log. A lost trace is a failure, not a silent warning.
      console.warn(JSON.stringify({event:'trace.write_failed',requestId:run.requestId,code}));
      void reportFailure({origin:'task',where:'Traces · gravação do pedido',code:'trace_write_failed',detail:code?`código ${code}`:null,actorId:run.actorId,correlationId:run.requestId});
      break;
    }
    // Apart from the trace: a failure reaches audit even when the trace could not be written.
    try{if(client)await this.auditFailures(client,run,trace.steps);}finally{client?.release();}
  }

  /**
   * A tool or subagent that failed inside the request becomes sophia.tool.failed in audit, which outlives the
   * conversation (a voice conversation and its trace are deleted when it ends). Only the deepest failures: a step whose
   * failure came from a failed child is not repeated. Notes carry the path of names, the code and what an outside
   * service answered; never the texts of the conversation.
   */
  private async auditFailures(client:pg.PoolClient,run:TraceRun,steps:Step[]){
    const failed=steps.filter(step=>step.outcome==='failed'&&step.kind!=='model_call');
    const roots=failed.filter(step=>!failed.some(child=>child.parentId===step.id));
    if(!roots.length)return;
    const byId=new Map(steps.map(step=>[step.id,step]));
    const path=(step:Step)=>{const names=[step.name];for(let parent=step.parentId&&byId.get(step.parentId);parent;parent=parent.parentId?byId.get(parent.parentId):undefined)names.unshift(parent.name);return names.join(' › ');};
    await recordFailures(client,roots.map(step=>({origin:'tool' as const,where:`${step.kind==='subagent'?'Agente':'Ferramenta'} ${path(step)}`,
      code:step.errorCode??'other',detail:step.errorDetail??null,actorId:run.actorId,correlationId:run.requestId})));
  }
  /** Retention of 30 days (traces.purge_expired), from the daily cleanup. */
  async purgeExpired(){
    const client=await this.database.connect();
    try{const {rows}=await client.query<{removed:number}>('SELECT traces.purge_expired() AS removed');return rows[0]?.removed??0;}
    finally{client.release();}
  }
  /** Copies of the records in the audit (audit.event_snapshots) are kept 90 days; the events themselves stay. */
  async purgeSnapshots(){
    const client=await this.database.connect();
    try{const {rows}=await client.query<{removed:number}>('SELECT audit.purge_snapshots() AS removed');return rows[0]?.removed??0;}
    finally{client.release();}
  }
}
