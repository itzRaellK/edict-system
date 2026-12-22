-- Edict | schema notifications | triggers
CREATE TRIGGER set_record_metadata BEFORE INSERT OR UPDATE ON notifications.notifications FOR EACH ROW EXECUTE FUNCTION users.set_record_metadata();
CREATE TRIGGER audit_change AFTER INSERT OR UPDATE OR DELETE ON notifications.notifications FOR EACH ROW EXECUTE FUNCTION audit.log_change();
