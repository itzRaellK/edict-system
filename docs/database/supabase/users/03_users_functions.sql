-- Pesquisa organizacional aplicada e conferida no Supabase em 02/12/2026, coordenada com o backend.
-- Gestao administrativa users.users aplicada e conferida em 02/12/2026.
-- Edict | schema users | functions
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
      FROM users.permissions AS p
      WHERE p.status='active' AND (r.code='admin' OR EXISTS(
        SELECT 1 FROM users.role_permissions rp WHERE rp.permission_id=p.id AND rp.role_id=r.id AND rp.status='active'
      ))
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
 SELECT allowed FROM users.settings_access;
$$;

CREATE FUNCTION users.require_user_admin()
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
  IF NOT users.can_manage_settings() THEN RAISE EXCEPTION 'permission_denied' USING ERRCODE='42501'; END IF;
END;
$$;





-- Projecao interna usada somente apos autorizacao do chamador.
CREATE FUNCTION users.managed_user_row(p_id uuid)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
  SELECT to_jsonb(v) FROM users.user_overview v WHERE v.id=p_id;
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
  IF actor IS NOT NULL THEN PERFORM set_config('edict.users_actor',actor::text,true);
  ELSE actor:=nullif(current_setting('edict.users_actor',true),'')::uuid; END IF;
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
  PERFORM pg_advisory_xact_lock(hashtextextended('edict.users.management',0));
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
  allowed text[]:=ARRAY['name','cpf','corporate_email','unit_id','sector_id','job_position_id','contract_type_id','role_id','is_unit_manager','is_sector_leader'];
  entry record; previous users.users; data users.users; saved_id uuid;
BEGIN
  PERFORM users.require_user_admin();
  PERFORM pg_advisory_xact_lock(hashtextextended('edict.users.management',0));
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
  IF data.job_position_id IS NOT NULL AND data.job_position_id IS DISTINCT FROM previous.job_position_id AND NOT EXISTS (SELECT 1 FROM users.job_positions t WHERE t.id=data.job_position_id AND t.status='active') THEN RAISE EXCEPTION 'invalid_job_position_id' USING ERRCODE='22023'; END IF;
  IF data.contract_type_id IS NOT NULL AND data.contract_type_id IS DISTINCT FROM previous.contract_type_id AND NOT EXISTS (SELECT 1 FROM users.contract_types t WHERE t.id=data.contract_type_id AND t.status='active') THEN RAISE EXCEPTION 'invalid_contract_type_id' USING ERRCODE='22023'; END IF;
  IF p_id IS NULL THEN
    INSERT INTO users.users(name,cpf,corporate_email,unit_id,sector_id,job_position_id,contract_type_id,role_id,is_unit_manager,is_sector_leader)
    VALUES(data.name,data.cpf,data.corporate_email,data.unit_id,data.sector_id,data.job_position_id,data.contract_type_id,data.role_id,data.is_unit_manager,data.is_sector_leader)
    RETURNING id INTO saved_id;
  ELSE
    -- Configuracoes administra o cadastro inicial; demais colunas pertencem ao fluxo de RH.
    UPDATE users.users SET name=data.name,cpf=data.cpf,corporate_email=data.corporate_email,
      unit_id=data.unit_id,sector_id=data.sector_id,job_position_id=data.job_position_id,contract_type_id=data.contract_type_id,role_id=data.role_id,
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
  PERFORM pg_advisory_xact_lock(hashtextextended('edict.users.management',0));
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
  PERFORM pg_advisory_xact_lock(hashtextextended('edict.users.management',0));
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


