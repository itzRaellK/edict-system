import Anthropic from '@anthropic-ai/sdk';
import {zodOutputFormat} from '@anthropic-ai/sdk/helpers/zod';
import type {RunResult} from '../contracts.js';
import type {VaultSecrets} from '../integrations/vault.js';
import {executionSettings,resolveModel} from '../settings.js';
import {ServiceError,billingError} from '../errors.js';
import {currentPersonalData} from '../privacy/personal-data.js';
import {MARKERS_NOTE,type ModelCall,type ModelProvider} from './provider.js';
import {neutralMessages,type NeutralPart} from './model-input.js';

const IMAGE_TYPES=new Set(['image/jpeg','image/png','image/gif','image/webp']);
/** Schema names the API refused to compile (too large); later calls send them in the instructions directly. */
const LARGE_SCHEMAS=new Set<string>();
const SCHEMA_NOTE='\n\nResponda somente com um único objeto JSON válido, sem texto antes ou depois e sem cercas de código, que siga exatamente este JSON Schema:\n';
/** The JSON object of an answer, without code fences or text around it. */
function jsonText(text:string):string|null{
  const start=text.indexOf('{'),end=text.lastIndexOf('}');
  return start<0||end<start?null:text.slice(start,end+1);
}
const safeJson=(text:string)=>{try{return JSON.parse(text);}catch{return undefined;}};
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
    const model=resolveModel(call.model);
    if(model?.provider!=='anthropic')throw new ServiceError('model_not_configured');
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
    const schema=call.schema?personal.protectDeep(zodOutputFormat(call.schema).schema):undefined;
    const system=personal.protect(call.instructions)+(personal.size?MARKERS_NOTE:'');
    // Messages requires max_tokens. The configured Claude 5.5 family supports 128K on streaming requests.
    const limit=call.maxOutputTokens===null?128000:call.maxOutputTokens??executionSettings.agents.maxOutputTokens;
    // Strict structured output when the API can compile the schema; schemas it refuses as too large (the Sophia decision
    // with every capability) go in the instructions instead, and the answer is checked against the same Zod schema here.
    const strict=!!schema&&!LARGE_SCHEMAS.has(call.schemaName??'');
    const send=(useFormat:boolean)=>client.messages.stream({
      model:model.id,max_tokens:limit,messages,thinking:{type:'adaptive'},
      system:schema&&!useFormat?system+SCHEMA_NOTE+JSON.stringify(schema):system,
      output_config:{...(call.maxOutputTokens===null?{}:{effort:'low' as const}),...(schema&&useFormat?{format:{type:'json_schema' as const,schema}}:{})},
    },{signal:call.signal,...(call.timeoutMs?{timeout:call.timeoutMs}:{})}).finalMessage();
    try{
      // Streamed so long document readings do not hit the request timeout; only the final message is used.
      let message,structured=strict;
      try{message=await send(strict);}
      catch(error){
        if(!strict||!(error instanceof Anthropic.APIError)||error.status!==400||!/grammar is too large/i.test(error.message))throw error;
        LARGE_SCHEMAS.add(call.schemaName??'');
        console.info(JSON.stringify({event:'provider.schema_in_instructions',model:model.id,schema:call.schemaName??null}));
        structured=false;message=await send(false);
      }
      let text=message.content.flatMap(item=>item.type==='text'?[item.text]:[]).join('');
      if(message.stop_reason==='refusal'||message.stop_reason==='max_tokens'||!text.trim()){
        console.warn(JSON.stringify({event:'provider.incomplete',model:model.id,status:message.stop_reason,outputTokens:message.usage.output_tokens,limit}));
        throw new ServiceError('model_incomplete',502);
      }
      text=personal.restore(text);
      if(call.schema&&!structured){
        const json=jsonText(text),checked=json===null?null:call.schema.safeParse(safeJson(json));
        if(!checked?.success){
          console.warn(JSON.stringify({event:'provider.incomplete',model:model.id,status:'schema_mismatch',outputTokens:message.usage.output_tokens,limit}));
          throw new ServiceError('model_incomplete',502);
        }
        text=json!;
      }
      console.info(JSON.stringify({event:'provider.completed',model:model.id,ms:Math.round(performance.now()-started),
        inputTokens:message.usage.input_tokens,outputTokens:message.usage.output_tokens}));
      // Anthropic counts cache reads and writes apart from input_tokens; ai.usage keeps all input in inputTokens.
      const cacheRead=message.usage.cache_read_input_tokens??0,cacheWrite=message.usage.cache_creation_input_tokens??0;
      return {text,model:message.model,inputTokens:message.usage.input_tokens+cacheRead+cacheWrite,cachedInputTokens:cacheRead,outputTokens:message.usage.output_tokens};
    }catch(error){
      if(error instanceof ServiceError)throw error;
      if(call.signal.aborted)throw new ServiceError('run_timeout',504);
      const status=error instanceof Anthropic.APIError?error.status??null:null;
      // A refused request (400) logs the API's reason, cut short and without digit runs: it names the field or schema rule.
      const reason=status===400&&error instanceof Error?error.message.replace(/\d{4,}/g,'#').slice(0,400):undefined;
      console.warn(JSON.stringify({event:'provider.failed',model:model.id,kind:error instanceof Error?error.constructor.name:'unknown',status,...(reason?{reason}:{})}));
      // No credit: billing_error (402) or a 400 that says the credit balance is too low.
      const type=(error as {error?:{error?:{type?:string}}})?.error?.error?.type;
      if(status===402||type==='billing_error'||status===400&&error instanceof Error&&/credit balance/i.test(error.message))throw billingError('anthropic');
      if(status===429||status===529)throw new ServiceError('provider_limit',429);
      if(status===401||status===403)throw new ServiceError('integration_unavailable');
      if(status&&status>=400&&status<500&&status!==408)throw new ServiceError('provider_request_invalid',502);
      throw new ServiceError('provider_unavailable',502);
    }
  }
}
