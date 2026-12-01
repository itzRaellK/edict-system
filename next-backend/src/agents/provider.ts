import OpenAI from 'openai';
import type { ResponseInputItem } from 'openai/resources/responses/responses';
import type { Config } from '../config.js';
import type { RunResult } from '../contracts.js';
import type { VaultSecrets } from '../integrations/vault.js';
import { ServiceError } from '../errors.js';

export interface ModelCall {
  instructions:string; input:ResponseInputItem[]; signal:AbortSignal;
}
export interface ModelProvider { respond(call:ModelCall):Promise<RunResult> }
export class OpenAIProvider implements ModelProvider {
  constructor(private readonly vault:VaultSecrets,private readonly config:Pick<Config,'OPENAI_MODEL'>) {}
  async respond(call:ModelCall):Promise<RunResult> {
    const apiKey=await this.vault.openAI();
    const client=new OpenAI({apiKey,maxRetries:0,timeout:90000});
    try {
      const response=await client.responses.create({
        model:this.config.OPENAI_MODEL,instructions:call.instructions,input:call.input,
        store:false,max_output_tokens:2400,
      },{signal:call.signal});
      if(response.status!=='completed'||!response.output_text?.trim())throw new ServiceError('model_incomplete',502);
      return {text:response.output_text,model:response.model,
        inputTokens:response.usage?.input_tokens??0,outputTokens:response.usage?.output_tokens??0};
    } catch(error) {
      if(error instanceof ServiceError)throw error;
      if(call.signal.aborted)throw new ServiceError('run_timeout',504);
      if(error instanceof OpenAI.APIError) {
        if(error.status===429)throw new ServiceError('provider_limit',429);
        if(error.status===401||error.status===403)throw new ServiceError('integration_unavailable');
      }
      throw new ServiceError('provider_unavailable',502);
    }
  }
}
