-- Edict | schema runpod | triggers

CREATE TRIGGER set_record_metadata BEFORE INSERT OR UPDATE ON runpod.pods FOR EACH ROW EXECUTE FUNCTION users.set_record_metadata();
CREATE TRIGGER audit_change AFTER INSERT OR UPDATE OR DELETE ON runpod.pods FOR EACH ROW EXECUTE FUNCTION runpod.log_change();
CREATE TRIGGER set_record_metadata BEFORE INSERT OR UPDATE ON runpod.balances FOR EACH ROW EXECUTE FUNCTION users.set_record_metadata();
CREATE TRIGGER audit_change AFTER INSERT OR UPDATE OR DELETE ON runpod.balances FOR EACH ROW EXECUTE FUNCTION runpod.log_change();
CREATE TRIGGER set_record_metadata BEFORE INSERT OR UPDATE ON runpod.charges FOR EACH ROW EXECUTE FUNCTION users.set_record_metadata();
CREATE TRIGGER audit_change AFTER INSERT OR UPDATE OR DELETE ON runpod.charges FOR EACH ROW EXECUTE FUNCTION runpod.log_change();
