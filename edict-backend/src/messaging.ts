import type pg from 'pg';
import {z} from 'zod';
import type {Actor} from './contracts.js';
import {ServiceError} from './errors.js';
import {withSession,type RecordDatabase} from './record-management.js';
import type {ModelProvider} from './agents/provider.js';
import type {Audit} from './audit.js';
import {prepareMessagingBriefing,type MessagingContextData} from './messaging-briefing.js';

const listLimit=100;
const historyLimit=20;
const cursorSchema=z.tuple([z.string().regex(/^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d(?:\.\d{1,6})?[+-]\d\d(?::\d\d)?$/),z.uuid()]);
const cursorInput=z.string().regex(/^[A-Za-z0-9_-]{1,160}$/);
const body=z.string().trim().min(1).max(4096);
export const MessagingListQuery=z.object({viewId:z.uuid(),search:z.string().trim().max(120).optional(),after:cursorInput.optional()}).strict();
export const MessagingHistoryQuery=z.object({before:cursorInput.optional()}).strict();
export const MessagingSendBody=z.object({id:z.uuid(),body}).strict();
export const MessagingSimulationBody=MessagingSendBody.extend({queueId:z.uuid(),name:z.string().trim().min(1).max(160)}).strict();

function decodeCursor(input?:string){
  if(!input)return [null,null] as const;
  try{return cursorSchema.parse(JSON.parse(Buffer.from(input,'base64url').toString('utf8')));}
  catch{throw new ServiceError('invalid_request',400);}
}

function page<T extends {id:string;sort_at:string}>(rows:T[],limit:number){
  const items=rows.slice(0,limit);
  const last=items.at(-1);
  const nextCursor=rows.length>limit&&last?Buffer.from(JSON.stringify([last.sort_at,last.id])).toString('base64url'):null;
  return {rows:items.map(({sort_at,...item})=>item),nextCursor};
}

const messageFields='id,direction,body,occurred_at AS "occurredAt",delivery_status AS "deliveryStatus",delivery_code AS "deliveryCode"';
const viewFields='c.id,c.contact_name AS "contactName",c.channel_name AS "channelName",c.provider,c.last_message_at AS "lastMessageAt"';
const preview=`(SELECT left(m.body,160) FROM messaging.messages m WHERE m.conversation_id=c.id AND m.status='active'
  ORDER BY m.occurred_at DESC,m.id DESC LIMIT 1) AS preview`;

export class Messaging {
  /** dispatch: entrega ao worker o envio de uma mensagem gravada como queued (canais reais, como a Twilio). */
  constructor(private readonly database:Pick<pg.Pool,'connect'>,private readonly provider?:ModelProvider,
    private readonly audit?:Pick<Audit,'event'>,private readonly dispatch?:(messageId:string)=>Promise<void>){}

  views(actor:Actor){
    return withSession(this.database,actor,async db=>{
      const {rows}=await db.query(`SELECT v.id,v.name,coalesce(n.total,0) AS total,
        coalesce((SELECT jsonb_agg(jsonb_build_object('id',q.id,'name',q.name) ORDER BY q.name)
          FROM messaging.inbox_view_queues l JOIN messaging.queues q ON q.id=l.queue_id AND q.status='active'
          WHERE l.view_id=v.id AND l.status='active'),'[]') AS queues
        FROM messaging.inbox_views_overview v LEFT JOIN messaging.inbox_counts() n ON n.view_id=v.id ORDER BY v.sort_order`);
      return {views:rows};
    },{readOnly:true});
  }

