-- Edict | schema judiciary | tables
-- Scripts de criacao para schema novo; nao sao migrations.
-- Pre-requisitos: users, geo, matters e audit. Ordem: readme.md.

CREATE SCHEMA judiciary;

-- Tribunal.
CREATE TABLE judiciary.courts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  abbreviation varchar(20) NOT NULL UNIQUE CHECK (btrim(abbreviation) <> ''),
  name varchar(200) NOT NULL CHECK (btrim(name) <> ''),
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

-- Subsecao, comarca ou vara do trabalho.
CREATE TABLE judiciary.judicial_units (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  court_id uuid NOT NULL REFERENCES judiciary.courts (id) ON DELETE RESTRICT,
  -- federal_subsection: subsecao judiciaria. state_district: comarca. labor_court: vara do trabalho.
  kind text NOT NULL CHECK (kind IN ('federal_subsection', 'state_district', 'labor_court')),
  name varchar(160) NOT NULL CHECK (btrim(name) <> ''),
  -- Cidade-sede.
  city_id uuid NOT NULL REFERENCES geo.cities (id) ON DELETE RESTRICT,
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
CREATE UNIQUE INDEX judicial_units_name_key ON judiciary.judicial_units (court_id, kind, lower(btrim(name)));

-- Cidades que cada juizo atende.
CREATE TABLE judiciary.unit_cities (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  judicial_unit_id uuid NOT NULL REFERENCES judiciary.judicial_units (id) ON DELETE CASCADE,
  city_id uuid NOT NULL REFERENCES geo.cities (id) ON DELETE RESTRICT,
  source_url text NOT NULL CHECK (source_url ~ '^https://'),
  verified_on date NOT NULL,
  UNIQUE (judicial_unit_id, city_id),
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
CREATE INDEX unit_cities_city_idx ON judiciary.unit_cities (city_id);

-- Especialidade medica da pericia em cada juizo, conforme a condicao de saude (regra do escritorio).
CREATE TABLE judiciary.expert_specialties (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  judicial_unit_id uuid NOT NULL REFERENCES judiciary.judicial_units (id) ON DELETE CASCADE,
  condition text NOT NULL CHECK (condition IN ('orthopedic', 'rheumatologic', 'cardiac', 'ophthalmic', 'psychiatric', 'other')),
  specialty varchar(80) NOT NULL CHECK (btrim(specialty) <> ''),
  UNIQUE (judicial_unit_id, condition),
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

-- Temas dos tribunais. So os citaveis fundamentam uma peca.
CREATE TABLE judiciary.precedents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  court_id uuid NOT NULL REFERENCES judiciary.courts (id) ON DELETE RESTRICT,
  practice_area_id uuid NOT NULL REFERENCES matters.practice_areas (id) ON DELETE RESTRICT,
  -- Numero do tema.
  number integer NOT NULL CHECK (number > 0),
  subject text NOT NULL CHECK (btrim(subject) <> ''),
  question text,
  -- Tese oficial, literal; summary e o resumo conferido, quando a tese nao foi transcrita.
  thesis text,
  summary text,
  situation text NOT NULL,
  citable boolean NOT NULL DEFAULT false,
  notes text,
  source_url text NOT NULL CHECK (source_url ~ '^https://'),
  judged_on date,
  published_on date,
  final_on date,
  collected_on date NOT NULL,
  search tsvector GENERATED ALWAYS AS (
    setweight(to_tsvector('portuguese'::regconfig, coalesce(subject, '')), 'A')
    || setweight(to_tsvector('portuguese'::regconfig, coalesce(question, '')), 'B')
    || setweight(to_tsvector('portuguese'::regconfig, coalesce(thesis, summary, '')), 'C')) STORED,
  UNIQUE (court_id, number),
  CONSTRAINT precedents_citable_check CHECK (NOT citable OR coalesce(thesis, summary) IS NOT NULL),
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
CREATE INDEX precedents_search_idx ON judiciary.precedents USING gin (search);

-- Processos de cada tema.
CREATE TABLE judiciary.precedent_cases (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  precedent_id uuid NOT NULL REFERENCES judiciary.precedents (id) ON DELETE CASCADE,
  case_number varchar(120) NOT NULL CHECK (btrim(case_number) <> ''),
  -- Processo paradigma do tema.
  is_leading boolean NOT NULL DEFAULT false,
  source_url text CHECK (source_url ~ '^https://'),
  UNIQUE (precedent_id, case_number),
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
