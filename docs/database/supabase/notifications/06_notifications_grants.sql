-- Edict | schema notifications | grants
REVOKE ALL ON SCHEMA notifications FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON ALL TABLES IN SCHEMA notifications FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA notifications FROM PUBLIC, anon, authenticated, service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA notifications REVOKE ALL ON TABLES FROM PUBLIC, anon, authenticated, service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA notifications REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC, anon, authenticated, service_role;

-- Desktop: le pela view, conta por RPC e marca como lido (so read_at). Exposto ao PostgREST: pgrst.db_schemas inclui notifications.
GRANT USAGE ON SCHEMA notifications TO authenticated;
GRANT SELECT ON notifications.my_notifications TO authenticated;
GRANT EXECUTE ON FUNCTION notifications.unread_count() TO authenticated;
GRANT SELECT (id,user_id), UPDATE (read_at) ON notifications.notifications TO authenticated;

-- Backend: grava os avisos.
GRANT USAGE ON SCHEMA notifications TO edict_backend;
GRANT INSERT (user_id,kind,title,subject,detail,note,link) ON notifications.notifications TO edict_backend;
