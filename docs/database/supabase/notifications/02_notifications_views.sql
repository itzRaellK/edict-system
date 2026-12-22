-- Edict | schema notifications | views
-- Cada pessoa ve so os proprios avisos, do mais recente.
CREATE VIEW notifications.my_notifications WITH (security_invoker=false,security_barrier=true) AS
SELECT n.id,n.kind,n.title,n.subject,n.detail,n.note,n.link,n.read_at,n.created_at
FROM notifications.notifications n
WHERE n.status='active' AND n.user_id=(SELECT users.current_actor_id());
