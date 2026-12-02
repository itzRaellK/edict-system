-- Gestao administrativa users.users aplicada e conferida em 02/12/2026.
-- Next | users | view privada para gestao administrativa.
-- Gestao administrativa: projecao privada, sem dados pessoais/financeiros na listagem.
CREATE VIEW users.user_overview WITH (security_invoker = true) AS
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
LEFT JOIN users.job_positions j ON j.id=u.job_position_id;
