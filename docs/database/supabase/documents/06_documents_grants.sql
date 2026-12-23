REVOKE ALL ON SCHEMA documents FROM PUBLIC,anon,authenticated,service_role;
REVOKE ALL ON ALL TABLES IN SCHEMA documents FROM PUBLIC,anon,authenticated,service_role;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA documents FROM PUBLIC,anon,authenticated,service_role;
GRANT USAGE ON SCHEMA documents,extensions TO edict_backend;
GRANT SELECT ON ALL TABLES IN SCHEMA documents TO edict_backend;
GRANT EXECUTE ON FUNCTION documents.save_upload(uuid,uuid,uuid,text,text,bigint,text,text,text),
  documents.claim_processing(uuid,uuid,uuid,uuid),documents.finish_processing(uuid,uuid,uuid,uuid,jsonb,jsonb) TO edict_backend;

GRANT EXECUTE ON FUNCTION documents.save_chat_upload(uuid,uuid,uuid,uuid,text,text,bigint,text,text,text) TO edict_backend;

REVOKE ALL ON FUNCTION documents.archive_chat_document(uuid,uuid,uuid,uuid,uuid,text,text,text,jsonb) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION documents.archive_chat_document(uuid,uuid,uuid,uuid,uuid,text,text,text,jsonb) TO edict_backend;

REVOKE ALL ON FUNCTION documents.claim_knowledge_cleanup(integer),documents.finish_knowledge_cleanup(uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION documents.claim_knowledge_cleanup(integer),documents.finish_knowledge_cleanup(uuid) TO edict_backend;

-- Documentos de clientes e pastas de processos (05/12/2026).
GRANT USAGE ON SCHEMA documents TO authenticated;
REVOKE ALL ON documents.case_documents FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON documents.client_documents, documents.case_references, matters.client_cases FROM PUBLIC, anon, service_role;
GRANT SELECT ON documents.client_documents, documents.case_references, matters.client_cases TO authenticated;
-- As pecas leem tambem os documentos referenciados no processo.
GRANT SELECT ON documents.case_references TO edict_backend;
REVOKE ALL ON FUNCTION documents.client_document_row(uuid), documents.check_case_document(),
  documents.client_actor(uuid,uuid), documents.plan_client_document(uuid,uuid,uuid,text,uuid,text,text,uuid),
  documents.save_client_document(uuid,uuid,uuid,uuid,text,uuid,text,text,text,text,bigint,text,text,uuid),
  documents.client_document_file(uuid,uuid,uuid), documents.delete_client_document(uuid,uuid,uuid) FROM PUBLIC, anon, authenticated, service_role;
GRANT USAGE ON SCHEMA documents TO edict_backend;
GRANT EXECUTE ON FUNCTION documents.plan_client_document(uuid,uuid,uuid,text,uuid,text,text,uuid),
  documents.save_client_document(uuid,uuid,uuid,uuid,text,uuid,text,text,text,text,bigint,text,text,uuid),
  documents.client_document_file(uuid,uuid,uuid), documents.delete_client_document(uuid,uuid,uuid) TO edict_backend;
-- Exposto ao PostgREST: ALTER ROLE authenticator SET pgrst.db_schemas inclui documents.

-- Renomear e trocar de pasta (05/12/2026).
REVOKE ALL ON FUNCTION documents.client_document_key(uuid,text,uuid,text,text,uuid,uuid),
  documents.plan_client_document_change(uuid,uuid,uuid,text,uuid,text,uuid),
  documents.apply_client_document_change(uuid,uuid,uuid,text,text,text,text,uuid,text,text,uuid) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION documents.plan_client_document_change(uuid,uuid,uuid,text,uuid,text,uuid),
  documents.apply_client_document_change(uuid,uuid,uuid,text,text,text,text,uuid,text,text,uuid) TO edict_backend;

-- Miniaturas (05/12/2026).
REVOKE ALL ON FUNCTION documents.set_client_document_thumbnail(uuid,uuid,uuid,text) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION documents.set_client_document_thumbnail(uuid,uuid,uuid,text) TO edict_backend;

REVOKE ALL ON FUNCTION documents.find_client_by_document(uuid,uuid,text) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION documents.find_client_by_document(uuid,uuid,text) TO edict_backend;
REVOKE ALL ON FUNCTION documents.find_clients_by_name(uuid,uuid,text) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION documents.find_clients_by_name(uuid,uuid,text) TO edict_backend;

-- Escrita direta do vinculo documento-processo (06/12/2026).
GRANT USAGE ON SCHEMA documents TO authenticated;
GRANT SELECT (id,case_id,document_id,status), INSERT (case_id,document_id), UPDATE (status) ON documents.case_documents TO authenticated;

-- Pastas do Financeiro (21/12/2026).
REVOKE ALL ON documents.folders FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON documents.client_folders FROM PUBLIC, anon, service_role;
REVOKE ALL ON FUNCTION documents.check_folder() FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON documents.client_folders TO authenticated, edict_backend;
GRANT SELECT (id), INSERT (client_id,case_id,name), UPDATE (name), DELETE ON documents.folders TO authenticated;
GRANT SELECT, INSERT (client_id,case_id,name) ON documents.folders TO edict_backend;

REVOKE ALL ON documents.knowledge_documents FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT ON documents.knowledge_documents TO edict_backend;
REVOKE ALL ON FUNCTION documents.knowledge_in_use(uuid),documents.knowledge_hash(uuid,uuid),documents.lock_knowledge_record(uuid,uuid),
  documents.save_knowledge_upload(uuid,uuid,uuid,uuid,uuid,text,text,bigint,text,text,text,uuid),
  documents.remove_knowledge_document(uuid,uuid,uuid,uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION documents.knowledge_hash(uuid,uuid),
  documents.save_knowledge_upload(uuid,uuid,uuid,uuid,uuid,text,text,bigint,text,text,text,uuid),
  documents.remove_knowledge_document(uuid,uuid,uuid,uuid,uuid) TO edict_backend;

-- ===== Catalogo de tipos de documento (aplicado em 23/12/2026) =====
-- Escrita direta por coluna na sessao de quem edita; o backend so le o catalogo ativo com a versao.
GRANT SELECT (id), INSERT (name,description), UPDATE (name,description,status), DELETE ON documents.document_types TO authenticated;
GRANT SELECT (id), INSERT (type_id,alias), UPDATE (alias,status), DELETE ON documents.document_type_aliases TO authenticated;
GRANT SELECT (id), INSERT (type_id,phrase,place), UPDATE (phrase,place,status), DELETE ON documents.document_type_markers TO authenticated;
GRANT SELECT (id), INSERT (type_id,category,title_pattern,review_back_side,review_valid_days),
  UPDATE (category,title_pattern,review_back_side,review_valid_days,status), DELETE ON documents.document_type_settings TO authenticated;
GRANT SELECT ON documents.document_types_overview, documents.document_type_history TO authenticated;
GRANT SELECT ON documents.document_catalog TO edict_backend;
GRANT EXECUTE ON FUNCTION documents.plain_name(text), documents.valid_title_pattern(text) TO authenticated, edict_backend;
GRANT EXECUTE ON FUNCTION documents.save_document_type(uuid,uuid,jsonb,jsonb) TO authenticated;
