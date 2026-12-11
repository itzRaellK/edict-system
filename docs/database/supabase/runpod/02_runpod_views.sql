-- Edict | schema runpod | views
-- Leitura paginada no servidor por qualquer usuario ativo logado (users.session_access).

CREATE VIEW runpod.pods_overview WITH (security_invoker=false,security_barrier=true) AS
SELECT p.id,p.pod_id,p.name,p.automatic,p.start_time,p.stop_time,p.weekdays,p.idle_minutes,p.status,p.updated_at,
  jsonb_build_object('id',i.id,'name',i.name) AS integration
FROM runpod.pods p JOIN integrations.integrations i ON i.id=p.integration_id
WHERE (SELECT allowed FROM users.session_access);

CREATE VIEW runpod.balances_overview WITH (security_invoker=false,security_barrier=true) AS
SELECT id,read_at,balance,currency,updated_at FROM runpod.balances
WHERE status='active' AND (SELECT allowed FROM users.session_access);

CREATE VIEW runpod.charges_overview WITH (security_invoker=false,security_barrier=true) AS
SELECT c.id,c.period_start,c.period_end,c.amount,c.currency,c.updated_at,
  jsonb_build_object('id',p.id,'name',p.name,'podId',p.pod_id) AS pod
FROM runpod.charges c JOIN runpod.pods p ON p.id=c.pod_id
WHERE c.status='active' AND (SELECT allowed FROM users.session_access);
