-- Edict | schema matters | rls
-- Leituras pelas views protegidas; escritas diretas por usuario logado e ativo (users.current_actor_id()).
ALTER TABLE matters.practice_areas ENABLE ROW LEVEL SECURITY;
ALTER TABLE matters.matter_types ENABLE ROW LEVEL SECURITY;
ALTER TABLE matters.cases ENABLE ROW LEVEL SECURITY;
ALTER TABLE matters.case_situations ENABLE ROW LEVEL SECURITY;
ALTER TABLE matters.case_stages ENABLE ROW LEVEL SECURITY;
ALTER TABLE matters.case_activities ENABLE ROW LEVEL SECURITY;
ALTER TABLE matters.case_matter_types ENABLE ROW LEVEL SECURITY;
ALTER TABLE matters.case_progress ENABLE ROW LEVEL SECURITY;

CREATE POLICY session_select ON matters.practice_areas FOR SELECT TO authenticated USING ((SELECT users.current_actor_id()) IS NOT NULL);
CREATE POLICY session_insert ON matters.practice_areas FOR INSERT TO authenticated WITH CHECK ((SELECT users.current_actor_id()) IS NOT NULL);
CREATE POLICY session_update ON matters.practice_areas FOR UPDATE TO authenticated USING ((SELECT users.current_actor_id()) IS NOT NULL) WITH CHECK ((SELECT users.current_actor_id()) IS NOT NULL);
CREATE POLICY session_delete ON matters.practice_areas FOR DELETE TO authenticated USING ((SELECT users.current_actor_id()) IS NOT NULL);
CREATE POLICY session_select ON matters.matter_types FOR SELECT TO authenticated USING ((SELECT users.current_actor_id()) IS NOT NULL);
CREATE POLICY session_insert ON matters.matter_types FOR INSERT TO authenticated WITH CHECK ((SELECT users.current_actor_id()) IS NOT NULL);
CREATE POLICY session_update ON matters.matter_types FOR UPDATE TO authenticated USING ((SELECT users.current_actor_id()) IS NOT NULL) WITH CHECK ((SELECT users.current_actor_id()) IS NOT NULL);
CREATE POLICY session_delete ON matters.matter_types FOR DELETE TO authenticated USING ((SELECT users.current_actor_id()) IS NOT NULL);
CREATE POLICY session_select ON matters.cases FOR SELECT TO authenticated USING ((SELECT users.current_actor_id()) IS NOT NULL);
CREATE POLICY session_insert ON matters.cases FOR INSERT TO authenticated WITH CHECK ((SELECT users.current_actor_id()) IS NOT NULL);
CREATE POLICY session_update ON matters.cases FOR UPDATE TO authenticated USING ((SELECT users.current_actor_id()) IS NOT NULL) WITH CHECK ((SELECT users.current_actor_id()) IS NOT NULL);
CREATE POLICY session_delete ON matters.cases FOR DELETE TO authenticated USING ((SELECT users.current_actor_id()) IS NOT NULL);
CREATE POLICY session_select ON matters.case_matter_types FOR SELECT TO authenticated USING ((SELECT users.current_actor_id()) IS NOT NULL);
CREATE POLICY session_insert ON matters.case_matter_types FOR INSERT TO authenticated WITH CHECK ((SELECT users.current_actor_id()) IS NOT NULL);
CREATE POLICY session_update ON matters.case_matter_types FOR UPDATE TO authenticated USING ((SELECT users.current_actor_id()) IS NOT NULL) WITH CHECK ((SELECT users.current_actor_id()) IS NOT NULL);

-- Confirmação de processos pela Sophia, com a identidade da sessão atual.
CREATE POLICY sophia_case_select ON matters.cases FOR SELECT TO edict_backend USING ((SELECT users.current_actor_id()) IS NOT NULL);
CREATE POLICY sophia_case_insert ON matters.cases FOR INSERT TO edict_backend WITH CHECK ((SELECT users.current_actor_id()) IS NOT NULL);
CREATE POLICY sophia_case_update ON matters.cases FOR UPDATE TO edict_backend USING ((SELECT users.current_actor_id()) IS NOT NULL) WITH CHECK ((SELECT users.current_actor_id()) IS NOT NULL);
CREATE POLICY sophia_case_delete ON matters.cases FOR DELETE TO edict_backend USING ((SELECT users.current_actor_id()) IS NOT NULL);
CREATE POLICY sophia_case_types_select ON matters.case_matter_types FOR SELECT TO edict_backend USING ((SELECT users.current_actor_id()) IS NOT NULL);
CREATE POLICY sophia_case_types_insert ON matters.case_matter_types FOR INSERT TO edict_backend WITH CHECK ((SELECT users.current_actor_id()) IS NOT NULL);
CREATE POLICY sophia_case_types_update ON matters.case_matter_types FOR UPDATE TO edict_backend USING ((SELECT users.current_actor_id()) IS NOT NULL) WITH CHECK ((SELECT users.current_actor_id()) IS NOT NULL);
