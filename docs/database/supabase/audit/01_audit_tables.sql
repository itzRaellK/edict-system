-- Operacoes aplicadas e conferidas em 2026-12-01T13:20:10.241974Z (Supabase PostgreSQL 17.12).
-- Edict | schema audit | tables
-- Base imutavel para movimentacoes de secrets. Ordem e limites: readme.md.

CREATE SCHEMA audit;
CREATE TABLE audit.events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  occurred_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  event_type text NOT NULL,
  actor_id text NOT NULL,
  source_schema text NOT NULL,
  source_table text NOT NULL,
  record_id text NOT NULL,
  notes text NOT NULL
);
