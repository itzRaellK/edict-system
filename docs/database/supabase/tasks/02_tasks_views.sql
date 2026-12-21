-- Edict | schema tasks | views
-- Leitura por qualquer usuario ativo logado (users.session_access).

CREATE VIEW tasks.task_type_options WITH (security_invoker=false,security_barrier=true) AS
SELECT id::text AS value,name::text AS label,sort_order FROM tasks.task_types
WHERE status='active' AND (SELECT allowed FROM users.session_access);

CREATE VIEW tasks.tasks_overview WITH (security_invoker=false,security_barrier=true) AS
SELECT t.id,t.status,t.case_id,t.description,t.starts_on,t.due_on,t.completed_at,t.created_at,t.updated_at,
  jsonb_build_object('id',c.id,'name',c.name,'document',c.document) AS client,
  jsonb_build_object('protocol_number',k.protocol_number,'lawsuit_number',k.lawsuit_number,'matter_type',m.name) AS process,
  jsonb_build_object('id',r.id,'name',r.name) AS responsible,
  coalesce((SELECT jsonb_agg(jsonb_build_object('id',u.id,'name',u.name) ORDER BY u.name,u.id)
    FROM tasks.task_followers f JOIN users.users u ON u.id=f.user_id WHERE f.task_id=t.id AND f.status='active'),'[]'::jsonb) AS followers,
  CASE WHEN a.id IS NOT NULL THEN jsonb_build_object('id',a.id,'name',a.name) END AS author,
  t.completed_at IS NOT NULL AS completed,
  concat_ws(' ',c.name,c.document,k.protocol_number,regexp_replace(coalesce(k.protocol_number,''),'[^0-9]','','g'),k.lawsuit_number) AS search,
  jsonb_build_object('id',y.id,'name',y.name,'pleading_action',y.pleading_action) AS type,t.pleading_id
FROM tasks.tasks t
JOIN tasks.task_types y ON y.id=t.task_type_id
JOIN matters.cases k ON k.id=t.case_id
JOIN matters.matter_types m ON m.id=k.matter_type_id
JOIN customers.clients c ON c.id=k.client_id
JOIN users.users r ON r.id=t.responsible_user_id
LEFT JOIN users.users a ON a.id=t.created_by
WHERE (SELECT allowed FROM users.session_access);
