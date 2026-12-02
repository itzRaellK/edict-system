import type pg from 'pg';
import { executionSettings } from '../settings.js';
import { ServiceError } from '../errors.js';

export class VaultSecrets {
  constructor(private readonly database: Pick<pg.Pool, 'query'>) {}
  async openAI(): Promise<string> {
    const result = await this.database.query(
      `SELECT v.decrypted_secret AS value
       FROM integrations.secrets s
       LEFT JOIN integrations.integrations i ON i.id=s.integration_id
       JOIN vault.decrypted_secrets v ON v.id=s.id
       WHERE s.status='active' AND (s.integration_id IS NULL OR i.status='active')
         AND s.name=$1
       LIMIT 2`, [executionSettings.integrations.openAISecretName]);
    if (result.rows.length !== 1 || typeof result.rows[0].value !== 'string' || !result.rows[0].value.trim())
      throw new ServiceError('integration_not_configured');
    return result.rows[0].value;
  }
}
