-- Edict | schema geo | grants
-- Criacao da base oficial de UFs e cidades, conforme revisao de 30/11/2026.
-- Aplicado e conferido no Supabase PostgreSQL 17.12 em 2026-11-30T15:39:59.356318Z.
-- Escopo: geo e a FK de users.users.city_id; sem dados pessoais.
-- Dependencias: users e seus triggers reutilizaveis. Ordem: readme.md.

REVOKE ALL ON SCHEMA geo FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON ALL TABLES IN SCHEMA geo FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA geo FROM PUBLIC, anon, authenticated, service_role;

GRANT USAGE ON SCHEMA geo TO authenticated, service_role;
GRANT SELECT ON geo.states, geo.cities TO authenticated, service_role;

ALTER DEFAULT PRIVILEGES IN SCHEMA geo
  REVOKE ALL ON TABLES FROM PUBLIC, anon, authenticated, service_role;

ALTER DEFAULT PRIVILEGES IN SCHEMA geo
  REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC, anon, authenticated, service_role;
