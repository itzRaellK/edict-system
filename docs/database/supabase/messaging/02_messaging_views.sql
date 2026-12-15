-- Edict | schema messaging | projeções da sessão
CREATE VIEW messaging.inbox_views_overview WITH (security_barrier=true) AS
SELECT id,name,list_kind,sort_order FROM messaging.inbox_views
WHERE status='active' AND (SELECT allowed FROM users.session_access);

CREATE VIEW messaging.conversations_overview WITH (security_barrier=true) AS
SELECT c.id,c.last_message_at,ch.id AS channel_id,ch.name AS channel_name,ch.provider,
  coalesce(p.display_name,cc.phone_digits,'Contato') AS contact_name,
  p.lead_id,p.client_id,p.user_id
FROM messaging.conversations c
JOIN messaging.channel_contacts cc ON cc.id=c.channel_contact_id AND cc.status='active'
JOIN messaging.contacts p ON p.id=cc.contact_id AND p.status='active'
JOIN messaging.channels ch ON ch.id=cc.channel_id AND ch.status='active'
WHERE c.status='active' AND (SELECT allowed FROM users.session_access);

CREATE VIEW messaging.conversation_inboxes WITH (security_barrier=true) AS
SELECT t.conversation_id,v.id AS view_id
FROM messaging.tickets t
JOIN messaging.inbox_view_queues q ON q.queue_id=t.queue_id AND q.status='active'
JOIN messaging.inbox_views_overview v ON v.id=q.view_id
WHERE t.status='active'
UNION ALL
SELECT t.conversation_id,v.id AS view_id
FROM messaging.tickets t
JOIN messaging.ticket_progress p ON p.ticket_id=t.id AND p.from_stage_id IS NULL AND p.status='active'
JOIN messaging.ticket_stages s ON s.id=p.to_stage_id
JOIN messaging.inbox_view_queues q ON q.queue_id=s.queue_id AND q.status='active'
JOIN messaging.inbox_views_overview v ON v.id=q.view_id AND v.list_kind='commercial'
WHERE t.status='active';
