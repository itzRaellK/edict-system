-- Edict | schema ai | tables
-- Scripts de criacao para schema novo; nao sao migrations.
-- Pre-requisitos: users (set_record_metadata, current_actor_id, session_access), audit (log_change) e agents. Ordem: readme.md.
-- Valores de uso: numeric(18,6) com a moeda ISO 4217 ao lado.

CREATE SCHEMA ai;

-- Funcionalidades que usam IA. O codigo e a origem; o worker copia ao iniciar (ai.sync_features).
CREATE TABLE ai.features (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code varchar(60) NOT NULL UNIQUE CHECK (code ~ '^[a-z][a-z0-9_]*$'),
  name varchar(120) NOT NULL CHECK (btrim(name) <> ''),
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'inactive')),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  created_by uuid REFERENCES users.users (id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_by uuid REFERENCES users.users (id) ON DELETE SET NULL,
  inactivated_at timestamptz,
  inactivated_by uuid REFERENCES users.users (id) ON DELETE SET NULL,
  CHECK (
    (status = 'active' AND inactivated_at IS NULL AND inactivated_by IS NULL)
    OR (status = 'inactive' AND inactivated_at IS NOT NULL)
  )
);

-- Preco de cada modelo, por milhao de tokens, com vigencia. Troca de preco e uma linha nova.
CREATE TABLE ai.prices (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  provider text NOT NULL CHECK (provider IN ('openai', 'anthropic', 'local')),
  model varchar(120) NOT NULL CHECK (btrim(model) <> ''),
  input_price numeric(18,6) NOT NULL CHECK (input_price >= 0),
  -- Nulo: o provedor nao diferencia a entrada em cache, e vale input_price.
  cached_input_price numeric(18,6) CHECK (cached_input_price >= 0),
  output_price numeric(18,6) NOT NULL CHECK (output_price >= 0),
  currency char(3) NOT NULL DEFAULT 'USD' CHECK (currency ~ '^[A-Z]{3}$'),
  valid_from timestamptz NOT NULL DEFAULT now(),
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'inactive')),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  created_by uuid REFERENCES users.users (id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_by uuid REFERENCES users.users (id) ON DELETE SET NULL,
  inactivated_at timestamptz,
  inactivated_by uuid REFERENCES users.users (id) ON DELETE SET NULL,
  CHECK (
    (status = 'active' AND inactivated_at IS NULL AND inactivated_by IS NULL)
    OR (status = 'inactive' AND inactivated_at IS NOT NULL)
  )
);
CREATE UNIQUE INDEX prices_validity_key ON ai.prices (provider, model, valid_from) WHERE status = 'active';

-- Uma linha por chamada de modelo ou de embeddings. Imutavel (excecao autorizada as colunas universais, 22/12/2026):
-- so INSERT, por ai.record_usage. Retencao permanente.
CREATE TABLE ai.usage (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  occurred_at timestamptz NOT NULL,
  -- Quem atendeu de fato (com a reserva do pod, pode ser outro que o pedido).
  provider text NOT NULL CHECK (provider IN ('openai', 'anthropic', 'local')),
  model varchar(120) NOT NULL CHECK (btrim(model) <> ''),
  tier text CHECK (tier IN ('fast', 'balanced', 'strong')),
  kind text NOT NULL CHECK (kind IN ('response', 'embedding')),
  feature_id uuid NOT NULL REFERENCES ai.features (id) ON DELETE RESTRICT,
  agent_id uuid REFERENCES agents.agents (id) ON DELETE RESTRICT,
  -- Pessoa da sessao; nulo para trabalhos do Edict. Sem FK, como em audit, para nao travar a exclusao de usuarios.
  actor_id uuid,
  -- Pedido de ponta a ponta (UUID ou trace id W3C), para cruzar com traces e failures.
  request_id varchar(36) CHECK (request_id ~ '^[0-9a-f-]{32,36}$'),
  input_tokens integer NOT NULL CHECK (input_tokens >= 0),
  cached_input_tokens integer NOT NULL DEFAULT 0 CHECK (cached_input_tokens >= 0 AND cached_input_tokens <= input_tokens),
  output_tokens integer NOT NULL DEFAULT 0 CHECK (output_tokens >= 0),
  -- Pelo preco vigente na chamada; nulo sem preco cadastrado.
  cost numeric(18,6) CHECK (cost >= 0),
  currency char(3) CHECK (currency ~ '^[A-Z]{3}$'),
  CHECK ((cost IS NULL) = (currency IS NULL)),
  CHECK (kind = 'response' OR (tier IS NULL AND output_tokens = 0))
);
CREATE INDEX usage_recent_idx ON ai.usage (occurred_at DESC, id DESC);
CREATE INDEX usage_feature_idx ON ai.usage (feature_id, occurred_at DESC);
CREATE INDEX usage_agent_idx ON ai.usage (agent_id, occurred_at DESC) WHERE agent_id IS NOT NULL;
CREATE INDEX usage_model_idx ON ai.usage (model, occurred_at DESC);
CREATE INDEX usage_actor_idx ON ai.usage (actor_id, occurred_at DESC) WHERE actor_id IS NOT NULL;
