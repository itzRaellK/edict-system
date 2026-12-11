-- Edict | schema failures | tables
-- Scripts de criacao para schema novo; nao sao migrations. Pre-requisitos: users, audit. Ordem: readme.md.
-- Excecao as colunas universais (decisao do usuario em 11/12/2026), como audit e traces: registro tecnico gerado pelo sistema.

CREATE SCHEMA failures;

-- Uma linha por impressao digital (origem + cliente + onde + codigo): o mesmo erro agrupado, com contagem e estado.
CREATE TABLE failures.issues (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  fingerprint text NOT NULL CHECK (fingerprint ~ '^[0-9a-f]{64}$'),
  origin text NOT NULL CHECK (origin IN ('request','tool','record','job','task','process','client')),
  client text CHECK (client IN ('desktop','web','mobile')),
  place text NOT NULL CHECK (length(place) BETWEEN 1 AND 300),
  code text NOT NULL CHECK (code ~ '^[a-z][a-z0-9_]{2,59}$'),
  state text NOT NULL DEFAULT 'open' CHECK (state IN ('open','resolved','ignored')),
  occurrences bigint NOT NULL DEFAULT 0 CHECK (occurrences >= 0),
  first_seen_at timestamptz NOT NULL,
  last_seen_at timestamptz NOT NULL,
  last_occurrence_id uuid,
  resolved_at timestamptz,
  resolved_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid,
  CHECK ((state = 'resolved') = (resolved_at IS NOT NULL)),
  CHECK ((origin = 'client') = (client IS NOT NULL))
);
CREATE UNIQUE INDEX issues_fingerprint_key ON failures.issues (fingerprint);
CREATE INDEX issues_last_seen_idx ON failures.issues (last_seen_at DESC, id DESC);

-- Cada vez que aconteceu; so insercao, retencao de 90 dias (failures.purge_expired). Nomes de campo do OpenTelemetry.
CREATE TABLE failures.occurrences (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  issue_id uuid NOT NULL REFERENCES failures.issues (id) ON DELETE CASCADE,
  occurred_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  actor_id uuid,
  correlation_id text CHECK (length(correlation_id) <= 120),
  exception_type text CHECK (length(exception_type) <= 80),
  exception_message text CHECK (length(exception_message) <= 500),
  exception_stacktrace text CHECK (length(exception_stacktrace) <= 2000),
  detail text CHECK (length(detail) <= 1500),
  app_version text CHECK (length(app_version) <= 40)
);
CREATE INDEX occurrences_issue_idx ON failures.occurrences (issue_id, occurred_at DESC, id DESC);
CREATE INDEX occurrences_occurred_idx ON failures.occurrences (occurred_at);
CREATE INDEX occurrences_correlation_idx ON failures.occurrences (correlation_id) WHERE correlation_id IS NOT NULL;
