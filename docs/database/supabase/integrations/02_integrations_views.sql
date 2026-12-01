-- Cadastro em conjunto conferido em 2026-12-01T15:38:01.156883Z.
-- Next | schema integrations | private metadata view
CREATE VIEW integrations.secrets_overview WITH (security_barrier = true) AS
SELECT s.id,s.name::text AS name,s.status,s.updated_at,
       s.integration_id,i.name::text AS integration_name
FROM integrations.secrets AS s
LEFT JOIN integrations.integrations AS i ON i.id=s.integration_id
WHERE users.is_admin();
