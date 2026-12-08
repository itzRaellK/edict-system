-- Edict | schema context | tables
-- Scripts de criacao para schema novo; nao sao migrations.
-- Pre-requisitos: users, customers, matters, documents e audit. Ordem: readme.md.

CREATE SCHEMA context;

-- Tipos de movimentacao (trabalho feito com o cliente); catalogo editavel.
CREATE TABLE context.interaction_kinds (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name varchar(80) NOT NULL CHECK (btrim(name) <> ''),
  sort_order integer NOT NULL DEFAULT 0,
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
CREATE UNIQUE INDEX interaction_kinds_name_key ON context.interaction_kinds (lower(btrim(name)));

-- Demanda: a pessoa (cliente ou lead) e o assunto (tipo de acao); pode virar um processo. So FKs, sem texto.
CREATE TABLE context.demands (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  client_id uuid REFERENCES customers.clients (id) ON DELETE RESTRICT,
  lead_id uuid REFERENCES customers.leads (id) ON DELETE RESTRICT,
  matter_type_id uuid NOT NULL REFERENCES matters.matter_types (id) ON DELETE RESTRICT,
  case_id uuid UNIQUE REFERENCES matters.cases (id) ON DELETE SET NULL,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'inactive')),
  created_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid,
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid,
  inactivated_at timestamptz,
  inactivated_by uuid,
  CHECK (num_nonnulls(client_id, lead_id) >= 1),
  CHECK (
    (status = 'active' AND inactivated_at IS NULL AND inactivated_by IS NULL)
    OR (status = 'inactive' AND inactivated_at IS NOT NULL)
  )
);
CREATE INDEX demands_client_idx ON context.demands (client_id);
CREATE INDEX demands_lead_idx ON context.demands (lead_id);

-- Movimentacao: o trabalho feito com o cliente (atendimento, visita, ligacao, retorno), com o relato.
CREATE TABLE context.interactions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  client_id uuid REFERENCES customers.clients (id) ON DELETE RESTRICT,
  lead_id uuid REFERENCES customers.leads (id) ON DELETE RESTRICT,
  kind_id uuid NOT NULL REFERENCES context.interaction_kinds (id) ON DELETE RESTRICT,
  occurred_at timestamptz NOT NULL DEFAULT now(),
  unit_id uuid NOT NULL REFERENCES users.units (id) ON DELETE RESTRICT,
  report varchar(20000) NOT NULL CHECK (btrim(report) <> ''),
  pending varchar(5000) CHECK (btrim(pending) <> ''),
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'inactive')),
  created_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid,
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid,
  inactivated_at timestamptz,
  inactivated_by uuid,
  CHECK (num_nonnulls(client_id, lead_id) >= 1),
  CHECK (
    (status = 'active' AND inactivated_at IS NULL AND inactivated_by IS NULL)
    OR (status = 'inactive' AND inactivated_at IS NOT NULL)
  )
);
CREATE INDEX interactions_client_idx ON context.interactions (client_id, occurred_at DESC);
CREATE INDEX interactions_lead_idx ON context.interactions (lead_id, occurred_at DESC);

-- Movimentacao <-> demanda; sem ligacao, a movimentacao e geral da pessoa.
CREATE TABLE context.interaction_demands (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  interaction_id uuid NOT NULL REFERENCES context.interactions (id) ON DELETE CASCADE,
  demand_id uuid NOT NULL REFERENCES context.demands (id) ON DELETE CASCADE,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'inactive')),
  created_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid,
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid,
  inactivated_at timestamptz,
  inactivated_by uuid,
  UNIQUE (interaction_id, demand_id),
  CHECK (
    (status = 'active' AND inactivated_at IS NULL AND inactivated_by IS NULL)
    OR (status = 'inactive' AND inactivated_at IS NOT NULL)
  )
);
CREATE INDEX interaction_demands_demand_idx ON context.interaction_demands (demand_id);

-- Documento do cliente <-> demanda, antes de existir processo (lead nao tem documentos).
CREATE TABLE context.demand_documents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  demand_id uuid NOT NULL REFERENCES context.demands (id) ON DELETE CASCADE,
  document_id uuid NOT NULL REFERENCES documents.documents (id) ON DELETE RESTRICT,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'inactive')),
  created_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid,
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid,
  inactivated_at timestamptz,
  inactivated_by uuid,
  UNIQUE (demand_id, document_id),
  CHECK (
    (status = 'active' AND inactivated_at IS NULL AND inactivated_by IS NULL)
    OR (status = 'inactive' AND inactivated_at IS NOT NULL)
  )
);
CREATE INDEX demand_documents_document_idx ON context.demand_documents (document_id);
