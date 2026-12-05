-- Edict | schema customers | views
-- session_permissions e channel_access sao privadas; as demais verificam a decisao em subconsulta nao correlacionada.
-- Registros inativos sao visiveis somente para admin.

-- Permissoes ativas da sessao; admin recebe todas as permissoes ativas.
CREATE VIEW customers.session_permissions WITH (security_barrier=true) AS
SELECT p.code FROM users.users u
JOIN users.roles r ON r.id=u.role_id AND r.status='active'
JOIN users.permissions p ON p.status='active'
WHERE u.auth_user_id=auth.uid() AND u.status='active'
  AND (r.code='admin' OR EXISTS(SELECT 1 FROM users.role_permissions rp
    WHERE rp.role_id=r.id AND rp.permission_id=p.id AND rp.status='active'));

-- Paginas do Comercial acessiveis a sessao; leads.manage permite editar/inativar nelas.
CREATE VIEW customers.channel_access WITH (security_barrier=true) AS
SELECT c.channel,EXISTS(SELECT 1 FROM customers.session_permissions s WHERE s.code='leads.manage') AS can_manage
FROM (VALUES ('external'::text,'commercial_external.access'::text),('online','commercial_online.access')) c(channel,permission)
WHERE EXISTS(SELECT 1 FROM customers.session_permissions s WHERE s.code=c.permission);

CREATE VIEW customers.leads_overview WITH (security_invoker=false,security_barrier=true) AS
SELECT l.id,l.channel,l.name,l.cpf,l.phone,l.status,l.updated_at,
  coalesce(c.name||' - '||st.abbreviation,l.city_name) AS city,
  jsonb_build_object('id',un.id,'name',un.name) AS unit,
  jsonb_build_object('id',mt.id,'name',mt.name,'area',jsonb_build_object('id',pa.id,'name',pa.name)) AS matter_type,
  CASE WHEN g.id IS NOT NULL THEN jsonb_build_object('id',g.id,'name',g.name) END AS guide,
  jsonb_build_object('id',ls.id,'name',ls.name,'sort_order',ls.sort_order) AS situation,
  cl.id AS client_id
FROM customers.leads l
JOIN users.units un ON un.id=l.unit_id
JOIN matters.matter_types mt ON mt.id=l.matter_type_id
JOIN matters.practice_areas pa ON pa.id=mt.practice_area_id
JOIN customers.lead_situations ls ON ls.id=l.situation_id
LEFT JOIN customers.guides g ON g.id=l.guide_id
LEFT JOIN geo.cities c ON c.id=l.city_id
LEFT JOIN geo.states st ON st.id=c.state_id
LEFT JOIN customers.clients cl ON cl.lead_id=l.id
WHERE l.channel IN (SELECT channel FROM customers.channel_access) AND (l.status='active' OR (SELECT allowed FROM users.admin_access));

-- Formulario: campos editaveis e rotulos das referencias selecionadas.
CREATE VIEW customers.lead_edit_details WITH (security_invoker=false,security_barrier=true) AS
SELECT l.id,to_jsonb(v) AS row,
  jsonb_build_object('name',l.name,'cpf',l.cpf,'phone',l.phone,'address',l.address,
    'neighborhood',l.neighborhood,'city_id',l.city_id,'city_name',l.city_name,'unit_id',l.unit_id,
    'matter_type_id',l.matter_type_id,'guide_id',l.guide_id,'situation_id',l.situation_id,'origin_id',l.origin_id,'notes',l.notes) AS fields,
  jsonb_build_object('practice_area_id',mt.practice_area_id,'practice_area',pa.name,'matter_type',mt.name,'unit',un.name,
    'guide',g.name,'situation',ls.name,'city',c.name||' - '||st.abbreviation,'origin',og.name) AS labels
FROM customers.leads l
JOIN customers.leads_overview v ON v.id=l.id
JOIN users.units un ON un.id=l.unit_id
JOIN matters.matter_types mt ON mt.id=l.matter_type_id
JOIN matters.practice_areas pa ON pa.id=mt.practice_area_id
JOIN customers.lead_situations ls ON ls.id=l.situation_id
LEFT JOIN customers.guides g ON g.id=l.guide_id
LEFT JOIN geo.cities c ON c.id=l.city_id
LEFT JOIN geo.states st ON st.id=c.state_id
LEFT JOIN customers.origins og ON og.id=l.origin_id;

