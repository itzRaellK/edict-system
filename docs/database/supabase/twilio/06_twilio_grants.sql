-- Edict | schema twilio | grants

REVOKE ALL ON SCHEMA twilio FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON ALL TABLES IN SCHEMA twilio FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA twilio FROM PUBLIC, anon, authenticated, service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA twilio REVOKE ALL ON TABLES FROM PUBLIC, anon, authenticated, service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA twilio REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC, anon, authenticated, service_role;

-- Desktop (aba Twilio de Integracoes): leitura pelas views e totais por RPC.
GRANT USAGE ON SCHEMA twilio TO authenticated;
GRANT SELECT ON twilio.balances_overview, twilio.usage_overview, twilio.messages_overview, twilio.error_codes_overview TO authenticated;
GRANT SELECT (id), INSERT (code,description), UPDATE (code,description,status), DELETE ON twilio.error_codes TO authenticated;
GRANT EXECUTE ON FUNCTION twilio.usage_totals(date,date) TO authenticated;

-- Backend: leitura pelas views; envio, conciliacao e custos pelo worker, sem pessoa na sessao.
GRANT USAGE ON SCHEMA twilio TO edict_backend;
GRANT SELECT ON twilio.balances_overview, twilio.usage_overview, twilio.messages_overview, twilio.error_codes_overview TO edict_backend;
GRANT EXECUTE ON FUNCTION twilio.usage_totals(date,date), twilio.claim_outbound(uuid,boolean), twilio.finish_outbound(uuid,text,text,integer),
  twilio.pending_reconciliation(integer), twilio.reconcile_messages(jsonb), twilio.save_balance(numeric,text),
  twilio.save_usage(jsonb), twilio.backend_channels(), twilio.import_inbound(jsonb) TO edict_backend;

-- Receptor do webhook: rota publica POST /v1/twilio/webhook da API, exposta pelo tunel.
GRANT EXECUTE ON FUNCTION twilio.receive_webhook(text,text,jsonb) TO edict_backend;
