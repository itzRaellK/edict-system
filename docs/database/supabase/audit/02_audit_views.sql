-- Operacoes aplicadas e conferidas em 2026-12-01T13:20:10.241974Z (Supabase PostgreSQL 17.12).
-- Edict | schema audit | views
-- Base imutavel para movimentacoes de secrets. Ordem e limites: readme.md.

-- Painel de Auditoria (10/12/2026): qualquer usuario ativo logado (users.session_access), paginado no servidor.
-- Autor e nome do registro (cliente, lead ou usuario) vem por juncao; a busca livre olha tipo, origem, notas,
-- autor e nome do registro.
CREATE VIEW audit.events_overview WITH (security_invoker=false,security_barrier=true) AS
SELECT e.id,e.occurred_at,e.event_type,audit.event_action(e.event_type) AS action,
  e.source_schema||'.'||e.source_table AS source,e.source_schema,e.source_table,e.record_id,e.notes,e.actor_id,
  CASE WHEN a.id IS NOT NULL THEN jsonb_build_object('id',a.id,'name',a.name) END AS actor,
  coalesce(c.name,l.name,u.name) AS record_label,
  lower(concat_ws(' ',e.event_type,e.source_schema,e.source_table,e.notes,a.name,c.name,l.name,u.name,e.record_id)) AS search
FROM audit.events e
LEFT JOIN users.users a ON a.id=CASE WHEN e.actor_id ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN e.actor_id::uuid END
LEFT JOIN customers.clients c ON e.source_schema='customers' AND e.source_table='clients'
  AND c.id=CASE WHEN e.record_id ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN e.record_id::uuid END
LEFT JOIN customers.leads l ON e.source_schema='customers' AND e.source_table='leads'
  AND l.id=CASE WHEN e.record_id ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN e.record_id::uuid END
LEFT JOIN users.users u ON e.source_schema='users' AND e.source_table='users'
  AND u.id=CASE WHEN e.record_id ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN e.record_id::uuid END
WHERE (SELECT allowed FROM users.session_access);

-- Opcoes dos filtros (20 por pagina): movimentacoes fixas, origens distintas pelo indice e pessoas.
CREATE VIEW audit.event_filter_options WITH (security_invoker=false,security_barrier=true) AS
WITH RECURSIVE sources AS (
  (SELECT source_schema,source_table FROM audit.events ORDER BY source_schema,source_table LIMIT 1)
  UNION ALL
  SELECT n.source_schema,n.source_table FROM sources s CROSS JOIN LATERAL (
    SELECT e.source_schema,e.source_table FROM audit.events e
    WHERE (e.source_schema,e.source_table)>(s.source_schema,s.source_table)
    ORDER BY e.source_schema,e.source_table LIMIT 1) n
)
SELECT 'action'::text AS field,a.value,a.label FROM (VALUES
  ('created','Criado'),('updated','Alterado'),('deleted','Excluído'),('inactivated','Inativado'),('reactivated','Reativado'),
  ('started','Pedido iniciado'),('completed','Pedido concluído'),('pod_start','Pod ligado'),('pod_stop','Pod desligado'),
  ('failed','Falha'),('other','Outro')) AS a(value,label)
WHERE (SELECT allowed FROM users.session_access)
UNION ALL
SELECT 'source',s.source_schema||'.'||s.source_table,s.source_schema||'.'||s.source_table FROM sources s
WHERE (SELECT allowed FROM users.session_access)
UNION ALL
SELECT 'actor',u.id::text,u.name FROM users.users u
WHERE (SELECT allowed FROM users.session_access);

-- Foto de um evento, lida pelo modal do painel (uma linha por event_id).
CREATE VIEW audit.event_snapshots_overview WITH (security_invoker=false,security_barrier=true) AS
SELECT s.event_id,
  CASE WHEN e.source_schema='users' AND e.source_table='users'
       AND e.record_id IS DISTINCT FROM (SELECT users.current_actor_id())::text
       AND s.content ~ '(^|\n)(gender|personal_email|birth_date|phone|postal_code|address|address_number|address_complement|neighborhood|city_id|clothing_size): '
    THEN 'Foto disponível apenas ao titular dos dados pessoais.' ELSE s.content END AS content,
  s.created_at
FROM audit.event_snapshots s JOIN audit.events e ON e.id=s.event_id
WHERE (SELECT allowed FROM users.session_access);
