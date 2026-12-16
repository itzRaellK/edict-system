-- Edict | schema messaging | projeções da sessão
CREATE VIEW messaging.inbox_views_overview WITH (security_barrier=true) AS
SELECT id,name,list_kind,sort_order FROM messaging.inbox_views
WHERE status='active' AND (SELECT allowed FROM users.session_access);

-- Conversa com o nome do cadastro vinculado (cliente, cliente convertido do lead, lead ou colaborador).
CREATE VIEW messaging.conversations_overview WITH (security_barrier=true) AS
SELECT c.id,c.last_message_at,ch.id AS channel_id,ch.name AS channel_name,ch.provider,
  coalesce(cl.name,lc.name,ld.name,u.name,p.display_name,cc.phone_digits,'Contato') AS contact_name,
  p.lead_id,p.client_id,p.user_id,
  p.id AS contact_id,cc.phone_digits,coalesce(cl.document,lc.document,ld.cpf) AS document,
  CASE WHEN cl.id IS NOT NULL OR lc.id IS NOT NULL THEN 'client' WHEN ld.id IS NOT NULL THEN 'lead'
    WHEN u.id IS NOT NULL THEN 'collaborator' END AS link
FROM messaging.conversations c
JOIN messaging.channel_contacts cc ON cc.id=c.channel_contact_id AND cc.status='active'
JOIN messaging.contacts p ON p.id=cc.contact_id AND p.status='active'
JOIN messaging.channels ch ON ch.id=cc.channel_id AND ch.status='active'
LEFT JOIN customers.clients cl ON cl.id=p.client_id AND cl.status='active'
LEFT JOIN customers.leads ld ON ld.id=p.lead_id AND ld.status='active'
LEFT JOIN customers.clients lc ON lc.lead_id=p.lead_id AND p.lead_id IS NOT NULL AND lc.status='active'
LEFT JOIN users.users u ON u.id=p.user_id AND u.status='active'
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
