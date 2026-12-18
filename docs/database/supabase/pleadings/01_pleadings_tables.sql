-- Edict | schema pleadings | tables
-- Requer users, matters, documents e sophia.
CREATE SCHEMA pleadings;

-- Tipo de peca: peticao inicial, embargos, recurso.
CREATE TABLE pleadings.pleading_types (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name varchar(120) NOT NULL CHECK (btrim(name) <> ''),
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
CREATE UNIQUE INDEX pleading_types_name_key ON pleadings.pleading_types (lower(btrim(name)));

-- DOCX base do tipo. Cada envio e uma versao; vale a ativa de maior numero.
CREATE TABLE pleadings.pleading_bases (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  pleading_type_id uuid NOT NULL REFERENCES pleadings.pleading_types (id) ON DELETE CASCADE,
  number integer NOT NULL CHECK (number > 0),
  storage_key text NOT NULL UNIQUE,
  file_id text NOT NULL,
  sha256 char(64) NOT NULL CHECK (sha256 ~ '^[0-9a-f]{64}$'),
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
  UNIQUE (pleading_type_id, number)
);

-- Assinaturas do tipo, por linha e posicao na linha. Um colaborador (nome e OAB do cadastro), um nome digitado ou,
-- sem nenhum dos dois, o responsavel pela peca.
CREATE TABLE pleadings.signatures (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  pleading_type_id uuid NOT NULL REFERENCES pleadings.pleading_types (id) ON DELETE CASCADE,
  line smallint NOT NULL CHECK (line BETWEEN 1 AND 6),
  position smallint NOT NULL CHECK (position BETWEEN 1 AND 3),
  user_id uuid REFERENCES users.users (id) ON DELETE RESTRICT,
  name varchar(120) CHECK (btrim(name) <> ''),
  oab varchar(9) CHECK (oab ~ '^[A-Z]{2}[0-9]{1,6}[A-Z]?$'),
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
  CHECK (user_id IS NULL OR name IS NULL),
  CHECK (oab IS NULL OR name IS NOT NULL)
);
CREATE UNIQUE INDEX signatures_place_key ON pleadings.signatures (pleading_type_id, line, position) WHERE status = 'active';
CREATE UNIQUE INDEX signatures_responsible_key ON pleadings.signatures (pleading_type_id) WHERE status = 'active' AND user_id IS NULL AND name IS NULL;
CREATE INDEX signatures_user_idx ON pleadings.signatures (user_id);

-- Liga uma skill das Memorias aos agentes de pecas. Sem area e sem tipo de acao: geral do tipo de peca. Com area: regras
-- do ramo. Com tipo de acao: tema. agent vazio serve a criacao e a correcao.
CREATE TABLE pleadings.prompts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  pleading_type_id uuid NOT NULL REFERENCES pleadings.pleading_types (id) ON DELETE CASCADE,
  practice_area_id uuid REFERENCES matters.practice_areas (id) ON DELETE RESTRICT,
  matter_type_id uuid REFERENCES matters.matter_types (id) ON DELETE RESTRICT,
  agent text CHECK (agent IN ('writer', 'reviewer')),
  skill_id uuid NOT NULL REFERENCES sophia.skills (id) ON DELETE RESTRICT,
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
  CHECK (practice_area_id IS NULL OR matter_type_id IS NULL)
);
CREATE UNIQUE INDEX prompts_skill_key ON pleadings.prompts (pleading_type_id, practice_area_id, matter_type_id, skill_id) NULLS NOT DISTINCT;
CREATE INDEX prompts_skill_idx ON pleadings.prompts (skill_id);

-- Peca de um processo. Responsavel e orientacao sao informados no inicio; quando existirem tarefas, virao delas.
CREATE TABLE pleadings.pleadings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  case_id uuid NOT NULL REFERENCES matters.cases (id) ON DELETE RESTRICT,
  pleading_type_id uuid NOT NULL REFERENCES pleadings.pleading_types (id) ON DELETE RESTRICT,
  theme_id uuid REFERENCES pleadings.prompts (id) ON DELETE RESTRICT,
  responsible_user_id uuid REFERENCES users.users (id) ON DELETE RESTRICT,
  instructions text CHECK (btrim(instructions) <> ''),
  concluded_at timestamptz,
  concluded_by uuid REFERENCES users.users (id) ON DELETE SET NULL,
  document_id uuid REFERENCES documents.documents (id) ON DELETE SET NULL,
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
  CHECK (concluded_at IS NOT NULL OR (concluded_by IS NULL AND document_id IS NULL))
);
CREATE INDEX pleadings_case_idx ON pleadings.pleadings (case_id);
CREATE INDEX pleadings_recent_idx ON pleadings.pleadings (updated_at DESC, id DESC);

