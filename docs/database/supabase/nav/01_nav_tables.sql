-- Next | nav | tabelas. Criacao em base nova; nao e migration.
CREATE SCHEMA nav;
CREATE TABLE nav.folders (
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
CREATE UNIQUE INDEX folders_owner_name_active ON nav.folders(owner_id,lower(btrim(name))) WHERE status='active';
CREATE INDEX folders_owner_recent ON nav.folders(owner_id,updated_at DESC,id DESC) WHERE status='active';
CREATE TABLE nav.conversations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid NOT NULL REFERENCES users.users(id) ON DELETE RESTRICT,
  title varchar(120) NOT NULL CHECK(btrim(title)<>''),
  folder_id uuid REFERENCES nav.folders(id) ON DELETE RESTRICT,
  draft text NOT NULL DEFAULT '' CHECK(length(draft)<=12000),
  summary text NOT NULL DEFAULT '',
  summarized_through_turn integer NOT NULL DEFAULT 0 CHECK(summarized_through_turn>=0),
  active_request_id uuid,
  active_request_until timestamptz,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active','inactive')),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  created_by uuid REFERENCES users.users(id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_by uuid REFERENCES users.users(id) ON DELETE SET NULL,
  inactivated_at timestamptz,
  inactivated_by uuid REFERENCES users.users(id) ON DELETE SET NULL,
  CHECK ((status='active' AND inactivated_at IS NULL AND inactivated_by IS NULL)
      OR (status='inactive' AND inactivated_at IS NOT NULL)),
  CHECK(active_request_id IS NOT NULL OR active_request_until IS NULL)
);
CREATE INDEX conversations_owner_recent ON nav.conversations(owner_id,updated_at DESC,id DESC) WHERE status='active';
CREATE TABLE nav.messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  conversation_id uuid NOT NULL REFERENCES nav.conversations(id) ON DELETE RESTRICT,
  request_id uuid NOT NULL,
  turn_index integer NOT NULL CHECK(turn_index>0),
  role text NOT NULL CHECK(role IN ('user','assistant')),
  content text NOT NULL CHECK(length(content)<=12000 AND (role='user' OR btrim(content)<>'')),
  response jsonb,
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
CREATE INDEX messages_conversation_turn ON nav.messages(conversation_id,turn_index DESC);
CREATE INDEX messages_knowledge_event ON nav.messages(conversation_id,turn_index DESC)
  WHERE status='active' AND role='assistant' AND response?'knowledgeEvent';

CREATE INDEX conversations_folder_recent ON nav.conversations(folder_id,updated_at DESC,id DESC) WHERE status='active';
CREATE TABLE nav.memories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid NOT NULL REFERENCES users.users(id) ON DELETE RESTRICT,
  scope text NOT NULL DEFAULT 'personal' CHECK(scope IN ('personal','organization')),
  content text NOT NULL CHECK(btrim(content)<>'' AND length(content)<=32000),
  source_conversation_id uuid REFERENCES nav.conversations(id) ON DELETE SET NULL,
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
CREATE INDEX memories_owner_recent ON nav.memories(owner_id,updated_at DESC,id DESC) WHERE status='active';
CREATE INDEX memories_owner_confirmed ON nav.memories(owner_id,updated_at DESC,id DESC) WHERE status='active' AND confirmed_at IS NOT NULL;
CREATE INDEX memories_source ON nav.memories(source_conversation_id) WHERE source_conversation_id IS NOT NULL;

CREATE INDEX memories_organization_recent ON nav.memories(updated_at DESC,id DESC) WHERE status='active' AND scope='organization';

CREATE TABLE nav.trainings (
 id uuid PRIMARY KEY,owner_id uuid NOT NULL REFERENCES users.users(id) ON DELETE RESTRICT,
 title varchar(120) NOT NULL,understanding text NOT NULL,questions jsonb NOT NULL DEFAULT '[]',source_content jsonb NOT NULL,
 published_at timestamptz,
 source_conversation_id uuid REFERENCES nav.conversations(id) ON DELETE SET NULL,
 status text NOT NULL DEFAULT 'active' CHECK(status IN ('active','inactive')),
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),created_by uuid REFERENCES users.users(id) ON DELETE SET NULL,
 updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),updated_by uuid REFERENCES users.users(id) ON DELETE SET NULL,
 inactivated_at timestamptz,inactivated_by uuid REFERENCES users.users(id) ON DELETE SET NULL,
 CHECK((status='active' AND inactivated_at IS NULL AND inactivated_by IS NULL) OR (status='inactive' AND inactivated_at IS NOT NULL))
);
CREATE INDEX trainings_owner_recent ON nav.trainings(owner_id,created_at DESC,id) WHERE status='active';
CREATE TABLE nav.skills (
 id uuid PRIMARY KEY,training_id uuid REFERENCES nav.trainings(id) ON DELETE RESTRICT,
 name varchar(120) NOT NULL,kind text NOT NULL CHECK(kind IN ('common','procedure')),content text NOT NULL CHECK(btrim(content)<>''),
 source_content jsonb NOT NULL DEFAULT '[]',
 published_at timestamptz,published_by uuid REFERENCES users.users(id) ON DELETE SET NULL,
 status text NOT NULL DEFAULT 'active' CHECK(status IN ('active','inactive')),
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),created_by uuid REFERENCES users.users(id) ON DELETE SET NULL,
 updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),updated_by uuid REFERENCES users.users(id) ON DELETE SET NULL,
 inactivated_at timestamptz,inactivated_by uuid REFERENCES users.users(id) ON DELETE SET NULL,
 CHECK((status='active' AND inactivated_at IS NULL AND inactivated_by IS NULL) OR (status='inactive' AND inactivated_at IS NOT NULL))
);
CREATE INDEX skills_training ON nav.skills(training_id) WHERE status='active';
CREATE INDEX skills_published ON nav.skills(published_at DESC,id) WHERE status='active' AND published_at IS NOT NULL;

CREATE INDEX trainings_conversation ON nav.trainings(source_conversation_id,created_at DESC,id) WHERE status='active';

CREATE INDEX trainings_source_content ON nav.trainings USING gin(source_content jsonb_path_ops);
CREATE INDEX skills_source_content ON nav.skills USING gin(source_content jsonb_path_ops);