-- Opcoes de formulario e filtros para quem acessa alguma pagina do Comercial.
CREATE VIEW customers.lead_options WITH (security_invoker=false,security_barrier=true) AS
SELECT o.field,o.value,o.label,o.parent,o.sort_order FROM (
  SELECT 'situation'::text AS field,id::text AS value,name::text AS label,NULL::text AS parent,sort_order FROM customers.lead_situations WHERE status='active'
  UNION ALL SELECT 'guide',id::text,name,NULL,0 FROM customers.guides WHERE status='active'
  -- parent: usuario vinculado, para sugerir a origem de quem cadastra.
  UNION ALL SELECT 'origin',id::text,name,user_id::text,0 FROM customers.origins WHERE status='active'
  UNION ALL SELECT 'unit',id::text,name,NULL,0 FROM users.units WHERE status='active'
  UNION ALL SELECT 'practice_area',id::text,name,NULL,sort_order FROM matters.practice_areas WHERE status='active'
  UNION ALL SELECT 'matter_type',t.id::text,t.name,t.practice_area_id::text,t.sort_order FROM matters.matter_types t
    JOIN matters.practice_areas a ON a.id=t.practice_area_id AND a.status='active' WHERE t.status='active'
  UNION ALL SELECT 'city',c.id::text,c.name||' - '||st.abbreviation,NULL,0 FROM geo.cities c
    JOIN geo.states st ON st.id=c.state_id WHERE c.status='active' AND st.status='active'
) o WHERE EXISTS(SELECT 1 FROM customers.channel_access);

-- Filtros de CPF, nome e cidade a partir dos leads das paginas acessiveis.
CREATE VIEW customers.lead_filter_options WITH (security_invoker=false,security_barrier=true) AS
SELECT DISTINCT o.channel,o.field,o.value,o.label FROM (
  SELECT l.channel,f.field,f.value,f.label
  FROM customers.leads l
  LEFT JOIN geo.cities c ON c.id=l.city_id
  LEFT JOIN geo.states st ON st.id=c.state_id
  CROSS JOIN LATERAL (VALUES
    ('name'::text,l.name::text,l.name::text),
    ('cpf',l.cpf,substr(l.cpf,1,3)||'.'||substr(l.cpf,4,3)||'.'||substr(l.cpf,7,3)||'-'||substr(l.cpf,10,2)),
    ('city',coalesce(c.name||' - '||st.abbreviation,l.city_name::text),coalesce(c.name||' - '||st.abbreviation,l.city_name::text))
  ) f(field,value,label)
  WHERE l.channel IN (SELECT channel FROM customers.channel_access) AND (l.status='active' OR (SELECT allowed FROM users.admin_access))
) o WHERE o.value IS NOT NULL;

-- Cadastros auxiliares geridos por leads.manage.
CREATE VIEW customers.guides_overview WITH (security_invoker=false,security_barrier=true) AS
SELECT id,name,notes,status,updated_at FROM customers.guides
WHERE EXISTS(SELECT 1 FROM customers.session_permissions s WHERE s.code='leads.manage') AND (status='active' OR (SELECT allowed FROM users.admin_access));

CREATE VIEW customers.lead_situations_overview WITH (security_invoker=false,security_barrier=true) AS
SELECT id,name,sort_order,status,updated_at FROM customers.lead_situations
WHERE EXISTS(SELECT 1 FROM customers.session_permissions s WHERE s.code='leads.manage') AND (status='active' OR (SELECT allowed FROM users.admin_access));

-- Clientes: qualquer usuario ativo; registros inativos somente para admin.
CREATE VIEW customers.client_access WITH (security_barrier=true) AS
SELECT EXISTS(SELECT 1 FROM users.users u WHERE u.auth_user_id=auth.uid() AND u.status='active') AS allowed;

CREATE VIEW customers.clients_overview WITH (security_invoker=false,security_barrier=true) AS
SELECT cl.id,cl.person_type,cl.name,cl.document,cl.neighborhood,cl.status,cl.updated_at,
  coalesce(c.name||' - '||cs.abbreviation,cl.city_name||coalesce(' - '||fs.abbreviation,'')) AS city,
  CASE WHEN og.id IS NOT NULL THEN jsonb_build_object('id',og.id,'name',og.name) END AS origin,
  cl.lead_id
FROM customers.clients cl
LEFT JOIN geo.cities c ON c.id=cl.city_id
LEFT JOIN geo.states cs ON cs.id=c.state_id
LEFT JOIN geo.states fs ON fs.id=cl.state_id
LEFT JOIN customers.origins og ON og.id=cl.origin_id
WHERE (SELECT allowed FROM customers.client_access) AND (cl.status='active' OR (SELECT allowed FROM users.admin_access));

