-- Filtro por integracao conferido em 2026-12-01T16:22:56.787054Z.
-- Cadastro em conjunto conferido em 2026-12-01T15:38:01.156883Z.
-- View e paginacao conferidas em 2026-12-01T13:49:06.073467Z.
-- Operacoes aplicadas e conferidas em 2026-12-01T13:20:10.241974Z (Supabase PostgreSQL 17.12).
-- Next | schema integrations | functions
-- Criacao para schema novo. Dependencias: users, Vault e audit.events.
-- Sem funcao de leitura dos valores salvos.

CREATE FUNCTION integrations.require_secret_admin()
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
BEGIN
  IF NOT users.can_manage_settings() THEN
    RAISE EXCEPTION 'Acesso administrativo necessario.' USING ERRCODE = '42501';
  END IF;
END;
$$;

CREATE FUNCTION integrations.guard_secret_delete()
RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog AS $$
BEGIN
  IF NOT users.is_admin() THEN RAISE EXCEPTION 'permission_denied' USING ERRCODE='42501'; END IF;
  RETURN OLD;
END;
$$;

CREATE FUNCTION integrations.log_secret_change()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE
  actor uuid := users.current_actor_id();
  kind text;
  target uuid;
BEGIN
  IF actor IS NULL THEN RAISE EXCEPTION 'Sessao necessaria.' USING ERRCODE = '42501'; END IF;
  IF TG_OP = 'INSERT' THEN kind := 'created'; target := NEW.id;
  ELSIF TG_OP = 'DELETE' THEN kind := 'deleted'; target := OLD.id;
  ELSE
    target := NEW.id;
    kind := CASE WHEN OLD.status <> NEW.status THEN CASE WHEN NEW.status = 'inactive' THEN 'inactivated' ELSE 'reactivated' END ELSE 'updated' END;
  END IF;
  INSERT INTO audit.events(event_type,actor_id,source_schema,source_table,record_id,notes)
  VALUES(kind,actor::text,TG_TABLE_SCHEMA,TG_TABLE_NAME,target::text,'Movimentacao de integracao/secret: ' || kind || '. Valores nao registrados.');
  RETURN NULL;
END;
$$;

CREATE FUNCTION integrations.list_secrets(p_after uuid,p_name_set boolean,p_name text,p_status_set boolean,p_status text,p_integration_set boolean DEFAULT false,p_integration uuid DEFAULT NULL)
RETURNS TABLE(id uuid,name text,status text,updated_at timestamptz,integration_id uuid,integration_name text)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog AS $$
BEGIN
  PERFORM integrations.require_secret_admin();
  IF p_name_set IS NULL OR p_status_set IS NULL OR p_integration_set IS NULL OR char_length(p_name) > 120 OR (p_status IS NOT NULL AND p_status NOT IN ('active','inactive')) THEN
    RAISE EXCEPTION 'Filtro invalido.' USING ERRCODE = '22023';
  END IF;
  RETURN QUERY
  SELECT s.id,s.name,s.status,s.updated_at,s.integration_id,s.integration_name FROM integrations.secrets_overview AS s
  WHERE (p_after IS NULL OR s.id > p_after)
    AND (NOT p_name_set OR s.name IS NOT DISTINCT FROM p_name)
    AND (NOT p_status_set OR s.status IS NOT DISTINCT FROM p_status)
    AND (NOT p_integration_set OR s.integration_id IS NOT DISTINCT FROM p_integration)
  ORDER BY s.id
  LIMIT 100;
END;
$$;

