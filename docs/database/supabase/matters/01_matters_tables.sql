-- Edict | schema matters | tables
-- Scripts de criacao para schema novo; nao sao migrations.
-- Pre-requisitos: users (set_record_metadata) e audit. Ordem: readme.md.

CREATE SCHEMA matters;

CREATE TABLE matters.practice_areas (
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
CREATE UNIQUE INDEX practice_areas_name_key ON matters.practice_areas (lower(btrim(name)));

-- Tipo de acao com nome oficial; a area do lead e lida pelo tipo.
CREATE TABLE matters.matter_types (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  practice_area_id uuid NOT NULL REFERENCES matters.practice_areas (id) ON DELETE RESTRICT,
  name varchar(160) NOT NULL CHECK (btrim(name) <> ''),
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
CREATE UNIQUE INDEX matter_types_name_key ON matters.matter_types (practice_area_id, lower(btrim(name)));
ALTER TABLE matters.matter_types ADD CONSTRAINT matter_types_id_area_key UNIQUE (id, practice_area_id);

-- Fluxo dos processos (21/12/2026): fases (Administrativo, Judicial, Encerramento) e as etapas de cada uma.
CREATE TABLE matters.case_phases (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name varchar(80) NOT NULL CHECK (btrim(name) <> ''),
  sort_order integer NOT NULL,
  closes_case boolean NOT NULL DEFAULT false,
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
CREATE UNIQUE INDEX case_phases_name_key ON matters.case_phases (lower(btrim(name)));
CREATE UNIQUE INDEX case_phases_order_key ON matters.case_phases (sort_order);

CREATE TABLE matters.case_steps (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  phase_id uuid NOT NULL REFERENCES matters.case_phases (id) ON DELETE RESTRICT,
  name varchar(120) NOT NULL CHECK (btrim(name) <> ''),
  sort_order integer NOT NULL,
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
CREATE UNIQUE INDEX case_steps_name_key ON matters.case_steps (phase_id, lower(btrim(name)));
CREATE UNIQUE INDEX case_steps_order_key ON matters.case_steps (phase_id, sort_order);

-- Processo (implementacao de teste, 06/12/2026). Requer customers.clients e users.users.
CREATE TABLE matters.cases (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  client_id uuid NOT NULL REFERENCES customers.clients (id) ON DELETE CASCADE,
  practice_area_id uuid NOT NULL REFERENCES matters.practice_areas (id) ON DELETE RESTRICT,
  matter_type_id uuid NOT NULL,
  responsible_user_id uuid NOT NULL REFERENCES users.users (id) ON DELETE RESTRICT,
  protocol_number varchar(40) CHECK (protocol_number IS NULL OR btrim(protocol_number) <> ''),
  lawsuit_number varchar(20) CHECK (lawsuit_number IS NULL OR lawsuit_number ~ '^[0-9]{20}$'),
  -- A fase e a da etapa.
  step_id uuid NOT NULL REFERENCES matters.case_steps (id) ON DELETE RESTRICT,
  notes varchar(3000) CHECK (btrim(notes) <> ''),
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
  ),
  -- O tipo principal pertence a area.
  FOREIGN KEY (matter_type_id, practice_area_id) REFERENCES matters.matter_types (id, practice_area_id) ON DELETE RESTRICT
);
CREATE INDEX cases_client_idx ON matters.cases (client_id);
CREATE INDEX cases_responsible_idx ON matters.cases (responsible_user_id);

-- Tipos de acao secundarios e historico do fluxo; saem em cascata no hard delete do processo.
CREATE TABLE matters.case_matter_types (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  case_id uuid NOT NULL REFERENCES matters.cases (id) ON DELETE CASCADE,
  matter_type_id uuid NOT NULL REFERENCES matters.matter_types (id) ON DELETE RESTRICT,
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
  ),
  UNIQUE (case_id, matter_type_id)
);

-- Cada linha e a entrada do processo em uma etapa; a primeira e a criacao.
CREATE TABLE matters.case_progress (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  case_id uuid NOT NULL REFERENCES matters.cases (id) ON DELETE CASCADE,
  step_id uuid NOT NULL REFERENCES matters.case_steps (id) ON DELETE RESTRICT,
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
CREATE INDEX case_progress_case_idx ON matters.case_progress (case_id, created_at);
