import type pg from 'pg';
import type { Config } from '../config.js';
import { ServiceError } from '../errors.js';
export class VaultSecrets {
  constructor(private readonly database: Pick<pg.Pool,'query'>,private readonly config: Pick<Config,'OPENAI_SECRET_ID'|'OPENAI_SECRET_NAME'>) {}
  async openAI(): Promise<string> {
    const byId=Boolean(this.config.OPENAI_SECRET_ID);
    const result=await this.database.query(
      `SELECT v.decrypted_secret AS value
       FROM integrations.secrets s
       LEFT JOIN integrations.integrations i ON i.id=s.integration_id
       JOIN vault.decrypted_secrets v ON v.id=s.id
       WHERE s.status='active' AND (s.integration_id IS NULL OR i.status='active')
         AND ${byId?'s.id=$1::uuid':'s.name=$1'}
       LIMIT 2`,[byId?this.config.OPENAI_SECRET_ID:this.config.OPENAI_SECRET_NAME]);
    if(result.rows.length!==1||typeof result.rows[0].value!=='string'||!result.rows[0].value.trim())
      throw new ServiceError('integration_not_configured');
    return result.rows[0].value;
  }
}
