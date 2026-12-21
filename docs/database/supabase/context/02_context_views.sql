-- Edict | schema context | views
-- Todas verificam users.session_access (usuario ativo logado) em subconsulta nao correlacionada.
-- A pessoa de um registro do lead convertido e o cliente que veio dele (customers.clients.lead_id), por consulta.

CREATE VIEW context.interaction_kinds_overview WITH (security_invoker=false,security_barrier=true) AS
SELECT id,name,sort_order,status,updated_at FROM context.interaction_kinds
WHERE (SELECT allowed FROM users.session_access);

CREATE VIEW context.demands_overview WITH (security_invoker=false,security_barrier=true) AS
SELECT d.id,d.client_id,d.lead_id,coalesce(d.client_id,cv.id) AS person_client_id,
  coalesce(c.name,cv.name,l.name) AS person_name,coalesce(c.document,cv.document,l.cpf) AS person_document,
  jsonb_build_object('id',mt.id,'name',mt.name,'area',pa.name) AS matter_type,
  CASE WHEN k.id IS NOT NULL THEN jsonb_build_object('id',k.id,'protocol_number',k.protocol_number,'lawsuit_number',k.lawsuit_number,
    'phase',cf.name,'step',ce.name) END AS "case",
  d.status,d.created_at,d.updated_at
FROM context.demands d
JOIN matters.matter_types mt ON mt.id=d.matter_type_id
JOIN matters.practice_areas pa ON pa.id=mt.practice_area_id
LEFT JOIN customers.clients c ON c.id=d.client_id
LEFT JOIN customers.leads l ON l.id=d.lead_id
LEFT JOIN customers.clients cv ON d.client_id IS NULL AND cv.lead_id=d.lead_id
LEFT JOIN matters.cases k ON k.id=d.case_id
LEFT JOIN matters.case_steps ce ON ce.id=k.step_id
LEFT JOIN matters.case_phases cf ON cf.id=ce.phase_id
WHERE (SELECT allowed FROM users.session_access);

CREATE VIEW context.demand_edit_details WITH (security_invoker=false,security_barrier=true) AS
SELECT d.id,to_jsonb(v) AS row,
  jsonb_build_object('client_id',d.client_id,'lead_id',d.lead_id,'matter_type_id',d.matter_type_id,'case_id',d.case_id) AS fields,
  jsonb_build_object('matter_type',mt.name,'person',v.person_name) AS labels
FROM context.demands d
JOIN context.demands_overview v ON v.id=d.id
JOIN matters.matter_types mt ON mt.id=d.matter_type_id;

CREATE VIEW context.interactions_overview WITH (security_invoker=false,security_barrier=true) AS
SELECT i.id,i.client_id,i.lead_id,coalesce(i.client_id,cv.id) AS person_client_id,
  coalesce(c.name,cv.name,l.name) AS person_name,coalesce(c.document,cv.document,l.cpf) AS person_document,
  i.occurred_at,jsonb_build_object('id',ik.id,'name',ik.name) AS kind,jsonb_build_object('id',un.id,'name',un.name) AS unit,
  i.report,i.pending,u.name AS registered_by,
  coalesce((SELECT jsonb_agg(jsonb_build_object('id',d.id,'matter_type',mt.name) ORDER BY mt.name)
    FROM context.interaction_demands x JOIN context.demands d ON d.id=x.demand_id JOIN matters.matter_types mt ON mt.id=d.matter_type_id
    WHERE x.interaction_id=i.id AND x.status='active'),'[]'::jsonb) AS demands,
  i.status,i.created_at,i.updated_at
FROM context.interactions i
JOIN context.interaction_kinds ik ON ik.id=i.kind_id
JOIN users.units un ON un.id=i.unit_id
LEFT JOIN users.users u ON u.id=i.created_by
LEFT JOIN customers.clients c ON c.id=i.client_id
LEFT JOIN customers.leads l ON l.id=i.lead_id
LEFT JOIN customers.clients cv ON i.client_id IS NULL AND cv.lead_id=i.lead_id
WHERE (SELECT allowed FROM users.session_access);

CREATE VIEW context.interaction_edit_details WITH (security_invoker=false,security_barrier=true) AS
SELECT i.id,to_jsonb(v) AS row,
  jsonb_build_object('client_id',i.client_id,'lead_id',i.lead_id,'kind_id',i.kind_id,'occurred_at',i.occurred_at,'unit_id',i.unit_id,
    'report',i.report,'pending',i.pending) AS fields,
  jsonb_build_object('kind',ik.name,'unit',un.name,'person',v.person_name) AS labels
