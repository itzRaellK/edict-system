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

-- Fluxo dos processos (implementacao de teste, 06/12/2026): situacoes, estagios e atividades.
CREATE TABLE matters.case_situations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name varchar(80) NOT NULL CHECK (btrim(name) <> ''),
  sort_order integer NOT NULL DEFAULT 0,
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
CREATE UNIQUE INDEX case_situations_name_key ON matters.case_situations (lower(btrim(name)));

CREATE TABLE matters.case_stages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name varchar(80) NOT NULL CHECK (btrim(name) <> ''),
  track text NOT NULL CHECK (track IN ('administrative', 'judicial')),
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
CREATE UNIQUE INDEX case_stages_name_key ON matters.case_stages (lower(btrim(name)));
CREATE UNIQUE INDEX case_stages_order_key ON matters.case_stages (sort_order);

CREATE TABLE matters.case_activities (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  stage_id uuid NOT NULL REFERENCES matters.case_stages (id) ON DELETE RESTRICT,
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
  ),
  UNIQUE (id, stage_id)
);
CREATE UNIQUE INDEX case_activities_name_key ON matters.case_activities (stage_id, lower(btrim(name)));
CREATE UNIQUE INDEX case_activities_order_key ON matters.case_activities (stage_id, sort_order);

-- Processo (implementacao de teste, 06/12/2026). Requer customers.clients e users.users.
CREATE TABLE matters.cases (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  client_id uuid NOT NULL REFERENCES customers.clients (id) ON DELETE RESTRICT,
  name varchar(160) NOT NULL CHECK (btrim(name) <> ''),
  practice_area_id uuid NOT NULL REFERENCES matters.practice_areas (id) ON DELETE RESTRICT,
  matter_type_id uuid NOT NULL,
  responsible_user_id uuid NOT NULL REFERENCES users.users (id) ON DELETE RESTRICT,
  protocol_number varchar(40) CHECK (protocol_number IS NULL OR btrim(protocol_number) <> ''),
  lawsuit_number varchar(20) CHECK (lawsuit_number IS NULL OR lawsuit_number ~ '^[0-9]{20}$'),
  stage_id uuid NOT NULL REFERENCES matters.case_stages (id) ON DELETE RESTRICT,
  activity_id uuid NOT NULL,
  situation_id uuid NOT NULL REFERENCES matters.case_situations (id) ON DELETE RESTRICT,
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
  -- O tipo principal pertence a area; a atividade atual pertence ao estagio atual.
  FOREIGN KEY (matter_type_id, practice_area_id) REFERENCES matters.matter_types (id, practice_area_id) ON DELETE RESTRICT,
  FOREIGN KEY (activity_id, stage_id) REFERENCES matters.case_activities (id, stage_id) ON DELETE RESTRICT
);
CREATE UNIQUE INDEX cases_client_name_key ON matters.cases (client_id, lower(btrim(name)));
CREATE INDEX cases_responsible_idx ON matters.cases (responsible_user_id);

-- Tipos de acao secundarios e historico do fluxo.
CREATE TABLE matters.case_matter_types (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  case_id uuid NOT NULL REFERENCES matters.cases (id) ON DELETE RESTRICT,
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

CREATE TABLE matters.case_progress (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  case_id uuid NOT NULL REFERENCES matters.cases (id) ON DELETE RESTRICT,
  kind text NOT NULL CHECK (kind IN ('started', 'activity_completed', 'situation_changed')),
  stage_id uuid NOT NULL REFERENCES matters.case_stages (id) ON DELETE RESTRICT,
  activity_id uuid REFERENCES matters.case_activities (id) ON DELETE RESTRICT,
  situation_id uuid REFERENCES matters.case_situations (id) ON DELETE RESTRICT,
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
  CHECK (
    (kind = 'situation_changed' AND situation_id IS NOT NULL)
    OR (kind <> 'situation_changed' AND activity_id IS NOT NULL AND situation_id IS NULL)
  )
);
CREATE INDEX case_progress_case_idx ON matters.case_progress (case_id, created_at);