CREATE VIEW customers.client_edit_details WITH (security_invoker=false,security_barrier=true) AS
SELECT cl.id,to_jsonb(v) AS row,
  jsonb_build_object('person_type',cl.person_type,'name',cl.name,'document',cl.document,'identity_number',cl.identity_number,
    'phone',cl.phone,'postal_code',cl.postal_code,'address',cl.address,'neighborhood',cl.neighborhood,'city_id',cl.city_id,
    'city_name',cl.city_name,'state_id',cl.state_id,'unit_id',cl.unit_id,'origin_id',cl.origin_id,'notes',cl.notes) AS fields,
  jsonb_build_object('city',c.name||' - '||cs.abbreviation,'state',coalesce(cs.name,fs.name),'unit',un.name,'origin',og.name) AS labels
FROM customers.clients cl
JOIN customers.clients_overview v ON v.id=cl.id
JOIN users.units un ON un.id=cl.unit_id
LEFT JOIN geo.cities c ON c.id=cl.city_id
LEFT JOIN geo.states cs ON cs.id=c.state_id
LEFT JOIN geo.states fs ON fs.id=cl.state_id
LEFT JOIN customers.origins og ON og.id=cl.origin_id;

CREATE VIEW customers.client_options WITH (security_invoker=false,security_barrier=true) AS
SELECT o.field,o.value,o.label,o.parent FROM (
  SELECT 'unit'::text AS field,id::text AS value,name::text AS label,NULL::text AS parent FROM users.units WHERE status='active'
  UNION ALL SELECT 'origin',id::text,name,user_id::text FROM customers.origins WHERE status='active'
  UNION ALL SELECT 'state',id::text,name||' - '||abbreviation,NULL FROM geo.states WHERE status='active'
  UNION ALL SELECT 'city',c.id::text,c.name||' - '||st.abbreviation,NULL FROM geo.cities c
    JOIN geo.states st ON st.id=c.state_id WHERE c.status='active' AND st.status='active'
) o WHERE (SELECT allowed FROM customers.client_access);

-- Filtros: pessoa (nome ou documento, valor = id do cliente), bairro, cidade e origem.
CREATE VIEW customers.client_filter_options WITH (security_invoker=false,security_barrier=true) AS
SELECT DISTINCT o.field,o.value,o.label,o.search FROM (
  SELECT f.field,f.value,f.label,f.search
  FROM customers.clients cl
  LEFT JOIN geo.cities c ON c.id=cl.city_id
  LEFT JOIN geo.states cs ON cs.id=c.state_id
  LEFT JOIN geo.states fs ON fs.id=cl.state_id
  LEFT JOIN customers.origins og ON og.id=cl.origin_id
  CROSS JOIN LATERAL (VALUES
    ('person'::text,cl.id::text,cl.name::text||' · '||CASE WHEN cl.person_type='company'
      THEN substr(cl.document,1,2)||'.'||substr(cl.document,3,3)||'.'||substr(cl.document,6,3)||'/'||substr(cl.document,9,4)||'-'||substr(cl.document,13,2)
      ELSE substr(cl.document,1,3)||'.'||substr(cl.document,4,3)||'.'||substr(cl.document,7,3)||'-'||substr(cl.document,10,2) END,
      cl.name::text||' '||cl.document),
    ('neighborhood',cl.neighborhood::text,cl.neighborhood::text,cl.neighborhood::text),
    ('city',coalesce(c.name||' - '||cs.abbreviation,cl.city_name||coalesce(' - '||fs.abbreviation,'')),
      coalesce(c.name||' - '||cs.abbreviation,cl.city_name||coalesce(' - '||fs.abbreviation,'')),
      coalesce(c.name||' - '||cs.abbreviation,cl.city_name||coalesce(' - '||fs.abbreviation,''))),
    ('origin',og.id::text,og.name::text,og.name::text)
  ) f(field,value,label,search)
  WHERE (SELECT allowed FROM customers.client_access) AND (cl.status='active' OR (SELECT allowed FROM users.admin_access))
) o WHERE o.value IS NOT NULL;

-- Origens: gestao por settings.manage/admin; usuarios ativos para o vinculo opcional.
CREATE VIEW customers.origins_overview WITH (security_invoker=false,security_barrier=true) AS
SELECT og.id,og.name,og.description,og.status,og.updated_at,
  CASE WHEN u.id IS NOT NULL THEN jsonb_build_object('id',u.id,'name',u.name) END AS "user"
FROM customers.origins og LEFT JOIN users.users u ON u.id=og.user_id
WHERE (SELECT allowed FROM users.settings_access) AND (og.status='active' OR (SELECT allowed FROM users.admin_access));

CREATE VIEW customers.origin_user_options WITH (security_invoker=false,security_barrier=true) AS
SELECT u.id::text AS value,u.name::text AS label FROM users.users u
WHERE u.status='active' AND (SELECT allowed FROM users.settings_access);
