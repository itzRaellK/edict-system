REVOKE ALL ON SCHEMA sophia FROM PUBLIC,anon,authenticated,service_role;
REVOKE ALL ON ALL TABLES IN SCHEMA sophia FROM PUBLIC,anon,authenticated,service_role;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA sophia FROM PUBLIC,anon,authenticated,service_role;

-- Pre-requisito global: papel tecnico edict_backend provisionado separadamente.
GRANT USAGE ON SCHEMA sophia TO edict_backend;
GRANT SELECT,INSERT,UPDATE ON sophia.conversations,sophia.messages TO edict_backend;
GRANT EXECUTE ON FUNCTION sophia.log_movement() TO edict_backend;


-- Funcoes agrupadas: sem EXECUTE para clientes ou acesso publico por UUID.
REVOKE ALL ON FUNCTION sophia.register_run(uuid,uuid,uuid,uuid,text),sophia.prepare_run(uuid,uuid,uuid,uuid,integer),
  sophia.finish_run(uuid,uuid,uuid,uuid,jsonb),sophia.fail_run(uuid,uuid,uuid,uuid,text,text),sophia.get_run_result(uuid,uuid,uuid,uuid),
  sophia.save_run_summary(uuid,uuid,uuid,text,integer,integer) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION sophia.register_run(uuid,uuid,uuid,uuid,text),sophia.prepare_run(uuid,uuid,uuid,uuid,integer),
  sophia.finish_run(uuid,uuid,uuid,uuid,jsonb),sophia.fail_run(uuid,uuid,uuid,uuid,text,text),sophia.get_run_result(uuid,uuid,uuid,uuid),
  sophia.save_run_summary(uuid,uuid,uuid,text,integer,integer) TO edict_backend;

GRANT SELECT,INSERT,UPDATE ON sophia.folders TO edict_backend;
GRANT SELECT ON sophia.memories TO edict_backend;
REVOKE INSERT,UPDATE ON sophia.memories FROM edict_backend;
GRANT SELECT ON sophia.folders_overview,sophia.memories_overview TO edict_backend;
REVOKE ALL ON FUNCTION sophia.guard_workspace_link() FROM PUBLIC,anon,authenticated,service_role;

REVOKE ALL ON FUNCTION sophia.save_workspace(uuid,uuid,uuid,jsonb) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION sophia.save_workspace(uuid,uuid,uuid,jsonb) TO edict_backend;

REVOKE ALL ON FUNCTION sophia.delete_conversations(uuid,uuid,uuid[]),sophia.delete_folder(uuid,uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION sophia.delete_conversations(uuid,uuid,uuid[]),sophia.delete_folder(uuid,uuid,uuid) TO edict_backend;

REVOKE ALL ON FUNCTION sophia.save_memory(uuid,uuid,uuid,text,text,uuid,text,boolean),sophia.set_memory_state(uuid,uuid,uuid,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION sophia.save_memory(uuid,uuid,uuid,text,text,uuid,text,boolean),sophia.set_memory_state(uuid,uuid,uuid,text) TO edict_backend;

REVOKE ALL ON FUNCTION sophia.register_document_run(uuid,uuid,uuid,uuid,text,uuid[]) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION sophia.register_document_run(uuid,uuid,uuid,uuid,text,uuid[]) TO edict_backend;

REVOKE ALL ON sophia.trainings,sophia.skills,sophia.trainings_overview FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT ON sophia.trainings,sophia.skills,sophia.trainings_overview TO edict_backend;
REVOKE ALL ON FUNCTION sophia.save_training(uuid,uuid,uuid,uuid,jsonb,jsonb,jsonb),sophia.edit_skill(uuid,uuid,uuid,text,text,text),sophia.publish_training(uuid,uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION sophia.save_training(uuid,uuid,uuid,uuid,jsonb,jsonb,jsonb),sophia.edit_skill(uuid,uuid,uuid,text,text,text),sophia.publish_training(uuid,uuid,uuid) TO edict_backend;

REVOKE ALL ON FUNCTION sophia.revise_training(uuid,uuid,uuid,jsonb,jsonb) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION sophia.revise_training(uuid,uuid,uuid,jsonb,jsonb) TO edict_backend;

-- A capacidade do chat efetiva uma proposta anterior e conclui o turno atomicamente.
REVOKE ALL ON FUNCTION sophia.finish_knowledge_run(uuid,uuid,uuid,uuid,jsonb,jsonb) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION sophia.finish_knowledge_run(uuid,uuid,uuid,uuid,jsonb,jsonb) TO edict_backend;

REVOKE ALL ON FUNCTION sophia.edit_knowledge(uuid,uuid,text,uuid,text,text,timestamptz) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION sophia.edit_knowledge(uuid,uuid,text,uuid,text,text,timestamptz) TO edict_backend;
REVOKE ALL ON sophia.skills_overview FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT ON sophia.skills_overview TO edict_backend;
REVOKE ALL ON FUNCTION sophia.create_knowledge(uuid,uuid,text,uuid,text,text,jsonb,jsonb,uuid),sophia.remove_knowledge(uuid,uuid,text,uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION sophia.create_knowledge(uuid,uuid,text,uuid,text,text,jsonb,jsonb,uuid),sophia.remove_knowledge(uuid,uuid,text,uuid) TO edict_backend;

-- Pedidos em paralelo (07/12/2026): ajudantes chamados pelas funcoes do ciclo e cancelamento pedido pela pessoa.
REVOKE ALL ON FUNCTION sophia.has_pending(uuid),sophia.require_running(uuid,uuid),sophia.claim_request_slot(uuid,uuid,uuid),sophia.cancel_run(uuid,uuid,uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION sophia.has_pending(uuid),sophia.require_running(uuid,uuid),sophia.claim_request_slot(uuid,uuid,uuid),sophia.cancel_run(uuid,uuid,uuid,uuid) TO edict_backend;
REVOKE ALL ON FUNCTION sophia.register_processing_run(uuid,uuid,uuid,uuid,text,uuid[]) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION sophia.register_processing_run(uuid,uuid,uuid,uuid,text,uuid[]) TO edict_backend;
