-- Edict | schema ai | triggers

CREATE TRIGGER set_record_metadata BEFORE INSERT OR UPDATE ON ai.features FOR EACH ROW EXECUTE FUNCTION users.set_record_metadata();
CREATE TRIGGER audit_change AFTER INSERT OR UPDATE OR DELETE ON ai.features FOR EACH ROW EXECUTE FUNCTION audit.log_change();
CREATE TRIGGER set_record_metadata BEFORE INSERT OR UPDATE ON ai.prices FOR EACH ROW EXECUTE FUNCTION users.set_record_metadata();
CREATE TRIGGER audit_change AFTER INSERT OR UPDATE OR DELETE ON ai.prices FOR EACH ROW EXECUTE FUNCTION audit.log_change();

-- Uso imutavel: sem alteracao, exclusao ou truncamento.
CREATE TRIGGER reject_mutation BEFORE UPDATE OR DELETE ON ai.usage FOR EACH ROW EXECUTE FUNCTION ai.reject_mutation();
CREATE TRIGGER reject_truncate BEFORE TRUNCATE ON ai.usage FOR EACH STATEMENT EXECUTE FUNCTION ai.reject_mutation();
