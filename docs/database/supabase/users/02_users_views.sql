-- Pesquisa organizacional aplicada e conferida no Supabase em 02/12/2026, coordenada com o backend.
-- Edict | users | projecoes de leitura de Configuracoes.
-- session_access e privada; as demais views verificam sua decisao em um InitPlan.
-- Fase de desenvolvimento (05/12/2026): sem permissoes; todo usuario ativo logado le tudo, inclusive inativos.
CREATE VIEW users.session_access WITH (security_barrier=true) AS
SELECT EXISTS(SELECT 1 FROM users.users u WHERE u.auth_user_id=auth.uid() AND u.status='active') AS allowed;

-- Projecao atualizavel para dados pessoais, com identidade resolvida pelo banco.
CREATE VIEW users.my_personal_profile WITH (security_invoker=false,security_barrier=true) AS
SELECT u.id,u.name,u.gender,u.personal_email,u.birth_date,
       u.phone,u.postal_code,u.address,u.address_number,u.address_complement,u.neighborhood,u.city_id,u.clothing_size,
       u.cpf,u.corporate_email,u.is_sector_leader,u.is_unit_manager,
       (SELECT c.name||' - '||s.abbreviation FROM geo.cities c JOIN geo.states s ON s.id=c.state_id WHERE c.id=u.city_id) AS city_label,
       (SELECT j.name FROM users.job_positions j WHERE j.id=u.job_position_id) AS job_position,
       (SELECT t.name FROM users.contract_types t WHERE t.id=u.contract_type_id) AS contract_type,
       u.oab
FROM users.users u
WHERE u.status='active' AND u.id=(SELECT users.current_actor_id())
WITH LOCAL CHECK OPTION;

-- cpf (somente digitos) atende o filtro "Nome, CPF ou e-mail".
CREATE VIEW users.user_overview WITH (security_invoker=false,security_barrier=true) AS
SELECT u.id,u.name,u.corporate_email,u.status,u.updated_at,
       u.auth_user_id IS NOT NULL AS has_access,
       CASE WHEN un.id IS NOT NULL THEN jsonb_build_object('id',un.id,'name',un.name) END AS unit,
       CASE WHEN s.id IS NOT NULL THEN jsonb_build_object('id',s.id,'name',s.name) END AS sector,
       CASE WHEN r.id IS NOT NULL THEN jsonb_build_object('id',r.id,'name',r.name,'code',r.code) END AS role,
       CASE WHEN c.id IS NOT NULL THEN jsonb_build_object('id',c.id,'name',c.name) END AS contract_type,
       CASE WHEN j.id IS NOT NULL THEN jsonb_build_object('id',j.id,'name',j.name) END AS job_position,
       u.cpf
FROM users.users u
LEFT JOIN users.units un ON un.id=u.unit_id
LEFT JOIN users.sectors s ON s.id=u.sector_id
LEFT JOIN users.roles r ON r.id=u.role_id
LEFT JOIN users.contract_types c ON c.id=u.contract_type_id
LEFT JOIN users.job_positions j ON j.id=u.job_position_id
WHERE (SELECT allowed FROM users.session_access);

CREATE VIEW users.sectors_overview WITH (security_invoker=false,security_barrier=true) AS
SELECT id,name,description,status,updated_at FROM users.sectors
WHERE (SELECT allowed FROM users.session_access);

CREATE VIEW users.units_overview WITH (security_invoker=false,security_barrier=true) AS
SELECT id,name,description,status,updated_at FROM users.units
WHERE (SELECT allowed FROM users.session_access);

CREATE VIEW users.job_positions_overview WITH (security_invoker=false,security_barrier=true) AS
SELECT id,name,description,status,updated_at FROM users.job_positions
WHERE (SELECT allowed FROM users.session_access);

CREATE VIEW users.contract_types_overview WITH (security_invoker=false,security_barrier=true) AS
SELECT id,name,description,status,updated_at FROM users.contract_types
WHERE (SELECT allowed FROM users.session_access);

