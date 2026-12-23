-- Edict | sophia | tabelas. Criacao em base nova; nao e migration.
CREATE SCHEMA sophia;
CREATE TABLE sophia.folders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid NOT NULL REFERENCES users.users(id) ON DELETE RESTRICT,
  name varchar(60) NOT NULL CHECK(btrim(name)<>''),
  status text NOT NULL DEFAULT 'active' CHECK(status IN ('active','inactive')),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  created_by uuid REFERENCES users.users(id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_by uuid REFERENCES users.users(id) ON DELETE SET NULL,
  inactivated_at timestamptz,
  inactivated_by uuid REFERENCES users.users(id) ON DELETE SET NULL,
  CHECK((status='active' AND inactivated_at IS NULL AND inactivated_by IS NULL) OR (status='inactive' AND inactivated_at IS NOT NULL))
);
CREATE UNIQUE INDEX folders_owner_name_active ON sophia.folders(owner_id,lower(btrim(name))) WHERE status='active';
CREATE INDEX folders_owner_recent ON sophia.folders(owner_id,updated_at DESC,id DESC) WHERE status='active';
CREATE TABLE sophia.conversations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid NOT NULL REFERENCES users.users(id) ON DELETE RESTRICT,
  title varchar(120) NOT NULL CHECK(btrim(title)<>''),
  folder_id uuid REFERENCES sophia.folders(id) ON DELETE RESTRICT,
  summary text NOT NULL DEFAULT '',
  summarized_through_turn integer NOT NULL DEFAULT 0 CHECK(summarized_through_turn>=0),
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active','inactive')),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  created_by uuid REFERENCES users.users(id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_by uuid REFERENCES users.users(id) ON DELETE SET NULL,
  inactivated_at timestamptz,
  inactivated_by uuid REFERENCES users.users(id) ON DELETE SET NULL,
  CHECK ((status='active' AND inactivated_at IS NULL AND inactivated_by IS NULL)
      OR (status='inactive' AND inactivated_at IS NOT NULL))
);
CREATE INDEX conversations_owner_recent ON sophia.conversations(owner_id,updated_at DESC,id DESC) WHERE status='active';
CREATE TABLE sophia.messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  conversation_id uuid NOT NULL REFERENCES sophia.conversations(id) ON DELETE RESTRICT,
  request_id uuid NOT NULL,
  turn_index integer NOT NULL CHECK(turn_index>0),
  role text NOT NULL CHECK(role IN ('user','assistant')),
  content text NOT NULL CHECK(length(content)<=12000 AND (role='user' OR btrim(content)<>'')),
  response jsonb,
  -- Prazo da execução do pedido, na mensagem da pessoa: nulo até começar.
  run_until timestamptz CHECK(role='user' OR run_until IS NULL),
  -- Token da tentativa que abriu o pedido (22/12/2026): a mesma tentativa reabre, outra é recusada, só a dona conclui.
  run_attempt uuid CHECK(role='user' OR run_attempt IS NULL),
  -- Fase 3 (23/12/2026): início da primeira tentativa (base do aviso de espera), marca gravada antes da primeira chamada
  -- ao modelo (depois dela, não se reenvia: o provedor pode ter cobrado) e a única nova tentativa já concedida.
  run_started_at timestamptz CHECK(role='user' OR run_started_at IS NULL),
  model_started_at timestamptz CHECK(role='user' OR model_started_at IS NULL),
  retried_at timestamptz CHECK(role='user' OR retried_at IS NULL),
  background_processing boolean NOT NULL DEFAULT false CHECK(role='user' OR NOT background_processing),
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active','inactive')),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  created_by uuid REFERENCES users.users(id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_by uuid REFERENCES users.users(id) ON DELETE SET NULL,
  inactivated_at timestamptz,
  inactivated_by uuid REFERENCES users.users(id) ON DELETE SET NULL,
  CHECK ((status='active' AND inactivated_at IS NULL AND inactivated_by IS NULL)
      OR (status='inactive' AND inactivated_at IS NOT NULL)),
  UNIQUE(conversation_id,request_id,role),
  UNIQUE(conversation_id,turn_index,role),
  CHECK((role='user' AND response IS NULL) OR (role='assistant' AND response IS NOT NULL AND jsonb_typeof(response)='object'))
);
CREATE INDEX messages_conversation_turn ON sophia.messages(conversation_id,turn_index DESC);
CREATE INDEX messages_knowledge_event ON sophia.messages(conversation_id,turn_index DESC)
  WHERE status='active' AND role='assistant' AND response?'knowledgeEvent';

CREATE INDEX conversations_folder_recent ON sophia.conversations(folder_id,updated_at DESC,id DESC) WHERE status='active';
CREATE TABLE sophia.memories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid NOT NULL REFERENCES users.users(id) ON DELETE RESTRICT,
  scope text NOT NULL DEFAULT 'personal' CHECK(scope IN ('personal','organization')),
  content text NOT NULL CHECK(btrim(content)<>'' AND length(content)<=32000),
  source_conversation_id uuid REFERENCES sophia.conversations(id) ON DELETE SET NULL,
  confirmed_at timestamptz,
  confirmed_by uuid REFERENCES users.users(id) ON DELETE RESTRICT,
  status text NOT NULL DEFAULT 'active' CHECK(status IN ('active','inactive')),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  created_by uuid REFERENCES users.users(id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_by uuid REFERENCES users.users(id) ON DELETE SET NULL,
  inactivated_at timestamptz,
  inactivated_by uuid REFERENCES users.users(id) ON DELETE SET NULL,
  CHECK((status='active' AND inactivated_at IS NULL AND inactivated_by IS NULL) OR (status='inactive' AND inactivated_at IS NOT NULL)),
  CHECK((confirmed_at IS NULL AND confirmed_by IS NULL) OR (confirmed_at IS NOT NULL AND confirmed_by IS NOT NULL AND (scope='organization' OR confirmed_by=owner_id)))
);
CREATE INDEX memories_owner_recent ON sophia.memories(owner_id,updated_at DESC,id DESC) WHERE status='active';
CREATE INDEX memories_owner_confirmed ON sophia.memories(owner_id,updated_at DESC,id DESC) WHERE status='active' AND confirmed_at IS NOT NULL;
CREATE INDEX memories_source ON sophia.memories(source_conversation_id) WHERE source_conversation_id IS NOT NULL;