CREATE FUNCTION integrations.secret_filter_options(p_field text,p_search text,p_offset integer)
RETURNS TABLE(value text,label text)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog AS $$
BEGIN
  PERFORM integrations.require_secret_admin();
  IF p_field IS NULL OR p_field NOT IN ('integration','name','status') OR p_search IS NULL OR char_length(p_search) > 120 OR p_offset IS NULL OR p_offset < 0 OR p_offset > 2147483627 THEN
    RAISE EXCEPTION 'Filtro invalido.' USING ERRCODE = '22023';
  END IF;
  IF p_field = 'integration' THEN
    RETURN QUERY SELECT DISTINCT s.integration_id::text COLLATE "C",s.integration_name COLLATE "C"
    FROM integrations.secrets_overview AS s
    WHERE s.integration_id IS NOT NULL AND strpos(lower(s.integration_name),lower(p_search)) > 0
    ORDER BY 2,1 LIMIT 20 OFFSET p_offset;
  ELSIF p_field = 'name' THEN
    RETURN QUERY SELECT DISTINCT s.name COLLATE "C",s.name COLLATE "C"
    FROM integrations.secrets_overview AS s
    WHERE s.name IS NOT NULL AND strpos(lower(s.name),lower(p_search)) > 0
    ORDER BY 1 LIMIT 20 OFFSET p_offset;
  ELSE
    RETURN QUERY
    SELECT DISTINCT s.status COLLATE "C",(CASE s.status WHEN 'active' THEN 'Ativa' WHEN 'inactive' THEN 'Inativa' END) COLLATE "C"
    FROM integrations.secrets_overview AS s
    WHERE s.status IS NOT NULL AND (strpos(lower(CASE s.status WHEN 'active' THEN 'Ativa' WHEN 'inactive' THEN 'Inativa' END),lower(p_search)) > 0 OR strpos(lower(s.status),lower(p_search)) > 0)
    ORDER BY 1 LIMIT 20 OFFSET p_offset;
  END IF;
END;
$$;

