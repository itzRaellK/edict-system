import type pg from 'pg';
import type { Actor,RunResult } from './contracts.js';
export class Audit {
  constructor(private readonly database: Pick<pg.Pool,'query'>) {}
  async event(actor: Actor,event: string,requestId: string,result?:RunResult) {
    // Technical summaries only: no message text, document contents or credentials.
    const notes=result?JSON.stringify({model:result.model,input_tokens:result.inputTokens,output_tokens:result.outputTokens,usage:result.usage?.map(item=>({model:item.model,input_tokens:item.inputTokens,output_tokens:item.outputTokens}))??[]}):'';
    await this.database.query(
      `INSERT INTO audit.events(event_type,actor_id,source_schema,source_table,record_id,notes)
       VALUES($1,$2,'backend',$5,$3,$4)`,
      [event,actor.id,requestId,notes,event.startsWith('document.')?'document_uploads':'sophia_runs']);
  }
}
