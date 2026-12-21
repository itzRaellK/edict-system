import {setTimeout} from 'node:timers/promises';
import type {ModelCall,ModelProvider} from '../agents/provider.js';
import {ServiceError} from '../errors.js';

export function incompleteDocumentResponse(error:unknown):boolean {
  return error instanceof ServiceError&&['model_incomplete','invalid_model_response'].includes(error.code);
}

export function readingUnavailable(error:unknown):boolean {
  return error instanceof ServiceError&&[
    'provider_unavailable','provider_limit','provider_request_invalid','model_incomplete','invalid_model_response',
  ].includes(error.code)||error instanceof ServiceError&&error.code.startsWith('provider_billing_');
}

export async function readWithRetry(provider:ModelProvider,call:ModelCall,authorize?:()=>Promise<void>){
  call.signal.throwIfAborted();
  await authorize?.();
  try{return await provider.respond(call);}
  catch(error){
    call.signal.throwIfAborted();
    if(!(error instanceof ServiceError)||error.code!=='provider_unavailable'&&error.code!=='provider_limit')throw error;
    // Too many calls at once: wait longer each time; a momentary failure is tried again right away.
    for(let attempt=1;;attempt++){
      await setTimeout(error.code==='provider_limit'?1500*2**(attempt-1):350,undefined,{signal:call.signal});
      await authorize?.();
      try{return await provider.respond(call);}
      catch(again){call.signal.throwIfAborted();if(error.code!=='provider_limit'||attempt>=4||!(again instanceof ServiceError)||again.code!=='provider_limit')throw again;}
    }
  }
}
