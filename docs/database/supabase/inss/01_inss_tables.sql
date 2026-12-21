-- Edict | schema inss | tables
-- Scripts de criacao para schema novo; nao sao migrations.
-- Pre-requisitos: users, geo e audit. Ordem: readme.md.

CREATE SCHEMA inss;

-- Agencia da Previdencia Social.
CREATE TABLE inss.agencies (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  -- Codigo da APS.
  code varchar(8) UNIQUE CHECK (code ~ '^[0-9]{8}$'),
  city_id uuid NOT NULL REFERENCES geo.cities (id) ON DELETE RESTRICT,
  -- Rua e numero.
  address varchar(240) NOT NULL CHECK (btrim(address) <> ''),
  neighborhood varchar(160),
  postal_code varchar(8) NOT NULL CHECK (postal_code ~ '^[0-9]{8}$'),
  notes text,
  source_url text CHECK (source_url ~ '^https://'),
  -- Sem data, o endereco ainda precisa ser conferido.
  verified_on date,
  CHECK (verified_on IS NULL OR source_url IS NOT NULL),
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
CREATE INDEX agencies_city_idx ON inss.agencies (city_id);

-- Cidades que cada agencia atende.
CREATE TABLE inss.agency_cities (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  agency_id uuid NOT NULL REFERENCES inss.agencies (id) ON DELETE CASCADE,
  city_id uuid NOT NULL REFERENCES geo.cities (id) ON DELETE RESTRICT,
  -- De onde veio o vinculo.
  origin varchar(240) NOT NULL CHECK (btrim(origin) <> ''),
  verified_on date,
  UNIQUE (agency_id, city_id),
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
CREATE UNIQUE INDEX agency_cities_city_key ON inss.agency_cities (city_id) WHERE status = 'active';
