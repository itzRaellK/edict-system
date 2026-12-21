-- Edict | schema inss | grants
REVOKE ALL ON SCHEMA inss FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON ALL TABLES IN SCHEMA inss FROM PUBLIC, anon, authenticated, service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA inss REVOKE ALL ON TABLES FROM PUBLIC, anon, authenticated, service_role;

GRANT USAGE ON SCHEMA inss TO edict_backend;
GRANT SELECT ON ALL TABLES IN SCHEMA inss TO edict_backend;
