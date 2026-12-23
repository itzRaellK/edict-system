-- client_id e case_id (22/12/2026): a busca nos documentos fica presa ao cliente e ao processo do pedido.
CREATE VIEW documents.document_overview WITH(security_invoker=true) AS
 SELECT id,original_key,original_file_id,mime_type,byte_size,sha256,extracted_key,processing_state,unit_count,processed_units,
  coverage,analysis,processing_request_id,processing_until,error_code,status,created_at,created_by,updated_at,updated_by,
  inactivated_at,inactivated_by,owner_id,area,scope,name,extraction,retention,conversation_id,client_id,case_id
 FROM documents.documents WHERE status='active';

-- Pasta do cliente: clientes visiveis a sessao.
CREATE VIEW documents.client_documents WITH (security_invoker=false,security_barrier=true) AS
SELECT d.id,d.client_id,d.category,d.case_id,d.title,d.name,d.mime_type,d.byte_size,d.status,d.created_at,d.updated_at,
  CASE WHEN u.id IS NOT NULL THEN jsonb_build_object('id',u.id,'name',u.name) END AS uploaded_by,
  d.thumbnail_key IS NOT NULL AS has_thumbnail,d.folder_id
FROM documents.documents d
JOIN customers.clients_overview c ON c.id=d.client_id
LEFT JOIN users.users u ON u.id=d.owner_id
WHERE d.area='client';

-- Documentos referenciados em cada processo (o arquivo continua na pasta de origem).
CREATE VIEW documents.case_references WITH (security_invoker=false,security_barrier=true) AS
SELECT r.case_id,d.id,d.client_id,d.category,d.case_id AS document_case_id,d.title,d.name,d.mime_type,d.byte_size,d.status,d.created_at,d.updated_at,d.uploaded_by,d.has_thumbnail,d.folder_id
FROM documents.case_documents r
JOIN documents.client_documents d ON d.id=r.document_id
WHERE r.status='active';

-- Pastas do Financeiro; a de um processo leva o nome dele. Criar depois de matters.client_cases.
CREATE VIEW documents.client_folders WITH (security_invoker=false,security_barrier=true) AS
SELECT f.id,f.client_id,f.case_id,coalesce(f.name,k.label) AS label,f.status,f.updated_at,
  (SELECT count(*) FROM documents.documents d WHERE d.folder_id=f.id AND d.status='active')::int AS document_count
FROM documents.folders f
JOIN customers.clients_overview c ON c.id=f.client_id
LEFT JOIN matters.client_cases k ON k.id=f.case_id;

-- ===== Catalogo de tipos de documento (aplicado em 23/12/2026) =====
-- Tela de Configuracoes: tipos com sinonimos, marcadores e configuracao (com os ids, para editar e remover cada um).
-- Leitura de qualquer usuario ativo.
CREATE VIEW documents.document_types_overview WITH (security_invoker=false,security_barrier=true) AS
SELECT t.id,t.name,t.description,t.status,t.updated_at,
  coalesce((SELECT jsonb_agg(jsonb_build_object('id',a.id,'alias',a.alias) ORDER BY a.alias) FROM documents.document_type_aliases a WHERE a.type_id=t.id AND a.status='active'),'[]') AS aliases,
  coalesce((SELECT jsonb_agg(jsonb_build_object('id',m.id,'phrase',m.phrase,'place',m.place) ORDER BY m.place,m.phrase) FROM documents.document_type_markers m
    WHERE m.type_id=t.id AND m.status='active'),'[]') AS markers,
  s.id AS settings_id,s.category,s.title_pattern,s.review_back_side,s.review_valid_days
FROM documents.document_types t
LEFT JOIN documents.document_type_settings s ON s.type_id=t.id AND s.status='active'
WHERE (SELECT allowed FROM users.session_access);

-- Historico de um tipo: os eventos do tipo e dos seus sinonimos, marcadores e configuracao, com a foto (permanente no catalogo,
-- com o antes e o depois dos campos alterados). O filho e ligado ao tipo pelo type_id da propria foto (ids nao sao mascarados).
CREATE VIEW documents.document_type_history WITH (security_invoker=false,security_barrier=true) AS
SELECT e.id,e.occurred_at,e.event_type,e.source_table,e.record_id,
  CASE WHEN e.source_table='document_types' THEN e.record_id ELSE substring(s.content from 'type_id: ([0-9a-f-]{36})') END AS type_id,
  CASE WHEN a.id IS NOT NULL THEN a.name ELSE 'Edict' END AS actor,s.content
FROM audit.events e JOIN audit.event_snapshots s ON s.event_id=e.id
LEFT JOIN users.users a ON a.id=CASE WHEN e.actor_id ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN e.actor_id::uuid END
WHERE e.source_schema='documents' AND e.source_table IN ('document_types','document_type_aliases','document_type_markers','document_type_settings')
  AND (SELECT allowed FROM users.session_access);

-- Backend: o catalogo ativo inteiro numa leitura, com a versao (md5 do conteudo ativo, ordenado). A versao muda com qualquer
-- inclusao, alteracao, inativacao ou exclusao e e gravada na ficha de cada documento processado.
CREATE VIEW documents.document_catalog WITH (security_barrier=true) AS
WITH types AS (
  SELECT t.id,t.name,t.description,
    coalesce((SELECT jsonb_agg(a.alias ORDER BY a.alias) FROM documents.document_type_aliases a WHERE a.type_id=t.id AND a.status='active'),'[]') AS aliases,
    coalesce((SELECT jsonb_agg(jsonb_build_object('phrase',m.phrase,'place',m.place) ORDER BY m.place,m.phrase) FROM documents.document_type_markers m
      WHERE m.type_id=t.id AND m.status='active'),'[]') AS markers,
    (SELECT jsonb_build_object('category',s.category,'titlePattern',s.title_pattern,'reviewBackSide',s.review_back_side,'reviewValidDays',s.review_valid_days)
      FROM documents.document_type_settings s WHERE s.type_id=t.id AND s.status='active') AS settings
  FROM documents.document_types t WHERE t.status='active'
)
SELECT md5(coalesce(string_agg(jsonb_build_array(id,name,description,aliases,markers,settings)::text,'|' ORDER BY id),'')) AS version,
  coalesce(jsonb_agg(jsonb_build_object('id',id,'name',name,'description',description,'aliases',aliases,'markers',markers,'settings',settings) ORDER BY name),'[]') AS types
FROM types;
