-- Edict | schema pleadings | rls
-- Usuario logado e ativo, no app ou no backend agindo na sessao dele. O que cada papel grava esta nos grants.
ALTER TABLE pleadings.pleading_types ENABLE ROW LEVEL SECURITY;
CREATE POLICY session_access ON pleadings.pleading_types FOR ALL TO authenticated, edict_backend USING ((SELECT users.current_actor_id()) IS NOT NULL) WITH CHECK ((SELECT users.current_actor_id()) IS NOT NULL);
ALTER TABLE pleadings.pleading_bases ENABLE ROW LEVEL SECURITY;
CREATE POLICY session_access ON pleadings.pleading_bases FOR ALL TO authenticated, edict_backend USING ((SELECT users.current_actor_id()) IS NOT NULL) WITH CHECK ((SELECT users.current_actor_id()) IS NOT NULL);
ALTER TABLE pleadings.signatures ENABLE ROW LEVEL SECURITY;
CREATE POLICY session_access ON pleadings.signatures FOR ALL TO authenticated, edict_backend USING ((SELECT users.current_actor_id()) IS NOT NULL) WITH CHECK ((SELECT users.current_actor_id()) IS NOT NULL);
ALTER TABLE pleadings.pleadings ENABLE ROW LEVEL SECURITY;
CREATE POLICY session_access ON pleadings.pleadings FOR ALL TO authenticated, edict_backend USING ((SELECT users.current_actor_id()) IS NOT NULL) WITH CHECK ((SELECT users.current_actor_id()) IS NOT NULL);
ALTER TABLE pleadings.generations ENABLE ROW LEVEL SECURITY;
CREATE POLICY session_access ON pleadings.generations FOR ALL TO authenticated, edict_backend USING ((SELECT users.current_actor_id()) IS NOT NULL) WITH CHECK ((SELECT users.current_actor_id()) IS NOT NULL);
ALTER TABLE pleadings.generation_instructions ENABLE ROW LEVEL SECURITY;
CREATE POLICY session_access ON pleadings.generation_instructions FOR ALL TO authenticated, edict_backend USING ((SELECT users.current_actor_id()) IS NOT NULL) WITH CHECK ((SELECT users.current_actor_id()) IS NOT NULL);
ALTER TABLE pleadings.generation_precedents ENABLE ROW LEVEL SECURITY;
CREATE POLICY session_access ON pleadings.generation_precedents FOR ALL TO authenticated, edict_backend USING ((SELECT users.current_actor_id()) IS NOT NULL) WITH CHECK ((SELECT users.current_actor_id()) IS NOT NULL);
ALTER TABLE pleadings.drafts ENABLE ROW LEVEL SECURITY;
CREATE POLICY session_access ON pleadings.drafts FOR ALL TO authenticated, edict_backend USING ((SELECT users.current_actor_id()) IS NOT NULL) WITH CHECK ((SELECT users.current_actor_id()) IS NOT NULL);
-- O worker remove apenas rascunhos vencidos, mesmo sem sessao de uma pessoa.
CREATE POLICY expired_drafts ON pleadings.drafts FOR ALL TO edict_backend
  USING (created_at<=now()-interval '48 hours') WITH CHECK (false);
ALTER TABLE pleadings.generation_sources ENABLE ROW LEVEL SECURITY;
CREATE POLICY session_access ON pleadings.generation_sources FOR ALL TO authenticated, edict_backend USING ((SELECT users.current_actor_id()) IS NOT NULL) WITH CHECK ((SELECT users.current_actor_id()) IS NOT NULL);
ALTER TABLE pleadings.pending_items ENABLE ROW LEVEL SECURITY;
CREATE POLICY session_access ON pleadings.pending_items FOR ALL TO authenticated, edict_backend USING ((SELECT users.current_actor_id()) IS NOT NULL) WITH CHECK ((SELECT users.current_actor_id()) IS NOT NULL);
