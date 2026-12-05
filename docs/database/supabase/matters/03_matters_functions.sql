-- Edict | schema matters | functions
-- Escritas delimitadas por settings.manage/admin; hard delete somente admin, com audit.

CREATE FUNCTION matters.require_manager()
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
  IF NOT users.can_manage_settings() THEN RAISE EXCEPTION 'permission_denied' USING ERRCODE='42501'; END IF;
END;
$$;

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
  PERFORM matters.require_manager();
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
  PERFORM matters.require_manager();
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
  IF NOT users.is_admin() THEN RAISE EXCEPTION 'permission_denied' USING ERRCODE='42501'; END IF;
  IF p_catalog='practice_areas' THEN DELETE FROM matters.practice_areas WHERE id=p_id;
  ELSIF p_catalog='matter_types' THEN DELETE FROM matters.matter_types WHERE id=p_id;
  ELSE RAISE EXCEPTION 'invalid_catalog' USING ERRCODE='22023'; END IF;
  GET DIAGNOSTICS changed=ROW_COUNT;
  IF changed=0 THEN RAISE EXCEPTION 'not_found' USING ERRCODE='P0002'; END IF;
END;
$$;

CREATE FUNCTION matters.guard_hard_delete()
RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN
  IF NOT users.is_admin() THEN RAISE EXCEPTION 'permission_denied' USING ERRCODE='42501'; END IF;
  RETURN OLD;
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
  SELECT to_jsonb(v) FROM matters.client_cases v WHERE v.id=p_id;
$$;

CREATE FUNCTION matters.save_case(p_id uuid,p_data jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE saved_id uuid; target_client uuid; kind uuid; previous matters.cases;
BEGIN
  PERFORM customers.require_client_access();
  IF p_data IS NULL OR jsonb_typeof(p_data)<>'object' OR NOT p_data ?& ARRAY['client_id','name','matter_type_id']
     OR EXISTS(SELECT 1 FROM jsonb_object_keys(p_data) k WHERE k NOT IN ('client_id','name','matter_type_id')) THEN RAISE EXCEPTION 'invalid_fields' USING ERRCODE='22023'; END IF;
  IF jsonb_typeof(p_data->'name')<>'string' OR nullif(btrim(p_data->>'name'),'') IS NULL OR char_length(btrim(p_data->>'name'))>160 THEN RAISE EXCEPTION 'invalid_name' USING ERRCODE='22023'; END IF;
  IF jsonb_typeof(p_data->'matter_type_id') NOT IN ('string','null') OR jsonb_typeof(p_data->'client_id')<>'string' THEN RAISE EXCEPTION 'invalid_fields' USING ERRCODE='22023'; END IF;
  target_client:=(p_data->>'client_id')::uuid;kind:=(p_data->>'matter_type_id')::uuid;
  IF NOT EXISTS(SELECT 1 FROM customers.clients_overview c WHERE c.id=target_client AND c.status='active') THEN RAISE EXCEPTION 'invalid_client' USING ERRCODE='22023'; END IF;
  IF p_id IS NOT NULL THEN
    SELECT * INTO previous FROM matters.cases WHERE id=p_id FOR UPDATE;
    IF NOT FOUND OR matters.case_row(p_id) IS NULL OR previous.client_id<>target_client THEN RAISE EXCEPTION 'not_found' USING ERRCODE='P0002'; END IF;
  END IF;
  IF kind IS NOT NULL AND kind IS DISTINCT FROM previous.matter_type_id AND NOT EXISTS(SELECT 1 FROM matters.matter_types t WHERE t.id=kind AND t.status='active') THEN RAISE EXCEPTION 'invalid_matter_type' USING ERRCODE='22023'; END IF;
  IF p_id IS NULL THEN
    INSERT INTO matters.cases(client_id,name,matter_type_id) VALUES(target_client,btrim(p_data->>'name'),kind) RETURNING id INTO saved_id;
  ELSE
    UPDATE matters.cases SET name=btrim(p_data->>'name'),matter_type_id=kind WHERE id=p_id RETURNING id INTO saved_id;
  END IF;
  RETURN matters.case_row(saved_id);
END;
$$;

CREATE FUNCTION matters.set_case_status(p_id uuid,p_status text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
  PERFORM customers.require_client_access();
  IF p_status IS NULL OR p_status NOT IN ('active','inactive') THEN RAISE EXCEPTION 'invalid_status' USING ERRCODE='22023'; END IF;
  IF matters.case_row(p_id) IS NULL THEN RAISE EXCEPTION 'not_found' USING ERRCODE='P0002'; END IF;
  UPDATE matters.cases SET status=p_status WHERE id=p_id AND status<>p_status;
  RETURN matters.case_row(p_id);
END;
$$;
