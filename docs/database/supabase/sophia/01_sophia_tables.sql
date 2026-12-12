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
 title varchar(120) NOT NULL,understanding text NOT NULL,questions jsonb NOT NULL DEFAULT '[]',source_content jsonb NOT NULL,
 published_at timestamptz,
 source_conversation_id uuid REFERENCES sophia.conversations(id) ON DELETE SET NULL,
 status text NOT NULL DEFAULT 'active' CHECK(status IN ('active','inactive')),
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),created_by uuid REFERENCES users.users(id) ON DELETE SET NULL,
 updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),updated_by uuid REFERENCES users.users(id) ON DELETE SET NULL,
 inactivated_at timestamptz,inactivated_by uuid REFERENCES users.users(id) ON DELETE SET NULL,
 CHECK((status='active' AND inactivated_at IS NULL AND inactivated_by IS NULL) OR (status='inactive' AND inactivated_at IS NOT NULL))
);
CREATE INDEX trainings_owner_recent ON sophia.trainings(owner_id,created_at DESC,id) WHERE status='active';
CREATE TABLE sophia.skills (
 id uuid PRIMARY KEY,training_id uuid REFERENCES sophia.trainings(id) ON DELETE RESTRICT,
 name varchar(120) NOT NULL,kind text NOT NULL CHECK(kind IN ('common','procedure')),content text NOT NULL CHECK(btrim(content)<>''),
 source_content jsonb NOT NULL DEFAULT '[]',
 published_at timestamptz,published_by uuid REFERENCES users.users(id) ON DELETE SET NULL,
 status text NOT NULL DEFAULT 'active' CHECK(status IN ('active','inactive')),
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),created_by uuid REFERENCES users.users(id) ON DELETE SET NULL,
 updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),updated_by uuid REFERENCES users.users(id) ON DELETE SET NULL,
 inactivated_at timestamptz,inactivated_by uuid REFERENCES users.users(id) ON DELETE SET NULL,
 CHECK((status='active' AND inactivated_at IS NULL AND inactivated_by IS NULL) OR (status='inactive' AND inactivated_at IS NOT NULL))
);
CREATE INDEX skills_training ON sophia.skills(training_id) WHERE status='active';
CREATE INDEX skills_published ON sophia.skills(published_at DESC,id) WHERE status='active' AND published_at IS NOT NULL;

CREATE INDEX trainings_conversation ON sophia.trainings(source_conversation_id,created_at DESC,id) WHERE status='active';

CREATE INDEX trainings_source_content ON sophia.trainings USING gin(source_content jsonb_path_ops);
CREATE INDEX skills_source_content ON sophia.skills USING gin(source_content jsonb_path_ops);
