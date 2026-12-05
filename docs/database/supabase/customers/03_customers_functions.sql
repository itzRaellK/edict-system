-- Edict | schema customers | functions
-- Cadastro de leads por pagina do Comercial; edicao/inativacao exigem leads.manage; hard delete somente admin.

CREATE FUNCTION customers.require_channel(p_channel text,p_manage boolean)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
  IF p_channel IS NULL OR p_channel NOT IN ('external','online') THEN RAISE EXCEPTION 'invalid_channel' USING ERRCODE='22023'; END IF;
  IF NOT EXISTS(SELECT 1 FROM customers.channel_access a WHERE a.channel=p_channel AND (NOT p_manage OR a.can_manage)) THEN
    RAISE EXCEPTION 'permission_denied' USING ERRCODE='42501';
  END IF;
END;
$$;

CREATE FUNCTION customers.require_manager()
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
  IF NOT EXISTS(SELECT 1 FROM customers.session_permissions s WHERE s.code='leads.manage') THEN
    RAISE EXCEPTION 'permission_denied' USING ERRCODE='42501';
  END IF;
END;
$$;

CREATE FUNCTION customers.lead_row(p_id uuid)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
  SELECT to_jsonb(v) FROM customers.leads_overview v WHERE v.id=p_id;
$$;

