import OpenAI from 'openai';
import {zodTextFormat} from 'openai/helpers/zod';
import type {z} from 'zod';
import type { ResponseInputItem } from 'openai/resources/responses/responses';
import type { RunResult } from '../contracts.js';
import type { VaultSecrets } from '../integrations/vault.js';
import { executionSettings, type OpenAIModelName } from '../settings.js';
import { ServiceError } from '../errors.js';

export interface ModelCall {
  schema?:z.ZodType;schemaName?:string;maxOutputTokens?:number;
  /** Longer limit for one request, such as reading many document pages; the general request limit otherwise. */
  timeoutMs?:number;
  model: OpenAIModelName; instructions: string; input: ResponseInputItem[]; signal: AbortSignal;
}
export interface ModelProvider { respond(call: ModelCall): Promise<RunResult> }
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
      const response=await client.embeddings.create({model:executionSettings.documents.embeddingModel,input,dimensions:executionSettings.documents.embeddingDimensions},{signal});
      const vectors=[...response.data].sort((a,b)=>a.index-b.index).map(item=>item.embedding);
      if(vectors.length!==input.length||vectors.some(vector=>vector.length!==executionSettings.documents.embeddingDimensions||vector.some(value=>!Number.isFinite(value))))throw new ServiceError('invalid_model_response',502);
      return {vectors,model:response.model,inputTokens:response.usage.total_tokens};
    }catch(error){if(error instanceof ServiceError)throw error;throw new ServiceError('provider_unavailable',502);}
  }
  async respond(call: ModelCall): Promise<RunResult> {
    const models = executionSettings.agents.models;
    if (!Object.hasOwn(models, call.model)) throw new ServiceError('model_not_configured');
    const client = this.createClient(await this.vault.openAI());
    const started=performance.now();
    try {
      const response = await client.responses.create({
        model: models[call.model], instructions: call.instructions, input: call.input,
        store:false,max_output_tokens:call.maxOutputTokens??executionSettings.agents.maxOutputTokens,reasoning:{effort:'low'},
        ...(call.schema?{text:{format:zodTextFormat(call.schema,call.schemaName??'sophia_response')}}:{}),
      }, { signal: call.signal, ...(call.timeoutMs?{timeout:call.timeoutMs}:{}) });
      if (response.status !== 'completed' || !response.output_text?.trim()) {
        // Status and reason only (for example max_output_tokens), never content.
        console.warn(JSON.stringify({event:'provider.incomplete',model:call.model,status:response.status,reason:response.incomplete_details?.reason??null,
          outputTokens:response.usage?.output_tokens??null,reasoningTokens:response.usage?.output_tokens_details?.reasoning_tokens??null,limit:call.maxOutputTokens??executionSettings.agents.maxOutputTokens}));
        throw new ServiceError('model_incomplete', 502);
      }
      // Duration and size only, to follow the speed of the runs: no prompt or content reaches the log.
      console.info(JSON.stringify({event:'provider.completed',model:call.model,ms:Math.round(performance.now()-started),
        inputTokens:response.usage?.input_tokens??0,outputTokens:response.usage?.output_tokens??0}));
      return {
        text: response.output_text, model: response.model,
        inputTokens: response.usage?.input_tokens ?? 0, outputTokens: response.usage?.output_tokens ?? 0,
      };
    } catch (error) {
      if (error instanceof ServiceError) throw error;
      if (call.signal.aborted) throw new ServiceError('run_timeout', 504);
      // Only the error kind and HTTP status: no prompt, document or credential reaches the log.
      console.warn(JSON.stringify({event:'provider.failed',model:call.model,kind:error instanceof Error?error.constructor.name:'unknown',
        status:error instanceof OpenAI.APIError?error.status??null:null}));
      if (error instanceof OpenAI.APIError) {
        if (error.status === 429) throw new ServiceError('provider_limit', 429);
        if (error.status === 401 || error.status === 403) throw new ServiceError('integration_unavailable');
        if (error.status && error.status>=400 && error.status<500 && error.status!==408)
          throw new ServiceError('provider_request_invalid',502);
      }
      throw new ServiceError('provider_unavailable', 502);
    }
  }
}
