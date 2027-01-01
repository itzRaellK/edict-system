-- Edict | schema users | tables
-- Clean installation only. See readme.md for dependencies.

CREATE SCHEMA users;

CREATE TABLE users.units (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL CHECK (btrim(name) <> ''),
  description text,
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

CREATE TABLE users.sectors (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL CHECK (btrim(name) <> ''),
  description text,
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

CREATE TABLE users.roles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL CHECK (btrim(name) <> ''),
  description text,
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

CREATE TABLE users.contract_types (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL CHECK (btrim(name) <> ''),
  description text,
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

CREATE TABLE users.job_positions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL CHECK (btrim(name) <> ''),
  description text,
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

CREATE TABLE users.gender_types (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL UNIQUE CHECK (char_length(btrim(name)) BETWEEN 1 AND 120 AND name=btrim(name)),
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

CREATE TABLE users.users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  auth_user_id uuid UNIQUE REFERENCES auth.users (id) ON DELETE RESTRICT,
  name varchar(120) NOT NULL CHECK (btrim(name) <> ''),
  cpf text CONSTRAINT users_cpf_format CHECK (cpf ~ '^[0-9]{11}$'),
  birth_date date,
  gender_id uuid CONSTRAINT users_gender_id_fkey REFERENCES users.gender_types (id) ON DELETE RESTRICT,
  corporate_email text,
  personal_email text,
  phone text,
  postal_code text,
  address text,
  address_number text,
  address_complement text,
  neighborhood text,
  city_id uuid,
  clothing_size text,
  -- Optional bar registration, stored as the state abbreviation and registration number.
  oab varchar(9) CONSTRAINT users_oab_check CHECK (oab ~ '^[A-Z]{2}[0-9]{1,6}[A-Z]?$') CONSTRAINT users_oab_key UNIQUE,
  unit_id uuid REFERENCES users.units (id) ON DELETE RESTRICT,
  sector_id uuid REFERENCES users.sectors (id) ON DELETE RESTRICT,
  role_id uuid REFERENCES users.roles (id) ON DELETE RESTRICT,
  contract_type_id uuid REFERENCES users.contract_types (id) ON DELETE RESTRICT,
  job_position_id uuid REFERENCES users.job_positions (id) ON DELETE RESTRICT,
  is_unit_manager boolean NOT NULL DEFAULT false,
  is_sector_leader boolean NOT NULL DEFAULT false,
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
  CHECK (status = 'inactive' OR (unit_id IS NOT NULL AND sector_id IS NOT NULL AND role_id IS NOT NULL)),
  CHECK (NOT is_unit_manager OR unit_id IS NOT NULL),
  CHECK (NOT is_sector_leader OR (unit_id IS NOT NULL AND sector_id IS NOT NULL)),
  CHECK (auth_user_id IS NULL OR (corporate_email IS NOT NULL AND btrim(corporate_email) <> ''))
);

CREATE TABLE users.salaries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users.users (id) ON DELETE RESTRICT,
  amount numeric(14,2) NOT NULL CHECK (amount >= 0),
  currency_code varchar(3) NOT NULL CHECK (currency_code ~ '^[A-Z]{3}$'),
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

CREATE TABLE users.bank_accounts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users.users (id) ON DELETE RESTRICT,
  bank_code text NOT NULL,
  branch_number text,
  account_number text NOT NULL,
  account_type text,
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
  UNIQUE (id, user_id)
);

CREATE TABLE users.pix (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users.users (id) ON DELETE RESTRICT,
  bank_account_id uuid NOT NULL,
  key_type text NOT NULL CHECK (btrim(key_type) <> ''),
  key_value text NOT NULL CHECK (btrim(key_value) <> ''),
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
  FOREIGN KEY (bank_account_id, user_id)
    REFERENCES users.bank_accounts (id, user_id) ON DELETE RESTRICT
);

-- Actor references are added after users.users exists.
ALTER TABLE users.units
  ADD FOREIGN KEY (created_by) REFERENCES users.users (id) ON DELETE SET NULL,
  ADD FOREIGN KEY (updated_by) REFERENCES users.users (id) ON DELETE SET NULL,
  ADD FOREIGN KEY (inactivated_by) REFERENCES users.users (id) ON DELETE SET NULL;

ALTER TABLE users.sectors
  ADD FOREIGN KEY (created_by) REFERENCES users.users (id) ON DELETE SET NULL,
  ADD FOREIGN KEY (updated_by) REFERENCES users.users (id) ON DELETE SET NULL,
  ADD FOREIGN KEY (inactivated_by) REFERENCES users.users (id) ON DELETE SET NULL;

ALTER TABLE users.roles
  ADD FOREIGN KEY (created_by) REFERENCES users.users (id) ON DELETE SET NULL,
  ADD FOREIGN KEY (updated_by) REFERENCES users.users (id) ON DELETE SET NULL,
  ADD FOREIGN KEY (inactivated_by) REFERENCES users.users (id) ON DELETE SET NULL;

ALTER TABLE users.contract_types
  ADD FOREIGN KEY (created_by) REFERENCES users.users (id) ON DELETE SET NULL,
  ADD FOREIGN KEY (updated_by) REFERENCES users.users (id) ON DELETE SET NULL,
  ADD FOREIGN KEY (inactivated_by) REFERENCES users.users (id) ON DELETE SET NULL;

ALTER TABLE users.job_positions
  ADD FOREIGN KEY (created_by) REFERENCES users.users (id) ON DELETE SET NULL,
  ADD FOREIGN KEY (updated_by) REFERENCES users.users (id) ON DELETE SET NULL,
  ADD FOREIGN KEY (inactivated_by) REFERENCES users.users (id) ON DELETE SET NULL;

ALTER TABLE users.gender_types
  ADD FOREIGN KEY (created_by) REFERENCES users.users (id) ON DELETE SET NULL,
  ADD FOREIGN KEY (updated_by) REFERENCES users.users (id) ON DELETE SET NULL,
  ADD FOREIGN KEY (inactivated_by) REFERENCES users.users (id) ON DELETE SET NULL;

ALTER TABLE users.users
  ADD FOREIGN KEY (created_by) REFERENCES users.users (id) ON DELETE SET NULL,
  ADD FOREIGN KEY (updated_by) REFERENCES users.users (id) ON DELETE SET NULL,
  ADD FOREIGN KEY (inactivated_by) REFERENCES users.users (id) ON DELETE SET NULL;

ALTER TABLE users.salaries
  ADD FOREIGN KEY (created_by) REFERENCES users.users (id) ON DELETE SET NULL,
  ADD FOREIGN KEY (updated_by) REFERENCES users.users (id) ON DELETE SET NULL,
  ADD FOREIGN KEY (inactivated_by) REFERENCES users.users (id) ON DELETE SET NULL;

ALTER TABLE users.bank_accounts
  ADD FOREIGN KEY (created_by) REFERENCES users.users (id) ON DELETE SET NULL,
  ADD FOREIGN KEY (updated_by) REFERENCES users.users (id) ON DELETE SET NULL,
  ADD FOREIGN KEY (inactivated_by) REFERENCES users.users (id) ON DELETE SET NULL;

ALTER TABLE users.pix
  ADD FOREIGN KEY (created_by) REFERENCES users.users (id) ON DELETE SET NULL,
  ADD FOREIGN KEY (updated_by) REFERENCES users.users (id) ON DELETE SET NULL,
  ADD FOREIGN KEY (inactivated_by) REFERENCES users.users (id) ON DELETE SET NULL;

CREATE UNIQUE INDEX users_active_corporate_email_uidx ON users.users (lower(corporate_email)) WHERE status = 'active' AND corporate_email IS NOT NULL;
CREATE UNIQUE INDEX salaries_active_user_uidx ON users.salaries (user_id) WHERE status = 'active';
CREATE INDEX users_unit_idx ON users.users (unit_id);
CREATE INDEX users_sector_idx ON users.users (sector_id);
CREATE INDEX users_role_idx ON users.users (role_id);
CREATE INDEX salaries_user_history_idx ON users.salaries (user_id, created_at DESC);
CREATE INDEX bank_accounts_user_idx ON users.bank_accounts (user_id);
CREATE INDEX pix_account_user_idx ON users.pix (bank_account_id, user_id);

-- BEGIN SESSION PERMISSIONS
CREATE TABLE users.permissions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code varchar(80) NOT NULL UNIQUE CHECK (code ~ '^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)*\.(manage|own|access|delete)$'),
  name varchar(120) NOT NULL CHECK (btrim(name) <> ''),
  description varchar(3000) NOT NULL CHECK (btrim(description) <> ''),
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

CREATE TABLE users.role_permissions (
  role_id uuid NOT NULL REFERENCES users.roles (id) ON DELETE RESTRICT,
  permission_id uuid NOT NULL REFERENCES users.permissions (id) ON DELETE RESTRICT,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'inactive')),
  created_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid REFERENCES users.users (id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid REFERENCES users.users (id) ON DELETE SET NULL,
  inactivated_at timestamptz,
  inactivated_by uuid REFERENCES users.users (id) ON DELETE SET NULL,
  PRIMARY KEY (role_id, permission_id),
  CHECK (
    (status = 'active' AND inactivated_at IS NULL AND inactivated_by IS NULL)
    OR (status = 'inactive' AND inactivated_at IS NOT NULL)
  )
);
CREATE INDEX role_permissions_permission_idx ON users.role_permissions (permission_id);

-- Private synchronization state. Updating the singleton makes concurrent writers conflict at every isolation level.
CREATE TABLE users.settings_access_guard (
  id boolean PRIMARY KEY DEFAULT true CHECK (id),
  enabled boolean NOT NULL DEFAULT false
);
INSERT INTO users.settings_access_guard DEFAULT VALUES;
-- END SESSION PERMISSIONS

-- 01_geo_tables.sql adds users_city_id_fkey after both schemas exist.
COMMENT ON COLUMN users.users.city_id IS 'References geo.cities after 01_geo_tables.sql has been installed.';

-- Catalog name and description limits for direct writes.
ALTER TABLE users.sectors ADD CONSTRAINT sectors_name_length CHECK (char_length(name)<=120), ADD CONSTRAINT sectors_description_length CHECK (char_length(description)<=4096);
ALTER TABLE users.units ADD CONSTRAINT units_name_length CHECK (char_length(name)<=120), ADD CONSTRAINT units_description_length CHECK (char_length(description)<=4096);
ALTER TABLE users.job_positions ADD CONSTRAINT job_positions_name_length CHECK (char_length(name)<=120), ADD CONSTRAINT job_positions_description_length CHECK (char_length(description)<=4096);
ALTER TABLE users.contract_types ADD CONSTRAINT contract_types_name_length CHECK (char_length(name)<=120), ADD CONSTRAINT contract_types_description_length CHECK (char_length(description)<=4096);
ALTER TABLE users.roles ADD CONSTRAINT roles_name_length CHECK (char_length(name)<=120), ADD CONSTRAINT roles_description_length CHECK (char_length(description)<=4096);
