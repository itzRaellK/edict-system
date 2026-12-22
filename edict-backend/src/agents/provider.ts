import OpenAI from 'openai';
import {zodTextFormat} from 'openai/helpers/zod';
import type {z} from 'zod';
import type { ResponseInputItem } from 'openai/resources/responses/responses';
import type { RunResult } from '../contracts.js';
import type { VaultSecrets } from '../integrations/vault.js';
import { executionSettings, resolveModel, type ModelChoice } from '../settings.js';
import { ServiceError, billingError } from '../errors.js';
import { currentPersonalData, PersonalData } from '../privacy/personal-data.js';

export interface ModelCall {
  schema?:z.ZodType;schemaName?:string;maxOutputTokens?:number|null;
  /** Longer limit for one request, such as reading many document pages; the general request limit otherwise. */
  timeoutMs?:number;
  model: ModelChoice; instructions: string; input: ResponseInputItem[]; signal: AbortSignal;
}
export interface ModelProvider {
  respond(call: ModelCall): Promise<RunResult>;
  /** How many pages to inspect at once with who serves the images now; `ofPod` is the limit of our own model. */
  inspectionsAtOnce?(ofPod: number): number;
}

/** Told to the model whenever markers were used, so it writes them exactly and does not guess the numbers. */
export const MARKERS_NOTE='\nNúmeros pessoais (CPF, CNPJ, RG, PIS, telefone, e-mail, CEP) aparecem como marcadores, como [CPF_1]. Use os marcadores exatamente como estão, inclusive nos argumentos das ferramentas e na resposta: o sistema troca pelos números reais. Marcadores iguais são o mesmo número.';
/** Texts of the input protected; images and files go as they are (their reading needs the original). */
function protectInput(personal:PersonalData,input:ResponseInputItem[]):ResponseInputItem[]{
  return input.map(item=>{
    const message=item as {content?:unknown};
    if(typeof message.content==='string')return {...item,content:personal.protect(message.content)} as ResponseInputItem;
    if(Array.isArray(message.content))return {...item,content:message.content.map((part:{type?:string;text?:string})=>
      (part.type==='input_text'||part.type==='output_text')&&typeof part.text==='string'?{...part,text:personal.protect(part.text)}:part)} as ResponseInputItem;
    return item;
  });
}
type ClientFactory = (apiKey: string) => Pick<OpenAI, 'responses'> & Partial<Pick<OpenAI,'embeddings'>>;
export class OpenAIProvider implements ModelProvider {
  constructor(
    private readonly vault: Pick<VaultSecrets, 'openAI'>,
    private readonly createClient: ClientFactory = apiKey => new OpenAI({
      apiKey, maxRetries: 0, timeout: executionSettings.agents.requestTimeoutMs,
    }),
  ) {}
  async embed(input:string[],signal:AbortSignal):Promise<{vectors:number[][];model:string;inputTokens:number}> {
    const client=this.createClient(await this.vault.openAI());
    if(!client.embeddings)throw new ServiceError('integration_unavailable');
    try {
      // Personal numbers do not reach the embedding service either (a marker per call; vectors carry no number).
      const personal=new PersonalData();
      const response=await client.embeddings.create({model:executionSettings.documents.embeddingModel,input:input.map(text=>personal.protect(text)),dimensions:executionSettings.documents.embeddingDimensions},{signal});
      const vectors=[...response.data].sort((a,b)=>a.index-b.index).map(item=>item.embedding);
      if(vectors.length!==input.length||vectors.some(vector=>vector.length!==executionSettings.documents.embeddingDimensions||vector.some(value=>!Number.isFinite(value))))throw new ServiceError('invalid_model_response',502);
      return {vectors,model:response.model,inputTokens:response.usage.total_tokens};
    }catch(error){if(error instanceof ServiceError)throw error;throw new ServiceError('provider_unavailable',502);}
  }
  async respond(call: ModelCall): Promise<RunResult> {
    const model = resolveModel(call.model);
    if (model?.provider !== 'openai') throw new ServiceError('model_not_configured');
    const client = this.createClient(await this.vault.openAI());
    const started=performance.now();
    // Personal numbers leave as markers ([CPF_1]); the answer gets them back below, before anything reads it.
    const personal=currentPersonalData();
    const input=protectInput(personal,call.input);
    const format=call.schema?personal.protectDeep(zodTextFormat(call.schema,call.schemaName??'sophia_response')):undefined;
    const instructions=personal.protect(call.instructions)+(personal.size?MARKERS_NOTE:'');
    const limit=call.maxOutputTokens===null?undefined:call.maxOutputTokens??executionSettings.agents.maxOutputTokens;
    try {
      const response = await client.responses.create({
        model: model.id, instructions, input,
        store:false,...(limit===undefined?{}:{max_output_tokens:limit,reasoning:{effort:'low' as const}}),
        ...(format?{text:{format}}:{}),
      }, { signal: call.signal, ...(call.timeoutMs?{timeout:call.timeoutMs}:{}) });
      if (response.status !== 'completed' || !response.output_text?.trim()) {
        // Status and reason only (for example max_output_tokens), never content.
        console.warn(JSON.stringify({event:'provider.incomplete',model:model.id,status:response.status,reason:response.incomplete_details?.reason??null,
          outputTokens:response.usage?.output_tokens??null,reasoningTokens:response.usage?.output_tokens_details?.reasoning_tokens??null,limit:limit??null}));
        throw new ServiceError('model_incomplete', 502);
      }
      // Duration and size only, to follow the speed of the runs: no prompt or content reaches the log.
      console.info(JSON.stringify({event:'provider.completed',model:model.id,ms:Math.round(performance.now()-started),
        inputTokens:response.usage?.input_tokens??0,outputTokens:response.usage?.output_tokens??0}));
      return {
        text: personal.restore(response.output_text), model: response.model,
        inputTokens: response.usage?.input_tokens ?? 0, outputTokens: response.usage?.output_tokens ?? 0,
        cachedInputTokens: response.usage?.input_tokens_details?.cached_tokens ?? 0,
      };
    } catch (error) {
      if (error instanceof ServiceError) throw error;
      if (call.signal.aborted) throw new ServiceError('run_timeout', 504);
      // Only the error kind and HTTP status: no prompt, document or credential reaches the log.
      console.warn(JSON.stringify({event:'provider.failed',model:model.id,kind:error instanceof Error?error.constructor.name:'unknown',
        status:error instanceof OpenAI.APIError?error.status??null:null}));
      if (error instanceof OpenAI.APIError) {
        // No credit: 429 with insufficient_quota (or 402), not a momentary rate limit.
        if (error.status === 402 || error.code === 'insufficient_quota') throw billingError('openai');
        if (error.status === 429) throw new ServiceError('provider_limit', 429);
        if (error.status === 401 || error.status === 403) throw new ServiceError('integration_unavailable');
        if (error.status && error.status>=400 && error.status<500 && error.status!==408)
          throw new ServiceError('provider_request_invalid',502);
      }
      throw new ServiceError('provider_unavailable', 502);
    }
  }
}
