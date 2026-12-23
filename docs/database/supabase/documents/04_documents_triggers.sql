CREATE TRIGGER detach_message BEFORE UPDATE ON documents.message_documents FOR EACH ROW EXECUTE FUNCTION documents.detach_message();
CREATE TRIGGER set_metadata BEFORE INSERT OR UPDATE ON documents.documents FOR EACH ROW EXECUTE FUNCTION users.set_record_metadata();
CREATE TRIGGER log_movement AFTER INSERT OR UPDATE OR DELETE ON documents.documents FOR EACH ROW EXECUTE FUNCTION documents.log_movement();
CREATE TRIGGER set_metadata BEFORE INSERT OR UPDATE ON documents.sections FOR EACH ROW EXECUTE FUNCTION users.set_record_metadata();
CREATE TRIGGER log_movement AFTER INSERT OR UPDATE OR DELETE ON documents.sections FOR EACH ROW EXECUTE FUNCTION documents.log_movement();
CREATE TRIGGER set_metadata BEFORE INSERT OR UPDATE ON documents.message_documents FOR EACH ROW EXECUTE FUNCTION users.set_record_metadata();
CREATE TRIGGER log_movement AFTER INSERT OR UPDATE OR DELETE ON documents.message_documents FOR EACH ROW EXECUTE FUNCTION documents.log_movement();

-- Referencias de documentos em processos (metadados e audit pelos helpers universais).
CREATE TRIGGER set_record_metadata BEFORE INSERT OR UPDATE ON documents.case_documents FOR EACH ROW EXECUTE FUNCTION users.set_record_metadata();

CREATE TRIGGER audit_change AFTER INSERT OR UPDATE OR DELETE ON documents.case_documents FOR EACH ROW EXECUTE FUNCTION audit.log_change();

CREATE TRIGGER check_case_document BEFORE INSERT OR UPDATE ON documents.case_documents FOR EACH ROW EXECUTE FUNCTION documents.check_case_document();

-- Pastas do Financeiro.
CREATE TRIGGER check_folder BEFORE INSERT OR UPDATE ON documents.folders FOR EACH ROW EXECUTE FUNCTION documents.check_folder();
CREATE TRIGGER set_record_metadata BEFORE INSERT OR UPDATE ON documents.folders FOR EACH ROW EXECUTE FUNCTION users.set_record_metadata();
CREATE TRIGGER audit_change AFTER INSERT OR UPDATE OR DELETE ON documents.folders FOR EACH ROW EXECUTE FUNCTION audit.log_change();

CREATE TRIGGER set_metadata BEFORE INSERT OR UPDATE ON documents.knowledge_documents FOR EACH ROW EXECUTE FUNCTION users.set_record_metadata();
CREATE TRIGGER audit_change AFTER INSERT OR UPDATE OR DELETE ON documents.knowledge_documents FOR EACH ROW EXECUTE FUNCTION audit.log_change();

-- ===== Catalogo de tipos de documento (PROPOSTA, NAO APLICADA) =====
CREATE TRIGGER set_record_metadata BEFORE INSERT OR UPDATE ON documents.document_types FOR EACH ROW EXECUTE FUNCTION users.set_record_metadata();
CREATE TRIGGER check_name BEFORE INSERT OR UPDATE ON documents.document_types FOR EACH ROW EXECUTE FUNCTION documents.check_document_type_name();
CREATE TRIGGER audit_change AFTER INSERT OR UPDATE OR DELETE ON documents.document_types FOR EACH ROW EXECUTE FUNCTION audit.log_change();

CREATE TRIGGER set_record_metadata BEFORE INSERT OR UPDATE ON documents.document_type_aliases FOR EACH ROW EXECUTE FUNCTION users.set_record_metadata();
CREATE TRIGGER check_name BEFORE INSERT OR UPDATE ON documents.document_type_aliases FOR EACH ROW EXECUTE FUNCTION documents.check_document_type_name();
CREATE TRIGGER require_active_references BEFORE INSERT OR UPDATE ON documents.document_type_aliases FOR EACH ROW EXECUTE FUNCTION users.require_active_references('type_id:documents.document_types');
CREATE TRIGGER audit_change AFTER INSERT OR UPDATE OR DELETE ON documents.document_type_aliases FOR EACH ROW EXECUTE FUNCTION audit.log_change();

CREATE TRIGGER set_record_metadata BEFORE INSERT OR UPDATE ON documents.document_type_markers FOR EACH ROW EXECUTE FUNCTION users.set_record_metadata();
CREATE TRIGGER check_marker BEFORE INSERT OR UPDATE ON documents.document_type_markers FOR EACH ROW EXECUTE FUNCTION documents.check_document_type_marker();
CREATE TRIGGER require_active_references BEFORE INSERT OR UPDATE ON documents.document_type_markers FOR EACH ROW EXECUTE FUNCTION users.require_active_references('type_id:documents.document_types');
CREATE TRIGGER audit_change AFTER INSERT OR UPDATE OR DELETE ON documents.document_type_markers FOR EACH ROW EXECUTE FUNCTION audit.log_change();

CREATE TRIGGER set_record_metadata BEFORE INSERT OR UPDATE ON documents.document_type_settings FOR EACH ROW EXECUTE FUNCTION users.set_record_metadata();
CREATE TRIGGER require_active_references BEFORE INSERT OR UPDATE ON documents.document_type_settings FOR EACH ROW EXECUTE FUNCTION users.require_active_references('type_id:documents.document_types');
CREATE TRIGGER audit_change AFTER INSERT OR UPDATE OR DELETE ON documents.document_type_settings FOR EACH ROW EXECUTE FUNCTION audit.log_change();
