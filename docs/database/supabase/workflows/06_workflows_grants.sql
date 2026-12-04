REVOKE ALL ON SCHEMA workflows FROM PUBLIC,anon,authenticated,service_role;
REVOKE ALL ON ALL TABLES IN SCHEMA workflows FROM PUBLIC,anon,authenticated,service_role,next_backend;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA workflows FROM PUBLIC,anon,authenticated,service_role,next_backend;
GRANT USAGE ON SCHEMA workflows TO next_backend;
GRANT EXECUTE ON FUNCTION workflows.open_context(uuid,uuid,uuid),workflows.read_context(uuid,uuid,uuid),
  workflows.append_context(uuid,uuid,uuid,integer,jsonb) TO next_backend;
