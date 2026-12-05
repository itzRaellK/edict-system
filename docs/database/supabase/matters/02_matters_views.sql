-- Edict | schema matters | views
-- Gestao em Configuracoes: mesma regra settings.manage/admin de users.settings_access.
-- Registros inativos sao visiveis somente para admin.

CREATE VIEW matters.practice_areas_overview WITH (security_invoker=false,security_barrier=true) AS
SELECT id,name,sort_order,status,updated_at FROM matters.practice_areas
WHERE (SELECT allowed FROM users.settings_access) AND (status='active' OR (SELECT allowed FROM users.admin_access));

CREATE VIEW matters.matter_types_overview WITH (security_invoker=false,security_barrier=true) AS
SELECT t.id,t.name,t.sort_order,t.status,t.updated_at,
 jsonb_build_object('id',a.id,'name',a.name) AS practice_area
FROM matters.matter_types t JOIN matters.practice_areas a ON a.id=t.practice_area_id
WHERE (SELECT allowed FROM users.settings_access) AND (t.status='active' OR (SELECT allowed FROM users.admin_access));

-- Pastas de processos dos clientes visiveis a sessao. Requer documents/01.
CREATE VIEW matters.client_cases WITH (security_invoker=false,security_barrier=true) AS
SELECT k.id,k.client_id,k.name,k.status,k.updated_at,
  CASE WHEN t.id IS NOT NULL THEN jsonb_build_object('id',t.id,'name',t.name) END AS matter_type,
  (SELECT count(*) FROM documents.documents d WHERE d.case_id=k.id AND d.status='active')::int
   +(SELECT count(*) FROM documents.case_documents r WHERE r.case_id=k.id AND r.status='active')::int AS document_count
FROM matters.cases k
JOIN customers.clients_overview c ON c.id=k.client_id
LEFT JOIN matters.matter_types t ON t.id=k.matter_type_id
WHERE k.status='active' OR (SELECT allowed FROM users.admin_access);
