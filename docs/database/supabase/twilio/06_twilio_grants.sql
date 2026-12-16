-- Edict | schema twilio | grants
-- O papel edict_webhook (LOGIN, sem heranca) e criado fora destes scripts, como edict_backend; a senha fica so nas
-- secrets da Edge Function twilio-webhook. Ele so executa o receptor.

REVOKE ALL ON SCHEMA twilio FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON ALL TABLES IN SCHEMA twilio FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA twilio FROM PUBLIC, anon, authenticated, service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA twilio REVOKE ALL ON TABLES FROM PUBLIC, anon, authenticated, service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA twilio REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC, anon, authenticated, service_role;

-- Desktop (aba Twilio de Integracoes): leitura pelas views e totais por RPC.
GRANT USAGE ON SCHEMA twilio TO authenticated;
GRANT SELECT ON twilio.balances_overview, twilio.usage_overview, twilio.messages_overview TO authenticated;
GRANT EXECUTE ON FUNCTION twilio.usage_totals(date,date) TO authenticated;

-- Backend: leitura pelas views; envio, conciliacao e custos pelo worker, sem pessoa na sessao.
GRANT USAGE ON SCHEMA twilio TO edict_backend;
GRANT SELECT ON twilio.balances_overview, twilio.usage_overview, twilio.messages_overview TO edict_backend;
GRANT EXECUTE ON FUNCTION twilio.usage_totals(date,date), twilio.claim_outbound(uuid), twilio.finish_outbound(uuid,text,text,integer),
  twilio.pending_reconciliation(integer), twilio.reconcile_messages(jsonb), twilio.save_balance(numeric,text),
  twilio.save_usage(jsonb) TO edict_backend;

-- Receptor publico (Edge Function twilio-webhook).
GRANT USAGE ON SCHEMA twilio TO edict_webhook;
GRANT EXECUTE ON FUNCTION twilio.receive_webhook(text,text,jsonb) TO edict_webhook;