CREATE FUNCTION integrations.create_secret(p_name text,p_value text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE result integrations.secrets%ROWTYPE; secret_id uuid;
BEGIN
  PERFORM integrations.require_secret_admin();
  PERFORM pg_advisory_xact_lock(hashtextextended('next.users.management',0));
  PERFORM integrations.require_secret_admin();
  IF p_name IS NULL OR char_length(btrim(p_name)) NOT BETWEEN 1 AND 120 OR p_value IS NULL OR char_length(p_value) NOT BETWEEN 1 AND 65536 THEN
    RAISE EXCEPTION 'Nome ou valor invalido.' USING ERRCODE = '22023';
  END IF;
  secret_id := vault.create_secret(p_value);
  INSERT INTO integrations.secrets(id,name) VALUES(secret_id,btrim(p_name)) RETURNING * INTO result;
  RETURN jsonb_build_object('id',result.id,'name',result.name,'status',result.status,'updated_at',result.updated_at);
END;
$$;

CREATE FUNCTION integrations.update_secret(p_id uuid,p_name text,p_value text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE result integrations.secrets%ROWTYPE;
BEGIN
  PERFORM integrations.require_secret_admin();
  PERFORM pg_advisory_xact_lock(hashtextextended('next.users.management',0));
  PERFORM integrations.require_secret_admin();
  IF p_name IS NULL OR char_length(btrim(p_name)) NOT BETWEEN 1 AND 120 OR (p_value IS NOT NULL AND char_length(p_value) NOT BETWEEN 1 AND 65536) THEN
    RAISE EXCEPTION 'Nome ou valor invalido.' USING ERRCODE = '22023';
  END IF;
  SELECT * INTO result FROM integrations.secrets s WHERE s.id=p_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Secret nao encontrada.' USING ERRCODE = 'P0002'; END IF;
  IF p_value IS NOT NULL THEN PERFORM vault.update_secret(p_id,p_value); END IF;
  UPDATE integrations.secrets SET name=btrim(p_name) WHERE id=p_id RETURNING * INTO result;
  RETURN jsonb_build_object('id',result.id,'name',result.name,'status',result.status,'updated_at',result.updated_at);
END;
$$;

CREATE FUNCTION integrations.set_secret_status(p_id uuid,p_status text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE result integrations.secrets%ROWTYPE;
BEGIN
  PERFORM integrations.require_secret_admin();
  PERFORM pg_advisory_xact_lock(hashtextextended('next.users.management',0));
  PERFORM integrations.require_secret_admin();
  IF p_status IS NULL OR p_status NOT IN ('active','inactive') THEN RAISE EXCEPTION 'Estado invalido.' USING ERRCODE = '22023'; END IF;
  SELECT * INTO result FROM integrations.secrets s WHERE s.id=p_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Secret nao encontrada.' USING ERRCODE = 'P0002'; END IF;
  IF result.status <> p_status THEN UPDATE integrations.secrets SET status=p_status WHERE id=p_id RETURNING * INTO result; END IF;
  RETURN jsonb_build_object('id',result.id,'name',result.name,'status',result.status,'updated_at',result.updated_at);
END;
$$;

CREATE FUNCTION integrations.delete_secret(p_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE group_id uuid;
BEGIN
  IF NOT users.is_admin() THEN RAISE EXCEPTION 'permission_denied' USING ERRCODE='42501'; END IF;
  PERFORM integrations.require_secret_admin();
  PERFORM pg_advisory_xact_lock(hashtextextended('next.users.management',0));
  PERFORM integrations.require_secret_admin();
  SELECT s.integration_id INTO group_id FROM integrations.secrets s WHERE s.id=p_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Secret nao encontrada.' USING ERRCODE = 'P0002'; END IF;
  IF group_id IS NOT NULL THEN PERFORM 1 FROM integrations.integrations WHERE id=group_id FOR UPDATE; END IF;
  DELETE FROM integrations.secrets WHERE id=p_id;
  DELETE FROM vault.secrets WHERE id=p_id;
  DELETE FROM integrations.integrations i WHERE i.id=group_id AND NOT EXISTS(SELECT 1 FROM integrations.secrets s WHERE s.integration_id=i.id);
END;
$$;

CREATE FUNCTION integrations.create_secret_batch(p_name text,p_secrets jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE group_id uuid; item jsonb; secret_id uuid; secret_record integrations.secrets%ROWTYPE; result jsonb := '[]'::jsonb;
BEGIN
  PERFORM integrations.require_secret_admin();
  PERFORM pg_advisory_xact_lock(hashtextextended('next.users.management',0));
  PERFORM integrations.require_secret_admin();
  IF p_name IS NULL OR char_length(btrim(p_name)) NOT BETWEEN 1 AND 120 OR p_secrets IS NULL OR jsonb_typeof(p_secrets)<>'array' THEN
    RAISE EXCEPTION 'Integracao ou secrets invalidas.' USING ERRCODE='22023';
  END IF;
  IF jsonb_array_length(p_secrets) NOT BETWEEN 1 AND 100 THEN
    RAISE EXCEPTION 'Informe de uma a cem secrets.' USING ERRCODE='22023';
  END IF;
  FOR item IN SELECT value FROM jsonb_array_elements(p_secrets) LOOP
    IF jsonb_typeof(item)<>'object' OR jsonb_typeof(item->'name') IS DISTINCT FROM 'string'
      OR jsonb_typeof(item->'value') IS DISTINCT FROM 'string'
      OR char_length(btrim(item->>'name')) NOT BETWEEN 1 AND 120
      OR char_length(item->>'value') NOT BETWEEN 1 AND 65536 THEN
      RAISE EXCEPTION 'Nome ou valor invalido.' USING ERRCODE='22023';
    END IF;
  END LOOP;
  IF (SELECT count(DISTINCT btrim(value->>'name')) FROM jsonb_array_elements(p_secrets)) <> jsonb_array_length(p_secrets) THEN
    RAISE EXCEPTION 'Nomes repetidos no conjunto.' USING ERRCODE='22023';
  END IF;
  INSERT INTO integrations.integrations(name) VALUES(btrim(p_name)) RETURNING id INTO group_id;
  FOR item IN SELECT value FROM jsonb_array_elements(p_secrets) LOOP
    secret_id := vault.create_secret(item->>'value');
    INSERT INTO integrations.secrets(id,name,integration_id)
    VALUES(secret_id,btrim(item->>'name'),group_id) RETURNING * INTO secret_record;
    result := result || jsonb_build_array(jsonb_build_object('id',secret_record.id,'name',secret_record.name,'status',secret_record.status,
      'updated_at',secret_record.updated_at,'integration_id',group_id,'integration_name',btrim(p_name)));
  END LOOP;
  RETURN jsonb_build_object('id',group_id,'name',btrim(p_name),'secrets',result);
END;
$$;
