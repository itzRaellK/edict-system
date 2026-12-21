-- Edict | schema tasks | grants
REVOKE ALL ON SCHEMA tasks FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON ALL TABLES IN SCHEMA tasks FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA tasks FROM PUBLIC, anon, authenticated, service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA tasks REVOKE ALL ON TABLES FROM PUBLIC, anon, authenticated, service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA tasks REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC, anon, authenticated, service_role;

GRANT USAGE ON SCHEMA tasks TO authenticated;
GRANT SELECT ON tasks.tasks_overview, tasks.task_type_options TO authenticated;
GRANT SELECT (id),
  INSERT (case_id,task_type_id,description,responsible_user_id,starts_on,due_on),
  UPDATE (description,responsible_user_id,starts_on,due_on,completed_at,status),
  DELETE ON tasks.tasks TO authenticated;
GRANT SELECT (id,task_id,user_id,status), INSERT (task_id,user_id), UPDATE (status) ON tasks.task_followers TO authenticated;
GRANT USAGE ON SCHEMA tasks TO edict_backend;
GRANT SELECT (id,case_id,task_type_id,description,responsible_user_id,pleading_id), UPDATE (pleading_id) ON tasks.tasks TO edict_backend;
GRANT SELECT (id,pleading_type_id,pleading_action) ON tasks.task_types TO edict_backend;
-- Exposto ao PostgREST: ALTER ROLE authenticator SET pgrst.db_schemas inclui tasks.
