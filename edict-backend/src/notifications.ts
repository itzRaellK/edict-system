import type pg from 'pg';
import type {Actor} from './contracts.js';
import {withSession} from './record-management.js';

/**
 * The bell of the desktop (schema notifications): notices of the application itself, written by code, never by a model.
 * The kinds are this catalog; the database refuses any other.
 */
export const NOTIFICATION_KINDS=['pleading_ready','pleading_failed'] as const;
export type NotificationKind=typeof NOTIFICATION_KINDS[number];

const formatCNJ=(value:string)=>value.replace(/^(\d{7})(\d{2})(\d{4})(\d)(\d{2})(\d{4})$/,'$1-$2.$3.$4.$5.$6');
/** The tab of Peças of an area (Previdenciário → previdenciario), the route a notice opens. */
export const areaPath=(area:string|null)=>(area??'Previdenciário').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'')||'previdenciario';

/** The universal shape of a notice: what happened, whose, the parts of the detail (joined by ' · ', never split) and a note. */
export interface PleadingNotification {kind:NotificationKind;title:string;subject:string;detail:string;note:string|null;link:string;recipients:string[]}

/** What the bell says about a finished run: ready to review (with the points to check) or failed. */
export function pleadingNotification(run:{state:'completed'|'failed';kind:'creation'|'correction';pleadingId:string;type:string;client:string;process:string;area:string|null;pendingCount:number;
  requestedBy:string|null;responsible:string|null}):PleadingNotification{
  const ready=run.state==='completed';
  return {kind:ready?'pleading_ready':'pleading_failed',
    title:ready?(run.kind==='creation'?'Peça pronta para revisar':'Correção pronta para revisar'):(run.kind==='creation'?'Não consegui escrever a peça':'Não consegui corrigir a peça'),
    subject:run.client,detail:[run.type,run.process==='sem número'?'Sem número de processo':`Processo ${run.process}`].join(' · '),
    note:ready&&run.pendingCount?`${run.pendingCount} ${run.pendingCount===1?'ponto':'pontos'} para conferir`:null,
    link:`#/pecas/${areaPath(run.area)}/${run.pleadingId}`,
    recipients:[...new Set([run.requestedBy,run.responsible].filter((id):id is string=>!!id))]};
}

export class Notifications {
  constructor(private readonly database:Pick<pg.Pool,'connect'>){}

  /** The notice of a finished pleading run, for who asked and the person responsible (once each); nothing while it runs. */
  pleading(actor:Actor,generationId:string):Promise<PleadingNotification|null>{
    return withSession(this.database,actor,async db=>{
      const {rows:[run]}=await db.query<{state:string;kind:'creation'|'correction';created_by:string|null;pleading_id:string}>(`
        SELECT state,kind,created_by,pleading_id FROM pleadings.generations WHERE id=$1`,[generationId]);
      if(!run||(run.state!=='completed'&&run.state!=='failed'))return null;
      const {rows:[found]}=await db.query<{pleading_type:string;client_name:string;lawsuit_number:string|null;protocol_number:string|null;pending_count:number;
        responsible_user_id:string|null;area:string|null}>(`SELECT p.pleading_type,p.client_name,p.lawsuit_number,p.protocol_number,p.pending_count,p.responsible_user_id,
          c.practice_area->>'name' AS area FROM pleadings.pleadings_overview p JOIN matters.cases_overview c ON c.id=p.case_id WHERE p.id=$1`,[run.pleading_id]);
      if(!found)return null;
      const notification=pleadingNotification({state:run.state,kind:run.kind,pleadingId:run.pleading_id,type:found.pleading_type,client:found.client_name,
        process:found.lawsuit_number?formatCNJ(found.lawsuit_number):found.protocol_number??'sem número',area:found.area,pendingCount:found.pending_count,
        requestedBy:run.created_by,responsible:found.responsible_user_id});
      if(notification.recipients.length)await db.query(`INSERT INTO notifications.notifications(user_id,kind,title,subject,detail,note,link)
        SELECT person,$2,$3,$4,$5,$6,$7 FROM unnest($1::uuid[]) AS person`,
        [notification.recipients,notification.kind,notification.title,notification.subject,notification.detail,notification.note,notification.link]);
      return notification;
    });
  }
}
