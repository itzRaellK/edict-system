import {passModelGate} from '../run-gate.js';
import type {RunResult} from '../contracts.js';
import {currentModelProvider,executionSettings,resolveModel,type ModelProviderName,type ModelTier} from '../settings.js';
import {ServiceError} from '../errors.js';
import type {VaultSecrets} from '../integrations/vault.js';
import {OpenAIProvider,type ModelCall,type ModelProvider} from './provider.js';
import {AnthropicProvider} from './anthropic-provider.js';
import {LocalProvider} from './local-provider.js';
import type {RunPodControl} from '../integrations/runpod.js';
import {traceStep} from '../traces.js';
import {recordModelUsage} from '../ai-usage.js';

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

/** The pod is off, without credit, without a GPU, still loading or not registered: nothing about the document itself. */
const POD_UNAVAILABLE=new Set(['provider_unavailable','document_model_unavailable','gpu_unavailable','gpu_window_too_short','integration_unavailable','integration_not_configured','provider_limit']);
const podUnavailable=(error:unknown)=>!(error instanceof ServiceError)||POD_UNAVAILABLE.has(error.code);

/**
 * The one provider the flows receive: each call goes to the provider its model choice resolves to (settings).
 * Our own model comes first in the document flows; while its pod does not answer, the
 * provider in use (the one chosen for the request, or MODEL_PROVIDER) serves the same tier.
 * Embeddings stay with OpenAI (the stored vectors were made by its model).
 */
export class ModelRouter implements ModelProvider {
  private podDownUntil=0;
  constructor(private readonly providers:{openai:ModelProvider&Pick<OpenAIProvider,'embed'>}&Partial<Record<Exclude<ModelProviderName,'openai'>,ModelProvider>>){}
  async respond(call:ModelCall):Promise<RunResult>{
    // A request records that a model is about to be called before anything is sent (run-gate.ts).
    await passModelGate();
    const model=resolveModel(call.model);
    if(!model)throw new ServiceError('model_not_configured');
    return traceStep('model_call',call.schemaName??'text',callText(call),()=>model.provider==='local'?this.ownModel(call,model.tier):this.served(model.provider,call,model.tier),
      result=>({output:result.text,model:result.model,inputTokens:result.inputTokens,outputTokens:result.outputTokens}));
  }
  private provider(name:ModelProviderName){
    const provider=this.providers[name];
    if(!provider)throw new ServiceError('model_not_configured');
    return provider;
  }
  /** One call to the provider that serves it, counted in ai.usage under that provider. */
  private async served(name:ModelProviderName,call:ModelCall,tier:ModelTier):Promise<RunResult>{
    const result=await this.provider(name).respond(call);
    recordModelUsage({provider:name,model:result.model,tier,kind:'response',inputTokens:result.inputTokens,cachedInputTokens:result.cachedInputTokens,outputTokens:result.outputTokens});
    return result;
  }
  private async ownModel(call:ModelCall,tier:ModelTier):Promise<RunResult>{
    if(Date.now()>=this.podDownUntil){
      try{return await this.served('local',call,tier);}
      catch(error){if(call.signal.aborted||!podUnavailable(error))throw error;this.podDown(error);}
    }
    return this.served(currentModelProvider(),{...call,model:tier},tier);
  }
  /** Reserves the pod for a whole reading (its automatic stop). Without the pod the reading goes on, with the provider in use. */
  async reservePod(reserve:()=>Promise<void>,signal:AbortSignal):Promise<void>{
    try{await reserve();}
    catch(error){if(signal.aborted||!podUnavailable(error))throw error;this.podDown(error);}
  }
  /** Pages to inspect at once: the pod serves the ones of its profile; a cloud provider, more. */
  inspectionsAtOnce(ofPod:number):number{return Date.now()<this.podDownUntil?executionSettings.documents.cloudInspections:ofPod;}
  /** For a while the pod is not asked again, so each page does not wait for it. */
  private podDown(error:unknown){
    this.podDownUntil=Date.now()+executionSettings.integrations.local.fallbackMs;
    console.warn(JSON.stringify({event:'provider.fallback',from:'local',to:currentModelProvider(),reason:error instanceof ServiceError?error.code:'unknown'}));
  }
  async embed(input:string[],signal:AbortSignal){
    await passModelGate();
    const result=await this.providers.openai.embed(input,signal);
    recordModelUsage({provider:'openai',model:result.model,tier:null,kind:'embedding',inputTokens:result.inputTokens});
    return result;
  }
}

/** The router with every provider of the catalog, credentials read from the Vault on each call. */
export const createModelProvider=(vault:VaultSecrets,pod:RunPodControl)=>new ModelRouter({openai:new OpenAIProvider(vault),anthropic:new AnthropicProvider(vault),local:new LocalProvider(vault,undefined,pod)});
