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

-- Painel de Auditoria (10/12/2026): periodo e paginacao por data, do mais recente para o mais antigo.
CREATE INDEX events_occurred_idx ON audit.events (occurred_at DESC, id DESC);
-- Origens distintas sem ler a tabela inteira (varredura por saltos no indice).
CREATE INDEX events_source_idx ON audit.events (source_schema, source_table);
