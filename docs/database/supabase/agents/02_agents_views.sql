-- Edict | schema agents | views
-- Fichas dos agentes. O codigo e a origem; o worker copia ao iniciar. Regras e ordem: readme.md.

-- A ficha completa de cada agente em uma linha.
CREATE VIEW agents.agents_overview WITH (security_invoker=true) AS
SELECT a.code,a.name,a.area,a.purpose,a.used_when,a.limits,a.delivers,a.coordinator,a.called_by,a.model_tiers,
  a.reads_personal_memory,a.reads_office_memory,a.reads_trainings,a.reads_instructions,
  ARRAY(SELECT t.code::text FROM agents.agent_tools x JOIN agents.tools t ON t.id=x.tool_id WHERE x.agent_id=a.id AND x.status='active' AND x.chosen_by_agent ORDER BY t.code) AS tools,
  ARRAY(SELECT t.code::text FROM agents.agent_tools x JOIN agents.tools t ON t.id=x.tool_id WHERE x.agent_id=a.id AND x.status='active' AND NOT x.chosen_by_agent ORDER BY t.code) AS steps,
  a.updated_at
FROM agents.agents a WHERE a.status='active';

-- Quem acessa o que: responde quais agentes sao afetados por uma mudanca em uma tabela, view ou funcao.
CREATE VIEW agents.access_overview WITH (security_invoker=true) AS
SELECT r.resource,r.access,t.code AS tool,t.purpose AS tool_purpose,a.code AS agent,a.name AS agent_name
FROM agents.tool_resources r
JOIN agents.tools t ON t.id=r.tool_id AND t.status='active'
JOIN agents.agent_tools x ON x.tool_id=t.id AND x.status='active'
JOIN agents.agents a ON a.id=x.agent_id AND a.status='active'
WHERE r.status='active';
