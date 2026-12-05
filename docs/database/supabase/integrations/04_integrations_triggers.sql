-- Cadastro em conjunto conferido em 2026-12-01T15:38:01.156883Z.
-- Operacoes aplicadas e conferidas em 2026-12-01T13:20:10.241974Z (Supabase PostgreSQL 17.12).
-- Edict | schema integrations | triggers
-- audit.events e funcoes de integrations devem existir antes destes triggers.
CREATE TRIGGER set_record_metadata BEFORE INSERT OR UPDATE ON integrations.secrets
FOR EACH ROW EXECUTE FUNCTION users.set_record_metadata();
CREATE TRIGGER guard_hard_delete BEFORE DELETE ON integrations.secrets
FOR EACH ROW EXECUTE FUNCTION integrations.guard_secret_delete();
CREATE TRIGGER log_secret_change AFTER INSERT OR UPDATE OR DELETE ON integrations.secrets
FOR EACH ROW EXECUTE FUNCTION integrations.log_secret_change();

CREATE TRIGGER set_record_metadata BEFORE INSERT OR UPDATE ON integrations.integrations
FOR EACH ROW EXECUTE FUNCTION users.set_record_metadata();
CREATE TRIGGER guard_hard_delete BEFORE DELETE ON integrations.integrations
FOR EACH ROW EXECUTE FUNCTION integrations.guard_secret_delete();
CREATE TRIGGER log_integration_change AFTER INSERT OR UPDATE OR DELETE ON integrations.integrations
FOR EACH ROW EXECUTE FUNCTION integrations.log_secret_change();
