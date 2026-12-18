-- Edict | schema pleadings | functions
-- O tema e da mesma peca e de um tipo de acao do processo, principal ou secundario.
CREATE FUNCTION pleadings.check_pleading()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
  IF NEW.theme_id IS NOT NULL AND (TG_OP='INSERT' OR NEW.theme_id IS DISTINCT FROM OLD.theme_id) AND NOT EXISTS(
    SELECT 1 FROM pleadings.prompts r JOIN matters.cases c ON c.id=NEW.case_id
    WHERE r.id=NEW.theme_id AND r.status='active' AND r.pleading_type_id=NEW.pleading_type_id AND (r.matter_type_id=c.matter_type_id
      OR EXISTS(SELECT 1 FROM matters.case_matter_types x WHERE x.case_id=c.id AND x.matter_type_id=r.matter_type_id AND x.status='active'))
  ) THEN RAISE EXCEPTION 'invalid_theme_id' USING ERRCODE='22023'; END IF;
  RETURN NEW;
END;
$$;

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
