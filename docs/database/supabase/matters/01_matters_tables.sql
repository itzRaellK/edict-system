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

-- Pasta de processo do cliente. Requer customers.clients: executar depois de customers/01.
CREATE TABLE matters.cases (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  client_id uuid NOT NULL REFERENCES customers.clients (id) ON DELETE RESTRICT,
  name varchar(160) NOT NULL CHECK (btrim(name) <> ''),
  matter_type_id uuid REFERENCES matters.matter_types (id) ON DELETE RESTRICT,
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
CREATE UNIQUE INDEX cases_client_name_key ON matters.cases (client_id, lower(btrim(name)));
