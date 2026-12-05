-- Pesquisa organizacional aplicada e conferida no Supabase em 02/12/2026, coordenada com o backend.
-- Edict | users | projecoes de leitura de Configuracoes.
-- settings_access e privada; as demais views verificam sua decisao em um InitPlan.
-- Regra universal (05/12/2026): registros inativos e o filtro de status sao visiveis somente para admin.
CREATE VIEW users.settings_access WITH (security_barrier=true) AS
SELECT EXISTS(SELECT 1 FROM users.users u JOIN users.roles r ON r.id=u.role_id AND r.status='active'
 WHERE u.auth_user_id=auth.uid() AND u.status='active' AND (r.code='admin' OR EXISTS(
 SELECT 1 FROM users.role_permissions rp JOIN users.permissions p ON p.id=rp.permission_id
 WHERE rp.role_id=r.id AND rp.status='active' AND p.status='active' AND p.code='settings.manage'))) AS allowed;

-- Privada: papel admin ativo da sessao; usada pela regra de registros inativos.
CREATE VIEW users.admin_access WITH (security_barrier=true) AS
SELECT EXISTS(SELECT 1 FROM users.users u JOIN users.roles r ON r.id=u.role_id AND r.status='active'
 WHERE u.auth_user_id=auth.uid() AND u.status='active' AND r.code='admin') AS allowed;

CREATE VIEW users.user_overview WITH (security_invoker=false,security_barrier=true) AS
SELECT u.id,u.name,u.corporate_email,u.status,u.updated_at,
       u.auth_user_id IS NOT NULL AS has_access,
       CASE WHEN un.id IS NOT NULL THEN jsonb_build_object('id',un.id,'name',un.name) END AS unit,
       CASE WHEN s.id IS NOT NULL THEN jsonb_build_object('id',s.id,'name',s.name) END AS sector,
       CASE WHEN r.id IS NOT NULL THEN jsonb_build_object('id',r.id,'name',r.name,'code',r.code) END AS role,
       CASE WHEN c.id IS NOT NULL THEN jsonb_build_object('id',c.id,'name',c.name) END AS contract_type,
       CASE WHEN j.id IS NOT NULL THEN jsonb_build_object('id',j.id,'name',j.name) END AS job_position
FROM users.users u
LEFT JOIN users.units un ON un.id=u.unit_id
LEFT JOIN users.sectors s ON s.id=u.sector_id
LEFT JOIN users.roles r ON r.id=u.role_id
LEFT JOIN users.contract_types c ON c.id=u.contract_type_id
LEFT JOIN users.job_positions j ON j.id=u.job_position_id
WHERE (SELECT allowed FROM users.settings_access) AND (u.status='active' OR (SELECT allowed FROM users.admin_access));

CREATE VIEW users.sectors_overview WITH (security_invoker=false,security_barrier=true) AS
SELECT id,name,description,status,updated_at FROM users.sectors
WHERE (SELECT allowed FROM users.settings_access) AND (status='active' OR (SELECT allowed FROM users.admin_access));

CREATE VIEW users.units_overview WITH (security_invoker=false,security_barrier=true) AS
SELECT id,name,description,status,updated_at FROM users.units
WHERE (SELECT allowed FROM users.settings_access) AND (status='active' OR (SELECT allowed FROM users.admin_access));

CREATE VIEW users.job_positions_overview WITH (security_invoker=false,security_barrier=true) AS
SELECT id,name,description,status,updated_at FROM users.job_positions
WHERE (SELECT allowed FROM users.settings_access) AND (status='active' OR (SELECT allowed FROM users.admin_access));

CREATE VIEW users.contract_types_overview WITH (security_invoker=false,security_barrier=true) AS
SELECT id,name,description,status,updated_at FROM users.contract_types
WHERE (SELECT allowed FROM users.settings_access) AND (status='active' OR (SELECT allowed FROM users.admin_access));

CREATE VIEW users.roles_overview WITH (security_invoker=false,security_barrier=true) AS
SELECT id,name,code,description,status,updated_at FROM users.roles
WHERE (SELECT allowed FROM users.settings_access) AND (status='active' OR (SELECT allowed FROM users.admin_access));

-- Detalhe administrativo: nao inclui dados de RH, identidade Auth ou financas.
CREATE VIEW users.user_edit_details WITH (security_invoker=false,security_barrier=true) AS
SELECT u.id,to_jsonb(v) AS row,jsonb_build_object('name',u.name,'cpf',u.cpf,'corporate_email',u.corporate_email,
 'unit_id',u.unit_id,'sector_id',u.sector_id,'job_position_id',u.job_position_id,'contract_type_id',u.contract_type_id,'role_id',u.role_id,
 'is_unit_manager',u.is_unit_manager,'is_sector_leader',u.is_sector_leader) AS fields
FROM users.users u JOIN users.user_overview v ON v.id=u.id;

