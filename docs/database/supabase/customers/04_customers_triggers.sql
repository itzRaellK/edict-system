-- Edict | schema customers | triggers

CREATE TRIGGER set_record_metadata BEFORE INSERT OR UPDATE ON customers.lead_situations
FOR EACH ROW EXECUTE FUNCTION users.set_record_metadata();
CREATE TRIGGER guard_hard_delete BEFORE DELETE ON customers.lead_situations
FOR EACH ROW EXECUTE FUNCTION customers.guard_hard_delete();
CREATE TRIGGER audit_change AFTER INSERT OR UPDATE OR DELETE ON customers.lead_situations
FOR EACH ROW EXECUTE FUNCTION customers.log_change();

CREATE TRIGGER set_record_metadata BEFORE INSERT OR UPDATE ON customers.guides
FOR EACH ROW EXECUTE FUNCTION users.set_record_metadata();
CREATE TRIGGER guard_hard_delete BEFORE DELETE ON customers.guides
FOR EACH ROW EXECUTE FUNCTION customers.guard_hard_delete();
CREATE TRIGGER audit_change AFTER INSERT OR UPDATE OR DELETE ON customers.guides
FOR EACH ROW EXECUTE FUNCTION customers.log_change();

CREATE TRIGGER set_record_metadata BEFORE INSERT OR UPDATE ON customers.leads
FOR EACH ROW EXECUTE FUNCTION users.set_record_metadata();
CREATE TRIGGER guard_hard_delete BEFORE DELETE ON customers.leads
FOR EACH ROW EXECUTE FUNCTION customers.guard_hard_delete();
CREATE TRIGGER audit_change AFTER INSERT OR UPDATE OR DELETE ON customers.leads
FOR EACH ROW EXECUTE FUNCTION customers.log_change();

CREATE TRIGGER set_record_metadata BEFORE INSERT OR UPDATE ON customers.origins
FOR EACH ROW EXECUTE FUNCTION users.set_record_metadata();
CREATE TRIGGER guard_hard_delete BEFORE DELETE ON customers.origins
FOR EACH ROW EXECUTE FUNCTION customers.guard_hard_delete();
CREATE TRIGGER audit_change AFTER INSERT OR UPDATE OR DELETE ON customers.origins
FOR EACH ROW EXECUTE FUNCTION customers.log_change();

CREATE TRIGGER set_record_metadata BEFORE INSERT OR UPDATE ON customers.clients
FOR EACH ROW EXECUTE FUNCTION users.set_record_metadata();
CREATE TRIGGER guard_hard_delete BEFORE DELETE ON customers.clients
FOR EACH ROW EXECUTE FUNCTION customers.guard_hard_delete();
CREATE TRIGGER audit_change AFTER INSERT OR UPDATE OR DELETE ON customers.clients
FOR EACH ROW EXECUTE FUNCTION customers.log_change();
