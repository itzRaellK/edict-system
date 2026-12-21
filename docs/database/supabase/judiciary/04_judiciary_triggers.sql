-- Edict | schema judiciary | triggers
CREATE TRIGGER set_record_metadata BEFORE INSERT OR UPDATE ON judiciary.courts FOR EACH ROW EXECUTE FUNCTION users.set_record_metadata();
CREATE TRIGGER audit_change AFTER INSERT OR UPDATE OR DELETE ON judiciary.courts FOR EACH ROW EXECUTE FUNCTION audit.log_change();

CREATE TRIGGER set_record_metadata BEFORE INSERT OR UPDATE ON judiciary.judicial_units FOR EACH ROW EXECUTE FUNCTION users.set_record_metadata();
CREATE TRIGGER audit_change AFTER INSERT OR UPDATE OR DELETE ON judiciary.judicial_units FOR EACH ROW EXECUTE FUNCTION audit.log_change();

CREATE TRIGGER set_record_metadata BEFORE INSERT OR UPDATE ON judiciary.unit_cities FOR EACH ROW EXECUTE FUNCTION users.set_record_metadata();
CREATE TRIGGER audit_change AFTER INSERT OR UPDATE OR DELETE ON judiciary.unit_cities FOR EACH ROW EXECUTE FUNCTION audit.log_change();

CREATE TRIGGER set_record_metadata BEFORE INSERT OR UPDATE ON judiciary.expert_specialties FOR EACH ROW EXECUTE FUNCTION users.set_record_metadata();
CREATE TRIGGER audit_change AFTER INSERT OR UPDATE OR DELETE ON judiciary.expert_specialties FOR EACH ROW EXECUTE FUNCTION audit.log_change();

CREATE TRIGGER set_record_metadata BEFORE INSERT OR UPDATE ON judiciary.precedents FOR EACH ROW EXECUTE FUNCTION users.set_record_metadata();
CREATE TRIGGER audit_change AFTER INSERT OR UPDATE OR DELETE ON judiciary.precedents FOR EACH ROW EXECUTE FUNCTION audit.log_change();

CREATE TRIGGER set_record_metadata BEFORE INSERT OR UPDATE ON judiciary.precedent_cases FOR EACH ROW EXECUTE FUNCTION users.set_record_metadata();
CREATE TRIGGER audit_change AFTER INSERT OR UPDATE OR DELETE ON judiciary.precedent_cases FOR EACH ROW EXECUTE FUNCTION audit.log_change();
