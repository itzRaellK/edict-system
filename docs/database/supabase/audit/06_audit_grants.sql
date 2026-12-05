-- Operacoes aplicadas e conferidas em 2026-12-01T13:20:10.241974Z (Supabase PostgreSQL 17.12).
-- Edict | schema audit | grants
-- Base imutavel para movimentacoes de secrets. Ordem e limites: readme.md.

REVOKE ALL ON SCHEMA audit FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON ALL TABLES IN SCHEMA audit FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA audit FROM PUBLIC, anon, authenticated, service_role;

-- Pre-requisito global: edict_backend. Sem SELECT, UPDATE ou DELETE.
GRANT USAGE ON SCHEMA audit TO edict_backend;
GRANT INSERT (event_type,actor_id,source_schema,source_table,record_id,notes) ON audit.events TO edict_backend;
