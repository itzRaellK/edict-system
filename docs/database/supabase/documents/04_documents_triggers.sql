CREATE TRIGGER detach_message BEFORE UPDATE ON documents.message_documents FOR EACH ROW EXECUTE FUNCTION documents.detach_message();
CREATE TRIGGER set_metadata BEFORE INSERT OR UPDATE ON documents.documents FOR EACH ROW EXECUTE FUNCTION users.set_record_metadata();
CREATE TRIGGER guard_hard_delete BEFORE DELETE ON documents.documents FOR EACH ROW EXECUTE FUNCTION documents.guard_hard_delete();
CREATE TRIGGER log_movement AFTER INSERT OR UPDATE OR DELETE ON documents.documents FOR EACH ROW EXECUTE FUNCTION documents.log_movement();
CREATE TRIGGER set_metadata BEFORE INSERT OR UPDATE ON documents.sections FOR EACH ROW EXECUTE FUNCTION users.set_record_metadata();
CREATE TRIGGER guard_hard_delete BEFORE DELETE ON documents.sections FOR EACH ROW EXECUTE FUNCTION documents.guard_hard_delete();
CREATE TRIGGER log_movement AFTER INSERT OR UPDATE OR DELETE ON documents.sections FOR EACH ROW EXECUTE FUNCTION documents.log_movement();
CREATE TRIGGER set_metadata BEFORE INSERT OR UPDATE ON documents.message_documents FOR EACH ROW EXECUTE FUNCTION users.set_record_metadata();
CREATE TRIGGER guard_hard_delete BEFORE DELETE ON documents.message_documents FOR EACH ROW EXECUTE FUNCTION documents.guard_hard_delete();
CREATE TRIGGER log_movement AFTER INSERT OR UPDATE OR DELETE ON documents.message_documents FOR EACH ROW EXECUTE FUNCTION documents.log_movement();

-- Referencias de documentos em processos (metadados e audit pelos helpers universais).
CREATE TRIGGER set_record_metadata BEFORE INSERT OR UPDATE ON documents.case_documents FOR EACH ROW EXECUTE FUNCTION users.set_record_metadata();

CREATE TRIGGER guard_hard_delete BEFORE DELETE ON documents.case_documents FOR EACH ROW EXECUTE FUNCTION matters.guard_hard_delete();

CREATE TRIGGER audit_change AFTER INSERT OR UPDATE OR DELETE ON documents.case_documents FOR EACH ROW EXECUTE FUNCTION matters.log_change();
