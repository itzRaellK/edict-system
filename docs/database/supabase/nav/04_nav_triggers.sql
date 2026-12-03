CREATE TRIGGER set_metadata BEFORE INSERT OR UPDATE ON nav.conversations
FOR EACH ROW EXECUTE FUNCTION users.set_record_metadata();
CREATE TRIGGER guard_hard_delete BEFORE DELETE ON nav.conversations
FOR EACH ROW EXECUTE FUNCTION nav.guard_hard_delete();
CREATE TRIGGER log_movement AFTER INSERT OR UPDATE OR DELETE ON nav.conversations
FOR EACH ROW EXECUTE FUNCTION nav.log_movement();

CREATE TRIGGER set_metadata BEFORE INSERT OR UPDATE ON nav.messages
FOR EACH ROW EXECUTE FUNCTION users.set_record_metadata();
CREATE TRIGGER guard_hard_delete BEFORE DELETE ON nav.messages
FOR EACH ROW EXECUTE FUNCTION nav.guard_hard_delete();
CREATE TRIGGER log_movement AFTER INSERT OR UPDATE OR DELETE ON nav.messages
FOR EACH ROW EXECUTE FUNCTION nav.log_movement();

CREATE TRIGGER set_metadata BEFORE INSERT OR UPDATE ON nav.folders FOR EACH ROW EXECUTE FUNCTION users.set_record_metadata();
CREATE TRIGGER guard_hard_delete BEFORE DELETE ON nav.folders FOR EACH ROW EXECUTE FUNCTION nav.guard_hard_delete();
CREATE TRIGGER log_movement AFTER INSERT OR UPDATE OR DELETE ON nav.folders FOR EACH ROW EXECUTE FUNCTION nav.log_movement();

CREATE TRIGGER set_metadata BEFORE INSERT OR UPDATE ON nav.memories FOR EACH ROW EXECUTE FUNCTION users.set_record_metadata();
CREATE TRIGGER guard_hard_delete BEFORE DELETE ON nav.memories FOR EACH ROW EXECUTE FUNCTION nav.guard_hard_delete();
CREATE TRIGGER log_movement AFTER INSERT OR UPDATE OR DELETE ON nav.memories FOR EACH ROW EXECUTE FUNCTION nav.log_movement();

CREATE TRIGGER guard_workspace_link BEFORE INSERT OR UPDATE ON nav.conversations FOR EACH ROW EXECUTE FUNCTION nav.guard_workspace_link();
CREATE TRIGGER guard_workspace_link BEFORE INSERT OR UPDATE ON nav.memories FOR EACH ROW EXECUTE FUNCTION nav.guard_workspace_link();

CREATE TRIGGER set_metadata BEFORE INSERT OR UPDATE ON nav.trainings FOR EACH ROW EXECUTE FUNCTION users.set_record_metadata();
CREATE TRIGGER guard_hard_delete BEFORE DELETE ON nav.trainings FOR EACH ROW EXECUTE FUNCTION nav.guard_hard_delete();
CREATE TRIGGER log_movement AFTER INSERT OR UPDATE OR DELETE ON nav.trainings FOR EACH ROW EXECUTE FUNCTION nav.log_movement();

CREATE TRIGGER set_metadata BEFORE INSERT OR UPDATE ON nav.skills FOR EACH ROW EXECUTE FUNCTION users.set_record_metadata();
CREATE TRIGGER guard_hard_delete BEFORE DELETE ON nav.skills FOR EACH ROW EXECUTE FUNCTION nav.guard_hard_delete();
CREATE TRIGGER log_movement AFTER INSERT OR UPDATE OR DELETE ON nav.skills FOR EACH ROW EXECUTE FUNCTION nav.log_movement();
