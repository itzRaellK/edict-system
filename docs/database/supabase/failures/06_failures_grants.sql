-- Edict | schema failures | grants

REVOKE ALL ON SCHEMA failures FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON ALL TABLES IN SCHEMA failures FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA failures FROM PUBLIC, anon, authenticated, service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA failures REVOKE ALL ON TABLES FROM PUBLIC, anon, authenticated, service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA failures REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC, anon, authenticated, service_role;

-- Desktop: leitura pelas views, numeros por RPC e mudanca do estado da issue (escrita direta, grant por coluna).
GRANT USAGE ON SCHEMA failures TO authenticated;
GRANT SELECT ON failures.issues_overview, failures.occurrences_overview TO authenticated;
GRANT EXECUTE ON FUNCTION failures.summary(timestamptz,timestamptz) TO authenticated;
GRANT SELECT (id), UPDATE (state) ON failures.issues TO authenticated;

-- Backend: registra falhas, purga por retencao e le pelas views (subagente audit_inspector).
GRANT USAGE ON SCHEMA failures TO edict_backend;
GRANT EXECUTE ON FUNCTION failures.record_many(jsonb), failures.purge_expired() TO edict_backend;
GRANT SELECT ON failures.issues_overview, failures.occurrences_overview TO edict_backend;
GRANT EXECUTE ON FUNCTION failures.summary(timestamptz,timestamptz) TO edict_backend;
