import type pg from 'pg';
import type { Actor } from './contracts.js';
export class Audit {
  constructor(private readonly database: Pick<pg.Pool,'query'>) {}
  /** What happened and who did it. Model and tokens are use, not audit: they live in ai.usage (schema ai). */
  async event(actor: Actor,event: string,requestId: string) {
    const notes='';
    await this.database.query(
      `INSERT INTO audit.events(event_type,actor_id,source_schema,source_table,record_id,notes)
       VALUES($1,$2,'backend',$5,$3,$4)`,
      [event,actor.id,requestId,notes,event.startsWith('document.')?'document_uploads':event.startsWith('messaging.')?'messaging_briefings':event.startsWith('pleading.')?'pleadings':'sophia_runs']);
  }
  /** Start or stop of a GPU pod (by a person in Integrações → RunPod, or by the automatic control as 'edict'). */
  async pod(actorId:string,event:'runpod.pod_start'|'runpod.pod_stop',podRecordId:string,notes:string) {
    await this.database.query(
      `INSERT INTO audit.events(event_type,actor_id,source_schema,source_table,record_id,notes) VALUES($1,$2,'runpod','pods',$3,$4)`,
      [event,actorId,podRecordId,notes]);
  }
}