CREATE FUNCTION customers.save_lead(p_id uuid,p_channel text,p_data jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE
  allowed text[]:=ARRAY['name','cpf','phone','address','neighborhood','city_id','city_name',
    'unit_id','matter_type_id','guide_id','situation_id','origin_id','notes'];
  limits jsonb:='{"name":120,"cpf":11,"phone":13,"address":200,"neighborhood":120,"city_name":120,"notes":3000}';
  entry record; previous customers.leads; data customers.leads; saved_id uuid;
BEGIN
  PERFORM customers.require_channel(p_channel,p_id IS NOT NULL);
  IF p_data IS NULL OR jsonb_typeof(p_data)<>'object' OR NOT p_data ?& allowed
     OR EXISTS(SELECT 1 FROM jsonb_object_keys(p_data) k WHERE NOT k=ANY(allowed)) THEN RAISE EXCEPTION 'invalid_fields' USING ERRCODE='22023'; END IF;
  FOR entry IN SELECT key,value FROM jsonb_each(p_data) LOOP
    IF jsonb_typeof(entry.value) NOT IN ('string','null') THEN RAISE EXCEPTION 'invalid_fields' USING ERRCODE='22023'; END IF;
    IF limits ? entry.key AND char_length(btrim(entry.value#>>'{}'))>(limits->>entry.key)::integer THEN RAISE EXCEPTION 'invalid_length' USING ERRCODE='22023'; END IF;
  END LOOP;
  data:=jsonb_populate_record(NULL::customers.leads,p_data);
  data.name:=btrim(data.name);data.cpf:=btrim(data.cpf);data.phone:=nullif(btrim(data.phone),'');
  data.address:=nullif(btrim(data.address),'');
  data.neighborhood:=nullif(btrim(data.neighborhood),'');data.city_name:=nullif(btrim(data.city_name),'');data.notes:=nullif(btrim(data.notes),'');
  IF nullif(data.name,'') IS NULL THEN RAISE EXCEPTION 'invalid_name' USING ERRCODE='22023'; END IF;
  IF data.cpf IS NULL OR data.cpf !~ '^[0-9]{11}$' THEN RAISE EXCEPTION 'invalid_cpf' USING ERRCODE='22023'; END IF;
  IF data.phone IS NOT NULL AND data.phone !~ '^[0-9]{10,13}$' THEN RAISE EXCEPTION 'invalid_phone' USING ERRCODE='22023'; END IF;
  IF data.city_id IS NOT NULL AND data.city_name IS NOT NULL THEN RAISE EXCEPTION 'invalid_city' USING ERRCODE='22023'; END IF;
  IF data.unit_id IS NULL OR data.matter_type_id IS NULL OR data.situation_id IS NULL THEN RAISE EXCEPTION 'required_references' USING ERRCODE='22023'; END IF;
  IF p_id IS NOT NULL THEN
    SELECT * INTO previous FROM customers.leads l WHERE l.id=p_id FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'not_found' USING ERRCODE='P0002'; END IF;
    IF previous.channel<>p_channel THEN RAISE EXCEPTION 'permission_denied' USING ERRCODE='42501'; END IF;
  END IF;
  -- Referencias novas precisam estar ativas; as ja gravadas continuam validas apos inativacao.
  IF data.unit_id IS DISTINCT FROM previous.unit_id AND NOT EXISTS(SELECT 1 FROM users.units t WHERE t.id=data.unit_id AND t.status='active') THEN RAISE EXCEPTION 'invalid_unit' USING ERRCODE='22023'; END IF;
  IF data.matter_type_id IS DISTINCT FROM previous.matter_type_id AND NOT EXISTS(SELECT 1 FROM matters.matter_types t JOIN matters.practice_areas a ON a.id=t.practice_area_id
    WHERE t.id=data.matter_type_id AND t.status='active' AND a.status='active') THEN RAISE EXCEPTION 'invalid_matter_type' USING ERRCODE='22023'; END IF;
  IF data.situation_id IS DISTINCT FROM previous.situation_id AND NOT EXISTS(SELECT 1 FROM customers.lead_situations t WHERE t.id=data.situation_id AND t.status='active') THEN RAISE EXCEPTION 'invalid_situation' USING ERRCODE='22023'; END IF;
  IF data.guide_id IS NOT NULL AND data.guide_id IS DISTINCT FROM previous.guide_id AND NOT EXISTS(SELECT 1 FROM customers.guides t WHERE t.id=data.guide_id AND t.status='active') THEN RAISE EXCEPTION 'invalid_guide' USING ERRCODE='22023'; END IF;
  IF data.city_id IS NOT NULL AND data.city_id IS DISTINCT FROM previous.city_id AND NOT EXISTS(SELECT 1 FROM geo.cities t WHERE t.id=data.city_id AND t.status='active') THEN RAISE EXCEPTION 'invalid_city' USING ERRCODE='22023'; END IF;
  IF data.origin_id IS NOT NULL AND data.origin_id IS DISTINCT FROM previous.origin_id AND NOT EXISTS(SELECT 1 FROM customers.origins t WHERE t.id=data.origin_id AND t.status='active') THEN RAISE EXCEPTION 'invalid_origin' USING ERRCODE='22023'; END IF;
  IF p_id IS NULL THEN
    INSERT INTO customers.leads(channel,name,cpf,phone,address,neighborhood,city_id,city_name,unit_id,matter_type_id,guide_id,situation_id,origin_id,notes)
    VALUES(p_channel,data.name,data.cpf,data.phone,data.address,data.neighborhood,data.city_id,data.city_name,
      data.unit_id,data.matter_type_id,data.guide_id,data.situation_id,data.origin_id,data.notes)
    RETURNING id INTO saved_id;
  ELSE
    UPDATE customers.leads SET name=data.name,cpf=data.cpf,phone=data.phone,address=data.address,
      neighborhood=data.neighborhood,city_id=data.city_id,city_name=data.city_name,unit_id=data.unit_id,matter_type_id=data.matter_type_id,
      guide_id=data.guide_id,situation_id=data.situation_id,origin_id=data.origin_id,notes=data.notes
    WHERE id=p_id RETURNING id INTO saved_id;
  END IF;
  RETURN customers.lead_row(saved_id);
END;
$$;

CREATE FUNCTION customers.set_lead_record_status(p_id uuid,p_status text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE previous customers.leads;
BEGIN
  IF p_status IS NULL OR p_status NOT IN ('active','inactive') THEN RAISE EXCEPTION 'invalid_status' USING ERRCODE='22023'; END IF;
  SELECT * INTO previous FROM customers.leads l WHERE l.id=p_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'not_found' USING ERRCODE='P0002'; END IF;
  PERFORM customers.require_channel(previous.channel,true);
  IF previous.status<>p_status THEN UPDATE customers.leads SET status=p_status WHERE id=p_id; END IF;
  RETURN customers.lead_row(p_id);
END;
$$;

CREATE FUNCTION customers.delete_lead(p_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
  IF NOT users.is_admin() THEN RAISE EXCEPTION 'permission_denied' USING ERRCODE='42501'; END IF;
  DELETE FROM customers.leads WHERE id=p_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'not_found' USING ERRCODE='P0002'; END IF;
END;
$$;

CREATE FUNCTION customers.catalog_row(p_catalog text,p_id uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
  IF p_catalog='guides' THEN RETURN (SELECT to_jsonb(v) FROM customers.guides_overview v WHERE v.id=p_id); END IF;
  IF p_catalog='lead_situations' THEN RETURN (SELECT to_jsonb(v) FROM customers.lead_situations_overview v WHERE v.id=p_id); END IF;
  RAISE EXCEPTION 'invalid_catalog' USING ERRCODE='22023';
END;
$$;

CREATE FUNCTION customers.save_catalog(p_catalog text,p_id uuid,p_data jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE allowed text[]; saved_id uuid; max_name integer:=CASE WHEN p_catalog='guides' THEN 120 ELSE 80 END;
BEGIN
  PERFORM customers.require_manager();
  allowed:=CASE p_catalog WHEN 'guides' THEN ARRAY['name','notes'] WHEN 'lead_situations' THEN ARRAY['name','sort_order'] END;
  IF allowed IS NULL THEN RAISE EXCEPTION 'invalid_catalog' USING ERRCODE='22023'; END IF;
  IF p_data IS NULL OR jsonb_typeof(p_data)<>'object' OR NOT p_data ?& allowed
     OR EXISTS(SELECT 1 FROM jsonb_object_keys(p_data) k WHERE NOT k=ANY(allowed)) THEN RAISE EXCEPTION 'invalid_fields' USING ERRCODE='22023'; END IF;
  IF jsonb_typeof(p_data->'name')<>'string' OR nullif(btrim(p_data->>'name'),'') IS NULL
     OR char_length(btrim(p_data->>'name'))>max_name THEN RAISE EXCEPTION 'invalid_name' USING ERRCODE='22023'; END IF;
  IF p_catalog='guides' THEN
    IF jsonb_typeof(p_data->'notes') NOT IN ('string','null') OR char_length(btrim(p_data->>'notes'))>3000 THEN RAISE EXCEPTION 'invalid_length' USING ERRCODE='22023'; END IF;
    IF p_id IS NULL THEN
      INSERT INTO customers.guides(name,notes) VALUES(btrim(p_data->>'name'),nullif(btrim(p_data->>'notes'),'')) RETURNING id INTO saved_id;
    ELSE
      UPDATE customers.guides SET name=btrim(p_data->>'name'),notes=nullif(btrim(p_data->>'notes'),'') WHERE id=p_id RETURNING id INTO saved_id;
    END IF;
  ELSE
    IF jsonb_typeof(p_data->'sort_order')<>'number' OR (p_data->>'sort_order') !~ '^-?[0-9]{1,6}$' THEN RAISE EXCEPTION 'invalid_sort_order' USING ERRCODE='22023'; END IF;
    IF p_id IS NULL THEN
      INSERT INTO customers.lead_situations(name,sort_order) VALUES(btrim(p_data->>'name'),(p_data->>'sort_order')::integer) RETURNING id INTO saved_id;
    ELSE
      UPDATE customers.lead_situations SET name=btrim(p_data->>'name'),sort_order=(p_data->>'sort_order')::integer WHERE id=p_id RETURNING id INTO saved_id;
    END IF;
  END IF;
  IF saved_id IS NULL THEN RAISE EXCEPTION 'not_found' USING ERRCODE='P0002'; END IF;
  RETURN customers.catalog_row(p_catalog,saved_id);
END;
$$;

CREATE FUNCTION customers.set_catalog_status(p_catalog text,p_id uuid,p_status text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE changed integer;
BEGIN
  PERFORM customers.require_manager();
  IF p_status IS NULL OR p_status NOT IN ('active','inactive') THEN RAISE EXCEPTION 'invalid_status' USING ERRCODE='22023'; END IF;
  IF p_catalog='guides' THEN UPDATE customers.guides SET status=p_status WHERE id=p_id AND status<>p_status;
  ELSIF p_catalog='lead_situations' THEN UPDATE customers.lead_situations SET status=p_status WHERE id=p_id AND status<>p_status;
  ELSE RAISE EXCEPTION 'invalid_catalog' USING ERRCODE='22023'; END IF;
  GET DIAGNOSTICS changed=ROW_COUNT;
  IF changed=0 AND customers.catalog_row(p_catalog,p_id) IS NULL THEN RAISE EXCEPTION 'not_found' USING ERRCODE='P0002'; END IF;
  RETURN customers.catalog_row(p_catalog,p_id);
END;
$$;

CREATE FUNCTION customers.delete_catalog(p_catalog text,p_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE changed integer;
BEGIN
  IF NOT users.is_admin() THEN RAISE EXCEPTION 'permission_denied' USING ERRCODE='42501'; END IF;
  IF p_catalog='guides' THEN DELETE FROM customers.guides WHERE id=p_id;
  ELSIF p_catalog='lead_situations' THEN DELETE FROM customers.lead_situations WHERE id=p_id;
  ELSE RAISE EXCEPTION 'invalid_catalog' USING ERRCODE='22023'; END IF;
  GET DIAGNOSTICS changed=ROW_COUNT;
  IF changed=0 THEN RAISE EXCEPTION 'not_found' USING ERRCODE='P0002'; END IF;
END;
$$;

CREATE FUNCTION customers.guard_hard_delete()
RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN
  IF NOT users.is_admin() THEN RAISE EXCEPTION 'permission_denied' USING ERRCODE='42501'; END IF;
  RETURN OLD;
END;
$$;

-- Eventos sem dados pessoais: somente tipo, autor, origem e identificador.
CREATE FUNCTION customers.log_change()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE actor uuid:=users.current_actor_id(); kind text; target uuid;
BEGIN
  IF TG_OP='DELETE' THEN kind:='deleted';target:=OLD.id;
  ELSIF TG_OP='INSERT' THEN kind:='created';target:=NEW.id;
  ELSE target:=NEW.id;kind:=CASE WHEN OLD.status IS DISTINCT FROM NEW.status THEN CASE WHEN NEW.status='inactive' THEN 'inactivated' ELSE 'reactivated' END ELSE 'updated' END; END IF;
  INSERT INTO audit.events(event_type,actor_id,source_schema,source_table,record_id,notes)
  VALUES(kind,coalesce(actor::text,'system'),TG_TABLE_SCHEMA,TG_TABLE_NAME,target::text,'Movimentacao em customers: '||kind||'. Dados pessoais nao registrados.');
  IF TG_OP='DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END;
$$;

-- Clientes: qualquer usuario ativo cadastra, edita e inativa; somente admin reativa (ve inativos) e exclui.
CREATE FUNCTION customers.require_client_access()
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
  IF NOT (SELECT allowed FROM customers.client_access) THEN RAISE EXCEPTION 'permission_denied' USING ERRCODE='42501'; END IF;
END;
$$;

CREATE FUNCTION customers.client_row(p_id uuid)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
  SELECT to_jsonb(v) FROM customers.clients_overview v WHERE v.id=p_id;
$$;

-- p_data traz todos os campos editaveis; lead_id so e aceito na criacao (conversao de um lead visivel).
CREATE FUNCTION customers.save_client(p_id uuid,p_data jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE
  allowed text[]:=ARRAY['person_type','name','document','identity_number','phone','postal_code','address','neighborhood',
    'city_id','city_name','state_id','unit_id','origin_id','notes','lead_id'];
  limits jsonb:='{"name":160,"document":14,"identity_number":20,"phone":13,"postal_code":8,"address":200,"neighborhood":120,"city_name":120,"notes":3000}';
  entry record; previous customers.clients; data customers.clients; saved_id uuid; document_pattern text;
BEGIN
  PERFORM customers.require_client_access();
  IF p_data IS NULL OR jsonb_typeof(p_data)<>'object' OR NOT p_data ?& allowed
     OR EXISTS(SELECT 1 FROM jsonb_object_keys(p_data) k WHERE NOT k=ANY(allowed)) THEN RAISE EXCEPTION 'invalid_fields' USING ERRCODE='22023'; END IF;
  FOR entry IN SELECT key,value FROM jsonb_each(p_data) LOOP
    IF jsonb_typeof(entry.value) NOT IN ('string','null') THEN RAISE EXCEPTION 'invalid_fields' USING ERRCODE='22023'; END IF;
    IF limits ? entry.key AND char_length(btrim(entry.value#>>'{}'))>(limits->>entry.key)::integer THEN RAISE EXCEPTION 'invalid_length' USING ERRCODE='22023'; END IF;
  END LOOP;
  data:=jsonb_populate_record(NULL::customers.clients,p_data);
  data.name:=btrim(data.name);data.document:=btrim(data.document);data.identity_number:=nullif(btrim(data.identity_number),'');
  data.phone:=nullif(btrim(data.phone),'');data.postal_code:=nullif(btrim(data.postal_code),'');data.address:=nullif(btrim(data.address),'');
  data.neighborhood:=nullif(btrim(data.neighborhood),'');data.city_name:=nullif(btrim(data.city_name),'');data.notes:=nullif(btrim(data.notes),'');
  IF data.person_type IS NULL OR data.person_type NOT IN ('individual','company') THEN RAISE EXCEPTION 'invalid_person_type' USING ERRCODE='22023'; END IF;
  IF nullif(data.name,'') IS NULL THEN RAISE EXCEPTION 'invalid_name' USING ERRCODE='22023'; END IF;
  document_pattern:=CASE data.person_type WHEN 'company' THEN '^[0-9]{14}$' ELSE '^[0-9]{11}$' END;
  IF data.document IS NULL OR data.document !~ document_pattern THEN RAISE EXCEPTION 'invalid_document' USING ERRCODE='22023'; END IF;
  IF data.person_type='company' THEN data.identity_number:=NULL; END IF;
  IF data.phone IS NOT NULL AND data.phone !~ '^[0-9]{10,13}$' THEN RAISE EXCEPTION 'invalid_phone' USING ERRCODE='22023'; END IF;
  IF data.postal_code IS NOT NULL AND data.postal_code !~ '^[0-9]{8}$' THEN RAISE EXCEPTION 'invalid_postal_code' USING ERRCODE='22023'; END IF;
  IF data.city_id IS NOT NULL AND (data.city_name IS NOT NULL OR data.state_id IS NOT NULL) THEN RAISE EXCEPTION 'invalid_city' USING ERRCODE='22023'; END IF;
  IF data.unit_id IS NULL THEN RAISE EXCEPTION 'required_references' USING ERRCODE='22023'; END IF;
  IF p_id IS NOT NULL THEN
    SELECT * INTO previous FROM customers.clients c WHERE c.id=p_id FOR UPDATE;
    IF NOT FOUND OR customers.client_row(p_id) IS NULL THEN RAISE EXCEPTION 'not_found' USING ERRCODE='P0002'; END IF;
    -- O vinculo com o lead de origem nao muda depois da criacao.
    data.lead_id:=previous.lead_id;
  ELSIF data.lead_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM customers.leads_overview l WHERE l.id=data.lead_id AND l.status='active') THEN
    RAISE EXCEPTION 'invalid_lead' USING ERRCODE='22023';
  END IF;
  IF data.unit_id IS DISTINCT FROM previous.unit_id AND NOT EXISTS(SELECT 1 FROM users.units t WHERE t.id=data.unit_id AND t.status='active') THEN RAISE EXCEPTION 'invalid_unit' USING ERRCODE='22023'; END IF;
  IF data.origin_id IS NOT NULL AND data.origin_id IS DISTINCT FROM previous.origin_id AND NOT EXISTS(SELECT 1 FROM customers.origins t WHERE t.id=data.origin_id AND t.status='active') THEN RAISE EXCEPTION 'invalid_origin' USING ERRCODE='22023'; END IF;
  IF data.city_id IS NOT NULL AND data.city_id IS DISTINCT FROM previous.city_id AND NOT EXISTS(SELECT 1 FROM geo.cities t WHERE t.id=data.city_id AND t.status='active') THEN RAISE EXCEPTION 'invalid_city' USING ERRCODE='22023'; END IF;
  IF data.state_id IS NOT NULL AND data.state_id IS DISTINCT FROM previous.state_id AND NOT EXISTS(SELECT 1 FROM geo.states t WHERE t.id=data.state_id AND t.status='active') THEN RAISE EXCEPTION 'invalid_state' USING ERRCODE='22023'; END IF;
  IF p_id IS NULL THEN
    INSERT INTO customers.clients(person_type,name,document,identity_number,phone,postal_code,address,neighborhood,city_id,city_name,state_id,unit_id,origin_id,lead_id,notes)
    VALUES(data.person_type,data.name,data.document,data.identity_number,data.phone,data.postal_code,data.address,data.neighborhood,
      data.city_id,data.city_name,data.state_id,data.unit_id,data.origin_id,data.lead_id,data.notes)
    RETURNING id INTO saved_id;
  ELSE
    UPDATE customers.clients SET person_type=data.person_type,name=data.name,document=data.document,identity_number=data.identity_number,
      phone=data.phone,postal_code=data.postal_code,address=data.address,neighborhood=data.neighborhood,city_id=data.city_id,
      city_name=data.city_name,state_id=data.state_id,unit_id=data.unit_id,origin_id=data.origin_id,notes=data.notes
    WHERE id=p_id RETURNING id INTO saved_id;
  END IF;
  RETURN customers.client_row(saved_id);
END;
$$;

-- Retorna NULL quando a linha deixa de ser visivel para a sessao (inativada por quem nao e admin).
CREATE FUNCTION customers.set_client_status(p_id uuid,p_status text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
  PERFORM customers.require_client_access();
  IF p_status IS NULL OR p_status NOT IN ('active','inactive') THEN RAISE EXCEPTION 'invalid_status' USING ERRCODE='22023'; END IF;
  IF customers.client_row(p_id) IS NULL THEN RAISE EXCEPTION 'not_found' USING ERRCODE='P0002'; END IF;
  UPDATE customers.clients SET status=p_status WHERE id=p_id AND status<>p_status;
  RETURN customers.client_row(p_id);
END;
$$;

CREATE FUNCTION customers.delete_client(p_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
  IF NOT users.is_admin() THEN RAISE EXCEPTION 'permission_denied' USING ERRCODE='42501'; END IF;
  DELETE FROM customers.clients WHERE id=p_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'not_found' USING ERRCODE='P0002'; END IF;
END;
$$;

-- Origens: gestao por settings.manage/admin.
CREATE FUNCTION customers.origin_row(p_id uuid)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
  SELECT to_jsonb(v) FROM customers.origins_overview v WHERE v.id=p_id;
$$;

CREATE FUNCTION customers.save_origin(p_id uuid,p_data jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE saved_id uuid; owner uuid; previous_owner uuid;
BEGIN
  IF NOT users.can_manage_settings() THEN RAISE EXCEPTION 'permission_denied' USING ERRCODE='42501'; END IF;
  IF p_data IS NULL OR jsonb_typeof(p_data)<>'object' OR NOT p_data ?& ARRAY['name','user_id','description']
     OR EXISTS(SELECT 1 FROM jsonb_object_keys(p_data) k WHERE k NOT IN ('name','user_id','description')) THEN RAISE EXCEPTION 'invalid_fields' USING ERRCODE='22023'; END IF;
  IF jsonb_typeof(p_data->'name')<>'string' OR nullif(btrim(p_data->>'name'),'') IS NULL OR char_length(btrim(p_data->>'name'))>120 THEN RAISE EXCEPTION 'invalid_name' USING ERRCODE='22023'; END IF;
  IF jsonb_typeof(p_data->'description') NOT IN ('string','null') OR char_length(btrim(p_data->>'description'))>3000 THEN RAISE EXCEPTION 'invalid_length' USING ERRCODE='22023'; END IF;
  IF jsonb_typeof(p_data->'user_id') NOT IN ('string','null') THEN RAISE EXCEPTION 'invalid_fields' USING ERRCODE='22023'; END IF;
  owner:=(p_data->>'user_id')::uuid;
  IF p_id IS NOT NULL THEN SELECT user_id INTO previous_owner FROM customers.origins WHERE id=p_id FOR UPDATE; END IF;
  IF owner IS NOT NULL AND owner IS DISTINCT FROM previous_owner AND NOT EXISTS(SELECT 1 FROM users.users u WHERE u.id=owner AND u.status='active') THEN RAISE EXCEPTION 'invalid_user' USING ERRCODE='22023'; END IF;
  IF p_id IS NULL THEN
    INSERT INTO customers.origins(name,user_id,description) VALUES(btrim(p_data->>'name'),owner,nullif(btrim(p_data->>'description'),'')) RETURNING id INTO saved_id;
  ELSE
    UPDATE customers.origins SET name=btrim(p_data->>'name'),user_id=owner,description=nullif(btrim(p_data->>'description'),'') WHERE id=p_id RETURNING id INTO saved_id;
  END IF;
  IF saved_id IS NULL THEN RAISE EXCEPTION 'not_found' USING ERRCODE='P0002'; END IF;
  RETURN customers.origin_row(saved_id);
END;
$$;

CREATE FUNCTION customers.set_origin_status(p_id uuid,p_status text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
  IF NOT users.can_manage_settings() THEN RAISE EXCEPTION 'permission_denied' USING ERRCODE='42501'; END IF;
  IF p_status IS NULL OR p_status NOT IN ('active','inactive') THEN RAISE EXCEPTION 'invalid_status' USING ERRCODE='22023'; END IF;
  IF customers.origin_row(p_id) IS NULL THEN RAISE EXCEPTION 'not_found' USING ERRCODE='P0002'; END IF;
  UPDATE customers.origins SET status=p_status WHERE id=p_id AND status<>p_status;
  RETURN customers.origin_row(p_id);
END;
$$;

CREATE FUNCTION customers.delete_origin(p_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
  IF NOT users.is_admin() THEN RAISE EXCEPTION 'permission_denied' USING ERRCODE='42501'; END IF;
  DELETE FROM customers.origins WHERE id=p_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'not_found' USING ERRCODE='P0002'; END IF;
END;
$$;

-- CEP do cliente: cidade oficial pelo IBGE devolvido pelo ViaCEP, para qualquer usuario ativo; nao importa CEPs.
CREATE FUNCTION customers.resolve_postal_city(p_ibge_code text,p_state text)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
  PERFORM customers.require_client_access();
  IF p_ibge_code IS NULL OR p_ibge_code !~ '^[0-9]{7}$' OR p_state IS NULL OR p_state !~ '^[A-Z]{2}$' THEN
    RAISE EXCEPTION 'invalid_city' USING ERRCODE='22023';
  END IF;
  RETURN (SELECT jsonb_build_object('id',c.id,'name',c.name||' - '||s.abbreviation)
    FROM geo.cities c JOIN geo.states s ON s.id=c.state_id
    WHERE c.ibge_code=p_ibge_code AND s.abbreviation=p_state AND c.status='active' AND s.status='active');
END;
$$;
