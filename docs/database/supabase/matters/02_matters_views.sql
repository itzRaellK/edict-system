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
  jsonb_build_object('id',f.id,'name',f.name,'closes_case',f.closes_case) AS phase,
  jsonb_build_object('id',e.id,'name',e.name) AS step,
  concat_ws(' ',c.name,c.document,t.name,k.protocol_number,regexp_replace(coalesce(k.protocol_number,''),'[^0-9]','','g'),k.lawsuit_number) AS search,
  k.created_at,k.notes
FROM matters.cases k
JOIN customers.clients c ON c.id=k.client_id
JOIN matters.practice_areas a ON a.id=k.practice_area_id
JOIN matters.matter_types t ON t.id=k.matter_type_id
JOIN users.users u ON u.id=k.responsible_user_id
JOIN matters.case_steps e ON e.id=k.step_id
JOIN matters.case_phases f ON f.id=e.phase_id
WHERE (SELECT allowed FROM users.session_access);

CREATE VIEW matters.case_progress_overview WITH (security_invoker=false,security_barrier=true) AS
SELECT p.id,p.case_id,p.created_at,
  jsonb_build_object('id',f.id,'name',f.name) AS phase,jsonb_build_object('id',e.id,'name',e.name) AS step,
  CASE WHEN u.id IS NOT NULL THEN jsonb_build_object('id',u.id,'name',u.name) END AS author
FROM matters.case_progress p
JOIN matters.case_steps e ON e.id=p.step_id
JOIN matters.case_phases f ON f.id=e.phase_id
LEFT JOIN users.users u ON u.id=p.created_by
WHERE p.status='active' AND (SELECT allowed FROM users.session_access);

-- Opções dos seletores de processos (formulário e filtros): valor = id; parent = área do tipo de ação ou fase da etapa.
-- initial_phase: fases em que um processo pode começar; o valor é a primeira etapa. phase_step: etapa com o nome da fase.
CREATE VIEW matters.case_options WITH (security_invoker=false,security_barrier=true) AS
SELECT o.field,o.value,o.label,o.parent,o.search,o.sort_order FROM (
  SELECT 'client'::text AS field,cl.id::text AS value,
    cl.name::text||' · '||CASE WHEN cl.person_type='company'
      THEN substr(cl.document,1,2)||'.'||substr(cl.document,3,3)||'.'||substr(cl.document,6,3)||'/'||substr(cl.document,9,4)||'-'||substr(cl.document,13,2)
      ELSE substr(cl.document,1,3)||'.'||substr(cl.document,4,3)||'.'||substr(cl.document,7,3)||'-'||substr(cl.document,10,2) END AS label,
    NULL::text AS parent,cl.name::text||' '||cl.document AS search,0 AS sort_order
  FROM customers.clients cl WHERE cl.status='active'
  UNION ALL SELECT 'practice_area',id::text,name,NULL,name,0 FROM matters.practice_areas WHERE status='active'
  UNION ALL SELECT 'matter_type',id::text,name,practice_area_id::text,name,0 FROM matters.matter_types WHERE status='active'
  UNION ALL SELECT 'responsible',id::text,name,NULL,name,0 FROM users.users WHERE status='active'
  UNION ALL SELECT 'phase',id::text,name,NULL,name,sort_order FROM matters.case_phases WHERE status='active'
  UNION ALL SELECT 'step',e.id::text,e.name,e.phase_id::text,e.name,e.sort_order
    FROM matters.case_steps e JOIN matters.case_phases f ON f.id=e.phase_id AND f.status='active' WHERE e.status='active'
  UNION ALL SELECT 'phase_step',e.id::text,f.name||' · '||e.name,e.phase_id::text,f.name||' '||e.name,f.sort_order*1000+e.sort_order
    FROM matters.case_steps e JOIN matters.case_phases f ON f.id=e.phase_id AND f.status='active' WHERE e.status='active'
  UNION ALL SELECT 'initial_phase',b.id::text,f.name,NULL,f.name,f.sort_order FROM matters.case_phases f
    JOIN LATERAL (SELECT e.id FROM matters.case_steps e WHERE e.phase_id=f.id AND e.status='active' ORDER BY e.sort_order LIMIT 1) b ON true
    WHERE f.status='active' AND NOT f.closes_case
) o WHERE (SELECT allowed FROM users.session_access);

-- Projeções do contrato de registros da Sophia. As views de origem validam a sessão.
CREATE VIEW matters.case_record_details WITH (security_invoker=false,security_barrier=true) AS
SELECT id,status,updated_at,protocol_number,lawsuit_number,
  left(concat_ws(' · ',client->>'name',matter_type->>'name'),200) AS name,
  coalesce(nullif(concat_ws(' / ',
    regexp_replace(lawsuit_number,'^([0-9]{7})([0-9]{2})([0-9]{4})([0-9])([0-9]{2})([0-9]{4})$','\1-\2.\3.\4.\5.\6'),
    protocol_number),''),'Sem número') AS number_label,
  jsonb_build_object('protocol_number',protocol_number,'lawsuit_number',lawsuit_number,'notes',notes) AS fields,
  jsonb_build_object('practice_area',practice_area->>'name','matter_type',matter_type->>'name',
    'responsible',responsible->>'name','step',concat_ws(' · ',phase->>'name',step->>'name'),
    'secondary_types',(SELECT string_agg(item->>'name','; ' ORDER BY item->>'name') FROM jsonb_array_elements(secondary_matter_types) item)) AS labels
FROM matters.cases_overview;

CREATE VIEW matters.case_record_options WITH (security_invoker=false,security_barrier=true) AS
SELECT CASE field WHEN 'phase_step' THEN 'step' ELSE field END AS field,value,label,
  CASE WHEN field IN ('phase_step','initial_phase') THEN lpad(sort_order::text,6,'0') ELSE label END AS sort_order
FROM matters.case_options WHERE field IN ('practice_area','matter_type','responsible','phase_step','initial_phase');
