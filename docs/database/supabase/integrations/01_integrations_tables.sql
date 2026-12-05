-- Cadastro em conjunto conferido em 2026-12-01T15:38:01.156883Z.
-- Edict | schema integrations | tables
-- Criacao da estrutura minima aprovada em 01/12/2026.
-- Aplicado e conferido no Supabase PostgreSQL 17.12 em 2026-12-01T12:30:53.809346Z.
-- Dependencias e ordem de criacao: readme.md.

CREATE SCHEMA integrations;

CREATE TABLE integrations.integrations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name varchar(120) NOT NULL CHECK (btrim(name) <> ''),
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active','inactive')),
  created_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid REFERENCES users.users(id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid REFERENCES users.users(id) ON DELETE SET NULL,
  inactivated_at timestamptz,
  inactivated_by uuid REFERENCES users.users(id) ON DELETE SET NULL,
  CHECK ((status='active' AND inactivated_at IS NULL AND inactivated_by IS NULL)
    OR (status='inactive' AND inactivated_at IS NOT NULL))
);

CREATE TABLE integrations.secrets (
  id uuid PRIMARY KEY REFERENCES vault.secrets (id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  integration_id uuid REFERENCES integrations.integrations(id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  name varchar(120) NOT NULL CHECK (btrim(name) <> ''),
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

COMMENT ON TABLE integrations.secrets IS
  'Metadados de secrets da aplicacao. O valor existe somente no Supabase Vault.';
COMMENT ON COLUMN integrations.secrets.id IS
  'Mesmo UUID de vault.secrets.id; sem geracao independente de identidade.';

CREATE UNIQUE INDEX secrets_active_integration_name ON integrations.secrets(integration_id,name)
WHERE integration_id IS NOT NULL AND status='active';
