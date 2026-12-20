-- Edict | schema agents | rls
-- Fichas dos agentes. O codigo e a origem; o worker copia ao iniciar. Regras e ordem: readme.md.

-- Sem acesso pela tela: so o backend le, e a escrita passa por agents.sync_catalog.
ALTER TABLE agents.agents ENABLE ROW LEVEL SECURITY;
CREATE POLICY backend_select ON agents.agents FOR SELECT TO edict_backend USING (true);
ALTER TABLE agents.tools ENABLE ROW LEVEL SECURITY;
CREATE POLICY backend_select ON agents.tools FOR SELECT TO edict_backend USING (true);
ALTER TABLE agents.agent_tools ENABLE ROW LEVEL SECURITY;
CREATE POLICY backend_select ON agents.agent_tools FOR SELECT TO edict_backend USING (true);
ALTER TABLE agents.tool_resources ENABLE ROW LEVEL SECURITY;
CREATE POLICY backend_select ON agents.tool_resources FOR SELECT TO edict_backend USING (true);
