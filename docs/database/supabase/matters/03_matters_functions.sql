-- Edict | schema matters | functions
-- Sem RPC de CRUD (06/12/2026): criar, editar, inativar e excluir sao escritas diretas nas tabelas (ver readme).
-- Aqui ficam o audit, as validacoes em triggers e o avanco do fluxo (advance_case).

CREATE FUNCTION matters.log_change()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE actor uuid:=users.current_actor_id(); kind text; target uuid;
BEGIN
  IF TG_OP='DELETE' THEN kind:='deleted';target:=OLD.id;
  ELSIF TG_OP='INSERT' THEN kind:='created';target:=NEW.id;
  ELSE target:=NEW.id;kind:=CASE WHEN OLD.status IS DISTINCT FROM NEW.status THEN CASE WHEN NEW.status='inactive' THEN 'inactivated' ELSE 'reactivated' END ELSE 'updated' END; END IF;
  INSERT INTO audit.events(event_type,actor_id,source_schema,source_table,record_id,notes)
  VALUES(kind,coalesce(actor::text,'system'),TG_TABLE_SCHEMA,TG_TABLE_NAME,target::text,'Movimentacao de catalogo: '||kind||'.');
  IF TG_OP='DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END;
$$;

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
DECLARE first_stage uuid;
BEGIN
  IF TG_OP='INSERT' THEN
    IF NOT EXISTS(SELECT 1 FROM customers.clients c WHERE c.id=NEW.client_id AND c.status='active') THEN
      RAISE EXCEPTION 'invalid_client' USING ERRCODE='22023';
    END IF;
    -- O processo começa no primeiro estágio ativo (com atividade) da via escolhida.
    SELECT g.id INTO first_stage FROM matters.case_stages g
      WHERE g.status='active' AND g.track=(SELECT s.track FROM matters.case_stages s WHERE s.id=NEW.stage_id)
        AND EXISTS(SELECT 1 FROM matters.case_activities a WHERE a.stage_id=g.id AND a.status='active')
      ORDER BY g.sort_order LIMIT 1;
    IF first_stage IS NULL OR first_stage<>NEW.stage_id THEN RAISE EXCEPTION 'invalid_start_stage' USING ERRCODE='22023'; END IF;
    NEW.activity_id:=(SELECT a.id FROM matters.case_activities a WHERE a.stage_id=NEW.stage_id AND a.status='active' ORDER BY a.sort_order LIMIT 1);
    NEW.situation_id:=(SELECT x.id FROM matters.case_situations x WHERE x.status='active' AND NOT x.closes_case ORDER BY x.sort_order LIMIT 1);
    IF NEW.situation_id IS NULL THEN RAISE EXCEPTION 'flow_unavailable' USING ERRCODE='P0001'; END IF;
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
  IF TG_OP='UPDATE' AND NEW.situation_id<>OLD.situation_id THEN
    IF OLD.status<>'active' OR NEW.status<>'active' THEN RAISE EXCEPTION 'case_inactive' USING ERRCODE='P0001'; END IF;
    IF NOT EXISTS(SELECT 1 FROM matters.case_situations x WHERE x.id=NEW.situation_id AND x.status='active') THEN
      RAISE EXCEPTION 'invalid_situation' USING ERRCODE='22023';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

CREATE FUNCTION matters.track_case()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
  IF TG_OP='INSERT' THEN
    INSERT INTO matters.case_progress(case_id,kind,stage_id,activity_id) VALUES(NEW.id,'started',NEW.stage_id,NEW.activity_id);
    RETURN NEW;
  END IF;
  IF NEW.situation_id<>OLD.situation_id THEN
    INSERT INTO matters.case_progress(case_id,kind,stage_id,situation_id) VALUES(NEW.id,'situation_changed',NEW.stage_id,NEW.situation_id);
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

-- Linha da view para o retorno de advance_case.
CREATE FUNCTION matters.case_row(p_id uuid)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
  SELECT to_jsonb(v) FROM matters.cases_overview v WHERE v.id=p_id;
$$;

-- Fluxo: conclui a atividade atual e atribui a proxima (trava contra conclusao dupla).
CREATE FUNCTION matters.advance_case(p_id uuid,p_activity_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE current matters.cases; next_stage uuid; next_activity uuid;
BEGIN
  PERFORM users.require_session();
  SELECT * INTO current FROM matters.cases WHERE id=p_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'not_found' USING ERRCODE='P0002'; END IF;
  IF current.status<>'active' OR EXISTS(SELECT 1 FROM matters.case_situations x WHERE x.id=current.situation_id AND x.closes_case) THEN
    RAISE EXCEPTION 'case_closed' USING ERRCODE='P0001';
  END IF;
  -- A atividade informada precisa ser a atual: evita concluir duas vezes a mesma atividade.
  IF p_activity_id IS DISTINCT FROM current.activity_id THEN RAISE EXCEPTION 'stale_activity' USING ERRCODE='40001'; END IF;
  SELECT a.id INTO next_activity FROM matters.case_activities a
    WHERE a.stage_id=current.stage_id AND a.status='active'
      AND a.sort_order>(SELECT sort_order FROM matters.case_activities WHERE id=current.activity_id)
    ORDER BY a.sort_order LIMIT 1;
  next_stage:=current.stage_id;
  IF next_activity IS NULL THEN
    SELECT g.id,v.id INTO next_stage,next_activity FROM matters.case_stages g
      JOIN LATERAL (SELECT a.id FROM matters.case_activities a WHERE a.stage_id=g.id AND a.status='active' ORDER BY a.sort_order LIMIT 1) v ON true
      WHERE g.status='active' AND g.sort_order>(SELECT sort_order FROM matters.case_stages WHERE id=current.stage_id)
      ORDER BY g.sort_order LIMIT 1;
    IF next_activity IS NULL THEN RAISE EXCEPTION 'flow_finished' USING ERRCODE='P0001'; END IF;
  END IF;
  INSERT INTO matters.case_progress(case_id,kind,stage_id,activity_id) VALUES(p_id,'activity_completed',current.stage_id,current.activity_id);
  UPDATE matters.cases SET stage_id=next_stage,activity_id=next_activity WHERE id=p_id;
  RETURN matters.case_row(p_id);
END;
$$;
