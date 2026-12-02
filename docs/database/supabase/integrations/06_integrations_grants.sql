-- Filtro por integracao conferido em 2026-12-01T16:22:56.787054Z.
-- Cadastro em conjunto conferido em 2026-12-01T15:38:01.156883Z.
-- View e paginacao conferidas em 2026-12-01T13:49:06.073467Z.
-- Operacoes aplicadas e conferidas em 2026-12-01T13:20:10.241974Z (Supabase PostgreSQL 17.12).
-- Next | schema integrations | grants
-- Somente RPCs delimitadas. Cada RPC revalida admin ativo no banco.
REVOKE ALL ON SCHEMA integrations FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON ALL TABLES IN SCHEMA integrations FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA integrations FROM PUBLIC, anon, authenticated, service_role;
GRANT USAGE ON SCHEMA integrations TO authenticated;
GRANT EXECUTE ON FUNCTION integrations.list_secrets(uuid,boolean,text,boolean,text,boolean,uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION integrations.create_secret(text,text) TO authenticated;
GRANT EXECUTE ON FUNCTION integrations.update_secret(uuid,text,text) TO authenticated;
GRANT EXECUTE ON FUNCTION integrations.set_secret_status(uuid,text) TO authenticated;
GRANT EXECUTE ON FUNCTION integrations.delete_secret(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION integrations.secret_filter_options(text,text,integer) TO authenticated;
-- Nenhum grant de tabela ou view, leitura de valores ou alteracao dos privilegios do Vault.

GRANT EXECUTE ON FUNCTION integrations.create_secret_batch(text,jsonb) TO authenticated;

-- Executor dedicado, sem alterar grants dos clientes ou estrutura gerenciada do Vault.
-- Pre-requisito global: next_backend provisionado; versao do Vault com o auxiliar abaixo.
GRANT USAGE ON SCHEMA integrations TO next_backend;
GRANT SELECT (id,name,status,integration_id) ON integrations.secrets TO next_backend;
GRANT SELECT (id,status) ON integrations.integrations TO next_backend;
GRANT USAGE ON SCHEMA vault TO next_backend;
GRANT SELECT (id,decrypted_secret) ON vault.decrypted_secrets TO next_backend;
GRANT EXECUTE ON FUNCTION vault._crypto_aead_det_decrypt(bytea,bytea,bigint,bytea,bytea) TO next_backend;
