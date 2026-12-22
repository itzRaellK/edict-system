-- Acesso da aplicacao somente pelo backend autorizado; sem Data API de sophia.
ALTER TABLE sophia.conversations ENABLE ROW LEVEL SECURITY;
ALTER TABLE sophia.messages ENABLE ROW LEVEL SECURITY;

-- Papel tecnico: a API revalida a sessao e filtra owner_id. Sem grants de DELETE.
CREATE POLICY edict_backend_read ON sophia.conversations FOR SELECT TO edict_backend USING (true);
CREATE POLICY edict_backend_insert ON sophia.conversations FOR INSERT TO edict_backend WITH CHECK (true);
CREATE POLICY edict_backend_update ON sophia.conversations FOR UPDATE TO edict_backend USING (true) WITH CHECK (true);
CREATE POLICY edict_backend_read ON sophia.messages FOR SELECT TO edict_backend USING (true);
CREATE POLICY edict_backend_insert ON sophia.messages FOR INSERT TO edict_backend WITH CHECK (true);
CREATE POLICY edict_backend_update ON sophia.messages FOR UPDATE TO edict_backend USING (true) WITH CHECK (true);

ALTER TABLE sophia.folders ENABLE ROW LEVEL SECURITY;
CREATE POLICY edict_backend_read ON sophia.folders FOR SELECT TO edict_backend USING(true);
CREATE POLICY edict_backend_insert ON sophia.folders FOR INSERT TO edict_backend WITH CHECK(true);
CREATE POLICY edict_backend_update ON sophia.folders FOR UPDATE TO edict_backend USING(true) WITH CHECK(true);

ALTER TABLE sophia.memories ENABLE ROW LEVEL SECURITY;
CREATE POLICY edict_backend_read ON sophia.memories FOR SELECT TO edict_backend USING(true);
-- Escritas somente pelas funcoes privadas; sem INSERT/UPDATE direto para edict_backend.

ALTER TABLE sophia.trainings ENABLE ROW LEVEL SECURITY;
CREATE POLICY backend_read ON sophia.trainings FOR SELECT TO edict_backend USING(true);

ALTER TABLE sophia.pleading_requests ENABLE ROW LEVEL SECURITY;
CREATE POLICY edict_backend_read ON sophia.pleading_requests FOR SELECT TO edict_backend USING(true);
CREATE POLICY edict_backend_insert ON sophia.pleading_requests FOR INSERT TO edict_backend WITH CHECK(true);
CREATE POLICY edict_backend_update ON sophia.pleading_requests FOR UPDATE TO edict_backend USING(true) WITH CHECK(true);

-- Instrucoes: escrita direta pelo backend na sessao de quem pede (usuario logado e ativo); a ficha so pela funcao do worker.
ALTER TABLE sophia.instructions ENABLE ROW LEVEL SECURITY;
CREATE POLICY edict_backend_read ON sophia.instructions FOR SELECT TO edict_backend USING(true);
CREATE POLICY session_insert ON sophia.instructions FOR INSERT TO edict_backend WITH CHECK((SELECT users.current_actor_id()) IS NOT NULL);
CREATE POLICY session_update ON sophia.instructions FOR UPDATE TO edict_backend USING((SELECT users.current_actor_id()) IS NOT NULL) WITH CHECK((SELECT users.current_actor_id()) IS NOT NULL);
