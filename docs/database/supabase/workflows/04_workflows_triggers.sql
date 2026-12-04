CREATE TRIGGER set_metadata BEFORE INSERT OR UPDATE ON workflows.contexts
FOR EACH ROW EXECUTE FUNCTION users.set_record_metadata();

CREATE TRIGGER guard_hard_delete BEFORE DELETE ON workflows.contexts
FOR EACH ROW EXECUTE FUNCTION workflows.guard_hard_delete();

CREATE TRIGGER log_movement AFTER INSERT OR UPDATE OR DELETE ON workflows.contexts
FOR EACH ROW EXECUTE FUNCTION workflows.log_movement();
