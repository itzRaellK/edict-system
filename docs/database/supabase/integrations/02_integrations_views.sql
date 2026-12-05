-- Edict | integrations | views de metadados, sem leitura de valores do Vault.
-- Registros inativos e o filtro de status sao visiveis somente para admin.
CREATE VIEW integrations.secrets_overview WITH (security_invoker=false,security_barrier=true) AS
SELECT s.id,s.name::text AS name,s.status,s.updated_at,s.integration_id,i.name::text AS integration_name
FROM integrations.secrets s LEFT JOIN integrations.integrations i ON i.id=s.integration_id
WHERE (SELECT allowed FROM users.settings_access) AND (s.status='active' OR (SELECT allowed FROM users.admin_access));

CREATE VIEW integrations.secret_filter_options WITH (security_invoker=false,security_barrier=true) AS
SELECT DISTINCT o.field,o.value AS value,o.label AS label
FROM integrations.secrets s LEFT JOIN integrations.integrations i ON i.id=s.integration_id
CROSS JOIN LATERAL (VALUES ('integration'::text,s.integration_id::text,i.name::text),('name',s.name::text,s.name::text),
 ('status',s.status,CASE s.status WHEN 'active' THEN 'Ativa' ELSE 'Inativa' END)) o(field,value,label)
WHERE o.value IS NOT NULL AND (SELECT allowed FROM users.settings_access)
 AND (s.status='active' OR (SELECT allowed FROM users.admin_access)) AND (o.field<>'status' OR (SELECT allowed FROM users.admin_access));