CREATE VIEW users.roles_overview WITH (security_invoker=false,security_barrier=true) AS
SELECT id,name,code,description,status,updated_at FROM users.roles
WHERE (SELECT allowed FROM users.session_access);

-- Detalhe administrativo: nao inclui dados de RH, identidade Auth ou financas.
CREATE VIEW users.user_edit_details WITH (security_invoker=false,security_barrier=true) AS
SELECT u.id,to_jsonb(v) AS row,jsonb_build_object('name',u.name,'cpf',u.cpf,'corporate_email',u.corporate_email,
 'unit_id',u.unit_id,'sector_id',u.sector_id,'job_position_id',u.job_position_id,'contract_type_id',u.contract_type_id,'role_id',u.role_id,
 'is_unit_manager',u.is_unit_manager,'is_sector_leader',u.is_sector_leader) AS fields
FROM users.users u JOIN users.user_overview v ON v.id=u.id;

CREATE VIEW users.catalog_filter_options WITH (security_invoker=false,security_barrier=true) AS
SELECT DISTINCT c.catalog,c.field,c.value AS value,c.label AS label FROM (
 SELECT 'sectors'::text AS catalog,o.field,o.value,o.label FROM users.sectors t
 CROSS JOIN LATERAL (VALUES ('name'::text,t.name,t.name),('status',t.status,CASE t.status WHEN 'active' THEN 'Ativo' ELSE 'Inativo' END)) o(field,value,label)
 UNION ALL
 SELECT 'units'::text AS catalog,o.field,o.value,o.label FROM users.units t
 CROSS JOIN LATERAL (VALUES ('name'::text,t.name,t.name),('status',t.status,CASE t.status WHEN 'active' THEN 'Ativo' ELSE 'Inativo' END)) o(field,value,label)
 UNION ALL
 SELECT 'job_positions'::text AS catalog,o.field,o.value,o.label FROM users.job_positions t
 CROSS JOIN LATERAL (VALUES ('name'::text,t.name,t.name),('status',t.status,CASE t.status WHEN 'active' THEN 'Ativo' ELSE 'Inativo' END)) o(field,value,label)
 UNION ALL
 SELECT 'contract_types'::text AS catalog,o.field,o.value,o.label FROM users.contract_types t
 CROSS JOIN LATERAL (VALUES ('name'::text,t.name,t.name),('status',t.status,CASE t.status WHEN 'active' THEN 'Ativo' ELSE 'Inativo' END)) o(field,value,label)
 UNION ALL
 SELECT 'roles'::text AS catalog,o.field,o.value,o.label FROM users.roles t
 CROSS JOIN LATERAL (VALUES ('name'::text,t.name,t.name),('status',t.status,CASE t.status WHEN 'active' THEN 'Ativo' ELSE 'Inativo' END)) o(field,value,label)
) c WHERE c.value IS NOT NULL AND (SELECT allowed FROM users.session_access);

CREATE VIEW users.user_filter_options WITH (security_invoker=false,security_barrier=true) AS
SELECT DISTINCT c.purpose,c.field,c.value AS value,c.label AS label FROM (
 SELECT 'filter'::text AS purpose,o.field,o.value,o.label FROM users.users u
 LEFT JOIN users.units un ON un.id=u.unit_id LEFT JOIN users.sectors se ON se.id=u.sector_id LEFT JOIN users.roles r ON r.id=u.role_id
 CROSS JOIN LATERAL (VALUES ('name'::text,u.name,u.name),('status',u.status,CASE u.status WHEN 'active' THEN 'Ativo' ELSE 'Inativo' END),
 ('unit',un.id::text,un.name),('sector',se.id::text,se.name),('role',r.id::text,r.name)) o(field,value,label)
 UNION ALL
 SELECT 'form','city',c.id::text,c.name||' - '||st.abbreviation FROM geo.cities c JOIN geo.states st ON st.id=c.state_id
 WHERE c.status='active' AND st.status='active'
 UNION ALL
 SELECT 'form','gender',g.name,g.name FROM users.gender_types g WHERE g.status='active'
) c WHERE c.value IS NOT NULL AND (SELECT allowed FROM users.session_access);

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
