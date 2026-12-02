REVOKE ALL ON SCHEMA nav FROM PUBLIC,anon,authenticated,service_role;
REVOKE ALL ON ALL TABLES IN SCHEMA nav FROM PUBLIC,anon,authenticated,service_role;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA nav FROM PUBLIC,anon,authenticated,service_role;

-- Pre-requisito global: papel tecnico next_backend provisionado separadamente.
GRANT USAGE ON SCHEMA nav TO next_backend;
GRANT SELECT,INSERT,UPDATE ON nav.conversations,nav.messages TO next_backend;
GRANT EXECUTE ON FUNCTION nav.log_movement() TO next_backend;
