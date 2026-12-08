-- Edict | schema customers | rls
-- Leituras pelas views protegidas e escritas diretas com sessao ativa.
ALTER TABLE customers.lead_situations ENABLE ROW LEVEL SECURITY;
ALTER TABLE customers.guides ENABLE ROW LEVEL SECURITY;
ALTER TABLE customers.leads ENABLE ROW LEVEL SECURITY;
ALTER TABLE customers.origins ENABLE ROW LEVEL SECURITY;
ALTER TABLE customers.clients ENABLE ROW LEVEL SECURITY;

-- Escrita direta (06/12/2026): usuario logado e ativo.
CREATE POLICY session_select ON customers.leads FOR SELECT TO authenticated USING ((SELECT users.current_actor_id()) IS NOT NULL);
CREATE POLICY session_insert ON customers.leads FOR INSERT TO authenticated WITH CHECK ((SELECT users.current_actor_id()) IS NOT NULL);
CREATE POLICY session_update ON customers.leads FOR UPDATE TO authenticated USING ((SELECT users.current_actor_id()) IS NOT NULL) WITH CHECK ((SELECT users.current_actor_id()) IS NOT NULL);
CREATE POLICY session_delete ON customers.leads FOR DELETE TO authenticated USING ((SELECT users.current_actor_id()) IS NOT NULL);

-- Contrato universal de cadastros: leads pela Sophia, sob a identidade da sessao informada pelo backend na transacao confirmada.
CREATE POLICY sophia_lead_select ON customers.leads FOR SELECT TO edict_backend USING ((SELECT users.current_actor_id()) IS NOT NULL);
CREATE POLICY sophia_lead_insert ON customers.leads FOR INSERT TO edict_backend WITH CHECK ((SELECT users.current_actor_id()) IS NOT NULL);
CREATE POLICY sophia_lead_update ON customers.leads FOR UPDATE TO edict_backend USING ((SELECT users.current_actor_id()) IS NOT NULL) WITH CHECK ((SELECT users.current_actor_id()) IS NOT NULL);
CREATE POLICY sophia_lead_delete ON customers.leads FOR DELETE TO edict_backend USING ((SELECT users.current_actor_id()) IS NOT NULL);
CREATE POLICY session_select ON customers.clients FOR SELECT TO authenticated USING ((SELECT users.current_actor_id()) IS NOT NULL);
CREATE POLICY session_insert ON customers.clients FOR INSERT TO authenticated WITH CHECK ((SELECT users.current_actor_id()) IS NOT NULL);
CREATE POLICY session_update ON customers.clients FOR UPDATE TO authenticated USING ((SELECT users.current_actor_id()) IS NOT NULL) WITH CHECK ((SELECT users.current_actor_id()) IS NOT NULL);
CREATE POLICY session_delete ON customers.clients FOR DELETE TO authenticated USING ((SELECT users.current_actor_id()) IS NOT NULL);

-- Alteracoes de cliente pela Sophia. O backend informa a identidade da sessao somente na transacao confirmada.
CREATE POLICY sophia_client_select ON customers.clients FOR SELECT TO edict_backend USING ((SELECT users.current_actor_id()) IS NOT NULL);
CREATE POLICY sophia_client_insert ON customers.clients FOR INSERT TO edict_backend WITH CHECK ((SELECT users.current_actor_id()) IS NOT NULL);
CREATE POLICY sophia_client_update ON customers.clients FOR UPDATE TO edict_backend USING ((SELECT users.current_actor_id()) IS NOT NULL) WITH CHECK ((SELECT users.current_actor_id()) IS NOT NULL);
CREATE POLICY sophia_client_delete ON customers.clients FOR DELETE TO edict_backend USING ((SELECT users.current_actor_id()) IS NOT NULL);
CREATE POLICY session_select ON customers.origins FOR SELECT TO authenticated USING ((SELECT users.current_actor_id()) IS NOT NULL);
CREATE POLICY session_insert ON customers.origins FOR INSERT TO authenticated WITH CHECK ((SELECT users.current_actor_id()) IS NOT NULL);
CREATE POLICY session_update ON customers.origins FOR UPDATE TO authenticated USING ((SELECT users.current_actor_id()) IS NOT NULL) WITH CHECK ((SELECT users.current_actor_id()) IS NOT NULL);
CREATE POLICY session_delete ON customers.origins FOR DELETE TO authenticated USING ((SELECT users.current_actor_id()) IS NOT NULL);
CREATE POLICY session_select ON customers.guides FOR SELECT TO authenticated USING ((SELECT users.current_actor_id()) IS NOT NULL);
CREATE POLICY session_insert ON customers.guides FOR INSERT TO authenticated WITH CHECK ((SELECT users.current_actor_id()) IS NOT NULL);
CREATE POLICY session_update ON customers.guides FOR UPDATE TO authenticated USING ((SELECT users.current_actor_id()) IS NOT NULL) WITH CHECK ((SELECT users.current_actor_id()) IS NOT NULL);
CREATE POLICY session_delete ON customers.guides FOR DELETE TO authenticated USING ((SELECT users.current_actor_id()) IS NOT NULL);
CREATE POLICY session_select ON customers.lead_situations FOR SELECT TO authenticated USING ((SELECT users.current_actor_id()) IS NOT NULL);
CREATE POLICY session_insert ON customers.lead_situations FOR INSERT TO authenticated WITH CHECK ((SELECT users.current_actor_id()) IS NOT NULL);
CREATE POLICY session_update ON customers.lead_situations FOR UPDATE TO authenticated USING ((SELECT users.current_actor_id()) IS NOT NULL) WITH CHECK ((SELECT users.current_actor_id()) IS NOT NULL);
CREATE POLICY session_delete ON customers.lead_situations FOR DELETE TO authenticated USING ((SELECT users.current_actor_id()) IS NOT NULL);
