import type pg from 'pg';
import type { Actor,RunResult } from './contracts.js';
import type { RequestFailure } from './app.js';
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
  /** Start or stop of a GPU pod (by a person in Integrações → RunPod, or by the automatic control as 'edict'). */
  async pod(actorId:string,event:'runpod.pod_start'|'runpod.pod_stop',podRecordId:string,notes:string) {
    await this.database.query(
      `INSERT INTO audit.events(event_type,actor_id,source_schema,source_table,record_id,notes) VALUES($1,$2,'runpod','pods',$3,$4)`,
      [event,actorId,podRecordId,notes]);
  }
  /**
   * A failed request of the API (any route): method, route pattern (never the address with ids or queries), status,
   * error code and what the outside service answered. Without a person in the session, the author is 'edict'.
   */
  async requestFailed(failure:RequestFailure) {
    const notes=[`${failure.method} ${failure.route} → ${failure.status} ${failure.code}`,failure.detail,failure.cause?'Origem: '+failure.cause:null].filter(Boolean).join('\n');
    await this.database.query(
      `INSERT INTO audit.events(event_type,actor_id,source_schema,source_table,record_id,notes) VALUES('backend.request.failed',$1,'backend','requests',$2,$3)`,
      [failure.actorId??'edict',failure.requestId,notes]);
  }
}
