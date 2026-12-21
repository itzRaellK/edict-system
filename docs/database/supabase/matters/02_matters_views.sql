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

-- Pastas de processos dos clientes visiveis a sessao: o processo e a pasta, identificada pelo numero
-- (CNJ com mascara, ou protocolo) e, sem numero, pelo tipo de acao principal. Requer documents/01.
CREATE VIEW matters.client_cases WITH (security_invoker=false,security_barrier=true) AS
SELECT k.id,k.client_id,CASE WHEN k.lawsuit_number IS NOT NULL
    THEN substr(k.lawsuit_number,1,7)||'-'||substr(k.lawsuit_number,8,2)||'.'||substr(k.lawsuit_number,10,4)||'.'||substr(k.lawsuit_number,14,1)||'.'||substr(k.lawsuit_number,15,2)||'.'||substr(k.lawsuit_number,17,4)
    ELSE coalesce(k.protocol_number,t.name) END AS label,k.status,k.updated_at,
  jsonb_build_object('id',t.id,'name',t.name) AS matter_type,
  (SELECT count(*) FROM documents.documents d WHERE d.case_id=k.id AND d.status='active')::int
   +(SELECT count(*) FROM documents.case_documents r WHERE r.case_id=k.id AND r.status='active')::int AS document_count
FROM matters.cases k
JOIN customers.clients_overview c ON c.id=k.client_id
JOIN matters.matter_types t ON t.id=k.matter_type_id;

-- Processos (implementacao de teste, 06/12/2026).
-- Busca unica da lista: numeros (sem mascara), cliente, CPF/CNPJ e tipo de acao principal.
CREATE VIEW matters.cases_overview WITH (security_invoker=false,security_barrier=true) AS
SELECT k.id,k.status,k.updated_at,k.protocol_number,k.lawsuit_number,
  jsonb_build_object('id',c.id,'name',c.name,'document',c.document) AS client,
  jsonb_build_object('id',a.id,'name',a.name) AS practice_area,
  jsonb_build_object('id',t.id,'name',t.name) AS matter_type,
  coalesce((SELECT jsonb_agg(jsonb_build_object('id',s.id,'name',s.name) ORDER BY s.name)
    FROM matters.case_matter_types l JOIN matters.matter_types s ON s.id=l.matter_type_id
    WHERE l.case_id=k.id AND l.status='active'),'[]'::jsonb) AS secondary_matter_types,
  jsonb_build_object('id',u.id,'name',u.name) AS responsible,
  jsonb_build_object('id',g.id,'name',g.name,'track',g.track) AS stage,
  jsonb_build_object('id',v.id,'name',v.name) AS activity,
  jsonb_build_object('id',x.id,'name',x.name,'closes_case',x.closes_case) AS situation,
  concat_ws(' ',c.name,c.document,t.name,k.protocol_number,regexp_replace(coalesce(k.protocol_number,''),'[^0-9]','','g'),k.lawsuit_number) AS search,
  k.created_at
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

-- Opções dos seletores de processos (formulário e filtros): valor = id; parent = área do tipo de ação.
CREATE VIEW matters.case_options WITH (security_invoker=false,security_barrier=true) AS
SELECT o.field,o.value,o.label,o.parent,o.search FROM (
  SELECT 'client'::text AS field,cl.id::text AS value,
    cl.name::text||' · '||CASE WHEN cl.person_type='company'
      THEN substr(cl.document,1,2)||'.'||substr(cl.document,3,3)||'.'||substr(cl.document,6,3)||'/'||substr(cl.document,9,4)||'-'||substr(cl.document,13,2)
      ELSE substr(cl.document,1,3)||'.'||substr(cl.document,4,3)||'.'||substr(cl.document,7,3)||'-'||substr(cl.document,10,2) END AS label,
    NULL::text AS parent,cl.name::text||' '||cl.document AS search
  FROM customers.clients cl WHERE cl.status='active'
  UNION ALL SELECT 'practice_area',id::text,name,NULL,name FROM matters.practice_areas WHERE status='active'
  UNION ALL SELECT 'matter_type',id::text,name,practice_area_id::text,name FROM matters.matter_types WHERE status='active'
  UNION ALL SELECT 'responsible',id::text,name,NULL,name FROM users.users WHERE status='active'
  UNION ALL SELECT 'stage',id::text,name,track,name FROM matters.case_stages WHERE status='active'
  UNION ALL SELECT 'situation',id::text,name,NULL,name FROM matters.case_situations WHERE status='active'
) o WHERE (SELECT allowed FROM users.session_access);

-- Projeções do contrato de registros da Sophia. As views de origem validam a sessão.
CREATE VIEW matters.case_record_details WITH (security_invoker=false,security_barrier=true) AS
SELECT id,status,updated_at,protocol_number,lawsuit_number,
  left(concat_ws(' · ',client->>'name',matter_type->>'name'),200) AS name,
  coalesce(nullif(concat_ws(' / ',
    regexp_replace(lawsuit_number,'^([0-9]{7})([0-9]{2})([0-9]{4})([0-9])([0-9]{2})([0-9]{4})$','\1-\2.\3.\4.\5.\6'),
    protocol_number),''),'Sem número') AS number_label,
  jsonb_build_object('protocol_number',protocol_number,'lawsuit_number',lawsuit_number) AS fields,
  jsonb_build_object('practice_area',practice_area->>'name','matter_type',matter_type->>'name',
    'responsible',responsible->>'name','situation',situation->>'name',
    'secondary_types',(SELECT string_agg(item->>'name','; ' ORDER BY item->>'name') FROM jsonb_array_elements(secondary_matter_types) item)) AS labels
FROM matters.cases_overview;

CREATE VIEW matters.case_record_options WITH (security_invoker=false,security_barrier=true) AS
SELECT field,value,label,label AS sort_order FROM matters.case_options
WHERE field IN ('practice_area','matter_type','responsible','situation')
UNION ALL
SELECT 'initial_track',id::text,
  CASE track WHEN 'administrative' THEN 'Administrativa' ELSE 'Judicial' END,NULL::text
FROM (SELECT DISTINCT ON (track) id,track FROM matters.case_flow WHERE status='active' ORDER BY track,sort_order) first_stage;
