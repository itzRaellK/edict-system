-- Edict | schema ai | rls
-- Precos: escrita direta por usuario logado e ativo (users.current_actor_id()).
-- Funcionalidades e uso: sem acesso direto; escrita so por ai.sync_features e ai.record_usage, leitura pelas views.
ALTER TABLE ai.features ENABLE ROW LEVEL SECURITY;
ALTER TABLE ai.prices ENABLE ROW LEVEL SECURITY;
ALTER TABLE ai.usage ENABLE ROW LEVEL SECURITY;

CREATE POLICY session_select ON ai.prices FOR SELECT TO authenticated USING ((SELECT users.current_actor_id()) IS NOT NULL);
CREATE POLICY session_insert ON ai.prices FOR INSERT TO authenticated WITH CHECK ((SELECT users.current_actor_id()) IS NOT NULL);
CREATE POLICY session_update ON ai.prices FOR UPDATE TO authenticated USING ((SELECT users.current_actor_id()) IS NOT NULL) WITH CHECK ((SELECT users.current_actor_id()) IS NOT NULL);
CREATE POLICY session_delete ON ai.prices FOR DELETE TO authenticated USING ((SELECT users.current_actor_id()) IS NOT NULL);
