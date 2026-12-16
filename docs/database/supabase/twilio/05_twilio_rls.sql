-- Edict | schema twilio | rls
-- Nenhum papel escreve direto nas tabelas: os dados vem da Twilio, pelas funcoes do receptor e do worker (SECURITY DEFINER).
-- A leitura e pelas views, que exigem users.session_access.
ALTER TABLE twilio.messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE twilio.webhook_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE twilio.balances ENABLE ROW LEVEL SECURITY;
ALTER TABLE twilio.usage_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE twilio.error_codes ENABLE ROW LEVEL SECURITY;

-- Codigos de erro: cadastro comum, com escrita direta por usuario logado e ativo (sem RPC de CRUD).
CREATE POLICY session_select ON twilio.error_codes FOR SELECT TO authenticated USING ((SELECT users.current_actor_id()) IS NOT NULL);
CREATE POLICY session_insert ON twilio.error_codes FOR INSERT TO authenticated WITH CHECK ((SELECT users.current_actor_id()) IS NOT NULL);
CREATE POLICY session_update ON twilio.error_codes FOR UPDATE TO authenticated USING ((SELECT users.current_actor_id()) IS NOT NULL) WITH CHECK ((SELECT users.current_actor_id()) IS NOT NULL);
CREATE POLICY session_delete ON twilio.error_codes FOR DELETE TO authenticated USING ((SELECT users.current_actor_id()) IS NOT NULL);
