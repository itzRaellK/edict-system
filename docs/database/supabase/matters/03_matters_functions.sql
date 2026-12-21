-- Edict | schema matters | functions
-- Sem RPC de CRUD (06/12/2026): criar, editar, inativar e excluir sao escritas diretas nas tabelas (ver readme).
-- Aqui ficam as validacoes em triggers e o historico das etapas.

-- matters.log_change foi substituida pelo trigger unico audit.log_change() em 11/12/2026.

-- Validacoes e efeitos das escritas diretas.
CREATE FUNCTION matters.check_matter_type()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
  IF (TG_OP='INSERT' OR NEW.practice_area_id<>OLD.practice_area_id)
     AND NOT EXISTS(SELECT 1 FROM matters.practice_areas a WHERE a.id=NEW.practice_area_id AND a.status='active') THEN
    RAISE EXCEPTION 'invalid_practice_area' USING ERRCODE='22023';
  END IF;
  RETURN NEW;
END;
$$;

CREATE FUNCTION matters.check_case()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
  IF TG_OP='INSERT' THEN
    IF NOT EXISTS(SELECT 1 FROM customers.clients c WHERE c.id=NEW.client_id AND c.status='active') THEN
      RAISE EXCEPTION 'invalid_client' USING ERRCODE='22023';
    END IF;
    -- O processo começa em uma etapa ativa de uma fase que não encerra.
    IF NOT EXISTS(SELECT 1 FROM matters.case_steps e JOIN matters.case_phases f ON f.id=e.phase_id
      WHERE e.id=NEW.step_id AND e.status='active' AND f.status='active' AND NOT f.closes_case) THEN
      RAISE EXCEPTION 'invalid_start_step' USING ERRCODE='22023';
    END IF;
  ELSIF NEW.client_id<>OLD.client_id THEN
    RAISE EXCEPTION 'invalid_client' USING ERRCODE='22023';
  END IF;
  IF (TG_OP='INSERT' OR NEW.practice_area_id<>OLD.practice_area_id)
     AND NOT EXISTS(SELECT 1 FROM matters.practice_areas a WHERE a.id=NEW.practice_area_id AND a.status='active') THEN
    RAISE EXCEPTION 'invalid_practice_area' USING ERRCODE='22023';
  END IF;
  IF (TG_OP='INSERT' OR NEW.matter_type_id<>OLD.matter_type_id)
     AND NOT EXISTS(SELECT 1 FROM matters.matter_types t WHERE t.id=NEW.matter_type_id AND t.status='active') THEN
    RAISE EXCEPTION 'invalid_matter_type' USING ERRCODE='22023';
  END IF;
  IF (TG_OP='INSERT' OR NEW.responsible_user_id<>OLD.responsible_user_id)
     AND NOT EXISTS(SELECT 1 FROM users.users u WHERE u.id=NEW.responsible_user_id AND u.status='active') THEN
    RAISE EXCEPTION 'invalid_responsible' USING ERRCODE='22023';
  END IF;
  -- O processo pode ir para qualquer etapa ativa, inclusive voltar ou encerrar.
  IF TG_OP='UPDATE' AND NEW.step_id<>OLD.step_id THEN
    IF OLD.status<>'active' OR NEW.status<>'active' THEN RAISE EXCEPTION 'case_inactive' USING ERRCODE='P0001'; END IF;
    IF NOT EXISTS(SELECT 1 FROM matters.case_steps e JOIN matters.case_phases f ON f.id=e.phase_id
      WHERE e.id=NEW.step_id AND e.status='active' AND f.status='active') THEN
      RAISE EXCEPTION 'invalid_step' USING ERRCODE='22023';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

CREATE FUNCTION matters.track_case()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
  IF TG_OP='INSERT' THEN
    INSERT INTO matters.case_progress(case_id,step_id) VALUES(NEW.id,NEW.step_id);
    RETURN NEW;
  END IF;
  IF NEW.step_id<>OLD.step_id THEN
    INSERT INTO matters.case_progress(case_id,step_id) VALUES(NEW.id,NEW.step_id);
  END IF;
  -- Secundários seguem a área e nunca repetem o principal.
  UPDATE matters.case_matter_types l SET status='inactive'
    WHERE l.case_id=NEW.id AND l.status='active'
      AND (l.matter_type_id=NEW.matter_type_id
           OR NOT EXISTS(SELECT 1 FROM matters.matter_types t WHERE t.id=l.matter_type_id AND t.practice_area_id=NEW.practice_area_id));
  RETURN NEW;
END;
$$;

CREATE FUNCTION matters.check_case_matter_type()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE current matters.cases;
BEGIN
  IF TG_OP='UPDATE' AND (NEW.case_id<>OLD.case_id OR NEW.matter_type_id<>OLD.matter_type_id) THEN
    RAISE EXCEPTION 'invalid_secondary_matter_types' USING ERRCODE='22023';
  END IF;
  IF NEW.status='active' AND (TG_OP='INSERT' OR OLD.status<>'active') THEN
    SELECT * INTO current FROM matters.cases WHERE id=NEW.case_id FOR UPDATE;
    IF NOT FOUND OR NEW.matter_type_id=current.matter_type_id
       OR NOT EXISTS(SELECT 1 FROM matters.matter_types t WHERE t.id=NEW.matter_type_id AND t.practice_area_id=current.practice_area_id AND t.status='active')
       OR (SELECT count(*) FROM matters.case_matter_types l WHERE l.case_id=NEW.case_id AND l.status='active' AND l.id<>NEW.id)>=20 THEN
      RAISE EXCEPTION 'invalid_secondary_matter_types' USING ERRCODE='22023';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;
