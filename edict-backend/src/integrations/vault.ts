import type pg from 'pg';
import { executionSettings } from '../settings.js';
import { ServiceError } from '../errors.js';

export class VaultSecrets {
  private localInFlight?: Promise<string>;
  constructor(private readonly database: Pick<pg.Pool, 'query'>) {}
  private async values(names:readonly string[]):Promise<Map<string,string>>{
    const {rows}=await this.database.query(`SELECT s.name,v.decrypted_secret AS value FROM integrations.secrets s
      LEFT JOIN integrations.integrations i ON i.id=s.integration_id JOIN vault.decrypted_secrets v ON v.id=s.id
      WHERE s.status='active' AND (s.integration_id IS NULL OR i.status='active') AND s.name=ANY($1::text[])`,[names]);
    const values=new Map<string,string>();
    for(const row of rows){if(values.has(row.name)||typeof row.value!=='string'||!row.value.trim())throw new ServiceError('integration_not_configured');values.set(row.name,row.value);}
    if(values.size!==names.length)throw new ServiceError('integration_not_configured');return values;
  }
  async openAI():Promise<string>{
    // Keep the existing single-secret contract for installed tests/integrations.
    const result=await this.database.query(`SELECT v.decrypted_secret AS value FROM integrations.secrets s
      LEFT JOIN integrations.integrations i ON i.id=s.integration_id JOIN vault.decrypted_secrets v ON v.id=s.id
      WHERE s.status='active' AND (s.integration_id IS NULL OR i.status='active') AND s.name=$1 LIMIT 2`,[executionSettings.integrations.openAISecretName]);
    if(result.rows.length!==1||typeof result.rows[0].value!=='string'||!result.rows[0].value.trim())throw new ServiceError('integration_not_configured');return result.rows[0].value;
  }
  async anthropic():Promise<string>{const name=executionSettings.integrations.anthropicSecretName;return (await this.values([name])).get(name)!;}
  local():Promise<string>{
    const name=executionSettings.integrations.local.secretName;
    return this.localInFlight??=this.values([name]).then(values=>values.get(name)!).finally(()=>{this.localInFlight=undefined;});
  }
  async runpod():Promise<string>{const name=executionSettings.integrations.local.pod.apiSecretName;return (await this.values([name])).get(name)!;}
  async elevenLabs():Promise<string>{return (await this.values([executionSettings.voice.secretName])).get(executionSettings.voice.secretName)!;}
  /** Chave que assina os pedidos entre a API e o editor Word. */
  async editor():Promise<string>{const name=executionSettings.editor.secretName;return (await this.values([name])).get(name)!.trim();}
  /** Key restrita das chamadas da API da Twilio, com o Account SID dos endereços. */
  async twilio(){
    const names=executionSettings.integrations.twilio;
    const values=await this.values([names.accountSidSecretName,names.apiKeySidSecretName,names.apiKeySecretSecretName]);
    return {accountSid:values.get(names.accountSidSecretName)!.trim(),keySid:values.get(names.apiKeySidSecretName)!.trim(),keySecret:values.get(names.apiKeySecretSecretName)!.trim()};
  }
  /** Auth Token, só para ler o saldo (fora do alcance das keys restritas). */
  async twilioAuthToken(){const name=executionSettings.integrations.twilio.authTokenSecretName;return (await this.values([name])).get(name)!.trim();}
  /** Túnel público da API: authtoken e domínio estático (sem https:// nem barra no fim). */
  async ngrok(){
    const names=executionSettings.integrations.ngrok;
    const values=await this.values([names.authtokenSecretName,names.domainSecretName]);
    const domain=values.get(names.domainSecretName)!.trim().replace(/^https?:\/\//i,'').replace(/\/+$/,'').toLowerCase();
    if(!/^[a-z0-9.-]+\.[a-z]{2,}$/.test(domain))throw new ServiceError('integration_not_configured');
    return {authtoken:values.get(names.authtokenSecretName)!.trim(),domain};
  }
  async backblaze(){const names=executionSettings.integrations.backblaze;const values=await this.values([names.keyIdSecretName,names.applicationKeySecretName]);return {keyId:values.get(names.keyIdSecretName)!,applicationKey:values.get(names.applicationKeySecretName)!};}
}
