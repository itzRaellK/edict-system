-- Edict | schema twilio | rls
-- Nenhum papel escreve direto nas tabelas: os dados vem da Twilio, pelas funcoes do receptor e do worker (SECURITY DEFINER).
-- A leitura e pelas views, que exigem users.session_access.
ALTER TABLE twilio.messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE twilio.webhook_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE twilio.balances ENABLE ROW LEVEL SECURITY;
ALTER TABLE twilio.usage_records ENABLE ROW LEVEL SECURITY;