CREATE INDEX memories_organization_recent ON sophia.memories(updated_at DESC,id DESC) WHERE status='active' AND scope='organization';

CREATE TABLE sophia.trainings (
 id uuid PRIMARY KEY,owner_id uuid NOT NULL REFERENCES users.users(id) ON DELETE RESTRICT,
 -- So o procedimento (22/12/2026): sem titulo, sem duvidas e sem copia da fonte em jsonb; os arquivos de referencia ficam
 -- em documents.knowledge_documents e a ficha de contexto (context) diz do que o treinamento trata.
 understanding text NOT NULL CHECK(btrim(understanding)<>'' AND length(understanding)<=32000),
 published_at timestamptz,
 source_conversation_id uuid REFERENCES sophia.conversations(id) ON DELETE SET NULL,
 -- Ficha de contexto: gerada em segundo plano a partir do texto e dos arquivos; context_hash diz de qual conjunto ela veio.
 context text CHECK(length(context)<=2000),context_hash char(64) CHECK(context_hash ~ '^[0-9a-f]{64}$'),
 status text NOT NULL DEFAULT 'active' CHECK(status IN ('active','inactive')),
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),created_by uuid REFERENCES users.users(id) ON DELETE SET NULL,
 updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),updated_by uuid REFERENCES users.users(id) ON DELETE SET NULL,
 inactivated_at timestamptz,inactivated_by uuid REFERENCES users.users(id) ON DELETE SET NULL,
 CHECK((status='active' AND inactivated_at IS NULL AND inactivated_by IS NULL) OR (status='inactive' AND inactivated_at IS NOT NULL))
);
CREATE INDEX trainings_owner_recent ON sophia.trainings(owner_id,created_at DESC,id) WHERE status='active';
CREATE INDEX trainings_conversation ON sophia.trainings(source_conversation_id,created_at DESC,id) WHERE status='active';


-- Pedidos de peca feitos pela Sophia: liga a execucao (pleadings.generations) a conversa e ao pedido que a pediram,
-- para acompanhar e avisar quando ficar pronta. pleadings nao sabe de onde veio o pedido; cada origem guarda a sua ligacao.
-- Criada depois do schema pleadings (FK para pleadings.generations).
-- Instrucoes para os agentes (22/12/2026): so o texto, sem titulo e sem vinculo a agente. O texto pode faltar quando a
-- instrucao e so arquivos (documents.knowledge_documents). A ficha de contexto e gerada em segundo plano pelo worker.
CREATE TABLE sophia.instructions (
  id uuid PRIMARY KEY,
  notes text CHECK(notes IS NULL OR (btrim(notes)<>'' AND length(notes)<=32000)),
  context text CHECK(length(context)<=2000),
  context_hash char(64) CHECK(context_hash ~ '^[0-9a-f]{64}$'),
  status text NOT NULL DEFAULT 'active' CHECK(status IN ('active','inactive')),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  created_by uuid REFERENCES users.users(id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_by uuid REFERENCES users.users(id) ON DELETE SET NULL,
  inactivated_at timestamptz,
  inactivated_by uuid REFERENCES users.users(id) ON DELETE SET NULL,
  CHECK((status='active' AND inactivated_at IS NULL AND inactivated_by IS NULL) OR (status='inactive' AND inactivated_at IS NOT NULL))
);
CREATE INDEX instructions_recent ON sophia.instructions(updated_at DESC,id DESC) WHERE status='active';

CREATE TABLE sophia.pleading_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  conversation_id uuid NOT NULL REFERENCES sophia.conversations(id) ON DELETE CASCADE,
  request_id uuid NOT NULL,
  generation_id uuid NOT NULL UNIQUE REFERENCES pleadings.generations(id) ON DELETE CASCADE,
  -- Quando o aviso de pronta (ou de falha) foi gravado na conversa; nulo enquanto a execucao nao terminou.
  notified_at timestamptz,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active','inactive')),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  created_by uuid REFERENCES users.users(id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_by uuid REFERENCES users.users(id) ON DELETE SET NULL,
  inactivated_at timestamptz,
  inactivated_by uuid REFERENCES users.users(id) ON DELETE SET NULL,
  CHECK ((status='active' AND inactivated_at IS NULL AND inactivated_by IS NULL) OR (status='inactive' AND inactivated_at IS NOT NULL))
);
CREATE INDEX pleading_requests_conversation ON sophia.pleading_requests(conversation_id,created_at DESC);
CREATE INDEX pleading_requests_pending ON sophia.pleading_requests(generation_id) WHERE notified_at IS NULL AND status='active';
