-- Gestao administrativa users.users aplicada e conferida em 02/12/2026.
-- Next | schema users | functions
-- Scripts de criacao para schema novo; nao sao migrations.
-- Aplicado e conferido no Supabase PostgreSQL 17.12 em 2026-11-30T15:16:14.206078Z.
-- Escopo observado: somente users; sem dados pessoais nestes arquivos.
-- Ordem de instalacao e dependencias: readme.md.
-- RPC do proprio perfil e privilegios conferidos em 2026-11-30T18:01:32.969716Z.

CREATE FUNCTION users.current_actor_id()
RETURNS uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
  SELECT u.id
  FROM users.users AS u
  WHERE u.auth_user_id = auth.uid()
    AND u.status = 'active';
$$;

CREATE FUNCTION users.is_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM users.users AS u
    JOIN users.roles AS r ON r.id = u.role_id
    WHERE u.auth_user_id = auth.uid()
      AND u.status = 'active'
      AND r.status = 'active'
      AND r.code = 'admin'
  );
$$;

CREATE FUNCTION users.set_record_metadata()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog
AS $$
DECLARE
  actor_id uuid := users.current_actor_id();
  operation_time timestamptz := clock_timestamp();
BEGIN
  IF TG_OP = 'INSERT' THEN
    NEW.created_at := operation_time;
    NEW.created_by := actor_id;
  ELSE
    NEW.created_at := OLD.created_at;
    NEW.created_by := OLD.created_by;
  END IF;

  NEW.updated_at := operation_time;
  NEW.updated_by := actor_id;

  IF NEW.status = 'active' THEN
    NEW.inactivated_at := NULL;
    NEW.inactivated_by := NULL;
  ELSIF NEW.status = 'inactive' THEN
    IF TG_OP = 'INSERT' THEN
      NEW.inactivated_at := operation_time;
      NEW.inactivated_by := actor_id;
    ELSIF OLD.status IS DISTINCT FROM NEW.status THEN
      NEW.inactivated_at := operation_time;
      NEW.inactivated_by := actor_id;
    ELSE
      NEW.inactivated_at := OLD.inactivated_at;
      NEW.inactivated_by := OLD.inactivated_by;
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

-- Contexto da propria sessao; sem parametro de identidade ou dados financeiros.
CREATE FUNCTION users.get_my_profile()
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
  SELECT jsonb_build_object(
    'id', u.id,
    'name', u.name,
    'unit', jsonb_build_object('id', un.id, 'name', un.name),
    'sector', jsonb_build_object('id', s.id, 'name', s.name),
    'role', jsonb_build_object('id', r.id, 'code', r.code, 'name', r.name),
    'isAdmin', r.code = 'admin',
    'permissions', COALESCE((
      SELECT jsonb_agg(p.code ORDER BY p.code)
      FROM users.role_permissions AS rp
      JOIN users.permissions AS p ON p.id = rp.permission_id
      WHERE rp.role_id = r.id AND rp.status = 'active' AND p.status = 'active'
    ), '[]'::jsonb)
  )
  FROM users.users AS u
  JOIN users.roles AS r ON r.id = u.role_id
  JOIN users.units AS un ON un.id = u.unit_id
  JOIN users.sectors AS s ON s.id = u.sector_id
  WHERE u.auth_user_id = auth.uid()
    AND u.status = 'active'
    AND r.status = 'active';
$$;

-- BEGIN USER MANAGEMENT
-- Gestao de usuarios. Tabelas privadas; somente RPCs administrativas delimitadas.
CREATE FUNCTION users.can_manage_settings()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT EXISTS(SELECT 1 FROM users.users u JOIN users.roles r ON r.id=u.role_id AND r.status='active'
 WHERE u.auth_user_id=auth.uid() AND u.status='active' AND (r.code='admin' OR EXISTS(
 SELECT 1 FROM users.role_permissions rp JOIN users.permissions p ON p.id=rp.permission_id
 WHERE rp.role_id=r.id AND rp.status='active' AND p.status='active' AND p.code='settings.manage')));
$$;

CREATE FUNCTION users.require_user_admin()
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
  IF NOT users.can_manage_settings() THEN RAISE EXCEPTION 'permission_denied' USING ERRCODE='42501'; END IF;
END;
$$;

