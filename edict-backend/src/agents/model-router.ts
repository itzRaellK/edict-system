import type {RunResult} from '../contracts.js';
import {executionSettings,type ModelProviderName} from '../settings.js';
import {ServiceError} from '../errors.js';
import type {VaultSecrets} from '../integrations/vault.js';
import {OpenAIProvider,type ModelCall,type ModelProvider} from './provider.js';
import {AnthropicProvider} from './anthropic-provider.js';

/**
 * The one provider the flows receive: each call goes to the provider of its model in the catalog (settings MODELS).
 * Embeddings stay with OpenAI (the stored vectors were made by its model).
 */
export class ModelRouter implements ModelProvider {
  constructor(private readonly providers:{openai:ModelProvider&Pick<OpenAIProvider,'embed'>}&Partial<Record<Exclude<ModelProviderName,'openai'>,ModelProvider>>){}
  async respond(call:ModelCall):Promise<RunResult>{
    const models=executionSettings.agents.models;
    if(!Object.hasOwn(models,call.model))throw new ServiceError('model_not_configured');
    const provider=this.providers[models[call.model].provider];
    if(!provider)throw new ServiceError('model_not_configured');
    return provider.respond(call);
  }
  embed(input:string[],signal:AbortSignal){return this.providers.openai.embed(input,signal);}
}

/** The router with every provider of the catalog, credentials read from the Vault on each call. */
export const createModelProvider=(vault:VaultSecrets)=>new ModelRouter({openai:new OpenAIProvider(vault),anthropic:new AnthropicProvider(vault)});
