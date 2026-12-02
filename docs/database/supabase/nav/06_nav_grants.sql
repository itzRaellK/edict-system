REVOKE ALL ON SCHEMA nav FROM PUBLIC,anon,authenticated,service_role;
REVOKE ALL ON ALL TABLES IN SCHEMA nav FROM PUBLIC,anon,authenticated,service_role;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA nav FROM PUBLIC,anon,authenticated,service_role;

-- Pre-requisito global: papel tecnico next_backend provisionado separadamente.
GRANT USAGE ON SCHEMA nav TO next_backend;
GRANT SELECT,INSERT,UPDATE ON nav.conversations,nav.messages TO next_backend;
GRANT EXECUTE ON FUNCTION nav.log_movement() TO next_backend;


-- Funcoes agrupadas: sem EXECUTE para clientes ou acesso publico por UUID.
REVOKE ALL ON FUNCTION nav.register_run(uuid,uuid,uuid,uuid,text),nav.prepare_run(uuid,uuid,uuid,uuid,integer),
  nav.finish_run(uuid,uuid,uuid,uuid,jsonb),nav.fail_run(uuid,uuid,uuid,uuid),nav.get_run_result(uuid,uuid,uuid,uuid),
  nav.save_run_summary(uuid,uuid,uuid,text,integer,integer) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION nav.register_run(uuid,uuid,uuid,uuid,text),nav.prepare_run(uuid,uuid,uuid,uuid,integer),
  nav.finish_run(uuid,uuid,uuid,uuid,jsonb),nav.fail_run(uuid,uuid,uuid,uuid),nav.get_run_result(uuid,uuid,uuid,uuid),
  nav.save_run_summary(uuid,uuid,uuid,text,integer,integer) TO next_backend;
