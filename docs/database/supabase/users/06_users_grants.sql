-- Pesquisa organizacional aplicada e conferida no Supabase em 02/12/2026, coordenada com o backend.
-- Gestao administrativa users.users aplicada e conferida em 02/12/2026.
-- Edict | schema users | grants
-- Scripts de criacao para schema novo; nao sao migrations.
-- Aplicado e conferido no Supabase PostgreSQL 17.12 em 2026-11-30T15:16:14.206078Z.
-- Escopo observado: somente users; sem dados pessoais nestes arquivos.
-- Ordem de instalacao e dependencias: readme.md.
-- RPC do proprio perfil e privilegios conferidos em 2026-11-30T18:01:32.969716Z.

-- Tabelas e auxiliares privados; leituras pelas views e gravacoes pelas funcoes.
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

-- Executor dedicado: somente identificacao/autorizacao; sem dados financeiros/pessoais adicionais.
-- Pre-requisito global: papel tecnico edict_backend, sem privilegios administrativos.
GRANT USAGE ON SCHEMA users TO edict_backend;
GRANT SELECT (id,auth_user_id,name,role_id,status) ON users.users TO edict_backend;
GRANT SELECT (id,code,status) ON users.roles TO edict_backend;
GRANT EXECUTE ON FUNCTION users.current_actor_id(),users.set_record_metadata() TO edict_backend;
-- Escrita direta nas tabelas: RLS e set_record_metadata identificam o usuario da sessao.
GRANT EXECUTE ON FUNCTION users.current_actor_id() TO authenticated;

-- Dados pessoais do proprio titular. Nenhum grant para essas colunas na tabela.
GRANT SELECT ON users.my_personal_profile TO authenticated;
GRANT UPDATE (name,gender,personal_email,birth_date,phone,postal_code,address,address_number,address_complement,neighborhood,city_id,clothing_size,oab)
ON users.my_personal_profile TO authenticated;

-- BEGIN USER MANAGEMENT
-- Gestao de usuarios: leitura pelas views; escrita direta com grants por coluna (fim do arquivo).
REVOKE ALL ON users.user_overview FROM PUBLIC,anon,authenticated,service_role;
REVOKE ALL ON FUNCTION users.require_session(),users.log_user_change() FROM PUBLIC,anon,authenticated,service_role;

REVOKE ALL ON FUNCTION users.resolve_postal_city(text,text) FROM PUBLIC,anon,service_role;
GRANT EXECUTE ON FUNCTION users.resolve_postal_city(text,text) TO authenticated;


-- Contexto organizacional e autorizacao da Sophia: uso exclusivo do backend.
REVOKE ALL ON FUNCTION users.resolve_sophia_actor(uuid,uuid),users.get_organizational_context(uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION users.resolve_sophia_actor(uuid,uuid),users.get_organizational_context(uuid) TO edict_backend;

-- BEGIN CATALOG MANAGEMENT
REVOKE ALL ON FUNCTION users.log_catalog_change(),users.require_active_references(),users.check_user() FROM PUBLIC,anon,authenticated,service_role;

-- Views expostas somente para SELECT autenticado, com autorizacao propria.
REVOKE ALL ON users.sectors_overview,users.units_overview,users.job_positions_overview,
 users.contract_types_overview,users.roles_overview FROM PUBLIC,anon,authenticated,service_role,edict_backend;

-- SELECT somente nas projecoes protegidas; tabelas e session_access continuam privadas.
REVOKE ALL ON users.session_access FROM PUBLIC,anon,authenticated,service_role,edict_backend;
GRANT SELECT ON users.user_overview,
 users.sectors_overview,
 users.units_overview,
 users.job_positions_overview,
 users.contract_types_overview,
 users.roles_overview,
 users.user_edit_details,
 users.catalog_filter_options,
 users.user_filter_options TO authenticated;

-- Pesquisa organizacional: fontes e helpers privados, RPC somente no executor.
REVOKE ALL ON users.organization_directory FROM PUBLIC,anon,authenticated,service_role,edict_backend;
REVOKE ALL ON FUNCTION users.organization_search_key(text),users.organization_profile(uuid),users.query_organization(uuid,jsonb) FROM PUBLIC,anon,authenticated,service_role,edict_backend;
GRANT EXECUTE ON FUNCTION users.query_organization(uuid,jsonb) TO edict_backend;

-- Escrita direta (06/12/2026): grants por coluna; campos universais pelo trigger set_record_metadata.
GRANT SELECT (id),
  INSERT (name,cpf,corporate_email,unit_id,sector_id,job_position_id,contract_type_id,role_id,is_unit_manager,is_sector_leader),
  UPDATE (name,cpf,corporate_email,unit_id,sector_id,job_position_id,contract_type_id,role_id,is_unit_manager,is_sector_leader,status),
  DELETE ON users.users TO authenticated;
GRANT SELECT (id), INSERT (name,description), UPDATE (name,description,status), DELETE
  ON users.sectors, users.units, users.job_positions, users.contract_types, users.roles TO authenticated;
