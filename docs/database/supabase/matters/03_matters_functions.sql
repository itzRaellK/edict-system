-- Edict | schema matters | functions
-- Escritas por qualquer usuario ativo, com audit.

CREATE FUNCTION matters.catalog_row(p_catalog text,p_id uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
  IF p_catalog='practice_areas' THEN RETURN (SELECT to_jsonb(v) FROM matters.practice_areas_overview v WHERE v.id=p_id); END IF;
  IF p_catalog='matter_types' THEN RETURN (SELECT to_jsonb(v) FROM matters.matter_types_overview v WHERE v.id=p_id); END IF;
  RAISE EXCEPTION 'invalid_catalog' USING ERRCODE='22023';
END;
$$;

CREATE FUNCTION matters.save_catalog(p_catalog text,p_id uuid,p_data jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE allowed text[]; saved_id uuid; area uuid; previous_area uuid; max_name integer:=CASE WHEN p_catalog='practice_areas' THEN 80 ELSE 160 END;
BEGIN
  PERFORM users.require_session();
  allowed:=CASE p_catalog WHEN 'practice_areas' THEN ARRAY['name','sort_order'] WHEN 'matter_types' THEN ARRAY['practice_area_id','name','sort_order'] END;
  IF allowed IS NULL THEN RAISE EXCEPTION 'invalid_catalog' USING ERRCODE='22023'; END IF;
  IF p_data IS NULL OR jsonb_typeof(p_data)<>'object' OR NOT p_data ?& allowed
     OR EXISTS(SELECT 1 FROM jsonb_object_keys(p_data) k WHERE NOT k=ANY(allowed)) THEN RAISE EXCEPTION 'invalid_fields' USING ERRCODE='22023'; END IF;
  IF jsonb_typeof(p_data->'name')<>'string' OR nullif(btrim(p_data->>'name'),'') IS NULL
     OR char_length(btrim(p_data->>'name'))>max_name THEN RAISE EXCEPTION 'invalid_name' USING ERRCODE='22023'; END IF;
  IF jsonb_typeof(p_data->'sort_order')<>'number' OR (p_data->>'sort_order') !~ '^-?[0-9]{1,6}$' THEN RAISE EXCEPTION 'invalid_sort_order' USING ERRCODE='22023'; END IF;
  IF p_catalog='practice_areas' THEN
    IF p_id IS NULL THEN
      INSERT INTO matters.practice_areas(name,sort_order) VALUES(btrim(p_data->>'name'),(p_data->>'sort_order')::integer) RETURNING id INTO saved_id;
    ELSE
      UPDATE matters.practice_areas SET name=btrim(p_data->>'name'),sort_order=(p_data->>'sort_order')::integer WHERE id=p_id RETURNING id INTO saved_id;
    END IF;
  ELSE
    IF jsonb_typeof(p_data->'practice_area_id')<>'string' THEN RAISE EXCEPTION 'invalid_practice_area' USING ERRCODE='22023'; END IF;
    area:=(p_data->>'practice_area_id')::uuid;
    IF p_id IS NOT NULL THEN SELECT practice_area_id INTO previous_area FROM matters.matter_types WHERE id=p_id FOR UPDATE; END IF;
    IF area IS DISTINCT FROM previous_area AND NOT EXISTS(SELECT 1 FROM matters.practice_areas a WHERE a.id=area AND a.status='active') THEN
      RAISE EXCEPTION 'invalid_practice_area' USING ERRCODE='22023';
    END IF;
    IF p_id IS NULL THEN
      INSERT INTO matters.matter_types(practice_area_id,name,sort_order) VALUES(area,btrim(p_data->>'name'),(p_data->>'sort_order')::integer) RETURNING id INTO saved_id;
    ELSE
      UPDATE matters.matter_types SET practice_area_id=area,name=btrim(p_data->>'name'),sort_order=(p_data->>'sort_order')::integer WHERE id=p_id RETURNING id INTO saved_id;
    END IF;
  END IF;
  IF saved_id IS NULL THEN RAISE EXCEPTION 'not_found' USING ERRCODE='P0002'; END IF;
  RETURN matters.catalog_row(p_catalog,saved_id);
END;
$$;

CREATE FUNCTION matters.set_catalog_status(p_catalog text,p_id uuid,p_status text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE changed integer;
BEGIN
  PERFORM users.require_session();
  IF p_status IS NULL OR p_status NOT IN ('active','inactive') THEN RAISE EXCEPTION 'invalid_status' USING ERRCODE='22023'; END IF;
  IF p_catalog='practice_areas' THEN UPDATE matters.practice_areas SET status=p_status WHERE id=p_id AND status<>p_status;
  ELSIF p_catalog='matter_types' THEN UPDATE matters.matter_types SET status=p_status WHERE id=p_id AND status<>p_status;
  ELSE RAISE EXCEPTION 'invalid_catalog' USING ERRCODE='22023'; END IF;
  GET DIAGNOSTICS changed=ROW_COUNT;
  IF changed=0 AND matters.catalog_row(p_catalog,p_id) IS NULL THEN RAISE EXCEPTION 'not_found' USING ERRCODE='P0002'; END IF;
  RETURN matters.catalog_row(p_catalog,p_id);
END;
$$;

CREATE FUNCTION matters.delete_catalog(p_catalog text,p_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE changed integer;
BEGIN
  IF p_catalog='practice_areas' THEN DELETE FROM matters.practice_areas WHERE id=p_id;
  ELSIF p_catalog='matter_types' THEN DELETE FROM matters.matter_types WHERE id=p_id;
  ELSE RAISE EXCEPTION 'invalid_catalog' USING ERRCODE='22023'; END IF;
  GET DIAGNOSTICS changed=ROW_COUNT;
  IF changed=0 THEN RAISE EXCEPTION 'not_found' USING ERRCODE='P0002'; END IF;
END;
$$;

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

-- Pastas de processos dos clientes: qualquer usuario ativo com acesso ao cliente.
CREATE FUNCTION matters.case_row(p_id uuid)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
  SELECT to_jsonb(v) FROM matters.cases_overview v WHERE v.id=p_id;
$$;

CREATE FUNCTION matters.save_case(p_id uuid,p_data jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE
  editable text[]:=ARRAY['client_id','name','practice_area_id','matter_type_id','secondary_matter_type_ids','responsible_user_id','protocol_number','lawsuit_number'];
  allowed text[]; previous matters.cases; saved_id uuid; target_client uuid; area uuid; kind uuid; responsible uuid;
  protocol text; lawsuit text; secondary uuid[]; first_stage uuid; first_activity uuid; initial_situation uuid;
BEGIN
  PERFORM users.require_session();
  allowed:=CASE WHEN p_id IS NULL THEN editable||'start_track'::text ELSE editable END;
  IF p_data IS NULL OR jsonb_typeof(p_data)<>'object' OR NOT p_data ?& allowed
     OR EXISTS(SELECT 1 FROM jsonb_object_keys(p_data) k WHERE NOT k=ANY(allowed)) THEN RAISE EXCEPTION 'invalid_fields' USING ERRCODE='22023'; END IF;
  IF jsonb_typeof(p_data->'name')<>'string' OR nullif(btrim(p_data->>'name'),'') IS NULL OR char_length(btrim(p_data->>'name'))>160 THEN RAISE EXCEPTION 'invalid_name' USING ERRCODE='22023'; END IF;
  IF jsonb_typeof(p_data->'client_id')<>'string' OR jsonb_typeof(p_data->'practice_area_id')<>'string' OR jsonb_typeof(p_data->'matter_type_id')<>'string'
     OR jsonb_typeof(p_data->'responsible_user_id')<>'string' OR jsonb_typeof(p_data->'secondary_matter_type_ids')<>'array'
     OR jsonb_typeof(p_data->'protocol_number') NOT IN ('string','null') OR jsonb_typeof(p_data->'lawsuit_number') NOT IN ('string','null') THEN
    RAISE EXCEPTION 'invalid_fields' USING ERRCODE='22023';
  END IF;
  target_client:=(p_data->>'client_id')::uuid; area:=(p_data->>'practice_area_id')::uuid; kind:=(p_data->>'matter_type_id')::uuid;
  responsible:=(p_data->>'responsible_user_id')::uuid;
  protocol:=nullif(btrim(coalesce(p_data->>'protocol_number','')),'');
  lawsuit:=nullif(regexp_replace(coalesce(p_data->>'lawsuit_number',''),'[^0-9]','','g'),'');
  IF protocol IS NOT NULL AND char_length(protocol)>40 THEN RAISE EXCEPTION 'invalid_protocol_number' USING ERRCODE='22023'; END IF;
  IF lawsuit IS NOT NULL AND lawsuit !~ '^[0-9]{20}$' THEN RAISE EXCEPTION 'invalid_lawsuit_number' USING ERRCODE='22023'; END IF;
  IF jsonb_array_length(p_data->'secondary_matter_type_ids')>20
     OR EXISTS(SELECT 1 FROM jsonb_array_elements(p_data->'secondary_matter_type_ids') e WHERE jsonb_typeof(e)<>'string') THEN
    RAISE EXCEPTION 'invalid_secondary_matter_types' USING ERRCODE='22023';
  END IF;
  secondary:=ARRAY(SELECT DISTINCT (e #>> '{}')::uuid FROM jsonb_array_elements(p_data->'secondary_matter_type_ids') e);
  IF kind=ANY(secondary) THEN RAISE EXCEPTION 'invalid_secondary_matter_types' USING ERRCODE='22023'; END IF;

  IF p_id IS NOT NULL THEN
    SELECT * INTO previous FROM matters.cases WHERE id=p_id FOR UPDATE;
    IF NOT FOUND OR previous.client_id<>target_client THEN RAISE EXCEPTION 'not_found' USING ERRCODE='P0002'; END IF;
  END IF;
  IF previous.id IS NULL AND NOT EXISTS(SELECT 1 FROM customers.clients c WHERE c.id=target_client AND c.status='active') THEN RAISE EXCEPTION 'invalid_client' USING ERRCODE='22023'; END IF;
  IF area IS DISTINCT FROM previous.practice_area_id AND NOT EXISTS(SELECT 1 FROM matters.practice_areas a WHERE a.id=area AND a.status='active') THEN RAISE EXCEPTION 'invalid_practice_area' USING ERRCODE='22023'; END IF;
  IF NOT EXISTS(SELECT 1 FROM matters.matter_types t WHERE t.id=kind AND t.practice_area_id=area AND (t.status='active' OR t.id=previous.matter_type_id)) THEN RAISE EXCEPTION 'invalid_matter_type' USING ERRCODE='22023'; END IF;
  IF EXISTS(SELECT 1 FROM unnest(secondary) s WHERE NOT EXISTS(SELECT 1 FROM matters.matter_types t WHERE t.id=s
       AND (t.status='active' OR EXISTS(SELECT 1 FROM matters.case_matter_types l WHERE l.case_id=p_id AND l.matter_type_id=s AND l.status='active')))) THEN
    RAISE EXCEPTION 'invalid_secondary_matter_types' USING ERRCODE='22023';
  END IF;
  IF responsible IS DISTINCT FROM previous.responsible_user_id AND NOT EXISTS(SELECT 1 FROM users.users u WHERE u.id=responsible AND u.status='active') THEN RAISE EXCEPTION 'invalid_responsible' USING ERRCODE='22023'; END IF;

  IF p_id IS NULL THEN
    IF jsonb_typeof(p_data->'start_track')<>'string' OR p_data->>'start_track' NOT IN ('administrative','judicial') THEN RAISE EXCEPTION 'invalid_start_track' USING ERRCODE='22023'; END IF;
    SELECT g.id,v.id INTO first_stage,first_activity FROM matters.case_stages g
      JOIN LATERAL (SELECT a.id FROM matters.case_activities a WHERE a.stage_id=g.id AND a.status='active' ORDER BY a.sort_order LIMIT 1) v ON true
      WHERE g.track=p_data->>'start_track' AND g.status='active' ORDER BY g.sort_order LIMIT 1;
    SELECT x.id INTO initial_situation FROM matters.case_situations x WHERE x.status='active' AND NOT x.closes_case ORDER BY x.sort_order LIMIT 1;
    IF first_stage IS NULL OR initial_situation IS NULL THEN RAISE EXCEPTION 'flow_unavailable' USING ERRCODE='P0001'; END IF;
    INSERT INTO matters.cases(client_id,name,practice_area_id,matter_type_id,responsible_user_id,protocol_number,lawsuit_number,stage_id,activity_id,situation_id)
    VALUES(target_client,btrim(p_data->>'name'),area,kind,responsible,protocol,lawsuit,first_stage,first_activity,initial_situation) RETURNING id INTO saved_id;
    INSERT INTO matters.case_progress(case_id,kind,stage_id,activity_id) VALUES(saved_id,'started',first_stage,first_activity);
  ELSE
    UPDATE matters.cases SET name=btrim(p_data->>'name'),practice_area_id=area,matter_type_id=kind,responsible_user_id=responsible,
      protocol_number=protocol,lawsuit_number=lawsuit WHERE id=p_id RETURNING id INTO saved_id;
  END IF;

  -- Secundários: a lista enviada é completa; remove (inativa) o que saiu, reativa ou inclui o que entrou.
  UPDATE matters.case_matter_types SET status='inactive' WHERE case_id=saved_id AND status='active' AND NOT matter_type_id=ANY(secondary);
  UPDATE matters.case_matter_types SET status='active' WHERE case_id=saved_id AND status='inactive' AND matter_type_id=ANY(secondary);
  INSERT INTO matters.case_matter_types(case_id,matter_type_id)
    SELECT saved_id,s FROM unnest(secondary) s ON CONFLICT (case_id,matter_type_id) DO NOTHING;
  RETURN matters.case_row(saved_id);
END;
$$;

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

CREATE FUNCTION matters.set_case_situation(p_id uuid,p_situation_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE current matters.cases;
BEGIN
  PERFORM users.require_session();
  SELECT * INTO current FROM matters.cases WHERE id=p_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'not_found' USING ERRCODE='P0002'; END IF;
  IF current.status<>'active' THEN RAISE EXCEPTION 'case_inactive' USING ERRCODE='P0001'; END IF;
  IF NOT EXISTS(SELECT 1 FROM matters.case_situations x WHERE x.id=p_situation_id AND x.status='active') THEN RAISE EXCEPTION 'invalid_situation' USING ERRCODE='22023'; END IF;
  IF current.situation_id<>p_situation_id THEN
    UPDATE matters.cases SET situation_id=p_situation_id WHERE id=p_id;
    INSERT INTO matters.case_progress(case_id,kind,stage_id,situation_id) VALUES(p_id,'situation_changed',current.stage_id,p_situation_id);
  END IF;
  RETURN matters.case_row(p_id);
END;
$$;

CREATE FUNCTION matters.set_case_status(p_id uuid,p_status text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
  PERFORM users.require_session();
  IF p_status IS NULL OR p_status NOT IN ('active','inactive') THEN RAISE EXCEPTION 'invalid_status' USING ERRCODE='22023'; END IF;
  IF matters.case_row(p_id) IS NULL THEN RAISE EXCEPTION 'not_found' USING ERRCODE='P0002'; END IF;
  UPDATE matters.cases SET status=p_status WHERE id=p_id AND status<>p_status;
  RETURN matters.case_row(p_id);
END;
$$;
