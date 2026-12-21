-- Edict | schema tasks | grants
REVOKE ALL ON SCHEMA tasks FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON ALL TABLES IN SCHEMA tasks FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA tasks FROM PUBLIC, anon, authenticated, service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA tasks REVOKE ALL ON TABLES FROM PUBLIC, anon, authenticated, service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA tasks REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC, anon, authenticated, service_role;

GRANT USAGE ON SCHEMA tasks TO authenticated;
GRANT SELECT ON tasks.tasks_overview TO authenticated;
GRANT SELECT (id),
  INSERT (case_id,description,responsible_user_id,starts_on,due_on),
  UPDATE (description,responsible_user_id,starts_on,due_on,completed_at,status),
  DELETE ON tasks.tasks TO authenticated;
GRANT SELECT (id,task_id,user_id,status), INSERT (task_id,user_id), UPDATE (status) ON tasks.task_followers TO authenticated;
-- Exposto ao PostgREST: ALTER ROLE authenticator SET pgrst.db_schemas inclui tasks.
