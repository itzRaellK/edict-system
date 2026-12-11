-- Operacoes aplicadas e conferidas em 2026-12-01T13:20:10.241974Z (Supabase PostgreSQL 17.12).
-- Edict | schema audit | grants
-- Base imutavel para movimentacoes de secrets. Ordem e limites: readme.md.

REVOKE ALL ON SCHEMA audit FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON ALL TABLES IN SCHEMA audit FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA audit FROM PUBLIC, anon, authenticated, service_role;

-- Pre-requisito global: edict_backend. Sem SELECT, UPDATE ou DELETE.
GRANT USAGE ON SCHEMA audit TO edict_backend;
GRANT INSERT (event_type,actor_id,source_schema,source_table,record_id,notes) ON audit.events TO edict_backend;

-- Painel de Auditoria (10/12/2026): leitura pelas views e contagem por RPC; eventos continuam imutaveis.
GRANT USAGE ON SCHEMA audit TO authenticated;
GRANT SELECT ON audit.events_overview, audit.event_filter_options TO authenticated;
GRANT EXECUTE ON FUNCTION audit.event_counts(timestamptz,timestamptz,text,text[],text[],uuid,text) TO authenticated;

GRANT SELECT ON audit.event_snapshots_overview TO authenticated;
GRANT EXECUTE ON FUNCTION audit.purge_snapshots() TO edict_backend;

-- audit_inspector (11/12/2026): o backend le a trilha na sessao de quem pergunta; resumo por origem e por pessoa.
GRANT EXECUTE ON FUNCTION audit.event_breakdown(timestamptz,timestamptz) TO authenticated, edict_backend;
GRANT SELECT ON audit.events_overview, audit.event_snapshots_overview TO edict_backend;
GRANT EXECUTE ON FUNCTION audit.event_counts(timestamptz,timestamptz,text,text[],text[],uuid,text) TO edict_backend;
