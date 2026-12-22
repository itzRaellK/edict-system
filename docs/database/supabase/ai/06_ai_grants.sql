-- Edict | schema ai | grants

REVOKE ALL ON SCHEMA ai FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON ALL TABLES IN SCHEMA ai FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA ai FROM PUBLIC, anon, authenticated, service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA ai REVOKE ALL ON TABLES FROM PUBLIC, anon, authenticated, service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA ai REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC, anon, authenticated, service_role;

-- Desktop: leitura pelas views, totais por RPC e escrita direta dos precos (grants por coluna).
GRANT USAGE ON SCHEMA ai TO authenticated;
GRANT SELECT ON ai.usage_overview, ai.prices_overview, ai.usage_filter_options TO authenticated;
GRANT EXECUTE ON FUNCTION ai.usage_totals(timestamptz,timestamptz), ai.usage_counts(timestamptz,timestamptz,text),
  ai.usage_breakdown(timestamptz,timestamptz) TO authenticated;
GRANT SELECT (id),
  INSERT (provider,model,input_price,cached_input_price,output_price,currency,valid_from),
  UPDATE (provider,model,input_price,cached_input_price,output_price,currency,valid_from,status),
  DELETE ON ai.prices TO authenticated;

-- Backend: copia o catalogo de funcionalidades e grava o uso, sem acesso direto as tabelas.
GRANT USAGE ON SCHEMA ai TO edict_backend;
GRANT EXECUTE ON FUNCTION ai.sync_features(jsonb), ai.record_usage(jsonb) TO edict_backend;
