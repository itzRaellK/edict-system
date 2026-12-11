-- Edict | schema runpod | rls
-- Configuracao do pod: escrita direta por usuario logado e ativo (users.current_actor_id()).
-- Saldo e gastos: gravados pelo backend na sessao de quem abre ou atualiza a pagina Integracoes (aba RunPod).
ALTER TABLE runpod.pods ENABLE ROW LEVEL SECURITY;
ALTER TABLE runpod.balances ENABLE ROW LEVEL SECURITY;
ALTER TABLE runpod.charges ENABLE ROW LEVEL SECURITY;

CREATE POLICY session_select ON runpod.pods FOR SELECT TO authenticated USING ((SELECT users.current_actor_id()) IS NOT NULL);
CREATE POLICY session_insert ON runpod.pods FOR INSERT TO authenticated WITH CHECK ((SELECT users.current_actor_id()) IS NOT NULL);
CREATE POLICY session_update ON runpod.pods FOR UPDATE TO authenticated USING ((SELECT users.current_actor_id()) IS NOT NULL) WITH CHECK ((SELECT users.current_actor_id()) IS NOT NULL);
CREATE POLICY session_delete ON runpod.pods FOR DELETE TO authenticated USING ((SELECT users.current_actor_id()) IS NOT NULL);
CREATE POLICY backend_select ON runpod.pods FOR SELECT TO edict_backend USING ((SELECT users.current_actor_id()) IS NOT NULL);

CREATE POLICY backend_select ON runpod.balances FOR SELECT TO edict_backend USING ((SELECT users.current_actor_id()) IS NOT NULL);
CREATE POLICY backend_insert ON runpod.balances FOR INSERT TO edict_backend WITH CHECK ((SELECT users.current_actor_id()) IS NOT NULL);

CREATE POLICY backend_select ON runpod.charges FOR SELECT TO edict_backend USING ((SELECT users.current_actor_id()) IS NOT NULL);
CREATE POLICY backend_insert ON runpod.charges FOR INSERT TO edict_backend WITH CHECK ((SELECT users.current_actor_id()) IS NOT NULL);
CREATE POLICY backend_update ON runpod.charges FOR UPDATE TO edict_backend USING ((SELECT users.current_actor_id()) IS NOT NULL) WITH CHECK ((SELECT users.current_actor_id()) IS NOT NULL);