CREATE VIEW users.catalog_filter_options WITH (security_invoker=false,security_barrier=true) AS
SELECT DISTINCT c.catalog,c.field,c.value AS value,c.label AS label FROM (
 SELECT 'sectors'::text AS catalog,o.field,o.value,o.label FROM users.sectors t
 CROSS JOIN LATERAL (VALUES ('name'::text,t.name,t.name),('status',t.status,CASE t.status WHEN 'active' THEN 'Ativo' ELSE 'Inativo' END)) o(field,value,label) WHERE t.status='active' OR (SELECT allowed FROM users.admin_access)
 UNION ALL
 SELECT 'units'::text AS catalog,o.field,o.value,o.label FROM users.units t
 CROSS JOIN LATERAL (VALUES ('name'::text,t.name,t.name),('status',t.status,CASE t.status WHEN 'active' THEN 'Ativo' ELSE 'Inativo' END)) o(field,value,label) WHERE t.status='active' OR (SELECT allowed FROM users.admin_access)
 UNION ALL
 SELECT 'job_positions'::text AS catalog,o.field,o.value,o.label FROM users.job_positions t
 CROSS JOIN LATERAL (VALUES ('name'::text,t.name,t.name),('status',t.status,CASE t.status WHEN 'active' THEN 'Ativo' ELSE 'Inativo' END)) o(field,value,label) WHERE t.status='active' OR (SELECT allowed FROM users.admin_access)
 UNION ALL
 SELECT 'contract_types'::text AS catalog,o.field,o.value,o.label FROM users.contract_types t
 CROSS JOIN LATERAL (VALUES ('name'::text,t.name,t.name),('status',t.status,CASE t.status WHEN 'active' THEN 'Ativo' ELSE 'Inativo' END)) o(field,value,label) WHERE t.status='active' OR (SELECT allowed FROM users.admin_access)
 UNION ALL
 SELECT 'roles'::text AS catalog,o.field,o.value,o.label FROM users.roles t
 CROSS JOIN LATERAL (VALUES ('name'::text,t.name,t.name),('status',t.status,CASE t.status WHEN 'active' THEN 'Ativo' ELSE 'Inativo' END)) o(field,value,label) WHERE t.status='active' OR (SELECT allowed FROM users.admin_access)
) c WHERE c.value IS NOT NULL AND (SELECT allowed FROM users.settings_access) AND (c.field<>'status' OR (SELECT allowed FROM users.admin_access));

CREATE VIEW users.user_filter_options WITH (security_invoker=false,security_barrier=true) AS
SELECT DISTINCT c.purpose,c.field,c.value AS value,c.label AS label FROM (
 SELECT 'filter'::text AS purpose,o.field,o.value,o.label FROM users.users u
 LEFT JOIN users.units un ON un.id=u.unit_id LEFT JOIN users.sectors se ON se.id=u.sector_id LEFT JOIN users.roles r ON r.id=u.role_id
 CROSS JOIN LATERAL (VALUES ('name'::text,u.name,u.name),('status',u.status,CASE u.status WHEN 'active' THEN 'Ativo' ELSE 'Inativo' END),
 ('unit',un.id::text,un.name),('sector',se.id::text,se.name),('role',r.id::text,r.name)) o(field,value,label)
 WHERE u.status='active' OR (SELECT allowed FROM users.admin_access)
 UNION ALL
 SELECT 'form','city',c.id::text,c.name||' - '||st.abbreviation FROM geo.cities c JOIN geo.states st ON st.id=c.state_id
 WHERE c.status='active' AND st.status='active'
) c WHERE c.value IS NOT NULL AND (SELECT allowed FROM users.settings_access) AND (c.field<>'status' OR (SELECT allowed FROM users.admin_access));

CREATE VIEW users.permissions_overview WITH (security_invoker=false,security_barrier=true) AS
SELECT p.id::text AS value,p.name AS label,p.code AS code
FROM users.permissions p WHERE p.status='active' AND (SELECT allowed FROM users.settings_access);

CREATE VIEW users.role_permissions_overview WITH (security_invoker=false,security_barrier=true) AS
SELECT DISTINCT c.role_id,c.value AS value,c.label AS label,c.code AS code FROM (
 SELECT rp.role_id,p.id::text AS value,p.name AS label,p.code FROM users.role_permissions rp JOIN users.permissions p ON p.id=rp.permission_id WHERE rp.status='active'
 UNION ALL
 SELECT r.id,p.id::text,p.name,p.code FROM users.roles r CROSS JOIN users.permissions p WHERE r.code='admin' AND r.status='active' AND p.status='active'
) c WHERE (SELECT allowed FROM users.settings_access);

-- Projecao profissional privada: sem papel, Auth ou dados de RH. Somente RPCs do executor.
CREATE VIEW users.organization_directory WITH (security_barrier=true) AS
SELECT u.id AS "userId",u.name,
 CASE WHEN j.id IS NOT NULL THEN jsonb_build_object('id',j.id,'name',j.name) END AS "jobPosition",
 CASE WHEN un.id IS NOT NULL THEN jsonb_build_object('id',un.id,'name',un.name) END AS unit,
 CASE WHEN s.id IS NOT NULL THEN jsonb_build_object('id',s.id,'name',s.name) END AS sector,
 u.is_sector_leader AS "isSectorLeader",u.is_unit_manager AS "isUnitManager"
FROM users.users u
LEFT JOIN users.job_positions j ON j.id=u.job_position_id AND j.status='active'
LEFT JOIN users.units un ON un.id=u.unit_id AND un.status='active'
LEFT JOIN users.sectors s ON s.id=u.sector_id AND s.status='active'
WHERE u.status='active';