-- Contexto da Sophia. Somente o executor autenticado pode fornecer a identidade Auth.
CREATE FUNCTION users.resolve_sophia_actor(p_auth_id uuid,p_actor_id uuid DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE actor jsonb;
BEGIN
  SELECT jsonb_build_object('id',u.id,'authId',u.auth_user_id,'name',u.name,'role',r.code,
    'isAdmin',r.code='admin','permissions',coalesce((SELECT jsonb_agg(p.code ORDER BY p.code)
      FROM users.permissions p WHERE p.status='active' AND (r.code='admin' OR EXISTS(
        SELECT 1 FROM users.role_permissions rp WHERE rp.permission_id=p.id AND rp.role_id=r.id AND rp.status='active'
      ))),'[]'::jsonb))
  INTO actor FROM users.users u JOIN users.roles r ON r.id=u.role_id AND r.status='active'
  WHERE u.auth_user_id=p_auth_id AND u.status='active' AND (p_actor_id IS NULL OR u.id=p_actor_id);
  IF actor IS NULL OR NOT ((actor->>'isAdmin')::boolean OR actor->'permissions' ? 'sophia.run') THEN
    RAISE EXCEPTION 'access_denied' USING ERRCODE='42501';
  END IF;
  RETURN actor;
END;
$$;

-- Auxiliares privados do contrato profissional. Nenhuma identidade de acesso no retorno.
CREATE FUNCTION users.organization_search_key(p_value text)
RETURNS text LANGUAGE sql IMMUTABLE STRICT SET search_path=pg_catalog AS $$
 SELECT translate(lower(btrim(p_value)), 'áàâãäéèêëíìîïóòôõöúùûüç', 'aaaaaeeeeiiiiooooouuuuc');
$$;

CREATE FUNCTION users.organization_profile(p_user_id uuid)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT to_jsonb(p)||jsonb_build_object(
  'sectorLeaders',coalesce((SELECT jsonb_agg(v.person ORDER BY v.name,v.id) FROM (
    SELECT jsonb_build_object('id',l."userId",'name',l.name) AS person,l.name,l."userId" AS id
    FROM users.organization_directory l WHERE l."isSectorLeader" AND p.unit IS NOT NULL AND p.sector IS NOT NULL
     AND l.unit->>'id'=p.unit->>'id' AND l.sector->>'id'=p.sector->>'id'
    ORDER BY l.name,l."userId" LIMIT 20) v),'[]'::jsonb),
  'unitManagers',coalesce((SELECT jsonb_agg(v.person ORDER BY v.name,v.id) FROM (
    SELECT jsonb_build_object('id',l."userId",'name',l.name) AS person,l.name,l."userId" AS id
    FROM users.organization_directory l WHERE l."isUnitManager" AND p.unit IS NOT NULL AND l.unit->>'id'=p.unit->>'id'
    ORDER BY l.name,l."userId" LIMIT 20) v),'[]'::jsonb),
  'sectorLeadersTotal',(SELECT count(*) FROM users.organization_directory l WHERE l."isSectorLeader" AND p.unit IS NOT NULL AND p.sector IS NOT NULL AND l.unit->>'id'=p.unit->>'id' AND l.sector->>'id'=p.sector->>'id'),
  'unitManagersTotal',(SELECT count(*) FROM users.organization_directory l WHERE l."isUnitManager" AND p.unit IS NOT NULL AND l.unit->>'id'=p.unit->>'id'))
 FROM users.organization_directory p WHERE p."userId"=p_user_id;
$$;

CREATE FUNCTION users.get_organizational_context(p_auth_id uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE actor jsonb;
BEGIN
 actor:=users.resolve_sophia_actor(p_auth_id);
 RETURN users.organization_profile((actor->>'id')::uuid);
END;
$$;

-- BEGIN ORGANIZATION QUERY
-- Operacoes e filtros fechados: somente o backend validado fornece IDs resolvidos.
CREATE FUNCTION users.query_organization(p_auth_id uuid,p_query jsonb)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE op text; selection text; leadership text; term text; cap integer; after_id uuid;
 person_id uuid; unit_id uuid; sector_id uuid; data jsonb; total integer; remaining integer; page_count integer; cursor_id text;
BEGIN
 PERFORM users.resolve_sophia_actor(p_auth_id);
 IF p_query IS NULL OR jsonb_typeof(p_query)<>'object' OR EXISTS(
  SELECT 1 FROM jsonb_object_keys(p_query) k WHERE k NOT IN ('operation','personId','unitId','sectorId','leadership','query','projection','limit','after')) THEN
  RAISE EXCEPTION 'invalid_organization_query' USING ERRCODE='22023';
 END IF;
 IF EXISTS(SELECT 1 FROM jsonb_each(p_query) e WHERE e.key<>'limit' AND jsonb_typeof(e.value) NOT IN ('string','null'))
 OR (p_query ? 'limit' AND (jsonb_typeof(p_query->'limit')<>'number' OR (p_query->>'limit') !~ '^[0-9]{1,2}$')) THEN
  RAISE EXCEPTION 'invalid_organization_query' USING ERRCODE='22023';
 END IF;
 op:=p_query->>'operation';selection:=coalesce(p_query->>'projection','list');leadership:=p_query->>'leadership';
 term:=nullif(users.organization_search_key(p_query->>'query'),'');cap:=coalesce((p_query->>'limit')::integer,20);
 IF op IS NULL OR op NOT IN ('profile','people','units','sectors') OR selection NOT IN ('list','count') OR cap NOT BETWEEN 1 AND 20
 OR char_length(coalesce(p_query->>'query',''))>120 OR (leadership IS NOT NULL AND leadership NOT IN ('all','sector','unit')) THEN
  RAISE EXCEPTION 'invalid_organization_query' USING ERRCODE='22023';
 END IF;
 BEGIN
  person_id:=(p_query->>'personId')::uuid;unit_id:=(p_query->>'unitId')::uuid;sector_id:=(p_query->>'sectorId')::uuid;after_id:=(p_query->>'after')::uuid;
 EXCEPTION WHEN invalid_text_representation THEN RAISE EXCEPTION 'invalid_organization_query' USING ERRCODE='22023'; END;
 IF (op='profile' AND (person_id IS NULL OR num_nonnulls(unit_id,sector_id,leadership,term,after_id)>0 OR selection<>'list'))
 OR (op IN ('units','sectors') AND num_nonnulls(person_id,leadership)>0)
 OR (op='units' AND unit_id IS NOT NULL) OR (op='sectors' AND sector_id IS NOT NULL)
 OR (selection='count' AND after_id IS NOT NULL) THEN
  RAISE EXCEPTION 'invalid_organization_query' USING ERRCODE='22023';
 END IF;
 -- Escopo explicito inativo/inexistente nunca vira consulta global.
 IF (person_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM users.organization_directory WHERE "userId"=person_id))
 OR (unit_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM users.units WHERE id=unit_id AND status='active'))
 OR (sector_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM users.sectors WHERE id=sector_id AND status='active')) THEN
  RETURN jsonb_build_object('version',1,'operation',op,'rows','[]'::jsonb,'profile',NULL,'totalCount',0,'complete',true,'nextCursor',NULL);
 END IF;
 IF op='profile' THEN
  data:=users.organization_profile(person_id);
  RETURN jsonb_build_object('version',1,'operation',op,'rows','[]'::jsonb,'profile',data,'totalCount',CASE WHEN data IS NULL THEN 0 ELSE 1 END,'complete',true,'nextCursor',NULL);
 END IF;
 WITH candidates AS MATERIALIZED (
  SELECT p."userId" AS id,p.name,to_jsonb(p) AS row
  FROM users.organization_directory p WHERE op='people'
   AND (person_id IS NULL OR p."userId"=person_id)
   AND (unit_id IS NULL OR p.unit->>'id'=unit_id::text)
   AND (sector_id IS NULL OR p.sector->>'id'=sector_id::text)
   AND (leadership IS NULL OR (leadership IN ('all','sector') AND p."isSectorLeader") OR (leadership IN ('all','unit') AND p."isUnitManager"))
  UNION ALL
  SELECT c.id,c.name,jsonb_build_object('id',c.id,'name',c.name) FROM users.units c
  WHERE op='units' AND c.status='active' AND (sector_id IS NULL OR EXISTS(SELECT 1 FROM users.organization_directory p WHERE p.unit->>'id'=c.id::text AND p.sector->>'id'=sector_id::text))
  UNION ALL
  SELECT c.id,c.name,jsonb_build_object('id',c.id,'name',c.name) FROM users.sectors c
  WHERE op='sectors' AND c.status='active' AND (unit_id IS NULL OR EXISTS(SELECT 1 FROM users.organization_directory p WHERE p.sector->>'id'=c.id::text AND p.unit->>'id'=unit_id::text))
 ), matched AS MATERIALIZED (
  SELECT * FROM candidates c WHERE term IS NULL OR strpos(users.organization_search_key(c.name),term)>0
 ), filtered AS MATERIALIZED (
  SELECT * FROM matched m WHERE term IS NULL OR users.organization_search_key(m.name)=term
   OR NOT EXISTS(SELECT 1 FROM matched exact WHERE users.organization_search_key(exact.name)=term)
 ), page AS (
  SELECT * FROM filtered WHERE selection='list' AND (after_id IS NULL OR id>after_id) ORDER BY id LIMIT cap
 )
 SELECT (SELECT count(*) FROM filtered),(SELECT count(*) FROM filtered WHERE after_id IS NULL OR id>after_id),coalesce(jsonb_agg(page.row ORDER BY page.id),'[]'::jsonb),count(page.id),max(page.id::text)
 INTO total,remaining,data,page_count,cursor_id FROM page;
 RETURN jsonb_build_object('version',1,'operation',op,'rows',data,'profile',NULL,'totalCount',total,
  'complete',selection='count' OR remaining<=page_count,
  'nextCursor',CASE WHEN selection='list' AND remaining>page_count THEN cursor_id END);
