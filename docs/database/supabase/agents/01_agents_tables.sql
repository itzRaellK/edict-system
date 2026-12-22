-- Edict | schema agents | tables
-- Fichas dos agentes. O codigo e a origem; o worker copia ao iniciar. Regras e ordem: readme.md.

CREATE SCHEMA agents;

-- Um agente do Edict: quem e, quando entra, limites e o que entrega.
CREATE TABLE agents.agents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  -- Identificador usado no codigo e em traces.steps.name.
  code varchar(80) NOT NULL UNIQUE CHECK (code ~ '^[a-z][a-z0-9_]*$'),
  name varchar(120) NOT NULL UNIQUE CHECK (btrim(name)<>''),
  area text NOT NULL CHECK (area IN ('coordination','office','clients_and_cases','documents','pleadings','service','system')),
  purpose text NOT NULL CHECK (btrim(purpose)<>''),
  used_when text NOT NULL CHECK (btrim(used_when)<>''),
  limits text NOT NULL CHECK (btrim(limits)<>''),
  delivers text NOT NULL CHECK (btrim(delivers)<>''),
  coordinator boolean NOT NULL DEFAULT false,
  called_by text[] NOT NULL CHECK (cardinality(called_by)>0),
  model_tiers text[] NOT NULL CHECK (model_tiers <@ '{fast,balanced,strong}'),
  reads_personal_memory boolean NOT NULL DEFAULT false,
  reads_office_memory boolean NOT NULL DEFAULT false,
  reads_trainings boolean NOT NULL DEFAULT false,
  -- Instrucoes (Memorias -> Instrucoes): como os agentes fazem o trabalho. Treinamentos so a Sophia le, para ensinar.
  reads_instructions boolean NOT NULL DEFAULT false,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active','inactive')),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  created_by uuid REFERENCES users.users(id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_by uuid REFERENCES users.users(id) ON DELETE SET NULL,
  inactivated_at timestamptz,
  inactivated_by uuid REFERENCES users.users(id) ON DELETE SET NULL,
  CHECK ((status='active' AND inactivated_at IS NULL AND inactivated_by IS NULL) OR (status='inactive' AND inactivated_at IS NOT NULL))
);
-- Uma unica coordenadora.
CREATE UNIQUE INDEX agents_single_coordinator ON agents.agents (coordinator) WHERE coordinator AND status='active';

-- Uma ferramenta ou operacao que os agentes usam.
CREATE TABLE agents.tools (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code varchar(80) NOT NULL UNIQUE CHECK (code ~ '^[a-z][a-z0-9_]*$'),
  purpose text NOT NULL CHECK (btrim(purpose)<>''),
  effect text NOT NULL CHECK (effect IN ('read','write')),
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active','inactive')),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  created_by uuid REFERENCES users.users(id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_by uuid REFERENCES users.users(id) ON DELETE SET NULL,
  inactivated_at timestamptz,
  inactivated_by uuid REFERENCES users.users(id) ON DELETE SET NULL,
  CHECK ((status='active' AND inactivated_at IS NULL AND inactivated_by IS NULL) OR (status='inactive' AND inactivated_at IS NOT NULL))
);

-- Qual agente usa qual ferramenta.
CREATE TABLE agents.agent_tools (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  agent_id uuid NOT NULL REFERENCES agents.agents(id) ON DELETE RESTRICT,
  tool_id uuid NOT NULL REFERENCES agents.tools(id) ON DELETE RESTRICT,
  -- true: o agente decide quando usar; false: etapa fixa do fluxo dele.
  chosen_by_agent boolean NOT NULL,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active','inactive')),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  created_by uuid REFERENCES users.users(id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_by uuid REFERENCES users.users(id) ON DELETE SET NULL,
  inactivated_at timestamptz,
  inactivated_by uuid REFERENCES users.users(id) ON DELETE SET NULL,
  CHECK ((status='active' AND inactivated_at IS NULL AND inactivated_by IS NULL) OR (status='inactive' AND inactivated_at IS NOT NULL)),
  UNIQUE (agent_id,tool_id)
);
CREATE INDEX agent_tools_tool_idx ON agents.agent_tools (tool_id);

-- O que cada ferramenta acessa no banco (schema.objeto).
CREATE TABLE agents.tool_resources (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tool_id uuid NOT NULL REFERENCES agents.tools(id) ON DELETE RESTRICT,
  resource varchar(130) NOT NULL CHECK (resource ~ '^[a-z_]+\.[a-z0-9_]+$'),
  access text NOT NULL CHECK (access IN ('read','write','execute')),
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active','inactive')),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  created_by uuid REFERENCES users.users(id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_by uuid REFERENCES users.users(id) ON DELETE SET NULL,
  inactivated_at timestamptz,
  inactivated_by uuid REFERENCES users.users(id) ON DELETE SET NULL,
  CHECK ((status='active' AND inactivated_at IS NULL AND inactivated_by IS NULL) OR (status='inactive' AND inactivated_at IS NOT NULL)),
  UNIQUE (tool_id,resource,access)
);
CREATE INDEX tool_resources_resource_idx ON agents.tool_resources (resource);
