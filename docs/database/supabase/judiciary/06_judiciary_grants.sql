-- Edict | schema judiciary | grants
REVOKE ALL ON SCHEMA judiciary FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON ALL TABLES IN SCHEMA judiciary FROM PUBLIC, anon, authenticated, service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA judiciary REVOKE ALL ON TABLES FROM PUBLIC, anon, authenticated, service_role;

GRANT USAGE ON SCHEMA judiciary TO edict_backend;
GRANT SELECT ON ALL TABLES IN SCHEMA judiciary TO edict_backend;
