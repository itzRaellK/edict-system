-- Edict | schema traces | tables
-- Registro imutavel de execucao da Sophia. Regras, retencao e ordem: readme.md.

CREATE SCHEMA traces;

CREATE TABLE traces.runs (
  id uuid PRIMARY KEY,
  request_id uuid NOT NULL UNIQUE,
  conversation_id uuid NOT NULL REFERENCES sophia.conversations(id) ON DELETE CASCADE,
  actor_id uuid NOT NULL REFERENCES users.users(id) ON DELETE CASCADE,
  provider text NOT NULL CHECK (provider IN ('openai','anthropic')),
  started_at timestamptz NOT NULL,
  finished_at timestamptz NOT NULL CHECK (finished_at >= started_at),
  outcome text NOT NULL CHECK (outcome IN ('completed','failed','cancelled')),
  error_code text CHECK (error_code ~ '^[a-z_]{3,60}$'),
  question text NOT NULL,
  answer text,
  CHECK (outcome <> 'completed' OR error_code IS NULL)
);
CREATE INDEX runs_started_at_idx ON traces.runs (started_at);
CREATE INDEX runs_conversation_idx ON traces.runs (conversation_id);
CREATE INDEX runs_actor_idx ON traces.runs (actor_id, started_at);

CREATE TABLE traces.steps (
  id uuid PRIMARY KEY,
  run_id uuid NOT NULL REFERENCES traces.runs(id) ON DELETE CASCADE,
  parent_id uuid REFERENCES traces.steps(id) ON DELETE CASCADE,
  sequence integer NOT NULL CHECK (sequence >= 0),
  kind text NOT NULL CHECK (kind IN ('model_call','subagent','tool')),
  name text NOT NULL CHECK (length(name) BETWEEN 1 AND 120),
  model text,
  input_tokens integer CHECK (input_tokens >= 0),
  output_tokens integer CHECK (output_tokens >= 0),
  started_at timestamptz NOT NULL,
  duration_ms integer NOT NULL CHECK (duration_ms >= 0),
  outcome text NOT NULL CHECK (outcome IN ('completed','failed','cancelled')),
  error_code text CHECK (error_code ~ '^[a-z_]{3,60}$'),
  input text,
  output text,
  UNIQUE (run_id, sequence),
  CHECK (kind = 'model_call' OR (model IS NULL AND input_tokens IS NULL AND output_tokens IS NULL))
);
CREATE INDEX steps_parent_idx ON traces.steps (parent_id);
CREATE INDEX steps_name_idx ON traces.steps (kind, name, started_at);
