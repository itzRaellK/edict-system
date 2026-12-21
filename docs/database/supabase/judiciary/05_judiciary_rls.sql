-- Edict | schema judiciary | rls
-- Leitura pelo backend na sessao da pessoa. Ainda nao ha tela para estes cadastros.
ALTER TABLE judiciary.courts ENABLE ROW LEVEL SECURITY;
CREATE POLICY session_select ON judiciary.courts FOR SELECT TO edict_backend USING ((SELECT users.current_actor_id()) IS NOT NULL);
ALTER TABLE judiciary.judicial_units ENABLE ROW LEVEL SECURITY;
CREATE POLICY session_select ON judiciary.judicial_units FOR SELECT TO edict_backend USING ((SELECT users.current_actor_id()) IS NOT NULL);
ALTER TABLE judiciary.unit_cities ENABLE ROW LEVEL SECURITY;
CREATE POLICY session_select ON judiciary.unit_cities FOR SELECT TO edict_backend USING ((SELECT users.current_actor_id()) IS NOT NULL);
ALTER TABLE judiciary.expert_specialties ENABLE ROW LEVEL SECURITY;
CREATE POLICY session_select ON judiciary.expert_specialties FOR SELECT TO edict_backend USING ((SELECT users.current_actor_id()) IS NOT NULL);
ALTER TABLE judiciary.precedents ENABLE ROW LEVEL SECURITY;
CREATE POLICY session_select ON judiciary.precedents FOR SELECT TO edict_backend USING ((SELECT users.current_actor_id()) IS NOT NULL);
ALTER TABLE judiciary.precedent_cases ENABLE ROW LEVEL SECURITY;
CREATE POLICY session_select ON judiciary.precedent_cases FOR SELECT TO edict_backend USING ((SELECT users.current_actor_id()) IS NOT NULL);
