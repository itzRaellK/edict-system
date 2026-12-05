-- Cadastro em conjunto conferido em 2026-12-01T15:38:01.156883Z.
-- Edict | schema integrations | rls
-- Criacao da estrutura minima aprovada em 01/12/2026.
-- Aplicado e conferido no Supabase PostgreSQL 17.12 em 2026-12-01T12:30:53.809346Z.
-- Dependencias e ordem de criacao: readme.md.

ALTER TABLE integrations.secrets ENABLE ROW LEVEL SECURITY;

-- Sem politicas de acesso direto para clientes nesta etapa.
-- As futuras operacoes passarao por RPCs delimitadas, sem ACL individual por registro.

ALTER TABLE integrations.integrations ENABLE ROW LEVEL SECURITY;

-- Papel tecnico do executor; pre-requisito: edict_backend provisionado.
CREATE POLICY edict_backend_read ON integrations.secrets FOR SELECT TO edict_backend USING (true);
CREATE POLICY edict_backend_read ON integrations.integrations FOR SELECT TO edict_backend USING (true);
