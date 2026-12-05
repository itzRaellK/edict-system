-- Edict | schema users | rls
-- Scripts de criacao para schema novo; nao sao migrations.
-- Aplicado e conferido no Supabase PostgreSQL 17.12 em 2026-11-30T15:16:14.206078Z.
-- Escopo observado: somente users; sem dados pessoais nestes arquivos.
-- Ordem de instalacao e dependencias: readme.md.

-- Sem politicas permissivas: clientes nao acessam diretamente as tabelas.
-- O proprio contexto e retornado somente pela RPC users.get_my_profile().
-- O catalogo e o escopo de permissoes de RH/gestores ainda serao validados.
ALTER TABLE users.units ENABLE ROW LEVEL SECURITY;
ALTER TABLE users.sectors ENABLE ROW LEVEL SECURITY;
ALTER TABLE users.roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE users.permissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE users.contract_types ENABLE ROW LEVEL SECURITY;
ALTER TABLE users.job_positions ENABLE ROW LEVEL SECURITY;
ALTER TABLE users.users ENABLE ROW LEVEL SECURITY;
ALTER TABLE users.role_permissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE users.salaries ENABLE ROW LEVEL SECURITY;
ALTER TABLE users.bank_accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE users.pix ENABLE ROW LEVEL SECURITY;

-- Papel tecnico do executor; pre-requisito: edict_backend provisionado.
CREATE POLICY edict_backend_read ON users.users FOR SELECT TO edict_backend USING (true);
CREATE POLICY edict_backend_read ON users.roles FOR SELECT TO edict_backend USING (true);
CREATE POLICY edict_backend_read ON users.permissions FOR SELECT TO edict_backend USING (true);
CREATE POLICY edict_backend_read ON users.role_permissions FOR SELECT TO edict_backend USING (true);
