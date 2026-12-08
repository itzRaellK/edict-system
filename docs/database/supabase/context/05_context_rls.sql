-- Edict | schema context | rls
-- Leituras pelas views protegidas; escritas diretas com sessao ativa (tela e executor da Sophia).

ALTER TABLE context.interaction_kinds ENABLE ROW LEVEL SECURITY;
ALTER TABLE context.demands ENABLE ROW LEVEL SECURITY;
ALTER TABLE context.interactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE context.interaction_demands ENABLE ROW LEVEL SECURITY;
ALTER TABLE context.demand_documents ENABLE ROW LEVEL SECURITY;

-- Usuario logado e ativo.
CREATE POLICY session_select ON context.interaction_kinds FOR SELECT TO authenticated USING ((SELECT users.current_actor_id()) IS NOT NULL);
CREATE POLICY session_insert ON context.interaction_kinds FOR INSERT TO authenticated WITH CHECK ((SELECT users.current_actor_id()) IS NOT NULL);
CREATE POLICY session_update ON context.interaction_kinds FOR UPDATE TO authenticated USING ((SELECT users.current_actor_id()) IS NOT NULL) WITH CHECK ((SELECT users.current_actor_id()) IS NOT NULL);
CREATE POLICY session_delete ON context.interaction_kinds FOR DELETE TO authenticated USING ((SELECT users.current_actor_id()) IS NOT NULL);
CREATE POLICY session_select ON context.demands FOR SELECT TO authenticated USING ((SELECT users.current_actor_id()) IS NOT NULL);
CREATE POLICY session_insert ON context.demands FOR INSERT TO authenticated WITH CHECK ((SELECT users.current_actor_id()) IS NOT NULL);
CREATE POLICY session_update ON context.demands FOR UPDATE TO authenticated USING ((SELECT users.current_actor_id()) IS NOT NULL) WITH CHECK ((SELECT users.current_actor_id()) IS NOT NULL);
CREATE POLICY session_delete ON context.demands FOR DELETE TO authenticated USING ((SELECT users.current_actor_id()) IS NOT NULL);
CREATE POLICY session_select ON context.interactions FOR SELECT TO authenticated USING ((SELECT users.current_actor_id()) IS NOT NULL);
CREATE POLICY session_insert ON context.interactions FOR INSERT TO authenticated WITH CHECK ((SELECT users.current_actor_id()) IS NOT NULL);
CREATE POLICY session_update ON context.interactions FOR UPDATE TO authenticated USING ((SELECT users.current_actor_id()) IS NOT NULL) WITH CHECK ((SELECT users.current_actor_id()) IS NOT NULL);
CREATE POLICY session_delete ON context.interactions FOR DELETE TO authenticated USING ((SELECT users.current_actor_id()) IS NOT NULL);
CREATE POLICY session_select ON context.interaction_demands FOR SELECT TO authenticated USING ((SELECT users.current_actor_id()) IS NOT NULL);
CREATE POLICY session_insert ON context.interaction_demands FOR INSERT TO authenticated WITH CHECK ((SELECT users.current_actor_id()) IS NOT NULL);
CREATE POLICY session_update ON context.interaction_demands FOR UPDATE TO authenticated USING ((SELECT users.current_actor_id()) IS NOT NULL) WITH CHECK ((SELECT users.current_actor_id()) IS NOT NULL);
CREATE POLICY session_delete ON context.interaction_demands FOR DELETE TO authenticated USING ((SELECT users.current_actor_id()) IS NOT NULL);
CREATE POLICY session_select ON context.demand_documents FOR SELECT TO authenticated USING ((SELECT users.current_actor_id()) IS NOT NULL);
CREATE POLICY session_insert ON context.demand_documents FOR INSERT TO authenticated WITH CHECK ((SELECT users.current_actor_id()) IS NOT NULL);
CREATE POLICY session_update ON context.demand_documents FOR UPDATE TO authenticated USING ((SELECT users.current_actor_id()) IS NOT NULL) WITH CHECK ((SELECT users.current_actor_id()) IS NOT NULL);
CREATE POLICY session_delete ON context.demand_documents FOR DELETE TO authenticated USING ((SELECT users.current_actor_id()) IS NOT NULL);