-- Execucao de um agente: criacao ou correcao de um rascunho.
CREATE TABLE pleadings.generations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  pleading_id uuid NOT NULL REFERENCES pleadings.pleadings (id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('creation', 'correction')),
  pleading_base_id uuid NOT NULL REFERENCES pleadings.pleading_bases (id) ON DELETE RESTRICT,
  base_draft_id uuid,
  state text NOT NULL DEFAULT 'queued' CHECK (state IN ('queued', 'running', 'completed', 'failed')),
  run_until timestamptz,
  finished_at timestamptz,
  error_code varchar(64),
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
  CHECK ((kind = 'correction') = (base_draft_id IS NOT NULL)),
  CHECK ((state IN ('completed', 'failed')) = (finished_at IS NOT NULL)),
  CHECK ((state = 'failed') = (error_code IS NOT NULL))
);
CREATE INDEX generations_pleading_idx ON pleadings.generations (pleading_id, created_at DESC);
CREATE UNIQUE INDEX generations_open_key ON pleadings.generations (pleading_id) WHERE state IN ('queued', 'running');

-- Copia do texto de cada prompt como estava na execucao, na ordem em que foi usado.
CREATE TABLE pleadings.generation_prompts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  generation_id uuid NOT NULL REFERENCES pleadings.generations (id) ON DELETE CASCADE,
  position smallint NOT NULL CHECK (position > 0),
  skill_id uuid REFERENCES sophia.skills (id) ON DELETE SET NULL,
  name varchar(120) NOT NULL,
  content text NOT NULL,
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
  UNIQUE (generation_id, position)
);

-- Versao do DOCX da peca. Nenhuma e sobrescrita; vale a de maior numero.
CREATE TABLE pleadings.drafts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  pleading_id uuid NOT NULL REFERENCES pleadings.pleadings (id) ON DELETE CASCADE,
  number integer NOT NULL CHECK (number > 0),
  origin text NOT NULL CHECK (origin IN ('generated', 'edited', 'uploaded')),
  generation_id uuid REFERENCES pleadings.generations (id) ON DELETE CASCADE,
  storage_key text NOT NULL UNIQUE,
  file_id text NOT NULL,
  sha256 char(64) NOT NULL CHECK (sha256 ~ '^[0-9a-f]{64}$'),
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
  UNIQUE (pleading_id, number),
  UNIQUE (id, pleading_id),
  CHECK ((origin = 'generated') = (generation_id IS NOT NULL))
);

ALTER TABLE pleadings.generations ADD FOREIGN KEY (base_draft_id, pleading_id) REFERENCES pleadings.drafts (id, pleading_id) ON DELETE CASCADE;

-- Documento e pagina que sustentam cada bloco escrito pela IA.
CREATE TABLE pleadings.generation_sources (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  generation_id uuid NOT NULL REFERENCES pleadings.generations (id) ON DELETE CASCADE,
  region text NOT NULL CHECK (region IN ('body', 'attachments')),
  block integer NOT NULL CHECK (block > 0),
  document_id uuid REFERENCES documents.documents (id) ON DELETE SET NULL,
  page integer CHECK (page > 0),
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
CREATE INDEX generation_sources_generation_idx ON pleadings.generation_sources (generation_id);

-- O que a pessoa precisa conferir: marcado no texto, aviso do agente ou dado sem prova.
CREATE TABLE pleadings.pending_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  pleading_id uuid NOT NULL REFERENCES pleadings.pleadings (id) ON DELETE CASCADE,
  generation_id uuid REFERENCES pleadings.generations (id) ON DELETE CASCADE,
  origin text NOT NULL CHECK (origin IN ('text', 'note', 'unsupported')),
  description text NOT NULL CHECK (btrim(description) <> ''),
  resolved_at timestamptz,
  resolved_by uuid REFERENCES users.users (id) ON DELETE SET NULL,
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
CREATE INDEX pending_items_pleading_idx ON pleadings.pending_items (pleading_id);

