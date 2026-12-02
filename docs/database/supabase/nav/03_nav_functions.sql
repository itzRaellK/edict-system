-- Next | nav | Funcoes de metadados sao as universais de users.
CREATE FUNCTION nav.guard_hard_delete()
RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN
  IF NOT users.is_admin() THEN
    RAISE EXCEPTION 'Hard delete exige admin ativo.' USING ERRCODE='42501';
  END IF;
  RETURN OLD;
END;
$$;
CREATE FUNCTION nav.log_movement()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE item_id uuid;
BEGIN
  IF TG_OP='DELETE' THEN item_id:=OLD.id; ELSE item_id:=NEW.id; END IF;
  INSERT INTO audit.events(event_type,actor_id,source_schema,source_table,record_id,notes)
  VALUES('nav.'||TG_TABLE_NAME||'.'||lower(TG_OP),coalesce(users.current_actor_id()::text,'system'),
    TG_TABLE_SCHEMA,TG_TABLE_NAME,item_id::text,lower(TG_OP));
  IF TG_OP='DELETE' THEN RETURN OLD; ELSE RETURN NEW; END IF;
END;
$$;


-- Funcoes do executor. Cada chamada e uma transacao curta do PostgreSQL.
CREATE FUNCTION nav.get_run_result(p_auth_id uuid,p_actor_id uuid,p_conversation_id uuid,p_request_id uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SET search_path=pg_catalog AS $$
DECLARE conversation nav.conversations; response jsonb;
BEGIN
  PERFORM users.resolve_nav_actor(p_auth_id,p_actor_id);
  SELECT * INTO conversation FROM nav.conversations WHERE id=p_conversation_id AND owner_id=p_actor_id AND status='active';
  IF NOT FOUND THEN RAISE EXCEPTION 'conversation_not_found' USING ERRCODE='P0001'; END IF;
  SELECT m.response INTO response FROM nav.messages m WHERE m.conversation_id=p_conversation_id
    AND m.request_id=p_request_id AND m.role='assistant' AND m.status='active';
  RETURN jsonb_build_object('result',response,'activeUntil',extract(epoch FROM conversation.active_request_until)*1000);
END;
$$;

CREATE FUNCTION nav.fail_run(p_auth_id uuid,p_actor_id uuid,p_conversation_id uuid,p_request_id uuid)
RETURNS void LANGUAGE plpgsql SET search_path=pg_catalog AS $$
DECLARE conversation nav.conversations; failure jsonb; note text:='Nao consegui concluir esta resposta. Voce pode tentar novamente.';
BEGIN
  -- Cleanup may close a revoked user's pending run; it never returns conversation content.
  IF NOT EXISTS(SELECT 1 FROM users.users WHERE id=p_actor_id AND auth_user_id=p_auth_id) THEN
    RAISE EXCEPTION 'access_denied' USING ERRCODE='42501';
  END IF;
  PERFORM set_config('request.jwt.claim.sub',p_auth_id::text,true);
  SELECT * INTO conversation FROM nav.conversations WHERE id=p_conversation_id AND owner_id=p_actor_id AND status='active' FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'conversation_not_found' USING ERRCODE='P0001'; END IF;
  IF conversation.active_request_id IS DISTINCT FROM p_request_id THEN RETURN; END IF;
  failure:=jsonb_build_object('text',note,'model','','inputTokens',0,'outputTokens',0,'reply',
    jsonb_build_object('version',1,'conversationId',p_conversation_id,'requestId',p_request_id,'kind','error','text',note,'sources','[]'::jsonb,'handoff',NULL));
  INSERT INTO nav.messages(conversation_id,request_id,turn_index,role,content,response)
    SELECT conversation_id,request_id,turn_index,'assistant',note,failure FROM nav.messages
    WHERE conversation_id=p_conversation_id AND request_id=p_request_id AND role='user'
    ON CONFLICT(conversation_id,request_id,role) DO NOTHING;
  UPDATE nav.conversations SET active_request_id=NULL,active_request_until=NULL WHERE id=p_conversation_id;
  INSERT INTO audit.events(event_type,actor_id,source_schema,source_table,record_id,notes)
    VALUES('nav.failed',p_actor_id::text,'backend','nav_runs',p_request_id::text,'');
END;
$$;

CREATE FUNCTION nav.register_run(p_auth_id uuid,p_actor_id uuid,p_conversation_id uuid,p_request_id uuid,p_message text)
RETURNS jsonb LANGUAGE plpgsql SET search_path=pg_catalog AS $$
DECLARE conversation nav.conversations; previous text; position integer;
BEGIN
  PERFORM users.resolve_nav_actor(p_auth_id,p_actor_id);
  PERFORM set_config('request.jwt.claim.sub',p_auth_id::text,true);
  IF p_conversation_id IS NULL OR p_request_id IS NULL OR nullif(btrim(p_message),'') IS NULL OR length(p_message)>12000 THEN
    RAISE EXCEPTION 'invalid_request' USING ERRCODE='22023';
  END IF;
  INSERT INTO nav.conversations(id,owner_id,title) VALUES(p_conversation_id,p_actor_id,left(regexp_replace(p_message,'\s+',' ','g'),120)) ON CONFLICT(id) DO NOTHING;
  SELECT * INTO conversation FROM nav.conversations WHERE id=p_conversation_id AND owner_id=p_actor_id AND status='active' FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'conversation_not_found' USING ERRCODE='P0001'; END IF;
  SELECT content INTO previous FROM nav.messages WHERE conversation_id=p_conversation_id AND request_id=p_request_id AND role='user';
  IF FOUND THEN
    IF previous<>p_message THEN RAISE EXCEPTION 'request_conflict' USING ERRCODE='P0001'; END IF;
    RETURN nav.get_run_result(p_auth_id,p_actor_id,p_conversation_id,p_request_id)||jsonb_build_object('created',false);
  END IF;
  IF conversation.active_request_id IS NOT NULL THEN
    IF conversation.active_request_until<clock_timestamp() THEN
      PERFORM nav.fail_run(p_auth_id,p_actor_id,p_conversation_id,conversation.active_request_id);
    ELSE RAISE EXCEPTION 'conversation_busy' USING ERRCODE='P0001'; END IF;
  END IF;
  SELECT coalesce(max(turn_index),0)+1 INTO position FROM nav.messages WHERE conversation_id=p_conversation_id;
  INSERT INTO nav.messages(conversation_id,request_id,turn_index,role,content) VALUES(p_conversation_id,p_request_id,position,'user',p_message);
  UPDATE nav.conversations SET active_request_id=p_request_id,active_request_until=NULL WHERE id=p_conversation_id;
  RETURN jsonb_build_object('created',true,'result',NULL,'activeUntil',NULL);
END;
$$;


CREATE FUNCTION nav.prepare_run(p_auth_id uuid,p_actor_id uuid,p_conversation_id uuid,p_request_id uuid,p_timeout_ms integer)
RETURNS jsonb LANGUAGE plpgsql SET search_path=pg_catalog AS $$
DECLARE actor jsonb; conversation nav.conversations; position integer; records jsonb;
BEGIN
  actor:=users.resolve_nav_actor(p_auth_id,p_actor_id);
  PERFORM set_config('request.jwt.claim.sub',p_auth_id::text,true);
  IF p_timeout_ms IS NULL OR p_timeout_ms NOT BETWEEN 1 AND 300000 THEN RAISE EXCEPTION 'invalid_request' USING ERRCODE='22023'; END IF;
  SELECT * INTO conversation FROM nav.conversations WHERE id=p_conversation_id AND owner_id=p_actor_id AND status='active' FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'conversation_not_found' USING ERRCODE='P0001'; END IF;
  IF conversation.active_request_id IS DISTINCT FROM p_request_id THEN RAISE EXCEPTION 'run_not_pending' USING ERRCODE='P0001'; END IF;
  IF conversation.active_request_until IS NOT NULL THEN RAISE EXCEPTION 'run_already_started' USING ERRCODE='P0001'; END IF;
  SELECT turn_index INTO position FROM nav.messages WHERE conversation_id=p_conversation_id AND request_id=p_request_id AND role='user' AND status='active';
  IF NOT FOUND THEN RAISE EXCEPTION 'run_not_found' USING ERRCODE='P0001'; END IF;
  SELECT coalesce(jsonb_agg(jsonb_build_object('id',m.id,'requestId',m.request_id,'turn',m.turn_index,
    'role',m.role,'text',m.content,'createdAt',m.created_at,'reply',m.response->'reply') ORDER BY m.turn_index,(m.role='assistant')),'[]'::jsonb)
  INTO records FROM (SELECT * FROM nav.messages WHERE conversation_id=p_conversation_id AND status='active'
    AND turn_index>conversation.summarized_through_turn AND turn_index<=position ORDER BY turn_index,(role='assistant') LIMIT 201)m;
  IF jsonb_array_length(records)>200 THEN RAISE EXCEPTION 'context_too_large' USING ERRCODE='P0001'; END IF;
  UPDATE nav.conversations SET active_request_until=clock_timestamp()+((p_timeout_ms+30000)*interval '1 millisecond') WHERE id=p_conversation_id;
  INSERT INTO audit.events(event_type,actor_id,source_schema,source_table,record_id,notes)
    VALUES('nav.started',p_actor_id::text,'backend','nav_runs',p_request_id::text,'');
  RETURN jsonb_build_object('actor',actor,'organization',users.get_organizational_context(p_auth_id),
    'context',jsonb_build_object('summary',conversation.summary,'summarizedThroughTurn',conversation.summarized_through_turn,'messages',records));
END;
$$;

CREATE FUNCTION nav.finish_run(p_auth_id uuid,p_actor_id uuid,p_conversation_id uuid,p_request_id uuid,p_result jsonb)
RETURNS void LANGUAGE plpgsql SET search_path=pg_catalog AS $$
DECLARE conversation nav.conversations; usage jsonb;
BEGIN
  PERFORM users.resolve_nav_actor(p_auth_id,p_actor_id);
  PERFORM set_config('request.jwt.claim.sub',p_auth_id::text,true);
  SELECT * INTO conversation FROM nav.conversations WHERE id=p_conversation_id AND owner_id=p_actor_id AND status='active' FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'conversation_not_found' USING ERRCODE='P0001'; END IF;
  IF conversation.active_request_id IS DISTINCT FROM p_request_id THEN RAISE EXCEPTION 'run_not_pending' USING ERRCODE='P0001'; END IF;
  IF jsonb_typeof(p_result) IS DISTINCT FROM 'object' OR nullif(btrim(p_result->>'text'),'') IS NULL OR length(p_result->>'text')>12000
    OR p_result#>>'{reply,conversationId}' IS DISTINCT FROM p_conversation_id::text
    OR p_result#>>'{reply,requestId}' IS DISTINCT FROM p_request_id::text THEN RAISE EXCEPTION 'invalid_model_response' USING ERRCODE='22023'; END IF;
  INSERT INTO nav.messages(conversation_id,request_id,turn_index,role,content,response)
    SELECT conversation_id,request_id,turn_index,'assistant',p_result->>'text',p_result FROM nav.messages
    WHERE conversation_id=p_conversation_id AND request_id=p_request_id AND role='user';
  IF NOT FOUND THEN RAISE EXCEPTION 'run_not_found' USING ERRCODE='P0001'; END IF;
  UPDATE nav.conversations SET active_request_id=NULL,active_request_until=NULL WHERE id=p_conversation_id;
  SELECT coalesce(jsonb_agg(jsonb_build_object('model',item->>'model','input_tokens',item->'inputTokens','output_tokens',item->'outputTokens')),'[]'::jsonb)
    INTO usage FROM jsonb_array_elements(coalesce(p_result->'usage','[]'::jsonb))item;
  INSERT INTO audit.events(event_type,actor_id,source_schema,source_table,record_id,notes)
    VALUES('nav.completed',p_actor_id::text,'backend','nav_runs',p_request_id::text,
      jsonb_build_object('model',p_result->>'model','input_tokens',p_result->'inputTokens','output_tokens',p_result->'outputTokens','usage',usage)::text);
END;
$$;

CREATE FUNCTION nav.save_run_summary(p_auth_id uuid,p_actor_id uuid,p_conversation_id uuid,p_summary text,p_through integer,p_previous integer)
RETURNS void LANGUAGE plpgsql SET search_path=pg_catalog AS $$
DECLARE conversation nav.conversations;
BEGIN
  PERFORM users.resolve_nav_actor(p_auth_id,p_actor_id);
  PERFORM set_config('request.jwt.claim.sub',p_auth_id::text,true);
  IF p_summary IS NULL OR length(p_summary)>6000 OR p_through<=p_previous OR p_previous<0 THEN RAISE EXCEPTION 'invalid_request' USING ERRCODE='22023'; END IF;
  SELECT * INTO conversation FROM nav.conversations WHERE id=p_conversation_id AND owner_id=p_actor_id AND status='active' FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'conversation_not_found' USING ERRCODE='P0001'; END IF;
  IF conversation.summarized_through_turn<>p_previous THEN RAISE EXCEPTION 'context_conflict' USING ERRCODE='P0001'; END IF;
  UPDATE nav.conversations SET summary=p_summary,summarized_through_turn=p_through WHERE id=p_conversation_id;
END;
$$;
