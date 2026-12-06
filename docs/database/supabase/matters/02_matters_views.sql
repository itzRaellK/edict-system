-- Edict | schema matters | views
-- Configuracoes: qualquer usuario ativo logado (users.session_access).

CREATE VIEW matters.practice_areas_overview WITH (security_invoker=false,security_barrier=true) AS
SELECT id,name,sort_order,status,updated_at FROM matters.practice_areas
WHERE (SELECT allowed FROM users.session_access);

CREATE VIEW matters.matter_types_overview WITH (security_invoker=false,security_barrier=true) AS
SELECT t.id,t.name,t.sort_order,t.status,t.updated_at,
 jsonb_build_object('id',a.id,'name',a.name) AS practice_area
FROM matters.matter_types t JOIN matters.practice_areas a ON a.id=t.practice_area_id
WHERE (SELECT allowed FROM users.session_access);

-- Pastas de processos dos clientes visiveis a sessao. Requer documents/01.
CREATE VIEW matters.client_cases WITH (security_invoker=false,security_barrier=true) AS
SELECT k.id,k.client_id,k.name,k.status,k.updated_at,
  CASE WHEN t.id IS NOT NULL THEN jsonb_build_object('id',t.id,'name',t.name) END AS matter_type,
  (SELECT count(*) FROM documents.documents d WHERE d.case_id=k.id AND d.status='active')::int
   +(SELECT count(*) FROM documents.case_documents r WHERE r.case_id=k.id AND r.status='active')::int AS document_count
FROM matters.cases k
JOIN customers.clients_overview c ON c.id=k.client_id
LEFT JOIN matters.matter_types t ON t.id=k.matter_type_id;

-- Processos (implementacao de teste, 06/12/2026).
CREATE VIEW matters.cases_overview WITH (security_invoker=false,security_barrier=true) AS
SELECT k.id,k.name,k.status,k.updated_at,k.protocol_number,k.lawsuit_number,
  jsonb_build_object('id',c.id,'name',c.name,'document',c.document) AS client,
  jsonb_build_object('id',a.id,'name',a.name) AS practice_area,
  jsonb_build_object('id',t.id,'name',t.name) AS matter_type,
  coalesce((SELECT jsonb_agg(jsonb_build_object('id',s.id,'name',s.name) ORDER BY s.name)
    FROM matters.case_matter_types l JOIN matters.matter_types s ON s.id=l.matter_type_id
    WHERE l.case_id=k.id AND l.status='active'),'[]'::jsonb) AS secondary_matter_types,
  jsonb_build_object('id',u.id,'name',u.name) AS responsible,
  jsonb_build_object('id',g.id,'name',g.name,'track',g.track) AS stage,
  jsonb_build_object('id',v.id,'name',v.name) AS activity,
  jsonb_build_object('id',x.id,'name',x.name,'closes_case',x.closes_case) AS situation
FROM matters.cases k
JOIN customers.clients c ON c.id=k.client_id
JOIN matters.practice_areas a ON a.id=k.practice_area_id
JOIN matters.matter_types t ON t.id=k.matter_type_id
JOIN users.users u ON u.id=k.responsible_user_id
JOIN matters.case_stages g ON g.id=k.stage_id
JOIN matters.case_activities v ON v.id=k.activity_id
JOIN matters.case_situations x ON x.id=k.situation_id
WHERE (SELECT allowed FROM users.session_access);

CREATE VIEW matters.case_flow WITH (security_invoker=false,security_barrier=true) AS
SELECT g.id,g.name,g.track,g.sort_order,g.status,
  coalesce((SELECT jsonb_agg(jsonb_build_object('id',v.id,'name',v.name,'sort_order',v.sort_order,'status',v.status) ORDER BY v.sort_order)
    FROM matters.case_activities v WHERE v.stage_id=g.id),'[]'::jsonb) AS activities
FROM matters.case_stages g
WHERE (SELECT allowed FROM users.session_access);

CREATE VIEW matters.case_situations_overview WITH (security_invoker=false,security_barrier=true) AS
SELECT id,name,sort_order,closes_case,status,updated_at FROM matters.case_situations
WHERE (SELECT allowed FROM users.session_access);

CREATE VIEW matters.case_progress_overview WITH (security_invoker=false,security_barrier=true) AS
SELECT p.id,p.case_id,p.kind,p.created_at,
  jsonb_build_object('id',g.id,'name',g.name,'track',g.track) AS stage,
  CASE WHEN v.id IS NOT NULL THEN jsonb_build_object('id',v.id,'name',v.name) END AS activity,
  CASE WHEN x.id IS NOT NULL THEN jsonb_build_object('id',x.id,'name',x.name) END AS situation,
  CASE WHEN u.id IS NOT NULL THEN jsonb_build_object('id',u.id,'name',u.name) END AS author
FROM matters.case_progress p
JOIN matters.case_stages g ON g.id=p.stage_id
LEFT JOIN matters.case_activities v ON v.id=p.activity_id
LEFT JOIN matters.case_situations x ON x.id=p.situation_id
LEFT JOIN users.users u ON u.id=p.created_by
WHERE p.status='active' AND (SELECT allowed FROM users.session_access);
