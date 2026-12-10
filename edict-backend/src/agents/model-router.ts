import type {RunResult} from '../contracts.js';
import {resolveModel,type ModelProviderName} from '../settings.js';
import {ServiceError} from '../errors.js';
import type {VaultSecrets} from '../integrations/vault.js';
import {OpenAIProvider,type ModelCall,type ModelProvider} from './provider.js';
import {AnthropicProvider} from './anthropic-provider.js';
import {LocalProvider} from './local-provider.js';
import {RunPodControl} from '../integrations/runpod.js';
import {traceStep} from '../traces.js';

/** The text of a model call for the trace: instructions and messages; images and files only as markers. */
function callText(call:ModelCall){
  const parts=call.input.map(item=>{
    const message=item as {role?:string;content?:unknown};
    const content=typeof message.content==='string'?message.content:Array.isArray(message.content)?message.content.map((part:{type?:string;text?:string})=>
      typeof part.text==='string'?part.text:part.type==='input_image'?'[imagem]':part.type==='input_file'?'[arquivo]':'['+(part.type??'parte')+']').join('\n'):'['+((item as {type?:string}).type??'item')+']';
    return '## '+(message.role??'item')+'\n'+content;
  });
  return '## instructions\n'+call.instructions+'\n'+parts.join('\n');
}

/**
 * The one provider the flows receive: each call goes to the provider its model choice resolves to (settings).
 * Embeddings stay with OpenAI (the stored vectors were made by its model).
 */
export class ModelRouter implements ModelProvider {
  constructor(private readonly providers:{openai:ModelProvider&Pick<OpenAIProvider,'embed'>}&Partial<Record<Exclude<ModelProviderName,'openai'>,ModelProvider>>){}
  async respond(call:ModelCall):Promise<RunResult>{
    const model=resolveModel(call.model);
    if(!model)throw new ServiceError('model_not_configured');
    const provider=this.providers[model.provider];
    if(!provider)throw new ServiceError('model_not_configured');
    return traceStep('model_call',call.schemaName??'text',callText(call),()=>provider.respond(call),
      result=>({output:result.text,model:result.model,inputTokens:result.inputTokens,outputTokens:result.outputTokens}));
  }
  embed(input:string[],signal:AbortSignal){return this.providers.openai.embed(input,signal);}
}

/** The router with every provider of the catalog, credentials read from the Vault on each call. */
export const createModelProvider=(vault:VaultSecrets,pod=new RunPodControl(vault))=>new ModelRouter({openai:new OpenAIProvider(vault),anthropic:new AnthropicProvider(vault),local:new LocalProvider(vault,undefined,pod)});
