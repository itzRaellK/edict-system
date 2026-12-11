-- Edict | schema runpod | tables
-- Scripts de criacao para schema novo; nao sao migrations.
-- Pre-requisitos: users (set_record_metadata, current_actor_id), audit e integrations. Ordem: readme.md.
-- Valores de uso (GPU por tempo): numeric(18,6) com a moeda ISO 4217 ao lado.

CREATE SCHEMA runpod;

-- Pod de GPU controlado pelo Edict; o estado (ligado, parado) vem da API do RunPod, nao e gravado.
CREATE TABLE runpod.pods (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  integration_id uuid NOT NULL REFERENCES integrations.integrations (id) ON DELETE RESTRICT,
  pod_id varchar(40) NOT NULL CHECK (pod_id ~ '^[a-z0-9]{6,40}$'),
  name varchar(80) NOT NULL CHECK (btrim(name) <> ''),
  automatic boolean NOT NULL DEFAULT false,
  -- Horario do controle automatico, em horario de Brasilia (America/Sao_Paulo).
  start_time time NOT NULL DEFAULT '07:00',
  stop_time time NOT NULL DEFAULT '19:00',
  -- 1 = segunda ... 7 = domingo (ISO).
  weekdays smallint[] NOT NULL DEFAULT '{1,2,3,4,5}' CHECK (cardinality(weekdays) BETWEEN 1 AND 7 AND weekdays <@ '{1,2,3,4,5,6,7}'),
  idle_minutes integer NOT NULL DEFAULT 30 CHECK (idle_minutes BETWEEN 5 AND 720),
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'inactive')),
  created_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid,
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid,
  inactivated_at timestamptz,
  inactivated_by uuid,
  CHECK (stop_time > start_time),
  CHECK (
    (status = 'active' AND inactivated_at IS NULL AND inactivated_by IS NULL)
    OR (status = 'inactive' AND inactivated_at IS NOT NULL)
  )
);
CREATE UNIQUE INDEX pods_pod_id_key ON runpod.pods (pod_id);

-- Leituras do saldo da conta; uma recarga aparece como aumento entre duas leituras.
CREATE TABLE runpod.balances (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  read_at timestamptz NOT NULL,
  balance numeric(18,6) NOT NULL,
  currency char(3) NOT NULL DEFAULT 'USD' CHECK (currency ~ '^[A-Z]{3}$'),
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'inactive')),
  created_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid,
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid,
  inactivated_at timestamptz,
  inactivated_by uuid,
  CHECK (
    (status = 'active' AND inactivated_at IS NULL AND inactivated_by IS NULL)
    OR (status = 'inactive' AND inactivated_at IS NOT NULL)
  )
);
CREATE INDEX balances_read_at_idx ON runpod.balances (read_at DESC);

-- Gasto por pod e por periodo, sincronizado da API; sincronizar de novo atualiza o periodo.
CREATE TABLE runpod.charges (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  pod_id uuid NOT NULL REFERENCES runpod.pods (id) ON DELETE CASCADE,
  period_start timestamptz NOT NULL,
  period_end timestamptz NOT NULL,
  amount numeric(18,6) NOT NULL CHECK (amount >= 0),
  currency char(3) NOT NULL DEFAULT 'USD' CHECK (currency ~ '^[A-Z]{3}$'),
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'inactive')),
  created_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid,
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid,
  inactivated_at timestamptz,
  inactivated_by uuid,
  CHECK (period_end > period_start),
  CHECK (
    (status = 'active' AND inactivated_at IS NULL AND inactivated_by IS NULL)
    OR (status = 'inactive' AND inactivated_at IS NOT NULL)
  )
);
CREATE UNIQUE INDEX charges_period_key ON runpod.charges (pod_id, period_start);
CREATE INDEX charges_period_idx ON runpod.charges (period_start DESC);
