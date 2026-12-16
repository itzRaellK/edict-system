-- Edict | schema twilio | views
-- Leitura por qualquer usuario ativo logado (users.session_access), para a aba Twilio de Integracoes.

CREATE VIEW twilio.balances_overview WITH (security_invoker=false,security_barrier=true) AS
SELECT id,read_at,balance,currency,updated_at FROM twilio.balances
WHERE status='active' AND (SELECT allowed FROM users.session_access);

CREATE VIEW twilio.usage_overview WITH (security_invoker=false,security_barrier=true) AS
SELECT id,usage_date,category,description,count,count_unit,usage,usage_unit,price,currency,updated_at
FROM twilio.usage_records
WHERE status='active' AND (SELECT allowed FROM users.session_access);

CREATE VIEW twilio.messages_overview WITH (security_invoker=false,security_barrier=true) AS
SELECT t.id,t.message_id,m.conversation_id,t.message_sid,t.direction,t.twilio_status,t.error_code,t.price,t.currency,
  t.created_at,t.updated_at
FROM twilio.messages t JOIN messaging.messages m ON m.id=t.message_id
WHERE t.status='active' AND (SELECT allowed FROM users.session_access);

CREATE VIEW twilio.error_codes_overview WITH (security_invoker=false,security_barrier=true) AS
SELECT id,code,description,status,updated_at FROM twilio.error_codes
WHERE (SELECT allowed FROM users.session_access);
