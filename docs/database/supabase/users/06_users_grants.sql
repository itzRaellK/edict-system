-- Next | schema users | grants
-- Scripts de criacao para schema novo; nao sao migrations.
-- Aplicado e conferido no Supabase PostgreSQL 17.12 em 2026-11-30T15:16:14.206078Z.
-- Escopo observado: somente users; sem dados pessoais nestes arquivos.
-- Ordem de instalacao e dependencias: readme.md.
-- RPC do proprio perfil e privilegios conferidos em 2026-11-30T18:01:32.969716Z.

-- Sem acesso direto a tabelas ou auxiliares; somente a RPC delimitada abaixo.
REVOKE ALL ON SCHEMA users FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON ALL TABLES IN SCHEMA users FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA users FROM PUBLIC, anon, authenticated, service_role;

ALTER DEFAULT PRIVILEGES IN SCHEMA users
  REVOKE ALL ON TABLES FROM PUBLIC, anon, authenticated, service_role;

ALTER DEFAULT PRIVILEGES IN SCHEMA users
  REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC, anon, authenticated, service_role;

-- Leitura delimitada do proprio perfil; tabelas continuam sem acesso direto.
GRANT USAGE ON SCHEMA users TO authenticated;
REVOKE ALL ON FUNCTION users.get_my_profile() FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION users.get_my_profile() TO authenticated;
