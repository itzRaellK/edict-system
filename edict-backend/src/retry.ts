/**
 * New attempts with exponential backoff for passing failures of the database (docs/plans/idempotencia-dos-pedidos.md,
 * fase 1). Only for operations that are safe to repeat; a refusal (permission, constraint, rule) is never repeated.
 */
import {executionSettings} from './settings.js';

/** A spike or a dropped session: the operation did not take effect, or is safe to try again. */
export function transientDatabaseError(error:unknown){
  const {code,message}=(error??{}) as {code?:string;message?:string};
  if(typeof code==='string'&&(['57014','55P03','40001','40P01','53300','57P01','ECONNRESET','ETIMEDOUT','ECONNREFUSED','EPIPE'].includes(code)||code.startsWith('08')))return true;
  return /Connection terminated|timeout exceeded when trying to connect|Client has encountered a connection error|MaxClientsInSessionMode/i.test(message??'');
}

/**
 * Runs `work` and, on a passing failure, waits (with jitter, so concurrent requests do not retry together) and runs it
 * again. `attempt` lets the work know it is a repetition (to recognise its own earlier write).
 */
export async function withRetry<T>(work:(attempt:number)=>Promise<T>,{delays=executionSettings.database.retryDelaysMs,retryable=transientDatabaseError,onRetry}:
  {delays?:readonly number[];retryable?:(error:unknown)=>boolean;onRetry?:(attempt:number,error:unknown)=>void}={}):Promise<T>{
  for(let attempt=1;;attempt++){
    try{return await work(attempt);}
    catch(error){
      const delay=delays[attempt-1];
      if(delay===undefined||!retryable(error))throw error;
      onRetry?.(attempt,error);
      await new Promise(resolve=>setTimeout(resolve,Math.round(delay*(0.75+Math.random()*0.5))));
    }
  }
}
