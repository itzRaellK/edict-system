-- Next | documents | estrutura de criação, sem dados privados.
CREATE EXTENSION IF NOT EXISTS vector WITH SCHEMA extensions;
CREATE SCHEMA documents;
CREATE TABLE documents.documents (
  id uuid PRIMARY KEY,
  owner_id uuid NOT NULL REFERENCES users.users(id) ON DELETE RESTRICT,
  area text NOT NULL DEFAULT 'ai' CHECK(area IN ('ai','office')),
  scope text NOT NULL DEFAULT 'personal' CHECK(scope IN ('personal','organization')),
  retention text NOT NULL DEFAULT 'archive' CHECK(retention IN ('archive','chat')),
  conversation_id uuid REFERENCES nav.conversations(id) ON DELETE RESTRICT,
  name varchar(255) NOT NULL CHECK(btrim(name)<>''),
  status text NOT NULL DEFAULT 'active' CHECK(status IN ('active','inactive')),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  created_by uuid REFERENCES users.users(id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_by uuid REFERENCES users.users(id) ON DELETE SET NULL,
  inactivated_at timestamptz,
  inactivated_by uuid REFERENCES users.users(id) ON DELETE SET NULL,
  CHECK((status='active' AND inactivated_at IS NULL AND inactivated_by IS NULL) OR (status='inactive' AND inactivated_at IS NOT NULL))
);
CREATE INDEX documents_owner_recent ON documents.documents(owner_id,created_at DESC,id) WHERE status='active';
CREATE INDEX documents_shared_recent ON documents.documents(created_at DESC,id) WHERE status='active' AND scope='organization';
CREATE TABLE documents.versions (
  id uuid PRIMARY KEY,
  document_id uuid NOT NULL REFERENCES documents.documents(id) ON DELETE RESTRICT,
  original_key text NOT NULL UNIQUE,
  original_file_id text,
  mime_type varchar(100) NOT NULL,
  byte_size bigint NOT NULL CHECK(byte_size>0 AND byte_size<=10485760),
  sha256 char(64) NOT NULL CHECK(sha256 ~ '^[0-9a-f]{64}$'),
  extracted_key text,
  extraction jsonb,
  processing_state text NOT NULL DEFAULT 'stored' CHECK(processing_state IN ('stored','processing','ready','failed')),
  unit_count integer CHECK(unit_count>=0),
  processed_units integer NOT NULL DEFAULT 0 CHECK(processed_units>=0),
  coverage text NOT NULL DEFAULT 'pending' CHECK(coverage IN ('pending','full','partial')),
  analysis jsonb,
  processing_request_id uuid,
  processing_until timestamptz,
  error_code varchar(64),
  storage_purged_at timestamptz,
  status text NOT NULL DEFAULT 'active' CHECK(status IN ('active','inactive')),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  created_by uuid REFERENCES users.users(id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_by uuid REFERENCES users.users(id) ON DELETE SET NULL,
  inactivated_at timestamptz,
  inactivated_by uuid REFERENCES users.users(id) ON DELETE SET NULL,
  CHECK((status='active' AND inactivated_at IS NULL AND inactivated_by IS NULL) OR (status='inactive' AND inactivated_at IS NOT NULL)),
  CONSTRAINT versions_unit_coverage CHECK(unit_count IS NULL OR processed_units<=unit_count),
  CHECK(processing_state<>'ready' OR (original_file_id IS NOT NULL AND (extracted_key IS NOT NULL OR extraction IS NOT NULL) AND analysis IS NOT NULL AND coverage<>'pending'))
);
CREATE INDEX versions_document_recent ON documents.versions(document_id,created_at DESC,id);
CREATE TABLE documents.sections (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  version_id uuid NOT NULL REFERENCES documents.versions(id) ON DELETE RESTRICT,
  ordinal integer NOT NULL CHECK(ordinal>=0),
  unit_label text NOT NULL,
  start_offset integer NOT NULL CHECK(start_offset>=0),
  end_offset integer NOT NULL CHECK(end_offset>start_offset),
  content text NOT NULL CHECK(length(content)>0 AND length(content)<=4000),
  embedding extensions.vector(1536) NOT NULL,
  status text NOT NULL DEFAULT 'active' CHECK(status IN ('active','inactive')),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  created_by uuid REFERENCES users.users(id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_by uuid REFERENCES users.users(id) ON DELETE SET NULL,
  inactivated_at timestamptz,
  inactivated_by uuid REFERENCES users.users(id) ON DELETE SET NULL,
  CHECK((status='active' AND inactivated_at IS NULL AND inactivated_by IS NULL) OR (status='inactive' AND inactivated_at IS NOT NULL)),
  UNIQUE(version_id,ordinal)
);
CREATE INDEX sections_version_order ON documents.sections(version_id,ordinal) WHERE status='active';
CREATE INDEX sections_embedding_cosine ON documents.sections USING hnsw(embedding extensions.vector_cosine_ops) WHERE status='active';
CREATE TABLE documents.message_documents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  message_id uuid REFERENCES nav.messages(id) ON DELETE SET NULL,
  version_id uuid NOT NULL REFERENCES documents.versions(id) ON DELETE RESTRICT,
  position integer NOT NULL CHECK(position BETWEEN 0 AND 4),
  status text NOT NULL DEFAULT 'active' CHECK(status IN ('active','inactive')),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  created_by uuid REFERENCES users.users(id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_by uuid REFERENCES users.users(id) ON DELETE SET NULL,
  inactivated_at timestamptz,
  inactivated_by uuid REFERENCES users.users(id) ON DELETE SET NULL,
  CHECK((status='active' AND inactivated_at IS NULL AND inactivated_by IS NULL) OR (status='inactive' AND inactivated_at IS NOT NULL)),
  UNIQUE(message_id,version_id),
  UNIQUE(message_id,position)
);
CREATE INDEX message_documents_message ON documents.message_documents(message_id,position) WHERE status='active';
CREATE INDEX message_documents_version ON documents.message_documents(version_id) WHERE status='active';

CREATE INDEX documents_conversation ON documents.documents(conversation_id) WHERE retention='chat';
