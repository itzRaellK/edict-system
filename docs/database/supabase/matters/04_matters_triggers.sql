-- Edict | schema matters | triggers

CREATE TRIGGER set_record_metadata BEFORE INSERT OR UPDATE ON matters.practice_areas
FOR EACH ROW EXECUTE FUNCTION users.set_record_metadata();
CREATE TRIGGER audit_change AFTER INSERT OR UPDATE OR DELETE ON matters.practice_areas
FOR EACH ROW EXECUTE FUNCTION matters.log_change();

CREATE TRIGGER set_record_metadata BEFORE INSERT OR UPDATE ON matters.matter_types
FOR EACH ROW EXECUTE FUNCTION users.set_record_metadata();
CREATE TRIGGER audit_change AFTER INSERT OR UPDATE OR DELETE ON matters.matter_types
FOR EACH ROW EXECUTE FUNCTION matters.log_change();

CREATE TRIGGER set_record_metadata BEFORE INSERT OR UPDATE ON matters.cases FOR EACH ROW EXECUTE FUNCTION users.set_record_metadata();

CREATE TRIGGER audit_change AFTER INSERT OR UPDATE OR DELETE ON matters.cases FOR EACH ROW EXECUTE FUNCTION matters.log_change();

CREATE TRIGGER set_record_metadata BEFORE INSERT OR UPDATE ON matters.case_situations FOR EACH ROW EXECUTE FUNCTION users.set_record_metadata();
CREATE TRIGGER audit_change AFTER INSERT OR UPDATE OR DELETE ON matters.case_situations FOR EACH ROW EXECUTE FUNCTION matters.log_change();
CREATE TRIGGER set_record_metadata BEFORE INSERT OR UPDATE ON matters.case_stages FOR EACH ROW EXECUTE FUNCTION users.set_record_metadata();
CREATE TRIGGER audit_change AFTER INSERT OR UPDATE OR DELETE ON matters.case_stages FOR EACH ROW EXECUTE FUNCTION matters.log_change();
CREATE TRIGGER set_record_metadata BEFORE INSERT OR UPDATE ON matters.case_activities FOR EACH ROW EXECUTE FUNCTION users.set_record_metadata();
CREATE TRIGGER audit_change AFTER INSERT OR UPDATE OR DELETE ON matters.case_activities FOR EACH ROW EXECUTE FUNCTION matters.log_change();
CREATE TRIGGER set_record_metadata BEFORE INSERT OR UPDATE ON matters.case_matter_types FOR EACH ROW EXECUTE FUNCTION users.set_record_metadata();
CREATE TRIGGER audit_change AFTER INSERT OR UPDATE OR DELETE ON matters.case_matter_types FOR EACH ROW EXECUTE FUNCTION matters.log_change();
CREATE TRIGGER set_record_metadata BEFORE INSERT OR UPDATE ON matters.case_progress FOR EACH ROW EXECUTE FUNCTION users.set_record_metadata();
CREATE TRIGGER audit_change AFTER INSERT OR UPDATE OR DELETE ON matters.case_progress FOR EACH ROW EXECUTE FUNCTION matters.log_change();

-- Validacoes e efeitos das escritas diretas.
CREATE TRIGGER check_matter_type BEFORE INSERT OR UPDATE ON matters.matter_types FOR EACH ROW EXECUTE FUNCTION matters.check_matter_type();
CREATE TRIGGER check_case BEFORE INSERT OR UPDATE ON matters.cases FOR EACH ROW EXECUTE FUNCTION matters.check_case();
CREATE TRIGGER track_case AFTER INSERT OR UPDATE ON matters.cases FOR EACH ROW EXECUTE FUNCTION matters.track_case();
CREATE TRIGGER check_case_matter_type BEFORE INSERT OR UPDATE ON matters.case_matter_types FOR EACH ROW EXECUTE FUNCTION matters.check_case_matter_type();
