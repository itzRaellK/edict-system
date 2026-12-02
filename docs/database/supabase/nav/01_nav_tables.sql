-- Next | nav | tabelas. Criacao em base nova; nao e migration.
CREATE SCHEMA nav;
CREATE TABLE nav.conversations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid NOT NULL REFERENCES users.users(id) ON DELETE RESTRICT,
  title varchar(120) NOT NULL CHECK(btrim(title)<>''),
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
  content text NOT NULL CHECK(btrim(content)<>'' AND length(content)<=12000),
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
