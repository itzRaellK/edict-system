
CREATE FUNCTION sophia.log_movement()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE item_id uuid; kind text:=lower(TG_OP); event_type text;
BEGIN
  IF TG_OP='DELETE' THEN item_id:=OLD.id; ELSE item_id:=NEW.id; END IF;
  IF TG_OP='UPDATE' AND OLD.status IS DISTINCT FROM NEW.status THEN
    kind:=CASE WHEN NEW.status='inactive' THEN 'inactivated' ELSE 'reactivated' END;
    event_type:=kind;
  ELSE
    event_type:='sophia.'||TG_TABLE_NAME||'.'||kind;
  END IF;
  INSERT INTO audit.events(event_type,actor_id,source_schema,source_table,record_id,notes)
  VALUES(event_type,coalesce(users.current_actor_id()::text,'edict'),TG_TABLE_SCHEMA,TG_TABLE_NAME,item_id::text,kind);
  IF TG_OP='DELETE' THEN RETURN OLD; ELSE RETURN NEW; END IF;
END;
$$;

-- Funcoes do executor. Cada chamada e uma transacao curta do PostgreSQL.
CREATE FUNCTION sophia.get_run_result(p_auth_id uuid,p_actor_id uuid,p_conversation_id uuid,p_request_id uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SET search_path=pg_catalog AS $$
DECLARE response jsonb; lease timestamptz;
BEGIN
  PERFORM users.resolve_sophia_actor(p_auth_id,p_actor_id);
  PERFORM 1 FROM sophia.conversations WHERE id=p_conversation_id AND owner_id=p_actor_id AND status='active';
  IF NOT FOUND THEN RAISE EXCEPTION 'conversation_not_found' USING ERRCODE='P0001'; END IF;
  SELECT m.response INTO response FROM sophia.messages m WHERE m.conversation_id=p_conversation_id
    AND m.request_id=p_request_id AND m.role='assistant' AND m.status='active';
  SELECT m.run_until INTO lease FROM sophia.messages m WHERE m.conversation_id=p_conversation_id
    AND m.request_id=p_request_id AND m.role='user' AND m.status='active';
  RETURN jsonb_build_object('result',response-'knowledgeEvent','activeUntil',CASE WHEN response IS NULL THEN extract(epoch FROM lease)*1000 END);
END;
$$;

-- p_note: aviso específico do backend (por exemplo, provedor sem crédito); vazio mantém o texto genérico.
-- 11/12/2026: p_code (codigo do erro) vai para as notas de sophia.failed; vencido por prazo grava run_expired.
CREATE FUNCTION sophia.fail_run(p_auth_id uuid,p_actor_id uuid,p_conversation_id uuid,p_request_id uuid,p_note text DEFAULT NULL,p_code text DEFAULT NULL)
RETURNS void LANGUAGE plpgsql SET search_path=pg_catalog AS $$
DECLARE failure jsonb; note text:=coalesce(left(nullif(btrim(p_note),''),300),'Não consegui concluir esta resposta. Você pode tentar novamente.');
  code text:=CASE WHEN p_code ~ '^[a-z_]{3,60}$' THEN p_code ELSE NULL END;
BEGIN
  -- Cleanup may close a revoked user's pending run; it never returns conversation content.
  IF NOT EXISTS(SELECT 1 FROM users.users WHERE id=p_actor_id AND auth_user_id=p_auth_id) THEN
    RAISE EXCEPTION 'access_denied' USING ERRCODE='42501';
  END IF;
  PERFORM set_config('request.jwt.claim.sub',p_auth_id::text,true);
  PERFORM 1 FROM sophia.conversations WHERE id=p_conversation_id AND owner_id=p_actor_id AND status='active' FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'conversation_not_found' USING ERRCODE='P0001'; END IF;
  -- Só um pedido ainda sem resposta recebe a falha; concluído ou cancelado permanece como está.
  failure:=jsonb_build_object('text',note,'model','','inputTokens',0,'outputTokens',0,'reply',
    jsonb_build_object('version',1,'conversationId',p_conversation_id,'requestId',p_request_id,'kind','error','text',note,'sources','[]'::jsonb,'handoff',NULL));
  INSERT INTO sophia.messages(conversation_id,request_id,turn_index,role,content,response)
    SELECT conversation_id,request_id,turn_index,'assistant',note,failure FROM sophia.messages
    WHERE conversation_id=p_conversation_id AND request_id=p_request_id AND role='user'
    ON CONFLICT(conversation_id,request_id,role) DO NOTHING;
  IF NOT FOUND THEN RETURN; END IF;
  -- O código do erro (só o código, sem conteúdo da conversa) diz por que o pedido falhou; vencido por prazo, run_expired.
  INSERT INTO audit.events(event_type,actor_id,source_schema,source_table,record_id,notes)
    VALUES('sophia.failed',p_actor_id::text,'backend','sophia_runs',p_request_id::text,coalesce(code,CASE WHEN p_note IS NULL THEN 'run_expired' ELSE '' END));
END;
$$;

- Pedidos em andamento: mensagem da pessoa ainda sem resposta. Até três por conversa.
CREATE FUNCTION sophia.has_pending(p_conversation_id uuid)
RETURNS boolean LANGUAGE sql STABLE SET search_path=pg_catalog AS $$
  SELECT EXISTS(SELECT 1 FROM sophia.messages u WHERE u.conversation_id=p_conversation_id AND u.role='user' AND u.status='active'
    AND (u.run_until>clock_timestamp() OR (u.run_until IS NULL AND (u.background_processing OR u.created_at>clock_timestamp()-interval '10 minutes')))
    AND NOT EXISTS(SELECT 1 FROM sophia.messages a WHERE a.conversation_id=u.conversation_id AND a.request_id=u.request_id AND a.role='assistant'));
$$;

-- Exige que o pedido esteja em execução, dentro do prazo e ainda sem resposta (cancelado já tem resposta).
CREATE FUNCTION sophia.require_running(p_conversation_id uuid,p_request_id uuid)
RETURNS void LANGUAGE plpgsql STABLE SET search_path=pg_catalog AS $$
BEGIN
  IF NOT EXISTS(SELECT 1 FROM sophia.messages u WHERE u.conversation_id=p_conversation_id AND u.request_id=p_request_id
      AND u.role='user' AND u.status='active' AND u.run_until>clock_timestamp())
    OR EXISTS(SELECT 1 FROM sophia.messages a WHERE a.conversation_id=p_conversation_id AND a.request_id=p_request_id AND a.role='assistant')
  THEN RAISE EXCEPTION 'run_not_pending' USING ERRCODE='P0001'; END IF;
END;
$$;

-- Encerra pedidos vencidos e recusa um quarto pedido em andamento.
CREATE FUNCTION sophia.claim_request_slot(p_auth_id uuid,p_actor_id uuid,p_conversation_id uuid)
RETURNS void LANGUAGE plpgsql SET search_path=pg_catalog AS $$
DECLARE stale uuid;
BEGIN
  FOR stale IN SELECT u.request_id FROM sophia.messages u WHERE u.conversation_id=p_conversation_id AND u.role='user' AND u.status='active'
      AND (u.run_until<=clock_timestamp() OR (NOT u.background_processing AND u.run_until IS NULL AND u.created_at<=clock_timestamp()-interval '10 minutes'))
      AND NOT EXISTS(SELECT 1 FROM sophia.messages a WHERE a.conversation_id=u.conversation_id AND a.request_id=u.request_id AND a.role='assistant') LOOP
    PERFORM sophia.fail_run(p_auth_id,p_actor_id,p_conversation_id,stale);
  END LOOP;
  IF (SELECT count(*) FROM sophia.messages u WHERE u.conversation_id=p_conversation_id AND u.role='user' AND u.status='active'
      AND NOT u.background_processing
      AND NOT EXISTS(SELECT 1 FROM sophia.messages a WHERE a.conversation_id=u.conversation_id AND a.request_id=u.request_id AND a.role='assistant'))>=3
  THEN RAISE EXCEPTION 'conversation_busy' USING ERRCODE='P0001'; END IF;
END;
$$;

-- Cancelamento pedido pela pessoa: a resposta do pedido passa a ser o aviso, e a execução para na próxima verificação.
CREATE FUNCTION sophia.cancel_run(p_auth_id uuid,p_actor_id uuid,p_conversation_id uuid,p_request_id uuid)
RETURNS boolean LANGUAGE plpgsql SET search_path=pg_catalog AS $$
DECLARE note text:='Pedido cancelado.';
BEGIN
  PERFORM users.resolve_sophia_actor(p_auth_id,p_actor_id);
  PERFORM set_config('request.jwt.claim.sub',p_auth_id::text,true);
  PERFORM 1 FROM sophia.conversations WHERE id=p_conversation_id AND owner_id=p_actor_id AND status='active' FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'conversation_not_found' USING ERRCODE='P0001'; END IF;
  INSERT INTO sophia.messages(conversation_id,request_id,turn_index,role,content,response)
    SELECT conversation_id,request_id,turn_index,'assistant',note,jsonb_build_object('text',note,'model','','inputTokens',0,'outputTokens',0,'reply',
      jsonb_build_object('version',1,'conversationId',p_conversation_id,'requestId',p_request_id,'kind','reply','text',note,'sources','[]'::jsonb,'handoff',NULL))
    FROM sophia.messages WHERE conversation_id=p_conversation_id AND request_id=p_request_id AND role='user' AND status='active'
    ON CONFLICT(conversation_id,request_id,role) DO NOTHING;
  IF NOT FOUND THEN RETURN false; END IF;
  INSERT INTO audit.events(event_type,actor_id,source_schema,source_table,record_id,notes)
    VALUES('sophia.cancelled',p_actor_id::text,'backend','sophia_runs',p_request_id::text,'');
  RETURN true;
END;
$$;


CREATE FUNCTION sophia.register_run(p_auth_id uuid,p_actor_id uuid,p_conversation_id uuid,p_request_id uuid,p_message text)
RETURNS jsonb LANGUAGE plpgsql SET search_path=pg_catalog AS $$
DECLARE conversation sophia.conversations; previous text; position integer;
BEGIN
  PERFORM users.resolve_sophia_actor(p_auth_id,p_actor_id);
  PERFORM set_config('request.jwt.claim.sub',p_auth_id::text,true);
  IF p_conversation_id IS NULL OR p_request_id IS NULL OR nullif(btrim(p_message),'') IS NULL OR length(p_message)>12000 THEN
    RAISE EXCEPTION 'invalid_request' USING ERRCODE='22023';
  END IF;
  INSERT INTO sophia.conversations(id,owner_id,title) VALUES(p_conversation_id,p_actor_id,left(regexp_replace(p_message,'\s+',' ','g'),120)) ON CONFLICT(id) DO NOTHING;
  SELECT * INTO conversation FROM sophia.conversations WHERE id=p_conversation_id AND owner_id=p_actor_id AND status='active' FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'conversation_not_found' USING ERRCODE='P0001'; END IF;
  SELECT content INTO previous FROM sophia.messages WHERE conversation_id=p_conversation_id AND request_id=p_request_id AND role='user';
  IF FOUND THEN
    IF previous<>p_message THEN RAISE EXCEPTION 'request_conflict' USING ERRCODE='P0001'; END IF;
    RETURN sophia.get_run_result(p_auth_id,p_actor_id,p_conversation_id,p_request_id)||jsonb_build_object('created',false);
  END IF;
  PERFORM sophia.claim_request_slot(p_auth_id,p_actor_id,p_conversation_id);
  SELECT coalesce(max(turn_index),0)+1 INTO position FROM sophia.messages WHERE conversation_id=p_conversation_id;
  INSERT INTO sophia.messages(conversation_id,request_id,turn_index,role,content) VALUES(p_conversation_id,p_request_id,position,'user',p_message);
  UPDATE sophia.conversations SET
    title=CASE WHEN position=1 THEN left(regexp_replace(p_message,'\s+',' ','g'),120) ELSE title END WHERE id=p_conversation_id;
  RETURN jsonb_build_object('created',true,'result',NULL,'activeUntil',NULL);
END;
$$;

CREATE FUNCTION sophia.prepare_run(p_auth_id uuid,p_actor_id uuid,p_conversation_id uuid,p_request_id uuid,p_timeout_ms integer)
RETURNS jsonb LANGUAGE plpgsql SET search_path=pg_catalog AS $$
DECLARE actor jsonb; conversation sophia.conversations; position integer; records jsonb; lease timestamptz;
BEGIN
  actor:=users.resolve_sophia_actor(p_auth_id,p_actor_id);
  PERFORM set_config('request.jwt.claim.sub',p_auth_id::text,true);
  IF p_timeout_ms IS NULL OR p_timeout_ms NOT BETWEEN 1 AND 1800000 THEN RAISE EXCEPTION 'invalid_request' USING ERRCODE='22023'; END IF;
  SELECT * INTO conversation FROM sophia.conversations WHERE id=p_conversation_id AND owner_id=p_actor_id AND status='active' FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'conversation_not_found' USING ERRCODE='P0001'; END IF;
  SELECT turn_index,run_until INTO position,lease FROM sophia.messages WHERE conversation_id=p_conversation_id AND request_id=p_request_id AND role='user' AND status='active';
  IF NOT FOUND THEN RAISE EXCEPTION 'run_not_found' USING ERRCODE='P0001'; END IF;
  IF EXISTS(SELECT 1 FROM sophia.messages WHERE conversation_id=p_conversation_id AND request_id=p_request_id AND role='assistant') THEN RAISE EXCEPTION 'run_not_pending' USING ERRCODE='P0001'; END IF;
  IF lease IS NOT NULL THEN RAISE EXCEPTION 'run_already_started' USING ERRCODE='P0001'; END IF;
  SELECT coalesce(jsonb_agg(jsonb_build_object('id',m.id,'requestId',m.request_id,'turn',m.turn_index,
    'role',m.role,'text',m.content,'createdAt',m.created_at,'reply',m.response->'reply') ORDER BY m.turn_index,(m.role='assistant')),'[]'::jsonb)
  INTO records FROM (SELECT * FROM sophia.messages WHERE conversation_id=p_conversation_id AND status='active'
    AND turn_index>conversation.summarized_through_turn AND turn_index<=position ORDER BY turn_index,(role='assistant') LIMIT 201)m;
  IF jsonb_array_length(records)>200 THEN RAISE EXCEPTION 'context_too_large' USING ERRCODE='P0001'; END IF;
  UPDATE sophia.messages SET run_until=clock_timestamp()+((p_timeout_ms+30000)*interval '1 millisecond')
    WHERE conversation_id=p_conversation_id AND request_id=p_request_id AND role='user';
  INSERT INTO audit.events(event_type,actor_id,source_schema,source_table,record_id,notes)
    VALUES('sophia.started',p_actor_id::text,'backend','sophia_runs',p_request_id::text,'');
  RETURN jsonb_build_object('actor',actor,'organization',users.get_organizational_context(p_auth_id),
    'pendingKnowledge',(SELECT last_event.event->'proposal' FROM (
      SELECT response->'knowledgeEvent' AS event FROM sophia.messages
      WHERE conversation_id=p_conversation_id AND role='assistant' AND status='active' AND response?'knowledgeEvent'
      ORDER BY turn_index DESC LIMIT 1
    ) last_event WHERE last_event.event->>'kind'='proposal'),
    'memories',(SELECT coalesce(jsonb_agg(to_jsonb(selected)),'[]'::jsonb) FROM (
      SELECT id,scope,left(content,280) AS content,length(content)>280 AS truncated FROM (
        SELECT m.*,row_number() OVER(PARTITION BY scope ORDER BY updated_at DESC,id DESC) AS position
        FROM (
          (SELECT id,scope,content,updated_at FROM sophia.memories WHERE status='active' AND confirmed_at IS NOT NULL
            AND scope='personal' AND owner_id=p_actor_id ORDER BY updated_at DESC,id DESC LIMIT 10)
          UNION ALL
          (SELECT id,scope,content,updated_at FROM sophia.memories WHERE status='active' AND confirmed_at IS NOT NULL
            AND scope='organization' ORDER BY updated_at DESC,id DESC LIMIT 10)
        ) m
      ) ranked ORDER BY ranked.position,ranked.scope LIMIT 20
    ) selected),
    -- Outros pedidos desta conversa ainda em andamento, para a Sophia saber o que já está sendo feito.
    'pendingRequests',(SELECT coalesce(jsonb_agg(jsonb_build_object('requestId',u.request_id,'turn',u.turn_index,'text',left(u.content,500)) ORDER BY u.turn_index),'[]'::jsonb)
      FROM sophia.messages u WHERE u.conversation_id=p_conversation_id AND u.role='user' AND u.status='active' AND u.request_id<>p_request_id
        AND NOT EXISTS(SELECT 1 FROM sophia.messages a WHERE a.conversation_id=u.conversation_id AND a.request_id=u.request_id AND a.role='assistant')),
    'context',jsonb_build_object('summary',conversation.summary,'summarizedThroughTurn',conversation.summarized_through_turn,'messages',records));
END;
$$;

CREATE FUNCTION sophia.finish_run(p_auth_id uuid,p_actor_id uuid,p_conversation_id uuid,p_request_id uuid,p_result jsonb)
RETURNS void LANGUAGE plpgsql SET search_path=pg_catalog AS $$
DECLARE conversation sophia.conversations; usage jsonb;
BEGIN
  PERFORM users.resolve_sophia_actor(p_auth_id,p_actor_id);
  PERFORM set_config('request.jwt.claim.sub',p_auth_id::text,true);
  SELECT * INTO conversation FROM sophia.conversations WHERE id=p_conversation_id AND owner_id=p_actor_id AND status='active' FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'conversation_not_found' USING ERRCODE='P0001'; END IF;
  PERFORM sophia.require_running(p_conversation_id,p_request_id);
  IF jsonb_typeof(p_result) IS DISTINCT FROM 'object' OR nullif(btrim(p_result->>'text'),'') IS NULL OR length(p_result->>'text')>12000
    OR p_result#>>'{reply,conversationId}' IS DISTINCT FROM p_conversation_id::text
    OR p_result#>>'{reply,requestId}' IS DISTINCT FROM p_request_id::text THEN RAISE EXCEPTION 'invalid_model_response' USING ERRCODE='22023'; END IF;
  INSERT INTO sophia.messages(conversation_id,request_id,turn_index,role,content,response)
    SELECT conversation_id,request_id,turn_index,'assistant',p_result->>'text',p_result FROM sophia.messages
    WHERE conversation_id=p_conversation_id AND request_id=p_request_id AND role='user';
  IF NOT FOUND THEN RAISE EXCEPTION 'run_not_found' USING ERRCODE='P0001'; END IF;
  SELECT coalesce(jsonb_agg(jsonb_build_object('model',item->>'model','input_tokens',item->'inputTokens','output_tokens',item->'outputTokens')),'[]'::jsonb)
    INTO usage FROM jsonb_array_elements(coalesce(p_result->'usage','[]'::jsonb))item;
  INSERT INTO audit.events(event_type,actor_id,source_schema,source_table,record_id,notes)
    VALUES('sophia.completed',p_actor_id::text,'backend','sophia_runs',p_request_id::text,
      jsonb_build_object('model',p_result->>'model','input_tokens',p_result->'inputTokens','output_tokens',p_result->'outputTokens','usage',usage)::text);
END;
$$;

CREATE FUNCTION sophia.save_run_summary(p_auth_id uuid,p_actor_id uuid,p_conversation_id uuid,p_summary text,p_through integer,p_previous integer)
RETURNS void LANGUAGE plpgsql SET search_path=pg_catalog AS $$
DECLARE conversation sophia.conversations;
BEGIN
  PERFORM users.resolve_sophia_actor(p_auth_id,p_actor_id);
  PERFORM set_config('request.jwt.claim.sub',p_auth_id::text,true);
  IF p_summary IS NULL OR length(p_summary)>6000 OR p_through<=p_previous OR p_previous<0 THEN RAISE EXCEPTION 'invalid_request' USING ERRCODE='22023'; END IF;
  SELECT * INTO conversation FROM sophia.conversations WHERE id=p_conversation_id AND owner_id=p_actor_id AND status='active' FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'conversation_not_found' USING ERRCODE='P0001'; END IF;
  IF conversation.summarized_through_turn<>p_previous THEN RAISE EXCEPTION 'context_conflict' USING ERRCODE='P0001'; END IF;
  UPDATE sophia.conversations SET summary=p_summary,summarized_through_turn=p_through WHERE id=p_conversation_id;
END;
$$;

-- Guarda vínculos apenas quando mudam; não acrescenta leituras a cada mensagem.
CREATE FUNCTION sophia.guard_workspace_link()
RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN
  IF TG_TABLE_NAME='conversations' THEN
    IF NEW.folder_id IS NOT NULL AND (TG_OP='INSERT' OR NEW.folder_id IS DISTINCT FROM OLD.folder_id OR (NEW.status='active' AND OLD.status='inactive')) THEN
      IF NOT EXISTS(SELECT 1 FROM sophia.folders WHERE id=NEW.folder_id AND owner_id=NEW.owner_id AND status='active') THEN
        RAISE EXCEPTION 'folder_not_found' USING ERRCODE='P0001';
      END IF;
    END IF;
  ELSE
    IF NEW.source_conversation_id IS NOT NULL AND (TG_OP='INSERT' OR NEW.source_conversation_id IS DISTINCT FROM OLD.source_conversation_id) THEN
      IF NOT EXISTS(SELECT 1 FROM sophia.conversations WHERE id=NEW.source_conversation_id AND owner_id=NEW.owner_id) THEN
        RAISE EXCEPTION 'conversation_not_found' USING ERRCODE='P0001';
      END IF;
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

-- Criação da conversa e vínculo de pasta em uma única ida ao banco.
CREATE FUNCTION sophia.save_workspace(p_auth_id uuid,p_actor_id uuid,p_conversation_id uuid,p_values jsonb)
RETURNS jsonb LANGUAGE plpgsql SET search_path=pg_catalog AS $$
DECLARE chat sophia.conversations; target_folder uuid; changed boolean;
BEGIN
  PERFORM users.resolve_sophia_actor(p_auth_id,p_actor_id);
  PERFORM set_config('request.jwt.claim.sub',p_auth_id::text,true);
  IF p_conversation_id IS NULL OR p_values IS NULL OR jsonb_typeof(p_values)<>'object' OR EXISTS(SELECT 1 FROM jsonb_object_keys(p_values) AS field WHERE field NOT IN ('folderId')) THEN
    RAISE EXCEPTION 'invalid_request' USING ERRCODE='22023';
  END IF;
  IF p_values ? 'folderId' THEN
    target_folder:=(p_values->>'folderId')::uuid;
    IF target_folder IS NOT NULL THEN
      PERFORM 1 FROM sophia.folders WHERE id=target_folder AND owner_id=p_actor_id AND status='active' FOR UPDATE;
      IF NOT FOUND THEN RAISE EXCEPTION 'folder_not_found' USING ERRCODE='P0001'; END IF;
    END IF;
  END IF;
  INSERT INTO sophia.conversations(id,owner_id,title) VALUES(p_conversation_id,p_actor_id,'Nova conversa') ON CONFLICT(id) DO NOTHING;
  SELECT * INTO chat FROM sophia.conversations WHERE id=p_conversation_id AND owner_id=p_actor_id AND status='active' FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'conversation_not_found' USING ERRCODE='P0001'; END IF;
  changed:=(p_values ? 'folderId') AND chat.folder_id IS DISTINCT FROM target_folder;
  IF changed THEN
    UPDATE sophia.conversations SET folder_id=target_folder WHERE id=p_conversation_id RETURNING * INTO chat;
  END IF;
  RETURN jsonb_build_object('id',chat.id,'title',chat.title,'folderId',chat.folder_id,'updatedAt',chat.updated_at);
END;
$$;

-- Exclusão física de chats do dono, sem DELETE direto para o serviço/cliente.
CREATE FUNCTION sophia.delete_conversations(p_auth_id uuid,p_actor_id uuid,p_ids uuid[])
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE chat record;
BEGIN
  PERFORM users.resolve_sophia_actor(p_auth_id,p_actor_id);
  PERFORM set_config('request.jwt.claim.sub',p_auth_id::text,true);
  IF p_ids IS NULL OR cardinality(p_ids) NOT BETWEEN 1 AND 1000 OR array_position(p_ids,NULL) IS NOT NULL
    OR cardinality(p_ids)<>(SELECT count(DISTINCT id) FROM unnest(p_ids) AS id) THEN
    RAISE EXCEPTION 'invalid_request' USING ERRCODE='22023';
  END IF;
  FOR chat IN SELECT id,owner_id FROM sophia.conversations WHERE id=ANY(p_ids) ORDER BY id FOR UPDATE LOOP
    IF chat.owner_id<>p_actor_id THEN RAISE EXCEPTION 'conversation_not_found' USING ERRCODE='P0001'; END IF;
    IF sophia.has_pending(chat.id) THEN RAISE EXCEPTION 'conversation_busy' USING ERRCODE='P0001'; END IF;
  END LOOP;
  -- Aguardar locks não concede acesso permanente: revalidar antes de excluir.
  PERFORM users.resolve_sophia_actor(p_auth_id,p_actor_id);
  PERFORM documents.delete_chat_materials(p_auth_id,p_actor_id,p_ids);
  DELETE FROM sophia.messages WHERE conversation_id=ANY(p_ids);
  DELETE FROM sophia.conversations WHERE id=ANY(p_ids) AND owner_id=p_actor_id;
END;
$$;

CREATE FUNCTION sophia.delete_folder(p_auth_id uuid,p_actor_id uuid,p_folder_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE folder sophia.folders; conversation_ids uuid[];
BEGIN
  PERFORM users.resolve_sophia_actor(p_auth_id,p_actor_id);
  PERFORM set_config('request.jwt.claim.sub',p_auth_id::text,true);
  IF p_folder_id IS NULL THEN RAISE EXCEPTION 'invalid_request' USING ERRCODE='22023'; END IF;
  SELECT * INTO folder FROM sophia.folders WHERE id=p_folder_id FOR UPDATE;
  IF NOT FOUND THEN RETURN; END IF;
  IF folder.owner_id<>p_actor_id THEN RAISE EXCEPTION 'folder_not_found' USING ERRCODE='P0001'; END IF;
  -- Inclui também conversas inativas ainda vinculadas à pasta.
  SELECT array_agg(id ORDER BY id) INTO conversation_ids FROM (SELECT id FROM sophia.conversations WHERE folder_id=p_folder_id ORDER BY id FOR UPDATE) locked;
  -- A exclusão da pasta não se limita ao lote carregado no navegador.
  IF conversation_ids IS NOT NULL THEN
    IF EXISTS(SELECT 1 FROM sophia.conversations WHERE id=ANY(conversation_ids) AND (owner_id<>p_actor_id OR sophia.has_pending(id))) THEN
      RAISE EXCEPTION 'conversation_busy' USING ERRCODE='P0001';
    END IF;
    PERFORM users.resolve_sophia_actor(p_auth_id,p_actor_id);
    PERFORM documents.delete_chat_materials(p_auth_id,p_actor_id,conversation_ids);
    DELETE FROM sophia.messages WHERE conversation_id=ANY(conversation_ids);
    DELETE FROM sophia.conversations WHERE id=ANY(conversation_ids) AND owner_id=p_actor_id;
  END IF;
  PERFORM users.resolve_sophia_actor(p_auth_id,p_actor_id);
  DELETE FROM sophia.folders WHERE id=p_folder_id AND owner_id=p_actor_id;
END;
$$;

-- Escritas de memoria: clientes nao decidem autoria nem publicacao compartilhada.
CREATE FUNCTION sophia.save_memory(p_auth_id uuid,p_actor_id uuid,p_id uuid,p_content text,p_scope text,p_source_id uuid,p_previous text,p_publish boolean)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE actor jsonb; item sophia.memories; result sophia.memories; cleaned text;
BEGIN
  actor:=users.resolve_sophia_actor(p_auth_id,p_actor_id);
  PERFORM set_config('request.jwt.claim.sub',p_auth_id::text,true);
  IF p_id IS NULL OR p_content IS NULL OR p_scope IS NULL OR p_scope NOT IN ('personal','organization') OR p_publish IS NULL
    OR btrim(p_content)='' OR length(p_content)>32000 OR length(p_previous)>32000 THEN
    RAISE EXCEPTION 'invalid_request' USING ERRCODE='22023';
  END IF;
  cleaned:=btrim(p_content);
  SELECT * INTO item FROM sophia.memories WHERE id=p_id FOR UPDATE;
  actor:=users.resolve_sophia_actor(p_auth_id,p_actor_id);
  IF item.id IS NOT NULL THEN
    IF item.status<>'active' OR (item.owner_id<>p_actor_id AND item.scope<>'organization') THEN
      RAISE EXCEPTION 'memory_not_found' USING ERRCODE='P0001';
    END IF;
    IF item.scope<>p_scope THEN RAISE EXCEPTION 'invalid_request' USING ERRCODE='22023'; END IF;
    IF NOT p_publish AND item.confirmed_at IS NOT NULL THEN RAISE EXCEPTION 'memory_conflict' USING ERRCODE='P0001'; END IF;
    IF item.content<>cleaned AND item.content IS DISTINCT FROM p_previous THEN RAISE EXCEPTION 'memory_conflict' USING ERRCODE='P0001'; END IF;
    IF item.content=cleaned AND (item.confirmed_at IS NOT NULL)=p_publish THEN RETURN to_jsonb(item); END IF;
    UPDATE sophia.memories SET content=cleaned,
      confirmed_at=CASE WHEN p_publish THEN clock_timestamp() END,
      confirmed_by=CASE WHEN p_publish THEN p_actor_id END
    WHERE id=p_id RETURNING * INTO result;
  ELSE
    INSERT INTO sophia.memories(id,owner_id,scope,content,source_conversation_id,confirmed_at,confirmed_by)
    VALUES(p_id,p_actor_id,p_scope,cleaned,p_source_id,CASE WHEN p_publish THEN clock_timestamp() END,CASE WHEN p_publish THEN p_actor_id END)
    RETURNING * INTO result;
  END IF;
  RETURN to_jsonb(result);
END;
$$;

CREATE FUNCTION sophia.set_memory_state(p_auth_id uuid,p_actor_id uuid,p_id uuid,p_action text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE actor jsonb; item sophia.memories; result sophia.memories;
BEGIN
  actor:=users.resolve_sophia_actor(p_auth_id,p_actor_id);
  PERFORM set_config('request.jwt.claim.sub',p_auth_id::text,true);
  IF p_id IS NULL OR p_action IS NULL OR p_action NOT IN ('confirm','forget') THEN RAISE EXCEPTION 'invalid_request' USING ERRCODE='22023'; END IF;
  SELECT * INTO item FROM sophia.memories WHERE id=p_id FOR UPDATE;
  actor:=users.resolve_sophia_actor(p_auth_id,p_actor_id);
  IF item.id IS NULL OR (item.owner_id<>p_actor_id AND item.scope<>'organization') THEN
    RAISE EXCEPTION 'memory_not_found' USING ERRCODE='P0001';
  END IF;
  IF p_action='confirm' AND item.status<>'active' THEN RAISE EXCEPTION 'memory_not_found' USING ERRCODE='P0001'; END IF;
  IF (p_action='confirm' AND item.confirmed_at IS NOT NULL) OR (p_action='forget' AND item.status='inactive') THEN RETURN to_jsonb(item); END IF;
  IF p_action='confirm' THEN
    UPDATE sophia.memories SET confirmed_at=clock_timestamp(),confirmed_by=p_actor_id WHERE id=p_id RETURNING * INTO result;
  ELSE
    UPDATE sophia.memories SET status='inactive' WHERE id=p_id RETURNING * INTO result;
  END IF;
  RETURN to_jsonb(result);
END;
$$;

-- Requer documents antes da instalacao desta funcao.
CREATE FUNCTION sophia.register_document_run(p_auth_id uuid,p_actor_id uuid,p_conversation_id uuid,p_request_id uuid,p_message text,p_documents uuid[])
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE conversation sophia.conversations; previous text; position integer; previous_documents uuid[]; item_id uuid; display_message text;
BEGIN
  PERFORM users.resolve_sophia_actor(p_auth_id,p_actor_id);
  PERFORM set_config('request.jwt.claim.sub',p_auth_id::text,true);
  IF p_conversation_id IS NULL OR p_request_id IS NULL OR p_message IS NULL OR length(p_message)>12000 OR p_documents IS NULL OR array_position(p_documents,NULL) IS NOT NULL OR cardinality(p_documents) NOT BETWEEN 1 AND 20 THEN
    RAISE EXCEPTION 'invalid_request' USING ERRCODE='22023';
  END IF;
  IF cardinality(p_documents)<>(SELECT count(DISTINCT id) FROM unnest(p_documents) AS id) OR
    cardinality(p_documents)<>(SELECT count(*) FROM documents.documents d
      WHERE d.id=ANY(p_documents) AND d.original_file_id IS NOT NULL AND d.status='active' AND d.owner_id=p_actor_id AND (d.retention='archive' OR d.conversation_id=p_conversation_id))
    THEN RAISE EXCEPTION 'document_not_found' USING ERRCODE='P0001'; END IF;
  SELECT coalesce(nullif(btrim(p_message),''),d.name) INTO display_message FROM documents.documents d WHERE d.id=p_documents[1];
  INSERT INTO sophia.conversations(id,owner_id,title) VALUES(p_conversation_id,p_actor_id,left(regexp_replace(display_message,'\s+',' ','g'),120)) ON CONFLICT(id) DO NOTHING;
  SELECT * INTO conversation FROM sophia.conversations WHERE id=p_conversation_id AND owner_id=p_actor_id AND status='active' FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'conversation_not_found' USING ERRCODE='P0001'; END IF;
  PERFORM users.resolve_sophia_actor(p_auth_id,p_actor_id);
  SELECT content INTO previous FROM sophia.messages WHERE conversation_id=p_conversation_id AND request_id=p_request_id AND role='user';
  IF FOUND THEN
    SELECT array_agg(md.document_id ORDER BY md.position) INTO previous_documents FROM documents.message_documents md JOIN sophia.messages m ON m.id=md.message_id WHERE m.conversation_id=p_conversation_id AND m.request_id=p_request_id AND m.role='user' AND md.status='active';
    IF previous<>p_message OR previous_documents IS DISTINCT FROM p_documents THEN RAISE EXCEPTION 'request_conflict' USING ERRCODE='P0001'; END IF;
    RETURN sophia.get_run_result(p_auth_id,p_actor_id,p_conversation_id,p_request_id)||jsonb_build_object('created',false);
  END IF;
  PERFORM sophia.claim_request_slot(p_auth_id,p_actor_id,p_conversation_id);
  PERFORM d.id FROM documents.documents d WHERE d.id=ANY(p_documents) AND d.original_file_id IS NOT NULL AND d.status='active'
    AND d.owner_id=p_actor_id AND (d.retention='archive' OR d.conversation_id=p_conversation_id) ORDER BY d.id FOR UPDATE;
  GET DIAGNOSTICS position = ROW_COUNT;
  IF position<>cardinality(p_documents) THEN
    RAISE EXCEPTION 'document_not_found' USING ERRCODE='P0001';
  END IF;
  SELECT coalesce(max(turn_index),0)+1 INTO position FROM sophia.messages WHERE conversation_id=p_conversation_id;
  INSERT INTO sophia.messages(conversation_id,request_id,turn_index,role,content) VALUES(p_conversation_id,p_request_id,position,'user',p_message) RETURNING id INTO item_id;
  INSERT INTO documents.message_documents(message_id,document_id,position) SELECT item_id,id,ordinality-1 FROM unnest(p_documents) WITH ORDINALITY AS source(id,ordinality);
  UPDATE sophia.conversations SET
    title=CASE WHEN position=1 THEN left(regexp_replace(display_message,'\s+',' ','g'),120) ELSE title END WHERE id=p_conversation_id;
  RETURN jsonb_build_object('created',true,'result',NULL,'activeUntil',NULL);
END;
$$;

CREATE FUNCTION sophia.register_processing_run(p_auth uuid,p_actor uuid,p_conversation uuid,p_request uuid,p_message text,p_documents uuid[])
RETURNS jsonb LANGUAGE plpgsql SET search_path=pg_catalog AS $$
DECLARE result jsonb;
BEGIN
  result:=sophia.register_document_run(p_auth,p_actor,p_conversation,p_request,p_message,p_documents);
  IF (result->>'created')::boolean THEN
    PERFORM set_config('request.jwt.claim.sub',p_auth::text,true);
    UPDATE sophia.messages SET background_processing=true
    WHERE conversation_id=p_conversation AND request_id=p_request AND role='user';
  END IF;
  RETURN result;
END;
$$;

CREATE FUNCTION sophia.save_training(p_auth uuid,p_actor uuid,p_id uuid,p_conversation uuid,p_data jsonb,p_source jsonb,p_skills jsonb)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE entry jsonb;
BEGIN
 PERFORM users.resolve_sophia_actor(p_auth,p_actor);PERFORM set_config('request.jwt.claim.sub',p_auth::text,true);
 PERFORM 1 FROM sophia.conversations WHERE id=p_conversation AND owner_id=p_actor AND status='active' FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'conversation_not_found' USING ERRCODE='P0001'; END IF;
 PERFORM users.resolve_sophia_actor(p_auth,p_actor);
 IF EXISTS(SELECT 1 FROM sophia.trainings WHERE id=p_id) THEN
  IF NOT EXISTS(SELECT 1 FROM sophia.trainings WHERE id=p_id AND owner_id=p_actor AND source_conversation_id=p_conversation) THEN RAISE EXCEPTION 'access_denied' USING ERRCODE='42501'; END IF;RETURN;
 END IF;
 IF jsonb_typeof(p_source) IS DISTINCT FROM 'array' OR jsonb_typeof(p_skills) IS DISTINCT FROM 'array' OR jsonb_array_length(p_skills) NOT BETWEEN 1 AND 100 THEN RAISE EXCEPTION 'invalid_request' USING ERRCODE='22023'; END IF;
 INSERT INTO sophia.trainings(id,owner_id,title,understanding,questions,source_content,source_conversation_id) VALUES(p_id,p_actor,p_data->>'title',p_data->>'understanding',p_data->'questions',p_source,p_conversation);
 FOR entry IN SELECT value FROM jsonb_array_elements(p_skills) LOOP
  INSERT INTO sophia.skills(id,training_id,name,kind,content) VALUES((entry->>'id')::uuid,p_id,entry->>'name',entry->>'kind',entry->>'content');
 END LOOP;
END;
$$;

CREATE FUNCTION sophia.edit_skill(p_auth uuid,p_actor uuid,p_id uuid,p_name text,p_content text,p_previous text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE actor jsonb; item sophia.skills; training sophia.trainings;
BEGIN
 actor:=users.resolve_sophia_actor(p_auth,p_actor);PERFORM set_config('request.jwt.claim.sub',p_auth::text,true);
 SELECT * INTO item FROM sophia.skills WHERE id=p_id AND status='active' FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'skill_not_found' USING ERRCODE='P0001'; END IF;
 SELECT * INTO training FROM sophia.trainings WHERE id=item.training_id;
 actor:=users.resolve_sophia_actor(p_auth,p_actor);
 IF item.content IS DISTINCT FROM p_previous THEN RAISE EXCEPTION 'skill_conflict' USING ERRCODE='P0001'; END IF;
 IF nullif(btrim(p_name),'') IS NULL OR length(p_name)>120 OR nullif(btrim(p_content),'') IS NULL THEN RAISE EXCEPTION 'invalid_request' USING ERRCODE='22023'; END IF;
 UPDATE sophia.skills SET name=btrim(p_name),content=p_content WHERE id=p_id;
END;
$$;

CREATE FUNCTION sophia.publish_training(p_auth uuid,p_actor uuid,p_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE actor jsonb;
BEGIN
 actor:=users.resolve_sophia_actor(p_auth,p_actor);PERFORM set_config('request.jwt.claim.sub',p_auth::text,true);
 PERFORM 1 FROM sophia.trainings WHERE id=p_id AND status='active' FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'training_not_found' USING ERRCODE='P0001'; END IF;
 actor:=users.resolve_sophia_actor(p_auth,p_actor);
 UPDATE sophia.skills SET published_at=clock_timestamp(),published_by=p_actor WHERE training_id=p_id AND status='active' AND published_at IS NULL;
END;
$$;

CREATE FUNCTION sophia.revise_training(p_auth uuid,p_actor uuid,p_id uuid,p_data jsonb,p_updates jsonb)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE actor jsonb; training sophia.trainings; entry jsonb; item sophia.skills;
BEGIN
 actor:=users.resolve_sophia_actor(p_auth,p_actor);PERFORM set_config('request.jwt.claim.sub',p_auth::text,true);
 SELECT * INTO training FROM sophia.trainings WHERE id=p_id AND status='active' FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'training_not_found' USING ERRCODE='P0001'; END IF;
 actor:=users.resolve_sophia_actor(p_auth,p_actor);
 IF training.understanding IS DISTINCT FROM p_data->>'previousUnderstanding' THEN RAISE EXCEPTION 'skill_conflict' USING ERRCODE='P0001'; END IF;
 FOR entry IN SELECT value FROM jsonb_array_elements(p_updates) LOOP
  SELECT * INTO item FROM sophia.skills WHERE id=(entry->>'id')::uuid AND training_id=p_id AND status='active' FOR UPDATE;
  IF NOT FOUND OR item.content IS DISTINCT FROM entry->>'previousContent' THEN RAISE EXCEPTION 'skill_conflict' USING ERRCODE='P0001'; END IF;
  IF nullif(btrim(entry->>'content'),'') IS NULL THEN RAISE EXCEPTION 'invalid_request' USING ERRCODE='22023'; END IF;
  UPDATE sophia.skills SET content=entry->>'content' WHERE id=item.id;
 END LOOP;
 UPDATE sophia.trainings SET understanding=p_data->>'understanding',questions=p_data->'questions' WHERE id=p_id;
END;
$$;

-- Cada registro novo tem um único tipo de conhecimento.
CREATE FUNCTION sophia.create_knowledge(p_auth uuid,p_actor uuid,p_kind text,p_id uuid,p_name text,p_content text,p_questions jsonb,p_sources jsonb,p_conversation uuid)
RETURNS timestamptz LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE actor jsonb; modified timestamptz; source_id uuid;
BEGIN
 actor:=users.resolve_sophia_actor(p_auth,p_actor);
 IF p_kind IS NULL OR p_kind NOT IN ('training','skill') OR p_id IS NULL
    OR nullif(btrim(p_name),'') IS NULL OR length(btrim(p_name))>120 OR nullif(btrim(p_content),'') IS NULL
    OR jsonb_typeof(p_sources) IS DISTINCT FROM 'array' OR jsonb_typeof(p_questions) IS DISTINCT FROM 'array' THEN
   RAISE EXCEPTION 'invalid_request' USING ERRCODE='22023';
 END IF;
 IF p_conversation IS NOT NULL AND NOT EXISTS(SELECT 1 FROM sophia.conversations WHERE id=p_conversation AND owner_id=p_actor AND status='active') THEN
   RAISE EXCEPTION 'conversation_not_found' USING ERRCODE='P0001';
 END IF;
 FOR source_id IN SELECT DISTINCT (entry->>'id')::uuid FROM jsonb_array_elements(p_sources) entry
   WHERE entry->>'id' ~* '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$' ORDER BY 1 LOOP
   PERFORM 1 FROM documents.documents d
    WHERE d.id=source_id AND d.status='active' AND (d.owner_id=p_actor OR d.scope='organization')
      AND (d.retention='archive' OR d.conversation_id=p_conversation) FOR UPDATE OF d;
   IF NOT FOUND THEN RAISE EXCEPTION 'document_not_found' USING ERRCODE='P0001'; END IF;
 END LOOP;
 actor:=users.resolve_sophia_actor(p_auth,p_actor);
 PERFORM set_config('request.jwt.claim.sub',p_auth::text,true);
 IF p_kind='training' THEN
   INSERT INTO sophia.trainings(id,owner_id,title,understanding,questions,source_content,source_conversation_id,published_at)
   VALUES(p_id,p_actor,btrim(p_name),btrim(p_content),p_questions,p_sources,p_conversation,clock_timestamp()) RETURNING updated_at INTO modified;
 ELSE
   INSERT INTO sophia.skills(id,name,kind,content,source_content,published_at,published_by)
   VALUES(p_id,btrim(p_name),'procedure',btrim(p_content),p_sources,clock_timestamp(),p_actor) RETURNING updated_at INTO modified;
 END IF;
 RETURN modified;
END;
$$;

CREATE FUNCTION sophia.remove_knowledge(p_auth uuid,p_actor uuid,p_kind text,p_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE actor jsonb;
BEGIN
 actor:=users.resolve_sophia_actor(p_auth,p_actor);
 PERFORM set_config('request.jwt.claim.sub',p_auth::text,true);
 IF p_kind='training' THEN
   PERFORM 1 FROM sophia.trainings WHERE id=p_id FOR UPDATE;
 ELSIF p_kind='skill' THEN
   PERFORM 1 FROM sophia.skills WHERE id=p_id AND training_id IS NULL FOR UPDATE;
 ELSE RAISE EXCEPTION 'invalid_request' USING ERRCODE='22023'; END IF;
 IF NOT FOUND THEN RETURN; END IF;
 actor:=users.resolve_sophia_actor(p_auth,p_actor);
 IF p_kind='training' THEN UPDATE sophia.trainings SET status='inactive' WHERE id=p_id AND status='active';
 ELSE UPDATE sophia.skills SET status='inactive' WHERE id=p_id AND status='active'; END IF;
END;
$$;

-- Conclui o turno e efetiva apenas a proposta ja apresentada neste chat.
CREATE FUNCTION sophia.finish_knowledge_run(p_auth uuid,p_actor uuid,p_conversation uuid,p_request uuid,p_result jsonb,p_event jsonb)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE
  actor jsonb;
  previous jsonb;
  previous_message uuid;
  proposal jsonb;
  snapshot jsonb;
  target uuid;
  operation text;
  event_kind text := p_event->>'kind';
BEGIN
  actor:=users.resolve_sophia_actor(p_auth,p_actor);
  PERFORM set_config('request.jwt.claim.sub',p_auth::text,true);
  PERFORM 1 FROM sophia.conversations
    WHERE id=p_conversation AND owner_id=p_actor AND status='active'
    FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'run_not_pending' USING ERRCODE='P0001'; END IF;
  PERFORM sophia.require_running(p_conversation,p_request);
  actor:=users.resolve_sophia_actor(p_auth,p_actor);

  SELECT id,response->'knowledgeEvent' INTO previous_message,previous FROM sophia.messages
    WHERE conversation_id=p_conversation AND role='assistant' AND status='active' AND response?'knowledgeEvent'
    ORDER BY turn_index DESC LIMIT 1;

  IF event_kind='proposal' THEN
    IF p_event#>>'{proposal,id}' IS DISTINCT FROM p_request::text
      OR nullif(btrim(p_event#>>'{proposal,preview}'),'') IS NULL
      OR nullif(btrim(p_event#>>'{proposal,question}'),'') IS NULL
      OR coalesce(p_event#>>'{proposal,operation}','') NOT IN
        ('personal_memory','publish_office_memory','create_office_training','create_training','create_skill','save_training','publish_training','revise_training','update_training')
    THEN RAISE EXCEPTION 'invalid_request' USING ERRCODE='22023'; END IF;
    IF position(p_event#>>'{proposal,preview}' IN coalesce(p_result#>>'{reply,knowledgePreview}',p_result->>'text'))=0
      OR position(p_event#>>'{proposal,question}' IN p_result->>'text')=0
    THEN RAISE EXCEPTION 'invalid_model_response' USING ERRCODE='22023'; END IF;
  ELSIF event_kind IN ('confirm','discard') THEN
    IF previous->>'kind' IS DISTINCT FROM 'proposal'
      OR previous#>>'{proposal,id}' IS DISTINCT FROM p_event->>'id'
      OR p_event->>'id' IS NULL OR p_event->>'id'=p_request::text
    THEN RAISE EXCEPTION 'knowledge_proposal_conflict' USING ERRCODE='P0001'; END IF;
    PERFORM 1 FROM sophia.messages WHERE conversation_id=p_conversation AND request_id=p_request
      AND role='user' AND status='active' AND btrim(content)<>'';
    IF NOT FOUND THEN RAISE EXCEPTION 'invalid_request' USING ERRCODE='22023'; END IF;
    IF event_kind='confirm' THEN
      proposal:=previous->'proposal';
      operation:=proposal->>'operation';
      target:=(proposal->>'id')::uuid;
      CASE operation
        WHEN 'personal_memory' THEN
          PERFORM sophia.save_memory(p_auth,p_actor,target,proposal->>'content','personal',p_conversation,NULL,true);
        WHEN 'publish_office_memory' THEN
          PERFORM sophia.save_memory(p_auth,p_actor,target,proposal->>'content','organization',p_conversation,NULL,true);
        WHEN 'create_training','create_skill' THEN
          PERFORM sophia.create_knowledge(p_auth,p_actor,CASE operation WHEN 'create_training' THEN 'training' ELSE 'skill' END,
            target,proposal->>'name',proposal->>'content',coalesce(proposal->'questions','[]'),proposal->'sources',p_conversation);
        WHEN 'update_training' THEN
          UPDATE sophia.trainings SET understanding=proposal->>'content' WHERE id=(proposal->>'trainingId')::uuid
            AND owner_id=p_actor AND source_conversation_id=p_conversation AND status='active' AND understanding=proposal->>'previousContent';
          IF NOT FOUND THEN RAISE EXCEPTION 'knowledge_conflict' USING ERRCODE='P0001'; END IF;
        WHEN 'create_office_training' THEN
          PERFORM sophia.save_training(p_auth,p_actor,target,p_conversation,proposal->'data',proposal->'sources',proposal->'skills');
          PERFORM sophia.publish_training(p_auth,p_actor,target);
        WHEN 'save_training' THEN
          PERFORM sophia.save_training(p_auth,p_actor,target,p_conversation,proposal->'data',proposal->'sources',proposal->'skills');
          IF (proposal->>'publish')::boolean THEN PERFORM sophia.publish_training(p_auth,p_actor,target); END IF;
        WHEN 'publish_training','revise_training' THEN
          target:=(proposal->>'trainingId')::uuid;
          PERFORM 1 FROM sophia.trainings WHERE id=target AND owner_id=p_actor AND source_conversation_id=p_conversation AND status='active' FOR UPDATE;
          IF NOT FOUND THEN RAISE EXCEPTION 'training_not_found' USING ERRCODE='P0001'; END IF;
          PERFORM 1 FROM sophia.skills WHERE training_id=target AND status='active' ORDER BY id FOR UPDATE;
          SELECT jsonb_build_object('id',t.id,'title',t.title,'understanding',t.understanding,'questions',t.questions,
            'skills',(SELECT coalesce(jsonb_agg(jsonb_build_object('id',s.id,'name',s.name,'kind',s.kind,'content',s.content,
                'published',s.published_at IS NOT NULL) ORDER BY (s.kind='common') DESC,s.created_at,s.id),'[]'::jsonb)
              FROM sophia.skills s WHERE s.training_id=t.id AND s.status='active'))
          INTO snapshot FROM sophia.trainings t WHERE t.id=target;
          IF snapshot IS DISTINCT FROM (proposal->'snapshot')-'published'
            OR ((proposal->'snapshot')?'published' AND (proposal#>>'{snapshot,published}')::boolean IS DISTINCT FROM
              (SELECT t.published_at IS NOT NULL FROM sophia.trainings t WHERE t.id=target))
          THEN RAISE EXCEPTION 'skill_conflict' USING ERRCODE='P0001'; END IF;
          IF operation='publish_training' THEN
            PERFORM sophia.publish_training(p_auth,p_actor,target);
          ELSE
            PERFORM sophia.revise_training(p_auth,p_actor,target,proposal->'data',proposal->'changes');
          END IF;
        ELSE RAISE EXCEPTION 'invalid_request' USING ERRCODE='22023';
      END CASE;
    END IF;
  ELSE
    RAISE EXCEPTION 'invalid_request' USING ERRCODE='22023';
  END IF;
  -- Keep the visible message and retain only the latest pending private payload.
  IF previous->>'kind'='proposal' THEN
    UPDATE sophia.messages SET response=response-'knowledgeEvent' WHERE id=previous_message;
  END IF;
  PERFORM sophia.finish_run(p_auth,p_actor,p_conversation,p_request,p_result||jsonb_build_object('knowledgeEvent',p_event));
END;
$$;

-- Edicao humana pela area de gestao. O timestamp preserva a precisao da leitura.
CREATE FUNCTION sophia.edit_knowledge(p_auth uuid,p_actor uuid,p_kind text,p_id uuid,p_name text,p_content text,p_expected timestamptz)
RETURNS timestamptz LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE
  actor jsonb;
  training sophia.trainings;
  skill sophia.skills;
  modified timestamptz;
  cleaned_name text := btrim(p_name);
  cleaned_content text := btrim(p_content);
BEGIN
  actor:=users.resolve_sophia_actor(p_auth,p_actor);
  IF p_kind IS NULL OR p_kind NOT IN ('training','skill') OR p_id IS NULL OR p_expected IS NULL
     OR (p_name IS NULL AND p_content IS NULL)
     OR (p_name IS NOT NULL AND (cleaned_name='' OR length(cleaned_name)>120))
     OR (p_content IS NOT NULL AND cleaned_content='') THEN
    RAISE EXCEPTION 'invalid_request' USING ERRCODE='22023';
  END IF;
  PERFORM set_config('request.jwt.claim.sub',p_auth::text,true);

  IF p_kind='training' THEN
    SELECT * INTO training FROM sophia.trainings WHERE id=p_id AND status='active' FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'training_not_found' USING ERRCODE='P0001'; END IF;
  ELSE
    SELECT * INTO skill FROM sophia.skills WHERE id=p_id AND training_id IS NULL AND status='active' FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'skill_not_found' USING ERRCODE='P0001'; END IF;
  END IF;

  actor:=users.resolve_sophia_actor(p_auth,p_actor);
  IF p_kind='training' THEN
    IF training.updated_at IS DISTINCT FROM p_expected THEN RAISE EXCEPTION 'knowledge_conflict' USING ERRCODE='P0001'; END IF;
    UPDATE sophia.trainings SET title=coalesce(cleaned_name,title),understanding=coalesce(cleaned_content,understanding)
    WHERE id=p_id AND ((p_name IS NOT NULL AND title IS DISTINCT FROM cleaned_name)
      OR (p_content IS NOT NULL AND understanding IS DISTINCT FROM cleaned_content)) RETURNING updated_at INTO modified;
    RETURN coalesce(modified,training.updated_at);
  ELSE
    IF skill.updated_at IS DISTINCT FROM p_expected THEN RAISE EXCEPTION 'knowledge_conflict' USING ERRCODE='P0001'; END IF;
    UPDATE sophia.skills SET name=coalesce(cleaned_name,name),content=coalesce(cleaned_content,content)
    WHERE id=p_id AND ((p_name IS NOT NULL AND name IS DISTINCT FROM cleaned_name)
      OR (p_content IS NOT NULL AND content IS DISTINCT FROM cleaned_content)) RETURNING updated_at INTO modified;
    RETURN coalesce(modified,skill.updated_at);
  END IF;
END;
$$;
