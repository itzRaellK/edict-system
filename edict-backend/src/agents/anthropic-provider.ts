import Anthropic from '@anthropic-ai/sdk';
import {zodOutputFormat} from '@anthropic-ai/sdk/helpers/zod';
import type {RunResult} from '../contracts.js';
import type {VaultSecrets} from '../integrations/vault.js';
import {executionSettings} from '../settings.js';
import {ServiceError} from '../errors.js';
import {currentPersonalData} from '../privacy/personal-data.js';
import {MARKERS_NOTE,type ModelCall,type ModelProvider} from './provider.js';
import {neutralMessages,type NeutralPart} from './model-input.js';

const IMAGE_TYPES=new Set(['image/jpeg','image/png','image/gif','image/webp']);
type ClientFactory=(apiKey:string)=>Pick<Anthropic,'messages'>;

/**
 * Claude through the official SDK, with the same contract as the OpenAI provider: personal numbers leave as markers and
 * come back in the answer, structured answers follow the call's schema, and only kind/status/sizes reach the log.
 */
export class AnthropicProvider implements ModelProvider {
  constructor(
    private readonly vault:Pick<VaultSecrets,'anthropic'>,
    private readonly createClient:ClientFactory=apiKey=>new Anthropic({apiKey,maxRetries:0,timeout:executionSettings.agents.requestTimeoutMs}),
  ){}
  async respond(call:ModelCall):Promise<RunResult>{
    const models=executionSettings.agents.models;
    if(!Object.hasOwn(models,call.model)||models[call.model].provider!=='anthropic')throw new ServiceError('model_not_configured');
    const client=this.createClient(await this.vault.anthropic());
    const started=performance.now();
    const personal=currentPersonalData();
    const block=(part:NeutralPart):Anthropic.ContentBlockParam=>{
      if(part.kind==='text')return {type:'text',text:personal.protect(part.text)};
      if(part.kind==='pdf')return {type:'document',source:{type:'base64',media_type:'application/pdf',data:part.data}};
      if(!IMAGE_TYPES.has(part.mime))throw new ServiceError('provider_request_invalid',502);
      return {type:'image',source:{type:'base64',media_type:part.mime as 'image/png',data:part.data}};
    };
    const messages=neutralMessages(call.input).map(message=>({role:message.role,content:message.parts.map(block)}));
    const format=call.schema?{type:'json_schema' as const,schema:personal.protectDeep(zodOutputFormat(call.schema).schema)}:undefined;
    const system=personal.protect(call.instructions)+(personal.size?MARKERS_NOTE:'');
    const limit=call.maxOutputTokens??executionSettings.agents.maxOutputTokens;
    try{
      // Streamed so long document readings do not hit the request timeout; only the final message is used.
      const message=await client.messages.stream({
        model:models[call.model].id,system,messages,max_tokens:limit,
        thinking:{type:'adaptive'},output_config:{effort:'low',...(format?{format}:{})},
      },{signal:call.signal,...(call.timeoutMs?{timeout:call.timeoutMs}:{})}).finalMessage();
      const text=message.content.flatMap(item=>item.type==='text'?[item.text]:[]).join('');
      if(message.stop_reason==='refusal'||message.stop_reason==='max_tokens'||!text.trim()){
        console.warn(JSON.stringify({event:'provider.incomplete',model:call.model,status:message.stop_reason,outputTokens:message.usage.output_tokens,limit}));
        throw new ServiceError('model_incomplete',502);
      }
      console.info(JSON.stringify({event:'provider.completed',model:call.model,ms:Math.round(performance.now()-started),
        inputTokens:message.usage.input_tokens,outputTokens:message.usage.output_tokens}));
      return {text:personal.restore(text),model:message.model,inputTokens:message.usage.input_tokens,outputTokens:message.usage.output_tokens};
    }catch(error){
      if(error instanceof ServiceError)throw error;
      if(call.signal.aborted)throw new ServiceError('run_timeout',504);
      const status=error instanceof Anthropic.APIError?error.status??null:null;
      console.warn(JSON.stringify({event:'provider.failed',model:call.model,kind:error instanceof Error?error.constructor.name:'unknown',status}));
      if(status===429||status===529)throw new ServiceError('provider_limit',429);
      if(status===401||status===403)throw new ServiceError('integration_unavailable');
      if(status&&status>=400&&status<500&&status!==408)throw new ServiceError('provider_request_invalid',502);
      throw new ServiceError('provider_unavailable',502);
    }
  }
}
