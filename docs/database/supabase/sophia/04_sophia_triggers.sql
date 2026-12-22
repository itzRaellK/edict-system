CREATE TRIGGER set_metadata BEFORE INSERT OR UPDATE ON sophia.conversations
FOR EACH ROW EXECUTE FUNCTION users.set_record_metadata();
CREATE TRIGGER log_movement AFTER INSERT OR UPDATE OR DELETE ON sophia.conversations
FOR EACH ROW EXECUTE FUNCTION sophia.log_movement();

CREATE TRIGGER set_metadata BEFORE INSERT OR UPDATE ON sophia.messages
FOR EACH ROW EXECUTE FUNCTION users.set_record_metadata();
CREATE TRIGGER log_movement AFTER INSERT OR UPDATE OR DELETE ON sophia.messages
FOR EACH ROW EXECUTE FUNCTION sophia.log_movement();

CREATE TRIGGER set_metadata BEFORE INSERT OR UPDATE ON sophia.folders FOR EACH ROW EXECUTE FUNCTION users.set_record_metadata();
CREATE TRIGGER log_movement AFTER INSERT OR UPDATE OR DELETE ON sophia.folders FOR EACH ROW EXECUTE FUNCTION sophia.log_movement();

CREATE TRIGGER set_metadata BEFORE INSERT OR UPDATE ON sophia.memories FOR EACH ROW EXECUTE FUNCTION users.set_record_metadata();
CREATE TRIGGER log_movement AFTER INSERT OR UPDATE OR DELETE ON sophia.memories FOR EACH ROW EXECUTE FUNCTION sophia.log_movement();

CREATE TRIGGER guard_workspace_link BEFORE INSERT OR UPDATE ON sophia.conversations FOR EACH ROW EXECUTE FUNCTION sophia.guard_workspace_link();
CREATE TRIGGER guard_workspace_link BEFORE INSERT OR UPDATE ON sophia.memories FOR EACH ROW EXECUTE FUNCTION sophia.guard_workspace_link();

-- A ficha (context, context_hash) e derivada: grava-la nao muda updated_at nem a revisao usada na edicao.
CREATE TRIGGER set_metadata BEFORE INSERT OR UPDATE OF owner_id,title,understanding,questions,source_content,published_at,source_conversation_id,status ON sophia.trainings FOR EACH ROW EXECUTE FUNCTION users.set_record_metadata();
CREATE TRIGGER log_movement AFTER INSERT OR UPDATE OR DELETE ON sophia.trainings FOR EACH ROW EXECUTE FUNCTION sophia.log_movement();

-- Pedidos de peca (criada depois de pleadings).
CREATE TRIGGER set_metadata BEFORE INSERT OR UPDATE ON sophia.pleading_requests FOR EACH ROW EXECUTE FUNCTION users.set_record_metadata();
CREATE TRIGGER log_movement AFTER INSERT OR UPDATE OR DELETE ON sophia.pleading_requests FOR EACH ROW EXECUTE FUNCTION sophia.log_movement();

-- Instrucoes: a ficha (context, context_hash) e derivada e nao muda updated_at nem a revisao usada na edicao.
CREATE TRIGGER set_metadata BEFORE INSERT OR UPDATE OF notes,status ON sophia.instructions FOR EACH ROW EXECUTE FUNCTION users.set_record_metadata();
CREATE TRIGGER log_movement AFTER INSERT OR UPDATE OR DELETE ON sophia.instructions FOR EACH ROW EXECUTE FUNCTION sophia.log_movement();
