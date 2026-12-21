-- Edict | schema tasks | functions
-- Sem RPC de CRUD: criar, editar, concluir e excluir sao escritas diretas nas tabelas.

-- Data e autor da conclusao sao do banco; reabrir limpa os dois.
CREATE FUNCTION tasks.check_task()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
  IF TG_OP='UPDATE' AND (NEW.case_id<>OLD.case_id OR NEW.task_type_id<>OLD.task_type_id) THEN
    RAISE EXCEPTION 'invalid_task' USING ERRCODE='22023';
  END IF;
  IF NEW.completed_at IS NULL THEN
    NEW.completed_by:=NULL;
  ELSIF TG_OP='INSERT' OR OLD.completed_at IS NULL THEN
    NEW.completed_at:=clock_timestamp();NEW.completed_by:=users.current_actor_id();
  ELSE
    NEW.completed_at:=OLD.completed_at;NEW.completed_by:=OLD.completed_by;
  END IF;
  RETURN NEW;
END;
$$;
