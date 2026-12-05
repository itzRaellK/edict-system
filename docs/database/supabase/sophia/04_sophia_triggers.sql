CREATE TRIGGER set_metadata BEFORE INSERT OR UPDATE ON sophia.conversations
FOR EACH ROW EXECUTE FUNCTION users.set_record_metadata();
CREATE TRIGGER guard_hard_delete BEFORE DELETE ON sophia.conversations
FOR EACH ROW EXECUTE FUNCTION sophia.guard_hard_delete();
CREATE TRIGGER log_movement AFTER INSERT OR UPDATE OR DELETE ON sophia.conversations
FOR EACH ROW EXECUTE FUNCTION sophia.log_movement();

CREATE TRIGGER set_metadata BEFORE INSERT OR UPDATE ON sophia.messages
FOR EACH ROW EXECUTE FUNCTION users.set_record_metadata();
CREATE TRIGGER guard_hard_delete BEFORE DELETE ON sophia.messages
FOR EACH ROW EXECUTE FUNCTION sophia.guard_hard_delete();
CREATE TRIGGER log_movement AFTER INSERT OR UPDATE OR DELETE ON sophia.messages
FOR EACH ROW EXECUTE FUNCTION sophia.log_movement();

CREATE TRIGGER set_metadata BEFORE INSERT OR UPDATE ON sophia.folders FOR EACH ROW EXECUTE FUNCTION users.set_record_metadata();
CREATE TRIGGER guard_hard_delete BEFORE DELETE ON sophia.folders FOR EACH ROW EXECUTE FUNCTION sophia.guard_hard_delete();
CREATE TRIGGER log_movement AFTER INSERT OR UPDATE OR DELETE ON sophia.folders FOR EACH ROW EXECUTE FUNCTION sophia.log_movement();

CREATE TRIGGER set_metadata BEFORE INSERT OR UPDATE ON sophia.memories FOR EACH ROW EXECUTE FUNCTION users.set_record_metadata();
CREATE TRIGGER guard_hard_delete BEFORE DELETE ON sophia.memories FOR EACH ROW EXECUTE FUNCTION sophia.guard_hard_delete();
CREATE TRIGGER log_movement AFTER INSERT OR UPDATE OR DELETE ON sophia.memories FOR EACH ROW EXECUTE FUNCTION sophia.log_movement();

CREATE TRIGGER guard_workspace_link BEFORE INSERT OR UPDATE ON sophia.conversations FOR EACH ROW EXECUTE FUNCTION sophia.guard_workspace_link();
CREATE TRIGGER guard_workspace_link BEFORE INSERT OR UPDATE ON sophia.memories FOR EACH ROW EXECUTE FUNCTION sophia.guard_workspace_link();

CREATE TRIGGER set_metadata BEFORE INSERT OR UPDATE ON sophia.trainings FOR EACH ROW EXECUTE FUNCTION users.set_record_metadata();
CREATE TRIGGER guard_hard_delete BEFORE DELETE ON sophia.trainings FOR EACH ROW EXECUTE FUNCTION sophia.guard_hard_delete();
CREATE TRIGGER log_movement AFTER INSERT OR UPDATE OR DELETE ON sophia.trainings FOR EACH ROW EXECUTE FUNCTION sophia.log_movement();

CREATE TRIGGER set_metadata BEFORE INSERT OR UPDATE ON sophia.skills FOR EACH ROW EXECUTE FUNCTION users.set_record_metadata();
CREATE TRIGGER guard_hard_delete BEFORE DELETE ON sophia.skills FOR EACH ROW EXECUTE FUNCTION sophia.guard_hard_delete();
CREATE TRIGGER log_movement AFTER INSERT OR UPDATE OR DELETE ON sophia.skills FOR EACH ROW EXECUTE FUNCTION sophia.log_movement();
