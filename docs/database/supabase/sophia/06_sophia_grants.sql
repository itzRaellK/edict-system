REVOKE ALL ON SCHEMA sophia FROM PUBLIC,anon,authenticated,service_role;
REVOKE ALL ON ALL TABLES IN SCHEMA sophia FROM PUBLIC,anon,authenticated,service_role;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA sophia FROM PUBLIC,anon,authenticated,service_role;

-- Pre-requisito global: papel tecnico edict_backend provisionado separadamente.
GRANT USAGE ON SCHEMA sophia TO edict_backend;
GRANT SELECT,INSERT,UPDATE ON sophia.conversations,sophia.messages TO edict_backend;
GRANT EXECUTE ON FUNCTION sophia.log_movement() TO edict_backend;


-- Funcoes agrupadas: sem EXECUTE para clientes ou acesso publico por UUID.
REVOKE ALL ON FUNCTION sophia.register_run(uuid,uuid,uuid,uuid,text),sophia.prepare_run(uuid,uuid,uuid,uuid,integer,uuid),
  sophia.finish_run(uuid,uuid,uuid,uuid,jsonb,uuid),sophia.fail_run(uuid,uuid,uuid,uuid,text,text,uuid),sophia.get_run_result(uuid,uuid,uuid,uuid),
  sophia.save_run_summary(uuid,uuid,uuid,text,integer,integer) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION sophia.register_run(uuid,uuid,uuid,uuid,text),sophia.prepare_run(uuid,uuid,uuid,uuid,integer,uuid),
  sophia.finish_run(uuid,uuid,uuid,uuid,jsonb,uuid),sophia.fail_run(uuid,uuid,uuid,uuid,text,text,uuid),sophia.get_run_result(uuid,uuid,uuid,uuid),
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

REVOKE ALL ON sophia.trainings,sophia.trainings_overview FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT ON sophia.trainings,sophia.trainings_overview TO edict_backend;
-- A capacidade do chat efetiva uma proposta anterior e conclui o turno atomicamente.
REVOKE ALL ON FUNCTION sophia.finish_knowledge_run(uuid,uuid,uuid,uuid,jsonb,jsonb,uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION sophia.finish_knowledge_run(uuid,uuid,uuid,uuid,jsonb,jsonb,uuid) TO edict_backend;

REVOKE ALL ON FUNCTION sophia.create_training(uuid,uuid,uuid,text,uuid[],uuid),sophia.edit_training(uuid,uuid,uuid,text,timestamptz),sophia.remove_training(uuid,uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION sophia.create_training(uuid,uuid,uuid,text,uuid[],uuid),sophia.edit_training(uuid,uuid,uuid,text,timestamptz),sophia.remove_training(uuid,uuid,uuid) TO edict_backend;

-- Pedidos em paralelo (07/12/2026): ajudantes chamados pelas funcoes do ciclo e cancelamento pedido pela pessoa.
REVOKE ALL ON FUNCTION sophia.has_pending(uuid),sophia.require_running(uuid,uuid,uuid),sophia.claim_request_slot(uuid,uuid,uuid),sophia.cancel_run(uuid,uuid,uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION sophia.has_pending(uuid),sophia.require_running(uuid,uuid,uuid),sophia.claim_request_slot(uuid,uuid,uuid),sophia.cancel_run(uuid,uuid,uuid,uuid) TO edict_backend;
REVOKE ALL ON FUNCTION sophia.register_processing_run(uuid,uuid,uuid,uuid,text,uuid[]) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION sophia.register_processing_run(uuid,uuid,uuid,uuid,text,uuid[]) TO edict_backend;

-- Pedidos de peca: o backend registra a ligacao e marca o aviso.
GRANT SELECT, INSERT (conversation_id,request_id,generation_id), UPDATE (notified_at,status) ON sophia.pleading_requests TO edict_backend;

REVOKE ALL ON FUNCTION sophia.save_knowledge_context(uuid,uuid,text,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION sophia.save_knowledge_context(uuid,uuid,text,text) TO edict_backend;

REVOKE ALL ON sophia.instructions FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT,INSERT(id,notes),UPDATE(notes,status) ON sophia.instructions TO edict_backend;

-- Fase 3 (23/12/2026): marca do modelo, nova tentativa e varredura, só para o backend.
REVOKE ALL ON FUNCTION sophia.mark_model_started(uuid,uuid,uuid,uuid,uuid),sophia.claim_retry(uuid,uuid,uuid,uuid),sophia.sweep_expired_runs(integer) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION sophia.mark_model_started(uuid,uuid,uuid,uuid,uuid),sophia.claim_retry(uuid,uuid,uuid,uuid),sophia.sweep_expired_runs(integer) TO edict_backend;
