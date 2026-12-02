-- Acesso da aplicacao somente pelo backend autorizado; sem Data API de nav.
ALTER TABLE nav.conversations ENABLE ROW LEVEL SECURITY;
ALTER TABLE nav.messages ENABLE ROW LEVEL SECURITY;

-- Papel tecnico: a API revalida a sessao e filtra owner_id. Sem grants de DELETE.
CREATE POLICY next_backend_read ON nav.conversations FOR SELECT TO next_backend USING (true);
CREATE POLICY next_backend_insert ON nav.conversations FOR INSERT TO next_backend WITH CHECK (true);
CREATE POLICY next_backend_update ON nav.conversations FOR UPDATE TO next_backend USING (true) WITH CHECK (true);
CREATE POLICY next_backend_read ON nav.messages FOR SELECT TO next_backend USING (true);
CREATE POLICY next_backend_insert ON nav.messages FOR INSERT TO next_backend WITH CHECK (true);
CREATE POLICY next_backend_update ON nav.messages FOR UPDATE TO next_backend USING (true) WITH CHECK (true);