FROM context.interactions i
JOIN context.interactions_overview v ON v.id=i.id
JOIN context.interaction_kinds ik ON ik.id=i.kind_id
JOIN users.units un ON un.id=i.unit_id;

-- Documentos ligados as demandas, com o estado da leitura (o contexto documental fica em documents).
CREATE VIEW context.demand_documents_overview WITH (security_invoker=false,security_barrier=true) AS
SELECT dd.id,dd.demand_id,dd.document_id,doc.title,doc.category,doc.mime_type,doc.processing_state,doc.case_id,dd.status,dd.created_at
FROM context.demand_documents dd
JOIN documents.documents doc ON doc.id=dd.document_id
WHERE (SELECT allowed FROM users.session_access);

-- Opcoes de formulario: tipos de movimentacao, unidades e tipos de acao ativos.
CREATE VIEW context.options WITH (security_invoker=false,security_barrier=true) AS
SELECT o.field,o.value,o.label,o.parent,o.sort_order FROM (
  SELECT 'kind'::text AS field,id::text AS value,name::text AS label,NULL::text AS parent,sort_order FROM context.interaction_kinds WHERE status='active'
  UNION ALL SELECT 'unit',id::text,name,NULL,0 FROM users.units WHERE status='active'
  UNION ALL SELECT 'matter_type',t.id::text,t.name,t.practice_area_id::text,t.sort_order FROM matters.matter_types t
    JOIN matters.practice_areas a ON a.id=t.practice_area_id AND a.status='active' WHERE t.status='active'
) o WHERE (SELECT allowed FROM users.session_access);

-- Linha do tempo da pessoa (pelo documento): movimentacoes, demandas abertas e documentos da pasta com a anotacao.
-- Cada evento traz as demandas a que se refere ([] = geral da pessoa). Usada pela tela e pela Sophia.
CREATE VIEW context.timeline WITH (security_invoker=false,security_barrier=true) AS
SELECT e.id,e.person_document,e.event,e.occurred_at,e.title,e.body,e.pending,e.author,e.demands,e.details,e.status FROM (
  SELECT 'interaction:'||i.id AS id,i.person_document,'interaction'::text AS event,i.occurred_at,i.kind->>'name' AS title,
    i.report::text AS body,i.pending::text AS pending,i.registered_by::text AS author,i.demands,
    jsonb_build_object('ref',i.id,'unit',i.unit->>'name') AS details,i.status
  FROM context.interactions_overview i
  UNION ALL
  SELECT 'demand:'||v.id,v.person_document,'demand',v.created_at,v.matter_type->>'name',NULL,NULL,u.name::text,
    jsonb_build_array(jsonb_build_object('id',v.id,'matter_type',v.matter_type->>'name')),
    jsonb_build_object('ref',v.id,'area',v.matter_type->>'area','case',v."case"),v.status
  FROM context.demands_overview v
  JOIN context.demands d ON d.id=v.id
  LEFT JOIN users.users u ON u.id=d.created_by
  UNION ALL
  SELECT 'document:'||doc.id,c.document,'document',doc.created_at,coalesce(doc.title,doc.name)::text,doc.analysis->>'summary',NULL,u.name::text,
    coalesce((SELECT jsonb_agg(DISTINCT jsonb_build_object('id',dm.id,'matter_type',mt.name))
      FROM context.demands dm JOIN matters.matter_types mt ON mt.id=dm.matter_type_id
      WHERE dm.status='active' AND (EXISTS(SELECT 1 FROM context.demand_documents dd WHERE dd.demand_id=dm.id AND dd.document_id=doc.id AND dd.status='active')
        OR (dm.case_id IS NOT NULL AND (dm.case_id=doc.case_id OR EXISTS(SELECT 1 FROM documents.case_documents cd WHERE cd.case_id=dm.case_id AND cd.document_id=doc.id AND cd.status='active'))))),'[]'::jsonb),
    jsonb_build_object('ref',doc.id,'category',doc.category,'kind',doc.analysis->>'kind','points',doc.analysis->'points',
      'uncertainties',doc.analysis->'uncertainties','reading',
      CASE WHEN doc.extracted_key IS NOT NULL AND doc.analysis IS NOT NULL THEN 'ready' ELSE doc.processing_state END,
      'mime_type',doc.mime_type),doc.status
  FROM documents.documents doc
  JOIN customers.clients c ON c.id=doc.client_id
  LEFT JOIN users.users u ON u.id=doc.owner_id
  WHERE doc.area='client'
) e WHERE (SELECT allowed FROM users.session_access);