END;
$$;
-- END ORGANIZATION QUERY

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
  target:=(users.catalog_table(p_catalog)::text||'_overview')::name;identity_column:=CASE WHEN p_catalog='roles' THEN 'code' ELSE 'NULL::text' END;
  EXECUTE format('SELECT to_jsonb(r) FROM (SELECT id,name,%s AS code,description,status,updated_at FROM users.%I WHERE id=$1) r',identity_column,target) INTO result USING p_id;
  RETURN result;
END;
$$;







CREATE FUNCTION users.save_catalog(p_catalog text,p_id uuid,p_data jsonb,p_permissions jsonb DEFAULT '{}'::jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE target name; entry record; saved_id uuid; selected_permission_id uuid; allowed text[];
BEGIN
  PERFORM users.require_user_admin();target:=users.catalog_table(p_catalog);
  PERFORM pg_advisory_xact_lock(hashtextextended('edict.users.management',0));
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
  PERFORM pg_advisory_xact_lock(hashtextextended('edict.users.management',0));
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
  PERFORM pg_advisory_xact_lock(hashtextextended('edict.users.management',0));
  PERFORM users.require_user_admin();
  EXECUTE format('DELETE FROM users.%I WHERE id=$1',target) USING p_id;
  GET DIAGNOSTICS changed=ROW_COUNT;
  IF changed=0 THEN RAISE EXCEPTION 'not_found' USING ERRCODE='P0002'; END IF;
END;
$$;

CREATE FUNCTION users.protect_admin_role()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended('edict.users.management',0));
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
