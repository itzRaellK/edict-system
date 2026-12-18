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

-- Unica checagem de acesso: usuario logado e ativo (sem permissoes nesta fase de desenvolvimento).
CREATE FUNCTION users.require_session()
RETURNS void LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
  IF NOT (SELECT allowed FROM users.session_access) THEN RAISE EXCEPTION 'access_denied' USING ERRCODE='42501'; END IF;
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

    'role', jsonb_build_object('id', r.id, 'code', r.code, 'name', r.name)

  )

  FROM users.users AS u

  JOIN users.roles AS r ON r.id = u.role_id

  JOIN users.units AS un ON un.id = u.unit_id

  JOIN users.sectors AS s ON s.id = u.sector_id

  WHERE u.auth_user_id = auth.uid()

    AND u.status = 'active'

    AND r.status = 'active';

$$;

-- users.log_user_change foi substituida pelo trigger unico audit.log_change() em 11/12/2026.

-- Consulta de cidade oficial pelo IBGE recebido do ViaCEP; nao importa CEPs.
CREATE FUNCTION users.resolve_postal_city(p_ibge_code text,p_state text)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$

BEGIN

  PERFORM users.require_session();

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
  SELECT jsonb_build_object('id',u.id,'authId',u.auth_user_id,'name',u.name,'role',r.code)
  INTO actor FROM users.users u JOIN users.roles r ON r.id=u.role_id AND r.status='active'
  WHERE u.auth_user_id=p_auth_id AND u.status='active' AND (p_actor_id IS NULL OR u.id=p_actor_id);
  IF actor IS NULL THEN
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

-- users.log_catalog_change foi substituida pelo trigger unico audit.log_change() em 11/12/2026.

-- Sem RPC de CRUD (06/12/2026): escritas diretas nas tabelas; validacoes em triggers.
CREATE FUNCTION users.require_active_references()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE pair text; col text; value text; previous text; ok boolean;
BEGIN
  FOREACH pair IN ARRAY TG_ARGV LOOP
    col:=split_part(pair,':',1);
    value:=to_jsonb(NEW)->>col;
    previous:=CASE WHEN TG_OP='UPDATE' THEN to_jsonb(OLD)->>col END;
    IF value IS NOT NULL AND value IS DISTINCT FROM previous THEN
      EXECUTE format('SELECT EXISTS(SELECT 1 FROM %s t WHERE t.id=$1::uuid AND t.status=''active'')',split_part(pair,':',2)::regclass) INTO ok USING value;
      IF NOT ok THEN RAISE EXCEPTION 'invalid_%',col USING ERRCODE='22023'; END IF;
    END IF;
  END LOOP;
  RETURN NEW;
END;
$$;
CREATE FUNCTION users.check_user()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
  IF NEW.corporate_email IS NOT NULL AND (char_length(NEW.corporate_email)>320 OR NEW.corporate_email !~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$') THEN
    RAISE EXCEPTION 'invalid_email' USING ERRCODE='22023';
  END IF;
  IF NEW.gender IS NOT NULL AND (TG_OP='INSERT' OR NEW.gender IS DISTINCT FROM OLD.gender)
     AND NOT EXISTS (SELECT 1 FROM users.gender_types g WHERE g.name=NEW.gender AND g.status='active') THEN
    RAISE EXCEPTION 'invalid_gender' USING ERRCODE='22023';
  END IF;
  IF TG_OP='UPDATE' THEN
    IF NEW.personal_email IS DISTINCT FROM OLD.personal_email AND NEW.personal_email IS NOT NULL
       AND (char_length(NEW.personal_email)>320 OR NEW.personal_email !~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$') THEN
      RAISE EXCEPTION 'invalid_personal_email' USING ERRCODE='22023';
    END IF;
    IF NEW.birth_date IS DISTINCT FROM OLD.birth_date AND NEW.birth_date IS NOT NULL
       AND (NEW.birth_date<date '0001-01-01' OR NEW.birth_date>(clock_timestamp() AT TIME ZONE 'America/Sao_Paulo')::date) THEN
      RAISE EXCEPTION 'invalid_birth_date' USING ERRCODE='22023';
    END IF;
    IF NEW.phone IS DISTINCT FROM OLD.phone AND NEW.phone IS NOT NULL AND NEW.phone !~ '^[0-9]{10,13}$' THEN
      RAISE EXCEPTION 'invalid_phone' USING ERRCODE='22023';
    END IF;
    IF NEW.oab IS DISTINCT FROM OLD.oab AND NEW.oab IS NOT NULL AND (NEW.oab !~ '^[A-Z]{2}[0-9]{1,6}[A-Z]?$'
       OR NOT EXISTS (SELECT 1 FROM geo.states st WHERE st.abbreviation=left(NEW.oab,2))) THEN
      RAISE EXCEPTION 'invalid_oab' USING ERRCODE='22023';
    END IF;
    IF NEW.postal_code IS DISTINCT FROM OLD.postal_code AND NEW.postal_code IS NOT NULL AND NEW.postal_code !~ '^[0-9]{5}-?[0-9]{3}$' THEN
      RAISE EXCEPTION 'invalid_postal_code' USING ERRCODE='22023';
    END IF;
    IF NEW.city_id IS DISTINCT FROM OLD.city_id AND NEW.city_id IS NOT NULL AND NOT EXISTS (
      SELECT 1 FROM geo.cities c JOIN geo.states st ON st.id=c.state_id
      WHERE c.id=NEW.city_id AND c.status='active' AND st.status='active'
    ) THEN
      RAISE EXCEPTION 'invalid_city' USING ERRCODE='22023';
    END IF;
    IF EXISTS (
      SELECT 1 FROM (VALUES
        (OLD.address,NEW.address,240),(OLD.address_number,NEW.address_number,32),
        (OLD.address_complement,NEW.address_complement,120),(OLD.neighborhood,NEW.neighborhood,120),
        (OLD.clothing_size,NEW.clothing_size,32)
      ) f(previous,current_value,max_length)
      WHERE f.current_value IS DISTINCT FROM f.previous
        AND (char_length(f.current_value)>f.max_length OR f.current_value ~ '[[:cntrl:]]')
    ) THEN
      RAISE EXCEPTION 'invalid_personal_details' USING ERRCODE='22023';
    END IF;
    -- Perfil com acesso: o e-mail corporativo é o da conta de login.
    IF NEW.auth_user_id IS NOT NULL AND NEW.corporate_email IS DISTINCT FROM OLD.corporate_email
       AND NOT EXISTS(SELECT 1 FROM auth.users a WHERE a.id=NEW.auth_user_id AND lower(a.email)=lower(NEW.corporate_email)) THEN
      RAISE EXCEPTION 'email_mismatch' USING ERRCODE='P0001';
    END IF;
    -- Reativar exige unidade, setor e papel ativos.
    IF OLD.status='inactive' AND NEW.status='active' AND NOT EXISTS(
      SELECT 1 FROM users.units un JOIN users.sectors s ON s.id=NEW.sector_id JOIN users.roles r ON r.id=NEW.role_id
      WHERE un.id=NEW.unit_id AND un.status='active' AND s.status='active' AND r.status='active') THEN
      RAISE EXCEPTION 'required_references' USING ERRCODE='22023';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;