-- Executor da Sophia, sob a identidade da sessao informada na transacao confirmada.
CREATE POLICY sophia_select ON context.interaction_kinds FOR SELECT TO edict_backend USING ((SELECT users.current_actor_id()) IS NOT NULL);
CREATE POLICY sophia_insert ON context.interaction_kinds FOR INSERT TO edict_backend WITH CHECK ((SELECT users.current_actor_id()) IS NOT NULL);
CREATE POLICY sophia_update ON context.interaction_kinds FOR UPDATE TO edict_backend USING ((SELECT users.current_actor_id()) IS NOT NULL) WITH CHECK ((SELECT users.current_actor_id()) IS NOT NULL);
CREATE POLICY sophia_delete ON context.interaction_kinds FOR DELETE TO edict_backend USING ((SELECT users.current_actor_id()) IS NOT NULL);
CREATE POLICY sophia_select ON context.demands FOR SELECT TO edict_backend USING ((SELECT users.current_actor_id()) IS NOT NULL);
CREATE POLICY sophia_insert ON context.demands FOR INSERT TO edict_backend WITH CHECK ((SELECT users.current_actor_id()) IS NOT NULL);
CREATE POLICY sophia_update ON context.demands FOR UPDATE TO edict_backend USING ((SELECT users.current_actor_id()) IS NOT NULL) WITH CHECK ((SELECT users.current_actor_id()) IS NOT NULL);
CREATE POLICY sophia_delete ON context.demands FOR DELETE TO edict_backend USING ((SELECT users.current_actor_id()) IS NOT NULL);
CREATE POLICY sophia_select ON context.interactions FOR SELECT TO edict_backend USING ((SELECT users.current_actor_id()) IS NOT NULL);
CREATE POLICY sophia_insert ON context.interactions FOR INSERT TO edict_backend WITH CHECK ((SELECT users.current_actor_id()) IS NOT NULL);
CREATE POLICY sophia_update ON context.interactions FOR UPDATE TO edict_backend USING ((SELECT users.current_actor_id()) IS NOT NULL) WITH CHECK ((SELECT users.current_actor_id()) IS NOT NULL);
CREATE POLICY sophia_delete ON context.interactions FOR DELETE TO edict_backend USING ((SELECT users.current_actor_id()) IS NOT NULL);
CREATE POLICY sophia_select ON context.interaction_demands FOR SELECT TO edict_backend USING ((SELECT users.current_actor_id()) IS NOT NULL);
CREATE POLICY sophia_insert ON context.interaction_demands FOR INSERT TO edict_backend WITH CHECK ((SELECT users.current_actor_id()) IS NOT NULL);
CREATE POLICY sophia_update ON context.interaction_demands FOR UPDATE TO edict_backend USING ((SELECT users.current_actor_id()) IS NOT NULL) WITH CHECK ((SELECT users.current_actor_id()) IS NOT NULL);
CREATE POLICY sophia_delete ON context.interaction_demands FOR DELETE TO edict_backend USING ((SELECT users.current_actor_id()) IS NOT NULL);
CREATE POLICY sophia_select ON context.demand_documents FOR SELECT TO edict_backend USING ((SELECT users.current_actor_id()) IS NOT NULL);
CREATE POLICY sophia_insert ON context.demand_documents FOR INSERT TO edict_backend WITH CHECK ((SELECT users.current_actor_id()) IS NOT NULL);
CREATE POLICY sophia_update ON context.demand_documents FOR UPDATE TO edict_backend USING ((SELECT users.current_actor_id()) IS NOT NULL) WITH CHECK ((SELECT users.current_actor_id()) IS NOT NULL);
CREATE POLICY sophia_delete ON context.demand_documents FOR DELETE TO edict_backend USING ((SELECT users.current_actor_id()) IS NOT NULL);
