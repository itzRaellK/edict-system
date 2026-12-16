-- Edict | schema twilio | tables
-- Scripts de criacao para schema novo; nao sao migrations.
-- Pre-requisitos: users (set_record_metadata, current_actor_id), audit, integrations, messaging e failures. Ordem: readme.md.
-- Valores de uso: numeric(18,6) com a moeda ISO 4217 ao lado.

CREATE SCHEMA twilio;

-- Recurso Message da Twilio ligado a mensagem das Conversas: SID, estado bruto, erro e preco cobrado.
-- O texto e o telefone ficam so em messaging; aqui ficam os dados do provedor.
CREATE TABLE twilio.messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  message_id uuid NOT NULL REFERENCES messaging.messages (id) ON DELETE CASCADE,
  message_sid varchar(34) NOT NULL CHECK (message_sid ~ '^(SM|MM)[0-9a-f]{32}$'),
  direction text NOT NULL CHECK (direction IN ('inbound', 'outbound')),
  -- Estado como a Twilio informa (queued, sending, sent, delivered, read, undelivered, failed, received...).
  twilio_status varchar(20) NOT NULL CHECK (twilio_status ~ '^[a-z_]{3,20}$'),
  error_code integer CHECK (error_code > 0),
  price numeric(18,6),
  currency char(3) CHECK (currency ~ '^[A-Z]{3}$'),
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'inactive')),
  created_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid,
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid,
  inactivated_at timestamptz,
  inactivated_by uuid,
  CHECK ((price IS NULL) = (currency IS NULL)),
  CHECK (
    (status = 'active' AND inactivated_at IS NULL AND inactivated_by IS NULL)
    OR (status = 'inactive' AND inactivated_at IS NOT NULL)
  )
);
CREATE UNIQUE INDEX messages_sid_key ON twilio.messages (message_sid);
CREATE UNIQUE INDEX messages_message_key ON twilio.messages (message_id);

-- Cada webhook recebido (mensagem nova ou status de entrega), gravado antes de processar.
-- Sem corpo, telefone ou nome: so a chave do evento, o SID, o estado e o resultado do processamento.
CREATE TABLE twilio.webhook_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  event_key varchar(80) NOT NULL,
  kind text NOT NULL CHECK (kind IN ('message', 'status')),
  message_sid varchar(34) NOT NULL CHECK (message_sid ~ '^(SM|MM)[0-9a-f]{32}$'),
  twilio_status varchar(20) CHECK (twilio_status ~ '^[a-z_]{3,20}$'),
  error_code integer CHECK (error_code > 0),
  processing_state text NOT NULL DEFAULT 'pending' CHECK (processing_state IN ('pending', 'processed', 'ignored', 'failed')),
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
CREATE UNIQUE INDEX webhook_events_key ON twilio.webhook_events (event_key);
CREATE INDEX webhook_events_created_idx ON twilio.webhook_events (created_at DESC);

-- Leituras do saldo da conta, feitas pelo worker de tempo em tempo; uma recarga aparece como aumento entre duas leituras.
CREATE TABLE twilio.balances (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  read_at timestamptz NOT NULL,
  balance numeric(18,6) NOT NULL,
  currency char(3) NOT NULL CHECK (currency ~ '^[A-Z]{3}$'),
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
CREATE INDEX balances_read_at_idx ON twilio.balances (read_at DESC);

-- Uso diario por categoria (Usage Records), sincronizado pelo worker; sincronizar de novo atualiza o dia.
CREATE TABLE twilio.usage_records (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  usage_date date NOT NULL,
  category varchar(80) NOT NULL CHECK (category ~ '^[a-z0-9_-]{2,80}$'),
  description varchar(160) NOT NULL,
  count numeric(18,6),
  count_unit varchar(40),
  usage numeric(18,6),
  usage_unit varchar(40),
  price numeric(18,6) NOT NULL,
  currency char(3) NOT NULL CHECK (currency ~ '^[A-Z]{3}$'),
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
CREATE UNIQUE INDEX usage_records_day_key ON twilio.usage_records (usage_date, category);
CREATE INDEX usage_records_date_idx ON twilio.usage_records (usage_date DESC);

-- Codigos de erro da Twilio com a descricao em portugues, para mostrar o motivo real de uma falha (entrega, envio,
-- webhook). Cresce conforme os erros aparecem; codigo sem descricao cadastrada aparece so como numero.
CREATE TABLE twilio.error_codes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code integer NOT NULL CHECK (code > 0),
  description varchar(300) NOT NULL CHECK (btrim(description) <> ''),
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
CREATE UNIQUE INDEX error_codes_code_key ON twilio.error_codes (code);
