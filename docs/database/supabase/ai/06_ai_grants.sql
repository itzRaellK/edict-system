-- Edict | schema ai | grants

REVOKE ALL ON SCHEMA ai FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON ALL TABLES IN SCHEMA ai FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA ai FROM PUBLIC, anon, authenticated, service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA ai REVOKE ALL ON TABLES FROM PUBLIC, anon, authenticated, service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA ai REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC, anon, authenticated, service_role;

-- Desktop: leitura pelas views e totais por RPC. Exposto ao PostgREST: pgrst.db_schemas do papel authenticator inclui ai.
GRANT USAGE ON SCHEMA ai TO authenticated;
GRANT SELECT ON ai.usage_overview, ai.usage_filter_options TO authenticated;
GRANT EXECUTE ON FUNCTION ai.usage_totals(timestamptz,timestamptz), ai.usage_counts(timestamptz,timestamptz,text),
  ai.usage_breakdown(timestamptz,timestamptz) TO authenticated;

-- Backend: copia funcionalidades e precos do codigo e grava o uso, sem acesso direto as tabelas.
GRANT USAGE ON SCHEMA ai TO edict_backend;
GRANT EXECUTE ON FUNCTION ai.sync_features(jsonb), ai.sync_prices(jsonb), ai.record_usage(jsonb) TO edict_backend;
