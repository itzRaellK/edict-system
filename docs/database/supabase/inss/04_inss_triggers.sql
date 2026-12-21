-- Edict | schema inss | triggers
CREATE TRIGGER set_record_metadata BEFORE INSERT OR UPDATE ON inss.agencies FOR EACH ROW EXECUTE FUNCTION users.set_record_metadata();
CREATE TRIGGER audit_change AFTER INSERT OR UPDATE OR DELETE ON inss.agencies FOR EACH ROW EXECUTE FUNCTION audit.log_change();

CREATE TRIGGER set_record_metadata BEFORE INSERT OR UPDATE ON inss.agency_cities FOR EACH ROW EXECUTE FUNCTION users.set_record_metadata();
CREATE TRIGGER audit_change AFTER INSERT OR UPDATE OR DELETE ON inss.agency_cities FOR EACH ROW EXECUTE FUNCTION audit.log_change();
