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
    if(!(error instanceof ServiceError)||error.code!=='provider_unavailable')throw error;
    await setTimeout(350,undefined,{signal:call.signal});
    await authorize?.();
    return provider.respond(call);
  }
}
