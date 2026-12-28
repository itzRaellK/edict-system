-- Edict | documents | estrutura de criação, sem dados privados.
CREATE EXTENSION IF NOT EXISTS vector WITH SCHEMA extensions;
CREATE SCHEMA documents;
-- Pastas do Financeiro do cliente: com nome livre ou de um processo dele (o pagamento costuma vir de um processo).
CREATE TABLE documents.folders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  client_id uuid NOT NULL REFERENCES customers.clients (id) ON DELETE CASCADE,
  case_id uuid REFERENCES matters.cases (id) ON DELETE CASCADE,
  name varchar(80) CHECK (btrim(name) <> ''),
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
  CHECK ((case_id IS NULL) <> (name IS NULL))
);
CREATE UNIQUE INDEX folders_case_key ON documents.folders (client_id, case_id) WHERE case_id IS NOT NULL;
CREATE UNIQUE INDEX folders_name_key ON documents.folders (client_id, lower(btrim(name))) WHERE name IS NOT NULL;
CREATE INDEX folders_case_idx ON documents.folders (case_id);
CREATE TABLE documents.documents (
  id uuid PRIMARY KEY,
  owner_id uuid NOT NULL REFERENCES users.users(id) ON DELETE RESTRICT,
  area text NOT NULL DEFAULT 'ai' CHECK(area IN ('ai','office','client')),
  scope text NOT NULL DEFAULT 'personal' CHECK(scope IN ('personal','organization')),
  retention text NOT NULL DEFAULT 'archive' CHECK(retention IN ('archive','chat')),
  conversation_id uuid REFERENCES sophia.conversations(id) ON DELETE RESTRICT,
  name varchar(255) NOT NULL CHECK(btrim(name)<>''),
  original_key text NOT NULL UNIQUE,
  original_file_id text,
  mime_type varchar(100) NOT NULL,
  -- Armazenamento ate 2 GB (envio em partes); materiais lidos pela IA continuam ate 10 MB.
  -- Pasta do cliente e anexos do chat ate 2 GB; materiais da IA ate 10 MB.
  byte_size bigint NOT NULL CHECK(byte_size>0 AND byte_size<=2147483648 AND (area='client' OR retention='chat' OR byte_size<=10485760)),
  sha256 char(64) NOT NULL CHECK(sha256 ~ '^[0-9a-f]{64}$'),
  extracted_key text,
  extraction jsonb,
  processing_state text NOT NULL DEFAULT 'stored' CHECK(processing_state IN ('stored','processing','ready','failed')),
  unit_count integer CHECK(unit_count>=0),
  processed_units integer NOT NULL DEFAULT 0 CHECK(processed_units>=0),
  -- none: arquivo guardado sem leitura do conteudo (video, audio ou acima do limite de leitura).
  coverage text NOT NULL DEFAULT 'pending' CHECK(coverage IN ('pending','full','partial','none')),
  analysis jsonb,
  processing_request_id uuid,
  processing_until timestamptz,
  error_code varchar(64),
  storage_purged_at timestamptz,
  -- Documento de cliente: pasta clients/{cliente}/{personal|office|financial[/{pasta}]|lawsuits/{processo}}/{CPF/CNPJ com mascara} - {titulo}.{ext}
  client_id uuid REFERENCES customers.clients(id) ON DELETE RESTRICT,
  category text CHECK(category IN ('personal','office','process','financial')),
  case_id uuid REFERENCES matters.cases(id) ON DELETE RESTRICT,
  -- Pasta dentro do Financeiro. Uma pasta com documentos nao e excluida.
  folder_id uuid REFERENCES documents.folders(id) ON DELETE RESTRICT,
  title varchar(160) CHECK(btrim(title)<>''),
  -- Miniatura JPEG (ate 320 px): clients/{cliente}/thumbnails/{documento}.jpg; nao muda ao renomear/mover.
  thumbnail_key text CHECK(thumbnail_key IS NULL OR area='client'),
  status text NOT NULL DEFAULT 'active' CHECK(status IN ('active','inactive')),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  created_by uuid REFERENCES users.users(id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_by uuid REFERENCES users.users(id) ON DELETE SET NULL,
  inactivated_at timestamptz,
  inactivated_by uuid REFERENCES users.users(id) ON DELETE SET NULL,
  CHECK((status='active' AND inactivated_at IS NULL AND inactivated_by IS NULL) OR (status='inactive' AND inactivated_at IS NOT NULL)),
  CONSTRAINT documents_client_folder CHECK((area='client')=(client_id IS NOT NULL)
    AND (area<>'client' OR (category IS NOT NULL AND title IS NOT NULL AND conversation_id IS NULL AND retention='archive'))
    AND (area='client' OR (category IS NULL AND case_id IS NULL AND title IS NULL))
    AND ((category='process')=(case_id IS NOT NULL) OR category IS NULL)),
  CONSTRAINT documents_folder CHECK(folder_id IS NULL OR category IS NOT DISTINCT FROM 'financial'),
  CONSTRAINT documents_unit_coverage CHECK(unit_count IS NULL OR processed_units<=unit_count),
  CONSTRAINT documents_ready_content CHECK(processing_state<>'ready' OR (original_file_id IS NOT NULL AND (extracted_key IS NOT NULL OR extraction IS NOT NULL) AND analysis IS NOT NULL AND coverage<>'pending'))
);
CREATE INDEX documents_owner_recent ON documents.documents(owner_id,created_at DESC,id) WHERE status='active';
CREATE INDEX documents_shared_recent ON documents.documents(created_at DESC,id) WHERE status='active' AND scope='organization';
CREATE TABLE documents.sections (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  document_id uuid NOT NULL REFERENCES documents.documents(id) ON DELETE RESTRICT,
  ordinal integer NOT NULL CHECK(ordinal>=0),
  unit_label text NOT NULL,
  start_offset integer NOT NULL CHECK(start_offset>=0),
  end_offset integer NOT NULL CHECK(end_offset>start_offset),
  content text NOT NULL CHECK(length(content)>0 AND length(content)<=4000),
  embedding extensions.vector(1536) NOT NULL,
  -- Model that made the embedding (23/12/2026): an embedding is reused only for the same text and the same model; NULL (older
  -- sections) is never reused.
  embedding_model text CHECK (embedding_model IS NULL OR btrim(embedding_model) <> ''),
  status text NOT NULL DEFAULT 'active' CHECK(status IN ('active','inactive')),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  created_by uuid REFERENCES users.users(id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_by uuid REFERENCES users.users(id) ON DELETE SET NULL,
  inactivated_at timestamptz,
  inactivated_by uuid REFERENCES users.users(id) ON DELETE SET NULL,
  CHECK((status='active' AND inactivated_at IS NULL AND inactivated_by IS NULL) OR (status='inactive' AND inactivated_at IS NOT NULL)),
  UNIQUE(document_id,ordinal)
);
CREATE INDEX sections_document_order ON documents.sections(document_id,ordinal) WHERE status='active';
CREATE INDEX sections_embedding_cosine ON documents.sections USING hnsw(embedding extensions.vector_cosine_ops) WHERE status='active';
CREATE TABLE documents.message_documents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  message_id uuid REFERENCES sophia.messages(id) ON DELETE SET NULL,
  document_id uuid NOT NULL REFERENCES documents.documents(id) ON DELETE RESTRICT,
  position integer NOT NULL CHECK(position BETWEEN 0 AND 19),
  status text NOT NULL DEFAULT 'active' CHECK(status IN ('active','inactive')),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  created_by uuid REFERENCES users.users(id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_by uuid REFERENCES users.users(id) ON DELETE SET NULL,
  inactivated_at timestamptz,
  inactivated_by uuid REFERENCES users.users(id) ON DELETE SET NULL,
  CHECK((status='active' AND inactivated_at IS NULL AND inactivated_by IS NULL) OR (status='inactive' AND inactivated_at IS NOT NULL)),
  UNIQUE(message_id,document_id),
  UNIQUE(message_id,position)
);
CREATE INDEX message_documents_message ON documents.message_documents(message_id,position) WHERE status='active';
CREATE INDEX message_documents_document ON documents.message_documents(document_id) WHERE status='active';

CREATE INDEX documents_conversation ON documents.documents(conversation_id) WHERE retention='chat';
CREATE INDEX documents_folder_idx ON documents.documents(folder_id) WHERE folder_id IS NOT NULL;
CREATE INDEX documents_client_folder_idx ON documents.documents(client_id,category,created_at DESC,id) WHERE area='client';

-- Referencia de um documento do cliente dentro de um processo, sem copiar o arquivo.
CREATE TABLE documents.case_documents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  case_id uuid NOT NULL REFERENCES matters.cases (id) ON DELETE CASCADE,
  document_id uuid NOT NULL REFERENCES documents.documents (id) ON DELETE RESTRICT,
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
  UNIQUE (case_id, document_id)
);
CREATE INDEX case_documents_document_idx ON documents.case_documents (document_id);

-- Arquivos de referencia de um treinamento ou de uma instrucao (exatamente um): ate 10 ativos por registro. Memorias nao
-- tem anexos (decisao de 22/12/2026). O arquivo e um documento area='ai' (original e texto extraido no Backblaze,
-- ai/materials/); aqui fica so o vinculo. Um arquivo pertence a um unico registro. Remover o vinculo inativa a linha;
-- a limpeza apaga o original sem uso.
CREATE TABLE documents.knowledge_documents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  document_id uuid NOT NULL UNIQUE REFERENCES documents.documents(id) ON DELETE RESTRICT,
  training_id uuid REFERENCES sophia.trainings(id) ON DELETE RESTRICT,
  instruction_id uuid REFERENCES sophia.instructions(id) ON DELETE RESTRICT,
  status text NOT NULL DEFAULT 'active' CHECK(status IN ('active','inactive')),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  created_by uuid REFERENCES users.users(id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_by uuid REFERENCES users.users(id) ON DELETE SET NULL,
  inactivated_at timestamptz,
  inactivated_by uuid REFERENCES users.users(id) ON DELETE SET NULL,
  CHECK((status='active' AND inactivated_at IS NULL AND inactivated_by IS NULL) OR (status='inactive' AND inactivated_at IS NOT NULL)),
  CHECK(num_nonnulls(training_id,instruction_id)=1)
);
CREATE INDEX knowledge_documents_training_idx ON documents.knowledge_documents(training_id,created_at,id) WHERE training_id IS NOT NULL AND status='active';
CREATE INDEX knowledge_documents_instruction_idx ON documents.knowledge_documents(instruction_id,created_at,id) WHERE instruction_id IS NOT NULL AND status='active';

-- ===== Catalogo de tipos de documento (etapa 5 do pipeline documental) =====
-- Aprovado e aplicado no Supabase em 23/12/2026. Ver readme.md (Catalogo de tipos de documento).
-- Pre-requisito: documents.plain_name e documents.valid_title_pattern (03_documents_functions.sql) antes destes indices e CHECKs.
-- Tipo de documento: o que o documento e. O id e o identificador estavel; nome e sinonimos podem mudar.
CREATE TABLE documents.document_types (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name varchar(120) NOT NULL CHECK (btrim(name) <> ''),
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
CREATE UNIQUE INDEX document_types_name_key ON documents.document_types (documents.plain_name(name)) WHERE status = 'active';

-- Sinonimos: outro nome do mesmo tipo. Um nome leva a um so tipo ativo (check_document_type_name).
CREATE TABLE documents.document_type_aliases (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  type_id uuid NOT NULL REFERENCES documents.document_types (id) ON DELETE CASCADE,
  alias varchar(120) NOT NULL CHECK (btrim(alias) <> ''),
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
-- Unicidade entre tipos ATIVOS no trigger check_name (um indice nao enxerga o estado do tipo: o sinonimo de um tipo inativo nao trava o nome).
CREATE INDEX document_type_aliases_alias_idx ON documents.document_type_aliases (documents.plain_name(alias)) WHERE status = 'active';
CREATE INDEX document_type_aliases_type_idx ON documents.document_type_aliases (type_id);

-- Reconhecimento pelo texto, sem modelo: frase e lugar (title: titulo da pagina; anywhere: qualquer linha).
-- A mesma frase no mesmo lugar nao reconhece dois tipos ativos (trigger check_marker, que so olha tipos ativos: marcador de tipo
-- inativo nao trava a frase); frase contida em outra e resolvida no codigo (a mais longa vence, empate vai para o modelo).
CREATE TABLE documents.document_type_markers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  type_id uuid NOT NULL REFERENCES documents.document_types (id) ON DELETE CASCADE,
  phrase varchar(200) NOT NULL CHECK (char_length(btrim(phrase)) >= 6),
  place text NOT NULL CHECK (place IN ('title', 'anywhere')),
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
CREATE INDEX document_type_markers_phrase_idx ON documents.document_type_markers (documents.plain_name(phrase), place) WHERE status = 'active';
CREATE INDEX document_type_markers_type_idx ON documents.document_type_markers (type_id);

-- Configuracao do escritorio por tipo (opcional; sem linha, vale o padrao do codigo). Regras de processamento ficam no codigo.
CREATE TABLE documents.document_type_settings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  type_id uuid NOT NULL UNIQUE REFERENCES documents.document_types (id) ON DELETE CASCADE,
  -- process: a pasta do processo; o codigo identifica o processo (tipo de acao, protocolo ou CNJ) ou pergunta em qual guardar.
  category text CHECK (category IN ('personal', 'office', 'process', 'financial')),
  title_pattern varchar(200) CHECK (title_pattern IS NULL OR documents.valid_title_pattern(title_pattern)),
  review_back_side boolean NOT NULL DEFAULT false,
  review_valid_days integer CHECK (review_valid_days BETWEEN 1 AND 3650),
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