  list(actor:Actor,input:z.infer<typeof MessagingListQuery>){
    const [before,id]=decodeCursor(input.after);
    return withSession(this.database,actor,async db=>{
      const {rows}=await db.query<{id:string;sort_at:string}>(`WITH selected AS MATERIALIZED (
        SELECT c.* FROM messaging.conversations_overview c
        WHERE EXISTS (SELECT 1 FROM messaging.conversation_inboxes i WHERE i.conversation_id=c.id AND i.view_id=$1)
          AND ($2::text='' OR strpos(lower(c.contact_name),lower($2))>0)
          AND ($3::timestamptz IS NULL OR (c.last_message_at,c.id)<($3::timestamptz,$4::uuid))
        ORDER BY c.last_message_at DESC,c.id DESC LIMIT $5
      ) SELECT ${viewFields},c.last_message_at::text AS sort_at,${preview},coalesce(n.total,0) AS "messageCount"
        FROM selected c LEFT JOIN messaging.message_counts(ARRAY(SELECT id FROM selected ORDER BY last_message_at DESC,id DESC LIMIT $6)) n ON n.conversation_id=c.id
        ORDER BY c.last_message_at DESC,c.id DESC`,[input.viewId,input.search??'',before,id,listLimit+1,listLimit]);
      return page(rows,listLimit);
    },{readOnly:true});
  }

  history(actor:Actor,conversationId:string,input:z.infer<typeof MessagingHistoryQuery>){
    const [before,id]=decodeCursor(input.before);
    return withSession(this.database,actor,async db=>{
      const {rows}=await db.query<{id:string;sort_at:string}>(`SELECT ${messageFields},occurred_at::text AS sort_at FROM messaging.messages
        WHERE conversation_id=$1 AND status='active'
        AND EXISTS (SELECT 1 FROM messaging.conversations_overview c WHERE c.id=$1)
        AND ($2::timestamptz IS NULL OR (occurred_at,id)<($2::timestamptz,$3::uuid))
        ORDER BY occurred_at DESC,id DESC LIMIT $4`,[conversationId,before,id,historyLimit+1]);
      const result=page(rows,historyLimit);
      return {...result,rows:result.rows.reverse()};
    },{readOnly:true});
  }

  context(actor:Actor,conversationId:string){
    return withSession(this.database,actor,db=>this.contextIn(db,conversationId),{readOnly:true});
  }

  async briefing(actor:Actor,conversationId:string,requestId:string){
    const {context,history}=await withSession(this.database,actor,async db=>{
      const context=await this.contextIn(db,conversationId);
      if(!context.events.length&&!context.processes.length)return {context,history:[]};
      const {rows}=await db.query<{direction:string;body:string}>(`SELECT direction,left(body,380) AS body FROM messaging.messages
        WHERE conversation_id=$1 AND status='active' AND direction IN ('inbound','outbound')
        ORDER BY occurred_at DESC,id DESC LIMIT 10`,[conversationId]);
      return {context,history:rows.reverse()};
    },{readOnly:true});
    if(!this.provider||!this.audit)throw new ServiceError('integration_unavailable');
    return prepareMessagingBriefing(this.provider,this.audit,actor,requestId,context,history);
  }

  private async contextIn(db:RecordDatabase,conversationId:string){
      const {rows:[context]}=await db.query<MessagingContextData>(`SELECT
        CASE WHEN client.id IS NOT NULL THEN 'client' WHEN lead.id IS NOT NULL THEN 'lead'
          WHEN c.user_id IS NOT NULL THEN 'collaborator' ELSE NULL END AS link,
        coalesce((SELECT jsonb_agg(e ORDER BY e.occurred_at DESC,e.id)
          FROM (VALUES ('interaction'),('demand'),('document')) AS kinds(kind) CROSS JOIN LATERAL (
          SELECT t.id,t.event,t.occurred_at,t.title,t.body,t.pending,t.author,t.demands,t.details
          FROM context.timeline t WHERE t.person_document=coalesce(client.document,lead.cpf) AND t.status='active'
            AND t.event=kinds.kind ORDER BY t.occurred_at DESC,t.id LIMIT 4
        ) e),'[]') AS events,
        coalesce((SELECT jsonb_agg(p ORDER BY p."updatedAt" DESC,p.id) FROM (
          SELECT id,matter_type->>'name' AS action,stage->>'name' AS stage,activity->>'name' AS activity,
            situation->>'name' AS situation,coalesce(lawsuit_number,protocol_number) AS number,updated_at AS "updatedAt"
          FROM matters.cases_overview WHERE status='active' AND "client"->>'document'=coalesce(client.document,lead.cpf)
          ORDER BY updated_at DESC,id LIMIT 6
        ) p),'[]') AS processes
        FROM messaging.conversations_overview c
        LEFT JOIN customers.clients_overview client ON client.id=c.client_id AND client.status='active'
        LEFT JOIN customers.leads_overview lead ON lead.id=c.lead_id AND lead.status='active'
        WHERE c.id=$1`,[conversationId]);
      if(!context)throw new ServiceError('messaging_conversation_not_found',404);
      return context;
  }

