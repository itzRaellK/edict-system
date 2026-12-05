-- Edict | schema matters | triggers

CREATE TRIGGER set_record_metadata BEFORE INSERT OR UPDATE ON matters.practice_areas
FOR EACH ROW EXECUTE FUNCTION users.set_record_metadata();
CREATE TRIGGER guard_hard_delete BEFORE DELETE ON matters.practice_areas
FOR EACH ROW EXECUTE FUNCTION matters.guard_hard_delete();
CREATE TRIGGER audit_change AFTER INSERT OR UPDATE OR DELETE ON matters.practice_areas
FOR EACH ROW EXECUTE FUNCTION matters.log_change();

CREATE TRIGGER set_record_metadata BEFORE INSERT OR UPDATE ON matters.matter_types
FOR EACH ROW EXECUTE FUNCTION users.set_record_metadata();
CREATE TRIGGER guard_hard_delete BEFORE DELETE ON matters.matter_types
FOR EACH ROW EXECUTE FUNCTION matters.guard_hard_delete();
CREATE TRIGGER audit_change AFTER INSERT OR UPDATE OR DELETE ON matters.matter_types
FOR EACH ROW EXECUTE FUNCTION matters.log_change();

CREATE TRIGGER set_record_metadata BEFORE INSERT OR UPDATE ON matters.cases FOR EACH ROW EXECUTE FUNCTION users.set_record_metadata();

CREATE TRIGGER guard_hard_delete BEFORE DELETE ON matters.cases FOR EACH ROW EXECUTE FUNCTION matters.guard_hard_delete();

CREATE TRIGGER audit_change AFTER INSERT OR UPDATE OR DELETE ON matters.cases FOR EACH ROW EXECUTE FUNCTION matters.log_change();
