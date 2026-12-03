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

GRANT SELECT,INSERT,UPDATE ON nav.folders TO next_backend;
GRANT SELECT ON nav.memories TO next_backend;
REVOKE INSERT,UPDATE ON nav.memories FROM next_backend;
GRANT SELECT ON nav.folders_overview,nav.memories_overview TO next_backend;
REVOKE ALL ON FUNCTION nav.guard_workspace_link() FROM PUBLIC,anon,authenticated,service_role;

REVOKE ALL ON FUNCTION nav.save_workspace(uuid,uuid,uuid,jsonb) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION nav.save_workspace(uuid,uuid,uuid,jsonb) TO next_backend;

REVOKE ALL ON FUNCTION nav.delete_conversations(uuid,uuid,uuid[]),nav.delete_folder(uuid,uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION nav.delete_conversations(uuid,uuid,uuid[]),nav.delete_folder(uuid,uuid,uuid) TO next_backend;

REVOKE ALL ON FUNCTION nav.save_memory(uuid,uuid,uuid,text,text,uuid,text,boolean),nav.set_memory_state(uuid,uuid,uuid,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION nav.save_memory(uuid,uuid,uuid,text,text,uuid,text,boolean),nav.set_memory_state(uuid,uuid,uuid,text) TO next_backend;

REVOKE ALL ON FUNCTION nav.register_document_run(uuid,uuid,uuid,uuid,text,uuid[]) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION nav.register_document_run(uuid,uuid,uuid,uuid,text,uuid[]) TO next_backend;

REVOKE ALL ON nav.trainings,nav.skills,nav.trainings_overview FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT ON nav.trainings,nav.skills,nav.trainings_overview TO next_backend;
REVOKE ALL ON FUNCTION nav.save_training(uuid,uuid,uuid,uuid,jsonb,jsonb,jsonb),nav.edit_skill(uuid,uuid,uuid,text,text,text),nav.publish_training(uuid,uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION nav.save_training(uuid,uuid,uuid,uuid,jsonb,jsonb,jsonb),nav.edit_skill(uuid,uuid,uuid,text,text,text),nav.publish_training(uuid,uuid,uuid) TO next_backend;

REVOKE ALL ON FUNCTION nav.revise_training(uuid,uuid,uuid,jsonb,jsonb) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION nav.revise_training(uuid,uuid,uuid,jsonb,jsonb) TO next_backend;

-- A capacidade do chat efetiva uma proposta anterior e conclui o turno atomicamente.
REVOKE ALL ON FUNCTION nav.finish_knowledge_run(uuid,uuid,uuid,uuid,jsonb,jsonb) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION nav.finish_knowledge_run(uuid,uuid,uuid,uuid,jsonb,jsonb) TO next_backend;

REVOKE ALL ON FUNCTION nav.edit_knowledge(uuid,uuid,text,uuid,text,text,timestamptz) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION nav.edit_knowledge(uuid,uuid,text,uuid,text,text,timestamptz) TO next_backend;
REVOKE ALL ON nav.skills_overview FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT ON nav.skills_overview TO next_backend;
REVOKE ALL ON FUNCTION nav.create_knowledge(uuid,uuid,text,uuid,text,text,jsonb,jsonb,uuid),nav.remove_knowledge(uuid,uuid,text,uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION nav.create_knowledge(uuid,uuid,text,uuid,text,text,jsonb,jsonb,uuid),nav.remove_knowledge(uuid,uuid,text,uuid) TO next_backend;