CREATE FUNCTION users.list_users(p_after uuid DEFAULT NULL,p_filters jsonb DEFAULT '{}'::jsonb)
RETURNS SETOF users.user_overview
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE item record;
BEGIN
  PERFORM users.require_user_admin();
  IF p_filters IS NULL OR jsonb_typeof(p_filters)<>'object' THEN
    RAISE EXCEPTION 'invalid_filters' USING ERRCODE='22023';
  END IF;
  FOR item IN SELECT key,value FROM jsonb_each(p_filters) LOOP
    IF item.key NOT IN ('name','status','unit','sector','role')
       OR jsonb_typeof(item.value) NOT IN ('string','null')
       OR char_length(item.value#>>'{}')>120 THEN
      RAISE EXCEPTION 'invalid_filters' USING ERRCODE='22023';
    END IF;
    IF item.key IN ('unit','sector','role') AND item.value<>'null'::jsonb THEN
      PERFORM (item.value#>>'{}')::uuid;
    END IF;
  END LOOP;
  IF p_filters ? 'status' AND p_filters->>'status' NOT IN ('active','inactive') THEN
    RAISE EXCEPTION 'invalid_status' USING ERRCODE='22023';
  END IF;
  RETURN QUERY SELECT v.* FROM users.user_overview v
  WHERE (p_after IS NULL OR v.id>p_after)
    AND (NOT p_filters ? 'name' OR v.name IS NOT DISTINCT FROM p_filters->>'name')
    AND (NOT p_filters ? 'status' OR v.status IS NOT DISTINCT FROM p_filters->>'status')
    AND (NOT p_filters ? 'unit' OR v.unit->>'id' IS NOT DISTINCT FROM p_filters->>'unit')
    AND (NOT p_filters ? 'sector' OR v.sector->>'id' IS NOT DISTINCT FROM p_filters->>'sector')
    AND (NOT p_filters ? 'role' OR v.role->>'id' IS NOT DISTINCT FROM p_filters->>'role')
  ORDER BY v.id LIMIT 100;
END;
$$;

CREATE FUNCTION users.user_options(p_field text,p_search text DEFAULT '',p_offset integer DEFAULT 0,p_purpose text DEFAULT 'filter')
RETURNS TABLE(value text,label text)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
  PERFORM users.require_user_admin();
  IF p_field IS NULL OR p_field NOT IN ('name','status','unit','sector','role','contract_type','job_position','city')
     OR p_search IS NULL OR char_length(p_search)>120 OR p_offset IS NULL OR p_offset<0 OR p_offset>2147483627
     OR p_purpose IS NULL OR p_purpose NOT IN ('filter','form')
     OR (p_purpose='filter' AND p_field IN ('contract_type','job_position','city'))
     OR (p_purpose='form' AND p_field IN ('name','status')) THEN
    RAISE EXCEPTION 'invalid_options' USING ERRCODE='22023';
  END IF;
  IF p_purpose='filter' THEN
    RETURN QUERY
    SELECT DISTINCT candidate.value::text COLLATE "C",candidate.label::text COLLATE "C"
    FROM users.user_overview v
    CROSS JOIN LATERAL (
      SELECT CASE p_field WHEN 'name' THEN v.name WHEN 'status' THEN v.status
                  WHEN 'unit' THEN v.unit->>'id' WHEN 'sector' THEN v.sector->>'id' WHEN 'role' THEN v.role->>'id' END AS value,
             CASE p_field WHEN 'name' THEN v.name WHEN 'status' THEN CASE v.status WHEN 'active' THEN 'Ativo' ELSE 'Inativo' END
                  WHEN 'unit' THEN v.unit->>'name' WHEN 'sector' THEN v.sector->>'name' WHEN 'role' THEN v.role->>'name' END AS label
    ) candidate
    WHERE candidate.value IS NOT NULL AND (strpos(lower(candidate.label),lower(p_search))>0 OR strpos(lower(candidate.value),lower(p_search))>0)
    ORDER BY 2,1 LIMIT 20 OFFSET p_offset;
  ELSE
    RETURN QUERY
    SELECT catalog.id::text,catalog.name::text FROM (
      SELECT u.id,u.name FROM users.units u WHERE p_field='unit' AND u.status='active'
      UNION ALL SELECT s.id,s.name FROM users.sectors s WHERE p_field='sector' AND s.status='active'
      UNION ALL SELECT r.id,r.name FROM users.roles r WHERE p_field='role' AND r.status='active' AND (r.code<>'admin' OR users.is_admin())
      UNION ALL SELECT c.id,c.name FROM users.contract_types c WHERE p_field='contract_type' AND c.status='active'
      UNION ALL SELECT j.id,j.name FROM users.job_positions j WHERE p_field='job_position' AND j.status='active'
      UNION ALL SELECT c.id,c.name||' - '||s.abbreviation FROM geo.cities c JOIN geo.states s ON s.id=c.state_id
        WHERE p_field='city' AND c.status='active' AND s.status='active'
    ) catalog
    WHERE strpos(lower(catalog.name),lower(p_search))>0
    ORDER BY catalog.name COLLATE "C",catalog.id LIMIT 20 OFFSET p_offset;
  END IF;
END;
$$;

-- Projecao interna usada somente apos autorizacao do chamador.
CREATE FUNCTION users.managed_user_row(p_id uuid)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
  SELECT to_jsonb(v) FROM users.user_overview v WHERE v.id=p_id;
$$;

CREATE FUNCTION users.get_user(p_id uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE result jsonb;
BEGIN
  PERFORM users.require_user_admin();
  SELECT jsonb_build_object('row',users.managed_user_row(u.id),
    'fields',jsonb_build_object('name',u.name,'cpf',u.cpf,'corporate_email',u.corporate_email,
      'unit_id',u.unit_id,'sector_id',u.sector_id,'role_id',u.role_id,
      'is_unit_manager',u.is_unit_manager,'is_sector_leader',u.is_sector_leader))
  INTO result FROM users.users u WHERE u.id=p_id;
  IF result IS NULL THEN RAISE EXCEPTION 'not_found' USING ERRCODE='P0002'; END IF;
  RETURN result;
END;
$$;

-- Hard delete somente nas origens com auditoria transacional implementada.
CREATE FUNCTION users.guard_hard_delete()
RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN
  IF NOT users.is_admin() THEN RAISE EXCEPTION 'permission_denied' USING ERRCODE='42501'; END IF;
  IF TG_TABLE_SCHEMA='users' AND TG_TABLE_NAME IN ('users','units','sectors','roles','contract_types','job_positions') THEN RETURN OLD; END IF;
  RAISE EXCEPTION 'Hard delete bloqueado: integracao com audit ainda nao implementada.' USING ERRCODE='55000';
END;
$$;

CREATE FUNCTION users.log_user_change()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE actor uuid:=users.current_actor_id(); kind text; target uuid;
BEGIN
  IF actor IS NOT NULL THEN PERFORM set_config('next.users_actor',actor::text,true);
  ELSE actor:=nullif(current_setting('next.users_actor',true),'')::uuid; END IF;
  IF TG_OP='INSERT' THEN kind:='created';target:=NEW.id;
  ELSIF TG_OP='DELETE' THEN kind:='deleted';target:=OLD.id;
  ELSE target:=NEW.id;kind:=CASE WHEN OLD.status IS DISTINCT FROM NEW.status
    THEN CASE WHEN NEW.status='inactive' THEN 'inactivated' ELSE 'reactivated' END ELSE 'updated' END; END IF;
  INSERT INTO audit.events(event_type,actor_id,source_schema,source_table,record_id,notes)
  VALUES(kind,coalesce(actor::text,'system'),'users','users',target::text,
    'Movimentacao de usuario: '||kind||'. Dados pessoais nao registrados.');
  IF TG_OP='DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END;
$$;

CREATE FUNCTION users.protect_last_admin()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE loses_access boolean:=TG_OP='DELETE';
BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended('next.users.management',0));
  IF TG_OP='UPDATE' THEN
    loses_access:=NEW.status<>'active' OR NEW.auth_user_id IS NULL OR NOT EXISTS (
      SELECT 1 FROM users.roles r WHERE r.id=NEW.role_id AND r.code='admin' AND r.status='active');
  END IF;
  IF loses_access AND OLD.status='active' AND OLD.auth_user_id IS NOT NULL
     AND EXISTS(SELECT 1 FROM users.roles r WHERE r.id=OLD.role_id AND r.code='admin' AND r.status='active')
     AND NOT EXISTS(SELECT 1 FROM users.users u JOIN users.roles r ON r.id=u.role_id
       WHERE u.id<>OLD.id AND u.status='active' AND u.auth_user_id IS NOT NULL AND r.code='admin' AND r.status='active') THEN
    RAISE EXCEPTION 'last_admin' USING ERRCODE='P0001';
  END IF;
  IF TG_OP='DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END;
$$;

CREATE FUNCTION users.save_user(p_id uuid,p_data jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE
  allowed text[]:=ARRAY['name','cpf','corporate_email','unit_id','sector_id','role_id','is_unit_manager','is_sector_leader'];
  entry record; previous users.users; data users.users; saved_id uuid;
BEGIN
  PERFORM users.require_user_admin();
  PERFORM pg_advisory_xact_lock(hashtextextended('next.users.management',0));
  PERFORM users.require_user_admin(); -- Revalidar apos esperar por outra alteracao administrativa.
  IF p_data IS NULL OR jsonb_typeof(p_data)<>'object' OR NOT p_data ?& allowed
     OR EXISTS(SELECT 1 FROM jsonb_object_keys(p_data) k WHERE NOT k=ANY(allowed)) THEN
    RAISE EXCEPTION 'invalid_fields' USING ERRCODE='22023';
  END IF;
  FOR entry IN SELECT key,value FROM jsonb_each(p_data) LOOP
    IF entry.key IN ('is_unit_manager','is_sector_leader') THEN
      IF jsonb_typeof(entry.value)<>'boolean' THEN RAISE EXCEPTION 'invalid_boolean' USING ERRCODE='22023'; END IF;
    ELSIF jsonb_typeof(entry.value) NOT IN ('string','null') OR char_length(entry.value#>>'{}')>4096 THEN
      RAISE EXCEPTION 'invalid_text' USING ERRCODE='22023';
    END IF;
  END LOOP;
  IF nullif(btrim(p_data->>'name'),'') IS NULL OR char_length(btrim(p_data->>'name'))>120 THEN
    RAISE EXCEPTION 'invalid_name' USING ERRCODE='22023';
  END IF;
  FOR entry IN SELECT key,value FROM jsonb_each_text(p_data) WHERE key='corporate_email' LOOP
    IF nullif(btrim(entry.value),'') IS NOT NULL AND (char_length(entry.value)>320 OR entry.value !~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$') THEN
      RAISE EXCEPTION 'invalid_email' USING ERRCODE='22023';
    END IF;
  END LOOP;
  data:=jsonb_populate_record(NULL::users.users,p_data);
  data.name:=btrim(data.name);
  data.corporate_email:=nullif(btrim(data.corporate_email),'');
  IF p_id IS NOT NULL THEN
    SELECT * INTO previous FROM users.users u WHERE u.id=p_id FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'not_found' USING ERRCODE='P0002'; END IF;
    IF previous.auth_user_id IS NOT NULL AND NOT EXISTS (
      SELECT 1 FROM auth.users a WHERE a.id=previous.auth_user_id AND lower(a.email)=lower(data.corporate_email)) THEN
      RAISE EXCEPTION 'email_mismatch' USING ERRCODE='P0001';
    END IF;
  END IF;
  IF NOT users.is_admin() AND (EXISTS(SELECT 1 FROM users.roles r WHERE r.id=data.role_id AND r.code='admin') OR EXISTS(SELECT 1 FROM users.roles r WHERE r.id=previous.role_id AND r.code='admin')) THEN RAISE EXCEPTION 'permission_denied' USING ERRCODE='42501'; END IF;
  IF (p_id IS NULL OR previous.status='active') AND (data.unit_id IS NULL OR data.sector_id IS NULL OR data.role_id IS NULL) THEN
    RAISE EXCEPTION 'required_references' USING ERRCODE='22023';
  END IF;
  IF data.unit_id IS NOT NULL AND data.unit_id IS DISTINCT FROM previous.unit_id AND NOT EXISTS (SELECT 1 FROM users.units t WHERE t.id=data.unit_id AND t.status='active') THEN RAISE EXCEPTION 'invalid_unit' USING ERRCODE='22023'; END IF;
  IF data.sector_id IS NOT NULL AND data.sector_id IS DISTINCT FROM previous.sector_id AND NOT EXISTS (SELECT 1 FROM users.sectors t WHERE t.id=data.sector_id AND t.status='active') THEN RAISE EXCEPTION 'invalid_sector' USING ERRCODE='22023'; END IF;
  IF data.role_id IS NOT NULL AND data.role_id IS DISTINCT FROM previous.role_id AND NOT EXISTS (SELECT 1 FROM users.roles t WHERE t.id=data.role_id AND t.status='active') THEN RAISE EXCEPTION 'invalid_role' USING ERRCODE='22023'; END IF;
  IF p_id IS NULL THEN
    INSERT INTO users.users(name,cpf,corporate_email,unit_id,sector_id,role_id,is_unit_manager,is_sector_leader)
    VALUES(data.name,data.cpf,data.corporate_email,data.unit_id,data.sector_id,data.role_id,data.is_unit_manager,data.is_sector_leader)
    RETURNING id INTO saved_id;
  ELSE
    -- Configuracoes administra o cadastro inicial; demais colunas pertencem ao fluxo de RH.
    UPDATE users.users SET name=data.name,cpf=data.cpf,corporate_email=data.corporate_email,
      unit_id=data.unit_id,sector_id=data.sector_id,role_id=data.role_id,
      is_unit_manager=data.is_unit_manager,is_sector_leader=data.is_sector_leader
    WHERE id=p_id RETURNING id INTO saved_id;
  END IF;
  RETURN users.managed_user_row(saved_id);
END;
$$;

CREATE FUNCTION users.set_user_status(p_id uuid,p_status text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE previous users.users;
BEGIN
  PERFORM users.require_user_admin();
  PERFORM pg_advisory_xact_lock(hashtextextended('next.users.management',0));
  PERFORM users.require_user_admin(); -- Revalidar apos esperar por outra alteracao administrativa.
  IF p_status IS NULL OR p_status NOT IN ('active','inactive') THEN RAISE EXCEPTION 'invalid_status' USING ERRCODE='22023'; END IF;
  SELECT * INTO previous FROM users.users u WHERE u.id=p_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'not_found' USING ERRCODE='P0002'; END IF;
  IF NOT users.is_admin() AND EXISTS(SELECT 1 FROM users.roles r WHERE r.id=previous.role_id AND r.code='admin') THEN RAISE EXCEPTION 'permission_denied' USING ERRCODE='42501'; END IF;
  IF previous.status=p_status THEN RETURN users.managed_user_row(p_id); END IF;
  IF p_status='active' AND NOT EXISTS (
    SELECT 1 FROM users.units un JOIN users.sectors s ON s.id=previous.sector_id JOIN users.roles r ON r.id=previous.role_id
    WHERE un.id=previous.unit_id AND un.status='active' AND s.status='active' AND r.status='active') THEN
    RAISE EXCEPTION 'required_references' USING ERRCODE='22023';
  END IF;
  UPDATE users.users SET status=p_status WHERE id=p_id;
  RETURN users.managed_user_row(p_id);
END;
$$;

CREATE FUNCTION users.delete_user(p_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
  IF NOT users.is_admin() THEN RAISE EXCEPTION 'permission_denied' USING ERRCODE='42501'; END IF;
  PERFORM users.require_user_admin();
  PERFORM pg_advisory_xact_lock(hashtextextended('next.users.management',0));
  PERFORM users.require_user_admin(); -- Revalidar apos esperar por outra alteracao administrativa.
  DELETE FROM users.users WHERE id=p_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'not_found' USING ERRCODE='P0002'; END IF;
END;
$$;

-- Consulta de cidade oficial pelo IBGE recebido do ViaCEP; nao importa CEPs.
CREATE FUNCTION users.resolve_postal_city(p_ibge_code text,p_state text)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
  PERFORM users.require_user_admin();
  IF p_ibge_code IS NULL OR p_ibge_code !~ '^[0-9]{7}$' OR p_state IS NULL OR p_state !~ '^[A-Z]{2}$' THEN
    RAISE EXCEPTION 'invalid_city' USING ERRCODE='22023';
  END IF;
  RETURN (SELECT jsonb_build_object('id',c.id,'name',c.name||' - '||s.abbreviation)
    FROM geo.cities c JOIN geo.states s ON s.id=c.state_id
    WHERE c.ibge_code=p_ibge_code AND s.abbreviation=p_state AND c.status='active' AND s.status='active');
END;
$$;


-- Contexto da Nav. Somente o executor autenticado pode fornecer a identidade Auth.
CREATE FUNCTION users.resolve_nav_actor(p_auth_id uuid,p_actor_id uuid DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE actor jsonb;
BEGIN
  SELECT jsonb_build_object('id',u.id,'authId',u.auth_user_id,'name',u.name,'role',r.code,
    'isAdmin',r.code='admin','permissions',coalesce((SELECT jsonb_agg(p.code ORDER BY p.code)
      FROM users.role_permissions rp JOIN users.permissions p ON p.id=rp.permission_id
      WHERE rp.role_id=r.id AND rp.status='active' AND p.status='active'),'[]'::jsonb))
  INTO actor FROM users.users u JOIN users.roles r ON r.id=u.role_id AND r.status='active'
  WHERE u.auth_user_id=p_auth_id AND u.status='active' AND (p_actor_id IS NULL OR u.id=p_actor_id);
  IF actor IS NULL OR NOT ((actor->>'isAdmin')::boolean OR actor->'permissions' ? 'nav.run') THEN
    RAISE EXCEPTION 'access_denied' USING ERRCODE='42501';
  END IF;
  RETURN actor;
END;
$$;

CREATE FUNCTION users.get_organizational_context(p_auth_id uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
  PERFORM users.resolve_nav_actor(p_auth_id);
  RETURN (SELECT jsonb_build_object('userId',u.id,'name',u.name,
    'role',jsonb_build_object('id',r.id,'name',r.name,'code',r.code),
    'unit',CASE WHEN un.id IS NOT NULL THEN jsonb_build_object('id',un.id,'name',un.name) END,
    'sector',CASE WHEN s.id IS NOT NULL THEN jsonb_build_object('id',s.id,'name',s.name) END,
    'isSectorLeader',u.is_sector_leader,'isUnitManager',u.is_unit_manager,
    'sectorLeaders',CASE WHEN un.id IS NULL OR s.id IS NULL THEN '[]'::jsonb ELSE coalesce((
      SELECT jsonb_agg(jsonb_build_object('id',leader.id,'name',leader.name) ORDER BY leader.name,leader.id)
      FROM users.users leader WHERE leader.status='active' AND leader.is_sector_leader
        AND leader.unit_id=u.unit_id AND leader.sector_id=u.sector_id),'[]'::jsonb) END,
    'unitManagers',CASE WHEN un.id IS NULL THEN '[]'::jsonb ELSE coalesce((
      SELECT jsonb_agg(jsonb_build_object('id',manager.id,'name',manager.name) ORDER BY manager.name,manager.id)
      FROM users.users manager WHERE manager.status='active' AND manager.is_unit_manager
        AND manager.unit_id=u.unit_id),'[]'::jsonb) END)
  FROM users.users u JOIN users.roles r ON r.id=u.role_id AND r.status='active'
    LEFT JOIN users.units un ON un.id=u.unit_id AND un.status='active'
    LEFT JOIN users.sectors s ON s.id=u.sector_id AND s.status='active'
  WHERE u.auth_user_id=p_auth_id AND u.status='active');
END;
$$;


-- BEGIN CATALOG MANAGEMENT
-- Catalogos existentes: consultas delimitadas, sem acesso direto a tabelas.
CREATE FUNCTION users.catalog_table(p_catalog text)
RETURNS name LANGUAGE plpgsql IMMUTABLE SET search_path=pg_catalog AS $$
BEGIN
  IF p_catalog IS NULL OR p_catalog NOT IN ('sectors','units','job_positions','contract_types','roles') THEN
    RAISE EXCEPTION 'invalid_catalog' USING ERRCODE='22023';
  END IF;
  RETURN p_catalog::name;
END;
$$;

CREATE FUNCTION users.catalog_row(p_catalog text,p_id uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE result jsonb; target name; identity_column text;
BEGIN
  target:=users.catalog_table(p_catalog);identity_column:=CASE WHEN p_catalog='roles' THEN 'code' ELSE 'NULL::text' END;
  EXECUTE format('SELECT to_jsonb(r) FROM (SELECT id,name,%s AS code,description,status,updated_at FROM users.%I WHERE id=$1) r',identity_column,target) INTO result USING p_id;
  RETURN result;
END;
$$;

CREATE FUNCTION users.list_catalog(p_catalog text,p_after uuid DEFAULT NULL,p_filters jsonb DEFAULT '{}'::jsonb)
RETURNS TABLE(id uuid,name text,code text,description text,status text,updated_at timestamptz)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE item record; target name;
BEGIN
  PERFORM users.require_user_admin();target:=users.catalog_table(p_catalog);
  IF p_filters IS NULL OR jsonb_typeof(p_filters)<>'object' THEN RAISE EXCEPTION 'invalid_filters' USING ERRCODE='22023'; END IF;
  FOR item IN SELECT key,value FROM jsonb_each(p_filters) LOOP
    IF item.key NOT IN ('name','status') OR jsonb_typeof(item.value) NOT IN ('string','null') OR char_length(item.value#>>'{}')>120 THEN RAISE EXCEPTION 'invalid_filters' USING ERRCODE='22023'; END IF;
  END LOOP;
  IF p_filters ? 'status' AND p_filters->>'status' NOT IN ('active','inactive') THEN RAISE EXCEPTION 'invalid_status' USING ERRCODE='22023'; END IF;
  RETURN QUERY EXECUTE format('SELECT t.id,t.name,%s AS code,t.description,t.status,t.updated_at FROM users.%I t
    WHERE ($1 IS NULL OR t.id>$1)
      AND (NOT $2 ? ''name'' OR t.name IS NOT DISTINCT FROM $2->>''name'')
      AND (NOT $2 ? ''status'' OR t.status IS NOT DISTINCT FROM $2->>''status'')
    ORDER BY t.id LIMIT 100',CASE WHEN p_catalog='roles' THEN 't.code' ELSE 'NULL::text' END,target) USING p_after,p_filters;
END;
$$;

CREATE FUNCTION users.catalog_options(p_catalog text,p_field text,p_search text DEFAULT '',p_offset integer DEFAULT 0)
RETURNS TABLE(value text,label text)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE target name;
BEGIN
  PERFORM users.require_user_admin();target:=users.catalog_table(p_catalog);
  IF p_field IS NULL OR p_field NOT IN ('name','status') OR p_search IS NULL OR char_length(p_search)>120 OR p_offset IS NULL OR p_offset<0 OR p_offset>2147483627 THEN RAISE EXCEPTION 'invalid_options' USING ERRCODE='22023'; END IF;
  RETURN QUERY EXECUTE format('SELECT DISTINCT t.%1$I::text COLLATE "C",(CASE WHEN $1=''status'' THEN CASE t.status WHEN ''active'' THEN ''Ativo'' ELSE ''Inativo'' END ELSE t.%1$I END)::text COLLATE "C"
    FROM users.%2$I t WHERE strpos(lower(t.%1$I),lower($2))>0 OR ($1=''status'' AND strpos(lower(CASE t.status WHEN ''active'' THEN ''Ativo'' ELSE ''Inativo'' END),lower($2))>0)
    ORDER BY 2,1 LIMIT 20 OFFSET $3',p_field,target) USING p_field,p_search,p_offset;
END;
$$;

CREATE FUNCTION users.role_permission_options(p_role_id uuid DEFAULT NULL,p_mode text DEFAULT 'available',p_search text DEFAULT '',p_offset integer DEFAULT 0)
RETURNS TABLE(value text,label text)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
  PERFORM users.require_user_admin();
  IF p_mode IS NULL OR p_mode NOT IN ('available','assigned') OR p_search IS NULL OR char_length(p_search)>120 OR p_offset IS NULL OR p_offset<0 OR p_offset>2147483627 THEN RAISE EXCEPTION 'invalid_options' USING ERRCODE='22023'; END IF;
  RETURN QUERY SELECT p.id::text,p.name::text FROM users.permissions p
  WHERE (p_mode='available' AND p.status='active' OR p_mode='assigned' AND ((p.status='active' AND EXISTS(SELECT 1 FROM users.roles r WHERE r.id=p_role_id AND r.code='admin' AND r.status='active')) OR EXISTS(SELECT 1 FROM users.role_permissions rp WHERE rp.role_id=p_role_id AND rp.permission_id=p.id AND rp.status='active')))
    AND (strpos(lower(p.name),lower(p_search))>0 OR strpos(lower(p.code),lower(p_search))>0)
  ORDER BY p.name COLLATE "C",p.code COLLATE "C",p.id LIMIT 20 OFFSET p_offset;
END;
$$;

CREATE FUNCTION users.save_catalog(p_catalog text,p_id uuid,p_data jsonb,p_permissions jsonb DEFAULT '{}'::jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE target name; entry record; saved_id uuid; selected_permission_id uuid; allowed text[];
BEGIN
  PERFORM users.require_user_admin();target:=users.catalog_table(p_catalog);
  PERFORM pg_advisory_xact_lock(hashtextextended('next.users.management',0));
  PERFORM users.require_user_admin();
  allowed:=ARRAY['name','description'];
  IF p_data IS NULL OR jsonb_typeof(p_data)<>'object' OR NOT p_data ?& allowed
    OR EXISTS(SELECT 1 FROM jsonb_object_keys(p_data) k WHERE NOT k=ANY(allowed)) THEN RAISE EXCEPTION 'invalid_fields' USING ERRCODE='22023'; END IF;
  FOR entry IN SELECT key,value FROM jsonb_each(p_data) LOOP
    IF (entry.key IN ('name','code') AND (jsonb_typeof(entry.value)<>'string' OR nullif(btrim(entry.value#>>'{}'),'') IS NULL OR char_length(entry.value#>>'{}')>120))
      OR (entry.key='description' AND (jsonb_typeof(entry.value) NOT IN ('string','null') OR char_length(entry.value#>>'{}')>4096)) THEN RAISE EXCEPTION 'invalid_fields' USING ERRCODE='22023'; END IF;
  END LOOP;
  IF p_permissions IS NULL OR jsonb_typeof(p_permissions)<>'object' OR EXISTS(SELECT 1 FROM jsonb_object_keys(p_permissions) k WHERE k NOT IN ('add','remove')) OR (p_catalog<>'roles' AND p_permissions<>'{}'::jsonb) THEN RAISE EXCEPTION 'invalid_permissions' USING ERRCODE='22023'; END IF;
  FOR entry IN SELECT key,value FROM jsonb_each(p_permissions) LOOP
    IF jsonb_typeof(entry.value)<>'array' THEN RAISE EXCEPTION 'invalid_permissions' USING ERRCODE='22023'; END IF;
    IF jsonb_array_length(entry.value)>1000 OR EXISTS(SELECT 1 FROM jsonb_array_elements(entry.value) v WHERE jsonb_typeof(v)<>'string') THEN RAISE EXCEPTION 'invalid_permissions' USING ERRCODE='22023'; END IF;
    PERFORM (v#>>'{}')::uuid FROM jsonb_array_elements(entry.value) v;
  END LOOP;
  IF EXISTS(SELECT 1 FROM jsonb_array_elements_text(coalesce(p_permissions->'add','[]')) a JOIN jsonb_array_elements_text(coalesce(p_permissions->'remove','[]')) r ON a.value::uuid=r.value::uuid) THEN RAISE EXCEPTION 'invalid_permissions' USING ERRCODE='22023'; END IF;
  IF p_catalog='roles' AND p_id IS NOT NULL AND NOT users.is_admin() AND EXISTS(SELECT 1 FROM users.roles r WHERE r.id=p_id AND r.code='admin') THEN RAISE EXCEPTION 'permission_denied' USING ERRCODE='42501'; END IF;
  IF p_id IS NULL THEN
    EXECUTE format('INSERT INTO users.%I(name,description) VALUES($1,$2) RETURNING id',target) INTO saved_id USING btrim(p_data->>'name'),nullif(btrim(p_data->>'description'),'');
  ELSE
    EXECUTE format('UPDATE users.%I SET name=$1,description=$2 WHERE id=$3 RETURNING id',target) INTO saved_id USING btrim(p_data->>'name'),nullif(btrim(p_data->>'description'),''),p_id;
  END IF;
  IF saved_id IS NULL THEN RAISE EXCEPTION 'not_found' USING ERRCODE='P0002'; END IF;
  IF p_catalog='roles' THEN
    FOR selected_permission_id IN SELECT DISTINCT value::uuid FROM jsonb_array_elements_text(coalesce(p_permissions->'add','[]')) LOOP
      IF NOT EXISTS(SELECT 1 FROM users.permissions p WHERE p.id=selected_permission_id AND p.status='active') THEN RAISE EXCEPTION 'invalid_permission' USING ERRCODE='22023'; END IF;
      INSERT INTO users.role_permissions(role_id,permission_id) VALUES(saved_id,selected_permission_id)
      ON CONFLICT (role_id,permission_id) DO UPDATE SET status='active' WHERE role_permissions.status<>'active';
    END LOOP;
    FOR selected_permission_id IN SELECT DISTINCT value::uuid FROM jsonb_array_elements_text(coalesce(p_permissions->'remove','[]')) LOOP
      UPDATE users.role_permissions rp SET status='inactive' WHERE rp.role_id=saved_id AND rp.permission_id=selected_permission_id AND rp.status='active';
    END LOOP;
  END IF;
  RETURN users.catalog_row(p_catalog,saved_id);
END;
$$;

CREATE FUNCTION users.set_catalog_status(p_catalog text,p_id uuid,p_status text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE target name; previous jsonb;
BEGIN
  PERFORM users.require_user_admin();target:=users.catalog_table(p_catalog);
  PERFORM pg_advisory_xact_lock(hashtextextended('next.users.management',0));
  PERFORM users.require_user_admin();
  IF p_status IS NULL OR p_status NOT IN ('active','inactive') THEN RAISE EXCEPTION 'invalid_status' USING ERRCODE='22023'; END IF;
  previous:=users.catalog_row(p_catalog,p_id);
  IF previous IS NULL THEN RAISE EXCEPTION 'not_found' USING ERRCODE='P0002'; END IF;
  IF previous->>'status'=p_status THEN RETURN previous; END IF;
  EXECUTE format('UPDATE users.%I SET status=$1 WHERE id=$2',target) USING p_status,p_id;
  RETURN users.catalog_row(p_catalog,p_id);
END;
$$;

CREATE FUNCTION users.delete_catalog(p_catalog text,p_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE target name; changed integer;
BEGIN
  IF NOT users.is_admin() THEN RAISE EXCEPTION 'permission_denied' USING ERRCODE='42501'; END IF;
  PERFORM users.require_user_admin();target:=users.catalog_table(p_catalog);
  PERFORM pg_advisory_xact_lock(hashtextextended('next.users.management',0));
  PERFORM users.require_user_admin();
  EXECUTE format('DELETE FROM users.%I WHERE id=$1',target) USING p_id;
  GET DIAGNOSTICS changed=ROW_COUNT;
  IF changed=0 THEN RAISE EXCEPTION 'not_found' USING ERRCODE='P0002'; END IF;
END;
$$;

CREATE FUNCTION users.protect_admin_role()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended('next.users.management',0));
  IF OLD.code='admin' THEN
    IF TG_OP='DELETE' THEN RAISE EXCEPTION 'protected_admin_role' USING ERRCODE='P0001'; END IF;
    IF NEW.code IS DISTINCT FROM OLD.code OR NEW.status<>'active' THEN RAISE EXCEPTION 'protected_admin_role' USING ERRCODE='P0001'; END IF;
  END IF;
  IF TG_OP='DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END;
$$;

CREATE FUNCTION users.log_catalog_change()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE actor uuid:=users.current_actor_id();kind text;entry jsonb;target text;
BEGIN
  IF TG_OP='DELETE' THEN entry:=to_jsonb(OLD);kind:='deleted';
  ELSIF TG_OP='INSERT' THEN entry:=to_jsonb(NEW);kind:='created';
  ELSE entry:=to_jsonb(NEW);kind:=CASE WHEN OLD.status IS DISTINCT FROM NEW.status THEN CASE WHEN NEW.status='inactive' THEN 'inactivated' ELSE 'reactivated' END ELSE 'updated' END; END IF;
  target:=CASE WHEN TG_TABLE_NAME='role_permissions' THEN entry->>'role_id'||':'||(entry->>'permission_id') ELSE entry->>'id' END;
  INSERT INTO audit.events(event_type,actor_id,source_schema,source_table,record_id,notes)
  VALUES(kind,coalesce(actor::text,'system'),TG_TABLE_SCHEMA,TG_TABLE_NAME,target,'Movimentacao de catalogo: '||kind||'.');
  IF TG_OP='DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END;
$$;
