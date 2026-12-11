-- Edict | schema users | rls
-- Scripts de criacao para schema novo; nao sao migrations.
-- Aplicado e conferido no Supabase PostgreSQL 17.12 em 2026-11-30T15:16:14.206078Z.
-- Escopo observado: somente users; sem dados pessoais nestes arquivos.
-- Ordem de instalacao e dependencias: readme.md.

-- Sem politicas permissivas: clientes nao acessam diretamente as tabelas.
-- O proprio contexto e retornado somente pela RPC users.get_my_profile().
ALTER TABLE users.units ENABLE ROW LEVEL SECURITY;
ALTER TABLE users.sectors ENABLE ROW LEVEL SECURITY;
ALTER TABLE users.roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE users.contract_types ENABLE ROW LEVEL SECURITY;
ALTER TABLE users.job_positions ENABLE ROW LEVEL SECURITY;
ALTER TABLE users.gender_types ENABLE ROW LEVEL SECURITY;
ALTER TABLE users.users ENABLE ROW LEVEL SECURITY;
ALTER TABLE users.salaries ENABLE ROW LEVEL SECURITY;
ALTER TABLE users.bank_accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE users.pix ENABLE ROW LEVEL SECURITY;

-- Papel tecnico do executor; pre-requisito: edict_backend provisionado.
CREATE POLICY edict_backend_read ON users.users FOR SELECT TO edict_backend USING (true);
CREATE POLICY edict_backend_read ON users.roles FOR SELECT TO edict_backend USING (true);

-- Escrita direta (06/12/2026): usuario logado e ativo.
CREATE POLICY session_select ON users.users FOR SELECT TO authenticated USING ((SELECT users.current_actor_id()) IS NOT NULL);
CREATE POLICY session_insert ON users.users FOR INSERT TO authenticated WITH CHECK ((SELECT users.current_actor_id()) IS NOT NULL);
CREATE POLICY session_update ON users.users FOR UPDATE TO authenticated USING ((SELECT users.current_actor_id()) IS NOT NULL) WITH CHECK ((SELECT users.current_actor_id()) IS NOT NULL);
CREATE POLICY session_delete ON users.users FOR DELETE TO authenticated USING ((SELECT users.current_actor_id()) IS NOT NULL);
CREATE POLICY session_select ON users.sectors FOR SELECT TO authenticated USING ((SELECT users.current_actor_id()) IS NOT NULL);
CREATE POLICY session_insert ON users.sectors FOR INSERT TO authenticated WITH CHECK ((SELECT users.current_actor_id()) IS NOT NULL);
CREATE POLICY session_update ON users.sectors FOR UPDATE TO authenticated USING ((SELECT users.current_actor_id()) IS NOT NULL) WITH CHECK ((SELECT users.current_actor_id()) IS NOT NULL);
CREATE POLICY session_delete ON users.sectors FOR DELETE TO authenticated USING ((SELECT users.current_actor_id()) IS NOT NULL);
CREATE POLICY session_select ON users.units FOR SELECT TO authenticated USING ((SELECT users.current_actor_id()) IS NOT NULL);
CREATE POLICY session_insert ON users.units FOR INSERT TO authenticated WITH CHECK ((SELECT users.current_actor_id()) IS NOT NULL);
CREATE POLICY session_update ON users.units FOR UPDATE TO authenticated USING ((SELECT users.current_actor_id()) IS NOT NULL) WITH CHECK ((SELECT users.current_actor_id()) IS NOT NULL);
CREATE POLICY session_delete ON users.units FOR DELETE TO authenticated USING ((SELECT users.current_actor_id()) IS NOT NULL);
CREATE POLICY session_select ON users.job_positions FOR SELECT TO authenticated USING ((SELECT users.current_actor_id()) IS NOT NULL);
CREATE POLICY session_insert ON users.job_positions FOR INSERT TO authenticated WITH CHECK ((SELECT users.current_actor_id()) IS NOT NULL);
CREATE POLICY session_update ON users.job_positions FOR UPDATE TO authenticated USING ((SELECT users.current_actor_id()) IS NOT NULL) WITH CHECK ((SELECT users.current_actor_id()) IS NOT NULL);
CREATE POLICY session_delete ON users.job_positions FOR DELETE TO authenticated USING ((SELECT users.current_actor_id()) IS NOT NULL);
CREATE POLICY session_select ON users.contract_types FOR SELECT TO authenticated USING ((SELECT users.current_actor_id()) IS NOT NULL);
CREATE POLICY session_insert ON users.contract_types FOR INSERT TO authenticated WITH CHECK ((SELECT users.current_actor_id()) IS NOT NULL);
CREATE POLICY session_update ON users.contract_types FOR UPDATE TO authenticated USING ((SELECT users.current_actor_id()) IS NOT NULL) WITH CHECK ((SELECT users.current_actor_id()) IS NOT NULL);
CREATE POLICY session_delete ON users.contract_types FOR DELETE TO authenticated USING ((SELECT users.current_actor_id()) IS NOT NULL);
CREATE POLICY session_select ON users.roles FOR SELECT TO authenticated USING ((SELECT users.current_actor_id()) IS NOT NULL);
CREATE POLICY session_insert ON users.roles FOR INSERT TO authenticated WITH CHECK ((SELECT users.current_actor_id()) IS NOT NULL);
CREATE POLICY session_update ON users.roles FOR UPDATE TO authenticated USING ((SELECT users.current_actor_id()) IS NOT NULL) WITH CHECK ((SELECT users.current_actor_id()) IS NOT NULL);
CREATE POLICY session_delete ON users.roles FOR DELETE TO authenticated USING ((SELECT users.current_actor_id()) IS NOT NULL);
