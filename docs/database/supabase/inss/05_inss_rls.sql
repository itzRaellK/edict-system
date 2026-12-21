-- Edict | schema inss | rls
-- Leitura pelo backend na sessao da pessoa. Ainda nao ha tela para estes cadastros.
ALTER TABLE inss.agencies ENABLE ROW LEVEL SECURITY;
CREATE POLICY session_select ON inss.agencies FOR SELECT TO edict_backend USING ((SELECT users.current_actor_id()) IS NOT NULL);
ALTER TABLE inss.agency_cities ENABLE ROW LEVEL SECURITY;
CREATE POLICY session_select ON inss.agency_cities FOR SELECT TO edict_backend USING ((SELECT users.current_actor_id()) IS NOT NULL);
