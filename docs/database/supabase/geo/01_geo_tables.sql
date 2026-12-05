-- Edict | schema geo | tables
-- Criacao da base oficial de UFs e cidades, conforme revisao de 30/11/2026.
-- Aplicado e conferido no Supabase PostgreSQL 17.12 em 2026-11-30T15:39:59.356318Z.
-- Escopo: geo e a FK de users.users.city_id; sem dados pessoais.
-- Dependencias: users e seus triggers reutilizaveis. Ordem: readme.md.

CREATE SCHEMA geo;

CREATE TABLE geo.states (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  ibge_code varchar(2) NOT NULL UNIQUE CHECK (ibge_code ~ '^[0-9]{2}$'),
  abbreviation varchar(2) NOT NULL UNIQUE CHECK (abbreviation ~ '^[A-Z]{2}$'),
  name text NOT NULL CHECK (btrim(name) <> ''),
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'inactive')),
  created_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid REFERENCES users.users (id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid REFERENCES users.users (id) ON DELETE SET NULL,
  inactivated_at timestamptz,
  inactivated_by uuid REFERENCES users.users (id) ON DELETE SET NULL,
  CHECK (
    (status = 'active' AND inactivated_at IS NULL AND inactivated_by IS NULL)
    OR (status = 'inactive' AND inactivated_at IS NOT NULL)
  )
);

CREATE TABLE geo.cities (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  ibge_code varchar(7) NOT NULL UNIQUE CHECK (ibge_code ~ '^[0-9]{7}$'),
  state_id uuid NOT NULL REFERENCES geo.states (id) ON DELETE RESTRICT,
  name text NOT NULL CHECK (btrim(name) <> ''),
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'inactive')),
  created_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid REFERENCES users.users (id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid REFERENCES users.users (id) ON DELETE SET NULL,
  inactivated_at timestamptz,
  inactivated_by uuid REFERENCES users.users (id) ON DELETE SET NULL,
  CHECK (
    (status = 'active' AND inactivated_at IS NULL AND inactivated_by IS NULL)
    OR (status = 'inactive' AND inactivated_at IS NOT NULL)
  )
);

CREATE INDEX cities_state_idx ON geo.cities (state_id);

-- Integra o campo ja reservado no cadastro de usuarios. Nao recria users.
ALTER TABLE users.users
  ADD CONSTRAINT users_city_id_fkey
  FOREIGN KEY (city_id) REFERENCES geo.cities (id) ON DELETE RESTRICT;

COMMENT ON COLUMN geo.cities.ibge_code IS 'Codigo oficial do municipio no IBGE, usado para sincronizacao e correspondencia com CEP.';
COMMENT ON COLUMN users.users.city_id IS 'Cidade vinculada a geo.cities; a relacao e criada por 01_geo_tables.sql.';
