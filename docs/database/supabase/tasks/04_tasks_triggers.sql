-- Edict | schema tasks | triggers
CREATE TRIGGER set_record_metadata BEFORE INSERT OR UPDATE ON tasks.task_types FOR EACH ROW EXECUTE FUNCTION users.set_record_metadata();
CREATE TRIGGER audit_change AFTER INSERT OR UPDATE OR DELETE ON tasks.task_types FOR EACH ROW EXECUTE FUNCTION audit.log_change();

CREATE TRIGGER check_task BEFORE INSERT OR UPDATE ON tasks.tasks FOR EACH ROW EXECUTE FUNCTION tasks.check_task();
CREATE TRIGGER require_active_references BEFORE INSERT OR UPDATE ON tasks.tasks FOR EACH ROW EXECUTE FUNCTION users.require_active_references(
  'case_id:matters.cases','responsible_user_id:users.users','task_type_id:tasks.task_types');
CREATE TRIGGER set_record_metadata BEFORE INSERT OR UPDATE ON tasks.tasks FOR EACH ROW EXECUTE FUNCTION users.set_record_metadata();
CREATE TRIGGER audit_change AFTER INSERT OR UPDATE OR DELETE ON tasks.tasks FOR EACH ROW EXECUTE FUNCTION audit.log_change();

CREATE TRIGGER require_active_references BEFORE INSERT OR UPDATE ON tasks.task_followers FOR EACH ROW EXECUTE FUNCTION users.require_active_references('user_id:users.users');
CREATE TRIGGER set_record_metadata BEFORE INSERT OR UPDATE ON tasks.task_followers FOR EACH ROW EXECUTE FUNCTION users.set_record_metadata();
CREATE TRIGGER audit_change AFTER INSERT OR UPDATE OR DELETE ON tasks.task_followers FOR EACH ROW EXECUTE FUNCTION audit.log_change();
