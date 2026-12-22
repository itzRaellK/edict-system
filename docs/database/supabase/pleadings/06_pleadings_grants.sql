-- Edict | schema pleadings | grants
REVOKE ALL ON SCHEMA pleadings FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON ALL TABLES IN SCHEMA pleadings FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA pleadings FROM PUBLIC, anon, authenticated, service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA pleadings REVOKE ALL ON TABLES FROM PUBLIC, anon, authenticated, service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA pleadings REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC, anon, authenticated, service_role;

GRANT USAGE ON SCHEMA pleadings TO authenticated, edict_backend;
GRANT SELECT ON pleadings.pleading_types_overview, pleadings.signatures_overview, pleadings.pleadings_overview,
  pleadings.pending_items_overview TO authenticated, edict_backend;

-- Configuracao e conferencia: escrita direta pelo app.
GRANT SELECT (id), INSERT (name), UPDATE (name,status), DELETE ON pleadings.pleading_types TO authenticated;
GRANT SELECT (id), INSERT (pleading_type_id,line,position,user_id,name,oab), UPDATE (line,position,user_id,name,oab,status), DELETE ON pleadings.signatures TO authenticated;
GRANT SELECT (id), INSERT (case_id,pleading_type_id,responsible_user_id,instructions),
  UPDATE (responsible_user_id,instructions,status) ON pleadings.pleadings TO authenticated;
GRANT SELECT (id), UPDATE (resolved_at) ON pleadings.pending_items TO authenticated;

-- Arquivos, execucoes e conclusao: so o backend; rascunhos no volume local.
GRANT SELECT ON pleadings.pleading_signatures TO edict_backend;
GRANT SELECT ON pleadings.local_draft_files TO edict_backend;
GRANT SELECT ON ALL TABLES IN SCHEMA pleadings TO edict_backend;
GRANT INSERT (pleading_type_id,number,storage_key,file_id,sha256) ON pleadings.pleading_bases TO edict_backend;
GRANT INSERT (id,pleading_id,kind,pleading_base_id,base_draft_id,instructions,conversation_id,requested_by), UPDATE (state,run_until,finished_at,error_code) ON pleadings.generations TO edict_backend;
GRANT INSERT (generation_id,position,training_id,title,content) ON pleadings.generation_trainings TO edict_backend;
GRANT INSERT (generation_id,precedent_id,cited) ON pleadings.generation_precedents TO edict_backend;
GRANT INSERT (id,pleading_id,number,origin,generation_id,storage_key,file_id,sha256) ON pleadings.drafts TO edict_backend;
GRANT UPDATE (number,origin,generation_id,storage_key,file_id,sha256), DELETE ON pleadings.drafts TO edict_backend;
GRANT USAGE ON SEQUENCE pleadings.draft_revision TO edict_backend;
GRANT INSERT (generation_id,region,block,document_id,page) ON pleadings.generation_sources TO edict_backend;
GRANT INSERT (pleading_id,generation_id,origin,description) ON pleadings.pending_items TO edict_backend;
GRANT INSERT (id,case_id,pleading_type_id,responsible_user_id,instructions), UPDATE (concluded_at,concluded_by,document_id), DELETE ON pleadings.pleadings TO edict_backend;
-- Novo rascunho tira da lista o que nao foi resolvido no anterior.
GRANT UPDATE (resolved_at,status) ON pleadings.pending_items TO edict_backend;
