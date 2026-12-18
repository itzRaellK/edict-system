-- Edict | schema pleadings | functions
-- Quem resolveu e quando vem da sessao, nunca do cliente.
CREATE FUNCTION pleadings.check_pending_item()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
  IF NEW.resolved_at IS NULL THEN NEW.resolved_by:=NULL;
  ELSIF OLD.resolved_at IS NULL THEN NEW.resolved_at:=clock_timestamp();NEW.resolved_by:=users.current_actor_id();
  ELSE NEW.resolved_at:=OLD.resolved_at;NEW.resolved_by:=OLD.resolved_by; END IF;
  RETURN NEW;
END;
$$;
