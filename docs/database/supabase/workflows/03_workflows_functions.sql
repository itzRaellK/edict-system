CREATE FUNCTION workflows.open_context(p_auth uuid,p_actor uuid,p_execution uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
  PERFORM users.resolve_sophia_actor(p_auth,p_actor);
  IF p_execution IS NULL THEN RAISE EXCEPTION 'invalid_request' USING ERRCODE='22023'; END IF;
  PERFORM set_config('request.jwt.claim.sub',p_auth::text,true);
  INSERT INTO workflows.contexts(id,owner_id) VALUES(p_execution,p_actor) ON CONFLICT(id) DO NOTHING;
  RETURN workflows.read_context(p_auth,p_actor,p_execution);
END;
$$;

CREATE FUNCTION workflows.read_context(p_auth uuid,p_actor uuid,p_execution uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE item workflows.contexts;
BEGIN
  PERFORM users.resolve_sophia_actor(p_auth,p_actor);
  SELECT * INTO item FROM workflows.contexts WHERE id=p_execution AND owner_id=p_actor AND status='active';
  IF NOT FOUND THEN RAISE EXCEPTION 'workflow_context_not_found' USING ERRCODE='P0001'; END IF;
  RETURN jsonb_build_object('executionId',item.id,'contributions',item.contributions);
END;
$$;

CREATE FUNCTION workflows.append_context(p_auth uuid,p_actor uuid,p_execution uuid,p_expected integer,p_contribution jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE context workflows.contexts; previous jsonb; entry jsonb; source jsonb;
BEGIN
  PERFORM users.resolve_sophia_actor(p_auth,p_actor);
  IF p_expected IS NULL OR p_expected<0 OR jsonb_typeof(p_contribution) IS DISTINCT FROM 'object'
    OR p_contribution - ARRAY['stepId','agentId','items']<>'{}'::jsonb
    OR jsonb_typeof(p_contribution->'stepId') IS DISTINCT FROM 'string'
    OR coalesce(p_contribution->>'stepId','') !~ '^[[:xdigit:]]{8}(-[[:xdigit:]]{4}){3}-[[:xdigit:]]{12}$'
    OR jsonb_typeof(p_contribution->'agentId') IS DISTINCT FROM 'string'
    OR coalesce(p_contribution->>'agentId','') !~ '^[a-z][a-z0-9_]{0,79}$'
    OR jsonb_typeof(p_contribution->'items') IS DISTINCT FROM 'array'
  THEN RAISE EXCEPTION 'invalid_workflow_contribution' USING ERRCODE='22023'; END IF;
  IF jsonb_array_length(p_contribution->'items')=0 THEN
    RAISE EXCEPTION 'invalid_workflow_contribution' USING ERRCODE='22023';
  END IF;
  FOR entry IN SELECT value FROM jsonb_array_elements(p_contribution->'items') LOOP
    source:=entry->'source';
    IF jsonb_typeof(entry) IS DISTINCT FROM 'object' OR entry - ARRAY['kind','text','source']<>'{}'::jsonb
      OR coalesce(entry->>'kind','') NOT IN ('fact','finding','pending')
      OR jsonb_typeof(entry->'text') IS DISTINCT FROM 'string' OR nullif(btrim(entry->>'text'),'') IS NULL
      OR length(entry->>'text')>400
      OR jsonb_typeof(source) IS DISTINCT FROM 'object' OR source - ARRAY['id','page','sha256']<>'{}'::jsonb
      OR jsonb_typeof(source->'id') IS DISTINCT FROM 'string' OR nullif(btrim(source->>'id'),'') IS NULL
      OR length(source->>'id')>500
      OR (source?'page' AND (jsonb_typeof(source->'page') IS DISTINCT FROM 'number' OR source->>'page' !~ '^[1-9][0-9]*$'))
      OR (source?'sha256' AND (jsonb_typeof(source->'sha256') IS DISTINCT FROM 'string' OR source->>'sha256' !~ '^[a-f0-9]{64}$'))
    THEN RAISE EXCEPTION 'invalid_workflow_contribution' USING ERRCODE='22023'; END IF;
  END LOOP;

  SELECT * INTO context FROM workflows.contexts WHERE id=p_execution AND owner_id=p_actor AND status='active' FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'workflow_context_not_found' USING ERRCODE='P0001'; END IF;
  PERFORM users.resolve_sophia_actor(p_auth,p_actor);
  SELECT value INTO previous FROM jsonb_array_elements(context.contributions) WHERE value->>'stepId'=p_contribution->>'stepId';
  IF FOUND THEN
    IF previous IS DISTINCT FROM p_contribution THEN RAISE EXCEPTION 'workflow_context_conflict' USING ERRCODE='P0001'; END IF;
  ELSE
    IF jsonb_array_length(context.contributions)<>p_expected THEN RAISE EXCEPTION 'workflow_context_conflict' USING ERRCODE='P0001'; END IF;
    PERFORM set_config('request.jwt.claim.sub',p_auth::text,true);
    UPDATE workflows.contexts SET contributions=contributions||jsonb_build_array(p_contribution)
    WHERE id=context.id RETURNING * INTO context;
  END IF;
  RETURN jsonb_build_object('executionId',context.id,'contributions',context.contributions);
END;
$$;

CREATE FUNCTION workflows.guard_hard_delete()
RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN
  IF NOT coalesce(users.is_admin(),false) THEN RAISE EXCEPTION 'access_denied' USING ERRCODE='42501'; END IF;
  RETURN OLD;
END;
$$;

CREATE FUNCTION workflows.log_movement()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE context_id uuid;
BEGIN
  IF TG_OP='DELETE' THEN context_id:=OLD.id; ELSE context_id:=NEW.id; END IF;
  INSERT INTO audit.events(event_type,actor_id,source_schema,source_table,record_id,notes)
  VALUES('workflows.contexts.'||lower(TG_OP),coalesce(users.current_actor_id()::text,'system'),'workflows','contexts',context_id::text,lower(TG_OP));
  IF TG_OP='DELETE' THEN RETURN OLD; ELSE RETURN NEW; END IF;
END;
$$;
