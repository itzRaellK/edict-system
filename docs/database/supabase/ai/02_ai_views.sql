-- Edict | schema ai | views
-- Leitura paginada no servidor por qualquer usuario ativo logado (users.session_access).

-- Chamadas, da mais recente, com funcionalidade, agente e pessoa por juncao.
CREATE VIEW ai.usage_overview WITH (security_invoker=false,security_barrier=true) AS
SELECT u.id,u.occurred_at,u.provider,u.model,u.tier,u.kind,u.request_id,
  u.input_tokens,u.cached_input_tokens,u.output_tokens,u.cost,u.currency,
  u.feature_id,f.name AS feature_name,
  u.agent_id,a.name AS agent_name,
  u.actor_id,p.name AS actor_name
FROM ai.usage u
JOIN ai.features f ON f.id=u.feature_id
LEFT JOIN agents.agents a ON a.id=u.agent_id
LEFT JOIN users.users p ON p.id=u.actor_id
WHERE (SELECT allowed FROM users.session_access);

-- Catalogo de precos, ativos e inativos (filtro Status na tela).
CREATE VIEW ai.prices_overview WITH (security_invoker=false,security_barrier=true) AS
SELECT id,provider,model,input_price,cached_input_price,output_price,currency,valid_from,status,updated_at
FROM ai.prices
WHERE (SELECT allowed FROM users.session_access);

-- Opcoes dos filtros (20 por pagina): provedores fixos, modelos distintos pelo indice, funcionalidades, agentes e pessoas.
CREATE VIEW ai.usage_filter_options WITH (security_invoker=false,security_barrier=true) AS
WITH RECURSIVE models AS (
  (SELECT model FROM ai.usage ORDER BY model LIMIT 1)
  UNION ALL
  SELECT n.model FROM models m CROSS JOIN LATERAL (
    SELECT u.model FROM ai.usage u WHERE u.model>m.model ORDER BY u.model LIMIT 1) n
)
SELECT 'provider'::text AS field,v.value,v.label FROM (VALUES ('openai','OpenAI'),('anthropic','Anthropic'),('local','Modelo próprio')) AS v(value,label)
WHERE (SELECT allowed FROM users.session_access)
UNION ALL
SELECT 'model',m.model::text,m.model::text FROM models m
WHERE (SELECT allowed FROM users.session_access)
UNION ALL
SELECT 'feature',f.id::text,f.name::text FROM ai.features f
WHERE (SELECT allowed FROM users.session_access)
UNION ALL
SELECT 'agent',a.id::text,a.name::text FROM agents.agents a
WHERE (SELECT allowed FROM users.session_access)
UNION ALL
SELECT 'actor',p.id::text,p.name::text FROM users.users p
WHERE (SELECT allowed FROM users.session_access);