  simulate(actor:Actor,input:z.infer<typeof MessagingSimulationBody>){
    return withSession(this.database,actor,async db=>{
      await this.lockMessage(db,input.id);
      const {rows:[existing]}=await db.query(`SELECT m.conversation_id,coalesce(m.direction='inbound' AND m.created_by=$2 AND m.body=$3
        AND c.contact_name=$4 AND t.queue_id=$5,false) AS same_request
        FROM messaging.messages m LEFT JOIN messaging.conversations_overview c ON c.id=m.conversation_id
        LEFT JOIN messaging.tickets t ON t.id=m.ticket_id WHERE m.id=$1`,[input.id,actor.id,input.body,input.name,input.queueId]);
      if(existing){
        if(!existing.same_request)throw new ServiceError('messaging_message_conflict',409);
        return this.summary(db,existing.conversation_id);
      }
      const {rows:[stage]}=await db.query<{id:string}>(`SELECT s.id FROM messaging.ticket_stages s JOIN messaging.queues q ON q.id=s.queue_id AND q.status='active'
        WHERE s.queue_id=$1 AND s.status='active' AND s.is_initial`,[input.queueId]);
      if(!stage)throw new ServiceError('messaging_queue_not_found',404);
      const key='simulated:'+input.queueId;
      await db.query(`INSERT INTO messaging.channels (name,provider,provider_channel_id,default_queue_id)
        VALUES ('WhatsApp de teste','simulated',$1,$2) ON CONFLICT (provider,provider_channel_id) DO NOTHING`,[key,input.queueId]);
      const {rows:[channel]}=await db.query<{id:string}>(`SELECT id FROM messaging.channels WHERE provider='simulated' AND provider_channel_id=$1 AND status='active'`,[key]);
      if(!channel)throw new ServiceError('messaging_channel_unavailable',409);
      const {rows:[contact]}=await db.query<{id:string}>('INSERT INTO messaging.contacts (display_name) VALUES ($1) RETURNING id',[input.name]);
      const {rows:[identity]}=await db.query<{id:string}>('INSERT INTO messaging.channel_contacts (channel_id,contact_id,provider_contact_id) VALUES ($1,$2,$3) RETURNING id',[channel.id,contact!.id,input.id]);
      const {rows:[conversation]}=await db.query<{id:string}>('INSERT INTO messaging.conversations (channel_contact_id) VALUES ($1) RETURNING id',[identity!.id]);
      const {rows:[ticket]}=await db.query<{id:string}>('INSERT INTO messaging.tickets (conversation_id,queue_id,stage_id) VALUES ($1,$2,$3) RETURNING id',[conversation!.id,input.queueId,stage.id]);
      await db.query('INSERT INTO messaging.ticket_progress (ticket_id,to_stage_id) VALUES ($1,$2)',[ticket!.id,stage.id]);
      await db.query(`INSERT INTO messaging.messages (id,conversation_id,ticket_id,direction,kind,body,provider_message_id)
        VALUES ($1,$2,$3,'inbound','text',$4,$5)`,[input.id,conversation!.id,ticket!.id,input.body,'simulated:'+input.id]);
      return this.summary(db,conversation!.id);
    });
  }

