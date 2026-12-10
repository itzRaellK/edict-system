-- Edict | schema traces | rls
-- Registro imutavel de execucao da Sophia. Regras, retencao e ordem: readme.md.

ALTER TABLE traces.runs ENABLE ROW LEVEL SECURITY;
ALTER TABLE traces.steps ENABLE ROW LEVEL SECURITY;

-- Somente o executor grava; sem politicas de leitura, alteracao ou exclusao.
CREATE POLICY edict_backend_insert ON traces.runs FOR INSERT TO edict_backend WITH CHECK (true);
CREATE POLICY edict_backend_insert ON traces.steps FOR INSERT TO edict_backend WITH CHECK (true);
