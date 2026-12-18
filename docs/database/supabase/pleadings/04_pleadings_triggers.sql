-- Edict | schema pleadings | triggers
CREATE TRIGGER set_record_metadata BEFORE INSERT OR UPDATE ON pleadings.pleading_types FOR EACH ROW EXECUTE FUNCTION users.set_record_metadata();
CREATE TRIGGER audit_change AFTER INSERT OR UPDATE OR DELETE ON pleadings.pleading_types FOR EACH ROW EXECUTE FUNCTION audit.log_change();
CREATE TRIGGER set_record_metadata BEFORE INSERT OR UPDATE ON pleadings.pleading_bases FOR EACH ROW EXECUTE FUNCTION users.set_record_metadata();
CREATE TRIGGER audit_change AFTER INSERT OR UPDATE OR DELETE ON pleadings.pleading_bases FOR EACH ROW EXECUTE FUNCTION audit.log_change();
CREATE TRIGGER set_record_metadata BEFORE INSERT OR UPDATE ON pleadings.signatures FOR EACH ROW EXECUTE FUNCTION users.set_record_metadata();
CREATE TRIGGER audit_change AFTER INSERT OR UPDATE OR DELETE ON pleadings.signatures FOR EACH ROW EXECUTE FUNCTION audit.log_change();
CREATE TRIGGER set_record_metadata BEFORE INSERT OR UPDATE ON pleadings.prompts FOR EACH ROW EXECUTE FUNCTION users.set_record_metadata();
CREATE TRIGGER audit_change AFTER INSERT OR UPDATE OR DELETE ON pleadings.prompts FOR EACH ROW EXECUTE FUNCTION audit.log_change();
CREATE TRIGGER set_record_metadata BEFORE INSERT OR UPDATE ON pleadings.pleadings FOR EACH ROW EXECUTE FUNCTION users.set_record_metadata();
CREATE TRIGGER audit_change AFTER INSERT OR UPDATE OR DELETE ON pleadings.pleadings FOR EACH ROW EXECUTE FUNCTION audit.log_change();
CREATE TRIGGER set_record_metadata BEFORE INSERT OR UPDATE ON pleadings.generations FOR EACH ROW EXECUTE FUNCTION users.set_record_metadata();
CREATE TRIGGER audit_change AFTER INSERT OR UPDATE OR DELETE ON pleadings.generations FOR EACH ROW EXECUTE FUNCTION audit.log_change();
CREATE TRIGGER set_record_metadata BEFORE INSERT OR UPDATE ON pleadings.generation_prompts FOR EACH ROW EXECUTE FUNCTION users.set_record_metadata();
CREATE TRIGGER audit_change AFTER INSERT OR UPDATE OR DELETE ON pleadings.generation_prompts FOR EACH ROW EXECUTE FUNCTION audit.log_change();
CREATE TRIGGER set_record_metadata BEFORE INSERT OR UPDATE ON pleadings.drafts FOR EACH ROW EXECUTE FUNCTION users.set_record_metadata();
CREATE TRIGGER audit_change AFTER INSERT OR UPDATE OR DELETE ON pleadings.drafts FOR EACH ROW EXECUTE FUNCTION audit.log_change();
CREATE TRIGGER set_record_metadata BEFORE INSERT OR UPDATE ON pleadings.generation_sources FOR EACH ROW EXECUTE FUNCTION users.set_record_metadata();
CREATE TRIGGER audit_change AFTER INSERT OR UPDATE OR DELETE ON pleadings.generation_sources FOR EACH ROW EXECUTE FUNCTION audit.log_change();
CREATE TRIGGER set_record_metadata BEFORE INSERT OR UPDATE ON pleadings.pending_items FOR EACH ROW EXECUTE FUNCTION users.set_record_metadata();
CREATE TRIGGER audit_change AFTER INSERT OR UPDATE OR DELETE ON pleadings.pending_items FOR EACH ROW EXECUTE FUNCTION audit.log_change();

CREATE TRIGGER check_pleading BEFORE INSERT OR UPDATE ON pleadings.pleadings FOR EACH ROW EXECUTE FUNCTION pleadings.check_pleading();
CREATE TRIGGER check_pending_item BEFORE UPDATE ON pleadings.pending_items FOR EACH ROW EXECUTE FUNCTION pleadings.check_pending_item();
CREATE TRIGGER require_active_references BEFORE INSERT OR UPDATE ON pleadings.pleadings FOR EACH ROW EXECUTE FUNCTION users.require_active_references(
  'case_id:matters.cases','pleading_type_id:pleadings.pleading_types','responsible_user_id:users.users');
CREATE TRIGGER require_active_references BEFORE INSERT OR UPDATE ON pleadings.signatures FOR EACH ROW EXECUTE FUNCTION users.require_active_references(
  'pleading_type_id:pleadings.pleading_types','user_id:users.users');
CREATE TRIGGER require_active_references BEFORE INSERT OR UPDATE ON pleadings.prompts FOR EACH ROW EXECUTE FUNCTION users.require_active_references(
  'pleading_type_id:pleadings.pleading_types','practice_area_id:matters.practice_areas','matter_type_id:matters.matter_types','skill_id:sophia.skills');