  async send(actor:Actor,conversationId:string,input:z.infer<typeof MessagingSendBody>){
    const result=await withSession(this.database,actor,async db=>{
      // Uma ida ao banco (a ~200 ms do backend): trava o id, confere o canal, grava e devolve a mensagem com o resumo da
      // conversa. A leitura do resumo não enxerga a linha recém-gravada, por isso soma a nova mensagem à contagem e à prévia.
      const {rows:[row]}=await db.query<{provider:string|null;message:Record<string,unknown>|null;conversation:Record<string,unknown>|null}>(`
        WITH guard AS MATERIALIZED (SELECT pg_advisory_xact_lock(hashtextextended('messaging:'||$1::text,0))),
        target AS MATERIALIZED (SELECT c.* FROM messaging.conversations_overview c CROSS JOIN guard WHERE c.id=$2::uuid),
        inserted AS (
          INSERT INTO messaging.messages (id,conversation_id,direction,kind,body,provider_message_id,delivery_status)
          SELECT $1::uuid,$2::uuid,'outbound','text',$3::text,CASE WHEN t.provider='simulated' THEN 'simulated:'||$1::text END,
            CASE WHEN t.provider='simulated' THEN 'delivered' ELSE 'queued' END
          FROM target t WHERE t.provider='simulated' OR (t.provider='twilio' AND $5::boolean)
          ON CONFLICT (id) DO NOTHING RETURNING *
        ),
        message AS (
          SELECT id,direction,body,occurred_at,delivery_status,delivery_code,true AS fresh FROM inserted
          UNION ALL
          SELECT id,direction,body,occurred_at,delivery_status,delivery_code,false FROM messaging.messages
          WHERE id=$1::uuid AND conversation_id=$2::uuid AND direction='outbound' AND body=$3::text AND created_by=$4::uuid
        )
        SELECT (SELECT provider FROM target) AS provider,
          (SELECT jsonb_build_object('id',m.id,'direction',m.direction,'body',m.body,'occurredAt',m.occurred_at,
            'deliveryStatus',m.delivery_status,'deliveryCode',m.delivery_code) FROM message m LIMIT 1) AS message,
          (SELECT jsonb_build_object('id',t.id,'contactName',t.contact_name,'channelName',t.channel_name,'provider',t.provider,
            'lastMessageAt',greatest(t.last_message_at,m.occurred_at),
            'preview',CASE WHEN m.fresh THEN left(m.body,160) ELSE (SELECT left(x.body,160) FROM messaging.messages x
              WHERE x.conversation_id=t.id AND x.status='active' ORDER BY x.occurred_at DESC,x.id DESC LIMIT 1) END,
            'messageCount',coalesce((SELECT n.total FROM messaging.message_counts(ARRAY[t.id]) n),0)+CASE WHEN m.fresh THEN 1 ELSE 0 END)
            FROM target t CROSS JOIN (SELECT * FROM message LIMIT 1) m) AS conversation`,
        [input.id,conversationId,input.body,actor.id,!!this.dispatch]);
      if(!row?.provider)throw new ServiceError('messaging_conversation_not_found',404);
      if(row.provider!=='simulated'&&(row.provider!=='twilio'||!this.dispatch))throw new ServiceError('messaging_channel_unavailable',409);
      if(!row.message||!row.conversation)throw new ServiceError('messaging_message_conflict',409);
      return {message:row.message as {deliveryStatus:string},conversation:row.conversation};
    });
    // Repetir o mesmo pedido entrega de novo ao worker o que ainda está em fila; a reserva no banco impede envio duplo.
    if(result.message.deliveryStatus==='queued')
      await this.dispatch!(input.id).catch(()=>{throw new ServiceError('messaging_dispatch_failed',503,'A fila de envio não respondeu.');});
    return result;
  }

  private lockMessage(db:RecordDatabase,id:string){
    return db.query(`SELECT pg_advisory_xact_lock(hashtextextended('messaging:'||$1,0))`,[id]);
  }

  private async summary(db:RecordDatabase,id:string){
    const {rows:[row]}=await db.query(`SELECT ${viewFields},${preview},coalesce(n.total,0) AS "messageCount"
      FROM messaging.conversations_overview c LEFT JOIN messaging.message_counts(ARRAY[$1::uuid]) n ON n.conversation_id=c.id WHERE c.id=$1`,[id]);
    return row;
  }
}
