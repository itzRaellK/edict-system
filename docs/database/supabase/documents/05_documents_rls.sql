-- O acervo não é exposto aos clientes pela Data API.
ALTER TABLE documents.documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE documents.sections ENABLE ROW LEVEL SECURITY;
ALTER TABLE documents.message_documents ENABLE ROW LEVEL SECURITY;
CREATE POLICY backend_read ON documents.documents FOR SELECT TO edict_backend USING(true);
CREATE POLICY backend_read ON documents.sections FOR SELECT TO edict_backend USING(true);
CREATE POLICY backend_read ON documents.message_documents FOR SELECT TO edict_backend USING(true);
ALTER TABLE documents.case_documents ENABLE ROW LEVEL SECURITY;

-- Escrita direta (06/12/2026): usuario logado e ativo.
CREATE POLICY session_select ON documents.case_documents FOR SELECT TO authenticated USING ((SELECT users.current_actor_id()) IS NOT NULL);
CREATE POLICY session_insert ON documents.case_documents FOR INSERT TO authenticated WITH CHECK ((SELECT users.current_actor_id()) IS NOT NULL);
CREATE POLICY session_update ON documents.case_documents FOR UPDATE TO authenticated USING ((SELECT users.current_actor_id()) IS NOT NULL) WITH CHECK ((SELECT users.current_actor_id()) IS NOT NULL);

-- Pastas do Financeiro: escrita direta pela tela e pelo backend na sessao da pessoa.
ALTER TABLE documents.folders ENABLE ROW LEVEL SECURITY;
CREATE POLICY session_access ON documents.folders FOR ALL TO authenticated, edict_backend USING ((SELECT users.current_actor_id()) IS NOT NULL) WITH CHECK ((SELECT users.current_actor_id()) IS NOT NULL);

-- Arquivos de referencia: leitura do backend; escrita so pelas funcoes do executor.
ALTER TABLE documents.knowledge_documents ENABLE ROW LEVEL SECURITY;
CREATE POLICY backend_read ON documents.knowledge_documents FOR SELECT TO edict_backend USING(true);

-- ===== Catalogo de tipos de documento (PROPOSTA, NAO APLICADA) =====
-- Qualquer usuario ativo le e edita (decisao do usuario, sem permissoes); exclusoes geram audit pelo trigger.
ALTER TABLE documents.document_types ENABLE ROW LEVEL SECURITY;
ALTER TABLE documents.document_type_aliases ENABLE ROW LEVEL SECURITY;
ALTER TABLE documents.document_type_markers ENABLE ROW LEVEL SECURITY;
ALTER TABLE documents.document_type_settings ENABLE ROW LEVEL SECURITY;
CREATE POLICY session_select ON documents.document_types FOR SELECT TO authenticated USING ((SELECT users.current_actor_id()) IS NOT NULL);
CREATE POLICY session_insert ON documents.document_types FOR INSERT TO authenticated WITH CHECK ((SELECT users.current_actor_id()) IS NOT NULL);
CREATE POLICY session_update ON documents.document_types FOR UPDATE TO authenticated USING ((SELECT users.current_actor_id()) IS NOT NULL) WITH CHECK ((SELECT users.current_actor_id()) IS NOT NULL);
CREATE POLICY session_delete ON documents.document_types FOR DELETE TO authenticated USING ((SELECT users.current_actor_id()) IS NOT NULL);
CREATE POLICY session_select ON documents.document_type_aliases FOR SELECT TO authenticated USING ((SELECT users.current_actor_id()) IS NOT NULL);
CREATE POLICY session_insert ON documents.document_type_aliases FOR INSERT TO authenticated WITH CHECK ((SELECT users.current_actor_id()) IS NOT NULL);
CREATE POLICY session_update ON documents.document_type_aliases FOR UPDATE TO authenticated USING ((SELECT users.current_actor_id()) IS NOT NULL) WITH CHECK ((SELECT users.current_actor_id()) IS NOT NULL);
CREATE POLICY session_delete ON documents.document_type_aliases FOR DELETE TO authenticated USING ((SELECT users.current_actor_id()) IS NOT NULL);
CREATE POLICY session_select ON documents.document_type_markers FOR SELECT TO authenticated USING ((SELECT users.current_actor_id()) IS NOT NULL);
CREATE POLICY session_insert ON documents.document_type_markers FOR INSERT TO authenticated WITH CHECK ((SELECT users.current_actor_id()) IS NOT NULL);
CREATE POLICY session_update ON documents.document_type_markers FOR UPDATE TO authenticated USING ((SELECT users.current_actor_id()) IS NOT NULL) WITH CHECK ((SELECT users.current_actor_id()) IS NOT NULL);
CREATE POLICY session_delete ON documents.document_type_markers FOR DELETE TO authenticated USING ((SELECT users.current_actor_id()) IS NOT NULL);
CREATE POLICY session_select ON documents.document_type_settings FOR SELECT TO authenticated USING ((SELECT users.current_actor_id()) IS NOT NULL);
CREATE POLICY session_insert ON documents.document_type_settings FOR INSERT TO authenticated WITH CHECK ((SELECT users.current_actor_id()) IS NOT NULL);
CREATE POLICY session_update ON documents.document_type_settings FOR UPDATE TO authenticated USING ((SELECT users.current_actor_id()) IS NOT NULL) WITH CHECK ((SELECT users.current_actor_id()) IS NOT NULL);
CREATE POLICY session_delete ON documents.document_type_settings FOR DELETE TO authenticated USING ((SELECT users.current_actor_id()) IS NOT NULL);
