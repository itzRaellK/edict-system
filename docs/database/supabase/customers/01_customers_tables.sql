-- Edict | schema customers | tables
-- Scripts de criacao para schema novo; nao sao migrations.
-- Pre-requisitos: users, geo, matters e audit. Ordem: readme.md.

CREATE SCHEMA customers;

-- Situacao do lead; status fica reservado ao ativo/inativo universal.
CREATE TABLE customers.lead_situations (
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
CREATE UNIQUE INDEX lead_situations_name_key ON customers.lead_situations (lower(btrim(name)));

-- Guias da captacao: cadastro simples, conforme definido pelo usuario.
CREATE TABLE customers.guides (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name varchar(120) NOT NULL CHECK (btrim(name) <> ''),
  notes varchar(3000),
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

-- Origem da captacao: registro unico, opcionalmente vinculado a um usuario (um usuario pode ter varias origens).
CREATE TABLE customers.origins (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name varchar(120) NOT NULL CHECK (btrim(name) <> ''),
  user_id uuid REFERENCES users.users (id) ON DELETE RESTRICT,
  description varchar(3000),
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
CREATE UNIQUE INDEX origins_name_key ON customers.origins (lower(btrim(name)));
CREATE INDEX origins_user_idx ON customers.origins (user_id);

-- CPF e telefone gravados somente com digitos; a mascara e apenas de exibicao.
-- Cidade: city_id (IBGE) ou city_name (lugar sem registro proprio), nunca os dois.
CREATE TABLE customers.leads (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  channel text NOT NULL CHECK (channel IN ('external', 'online')),
  name varchar(120) NOT NULL CHECK (btrim(name) <> ''),
  cpf text NOT NULL CHECK (cpf ~ '^[0-9]{11}$'),
  phone text CHECK (phone ~ '^[0-9]{10,13}$'),
  address varchar(200),
  neighborhood varchar(120),
  city_id uuid REFERENCES geo.cities (id) ON DELETE RESTRICT,
  city_name varchar(120) CHECK (btrim(city_name) <> ''),
  unit_id uuid NOT NULL REFERENCES users.units (id) ON DELETE RESTRICT,
  matter_type_id uuid NOT NULL REFERENCES matters.matter_types (id) ON DELETE RESTRICT,
  guide_id uuid REFERENCES customers.guides (id) ON DELETE RESTRICT,
  origin_id uuid REFERENCES customers.origins (id) ON DELETE RESTRICT,
  situation_id uuid NOT NULL REFERENCES customers.lead_situations (id) ON DELETE RESTRICT,
  notes varchar(3000),
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'inactive')),
  created_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid,
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid,
  inactivated_at timestamptz,
  inactivated_by uuid,
  CHECK (city_id IS NULL OR city_name IS NULL),
  CHECK (
    (status = 'active' AND inactivated_at IS NULL AND inactivated_by IS NULL)
    OR (status = 'inactive' AND inactivated_at IS NOT NULL)
  )
);
CREATE INDEX leads_channel_updated_idx ON customers.leads (channel, updated_at DESC, id);
CREATE INDEX leads_cpf_idx ON customers.leads (cpf);
-- Busca por telefone com e sem o 9 (customers.phone_key, em 03; criar a funcao antes destes indices).
CREATE INDEX leads_phone_key_idx ON customers.leads (customers.phone_key(phone)) WHERE status='active';

-- Cliente: pessoa fisica (individual) ou juridica (company); as mesmas colunas, exibidas conforme o tipo.
-- document guarda somente digitos: CPF (11) ou CNPJ (14). RG somente para pessoa fisica.
-- Cidade: city_id (IBGE, estado derivado) ou city_name com state_id opcional; nunca city_id junto de city_name/state_id.
CREATE TABLE customers.clients (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  person_type text NOT NULL DEFAULT 'individual' CHECK (person_type IN ('individual', 'company')),
  name varchar(160) NOT NULL CHECK (btrim(name) <> ''),
  document text NOT NULL,
  identity_number varchar(20),
  phone text CHECK (phone ~ '^[0-9]{10,13}$'),
  postal_code text CHECK (postal_code ~ '^[0-9]{8}$'),
  address varchar(200),
  neighborhood varchar(120),
  city_id uuid REFERENCES geo.cities (id) ON DELETE RESTRICT,
  city_name varchar(120) CHECK (btrim(city_name) <> ''),
  state_id uuid REFERENCES geo.states (id) ON DELETE RESTRICT,
  unit_id uuid NOT NULL REFERENCES users.units (id) ON DELETE RESTRICT,
  origin_id uuid REFERENCES customers.origins (id) ON DELETE RESTRICT,
  lead_id uuid UNIQUE REFERENCES customers.leads (id) ON DELETE SET NULL,
  notes varchar(3000),
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'inactive')),
  created_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid,
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid,
  inactivated_at timestamptz,
  inactivated_by uuid,
  CHECK ((person_type = 'individual' AND document ~ '^[0-9]{11}$') OR (person_type = 'company' AND document ~ '^[0-9]{14}$')),
  CHECK (person_type = 'individual' OR identity_number IS NULL),
  CHECK (city_id IS NULL OR (city_name IS NULL AND state_id IS NULL)),
  CHECK (
    (status = 'active' AND inactivated_at IS NULL AND inactivated_by IS NULL)
    OR (status = 'inactive' AND inactivated_at IS NOT NULL)
  )
);
CREATE INDEX clients_updated_idx ON customers.clients (updated_at DESC, id);
-- Um cliente por CPF/CNPJ (decisao do usuario em 08/12/2026), ativo ou inativo.
CREATE UNIQUE INDEX clients_document_key ON customers.clients (document);
CREATE INDEX clients_phone_key_idx ON customers.clients (customers.phone_key(phone)) WHERE status='active';
