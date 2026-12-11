-- Edict | schema failures | views
-- Leitura paginada no servidor por qualquer usuario ativo logado (users.session_access).

CREATE VIEW failures.issues_overview WITH (security_invoker=false,security_barrier=true) AS
SELECT i.id,i.origin,i.client,i.place,i.code,i.state,i.occurrences,i.first_seen_at,i.last_seen_at,i.last_occurrence_id,i.resolved_at,i.updated_at,
  CASE WHEN r.id IS NOT NULL THEN jsonb_build_object('id',r.id,'name',r.name) END AS resolved_by
FROM failures.issues i LEFT JOIN users.users r ON r.id=i.resolved_by
WHERE (SELECT allowed FROM users.session_access);

-- Traz onde e o codigo da issue: o detalhe lista o que mais falhou no mesmo pedido (correlation_id).
CREATE VIEW failures.occurrences_overview WITH (security_invoker=false,security_barrier=true) AS
SELECT o.id,o.issue_id,o.occurred_at,o.correlation_id,o.exception_type,o.exception_message,o.exception_stacktrace,o.detail,o.app_version,
  CASE WHEN a.id IS NOT NULL THEN jsonb_build_object('id',a.id,'name',a.name) END AS actor,
  i.place,i.code,i.origin
FROM failures.occurrences o JOIN failures.issues i ON i.id=o.issue_id LEFT JOIN users.users a ON a.id=o.actor_id
WHERE (SELECT allowed FROM users.session_access);
