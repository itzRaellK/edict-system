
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
-- p_attempt (fase 3, 23/12/2026): com token, só a tentativa dona registra a falha; uma tentativa que perdeu o pedido
-- para outra não grava erro por cima dela. Sem token (varredura, job travado), como antes.
CREATE FUNCTION sophia.fail_run(p_auth_id uuid,p_actor_id uuid,p_conversation_id uuid,p_request_id uuid,p_note text DEFAULT NULL,p_code text DEFAULT NULL,p_attempt uuid DEFAULT NULL)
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
  IF p_attempt IS NOT NULL AND NOT EXISTS(SELECT 1 FROM sophia.messages WHERE conversation_id=p_conversation_id AND request_id=p_request_id
      AND role='user' AND run_attempt=p_attempt) THEN RETURN; END IF;
  -- Só um pedido ainda sem resposta recebe a falha; concluído ou cancelado permanece como está.
  failure:=jsonb_build_object('text',note,'model','','inputTokens',0,'outputTokens',0,'reply',
    jsonb_build_object('version',1,'conversationId',p_conversation_id,'requestId',p_request_id,'kind','error','text',note,'sources','[]'::jsonb,'handoff',NULL));
  INSERT INTO sophia.messages(conversation_id,request_id,turn_index,role,content,response)
    SELECT conversation_id,request_id,turn_index,'assistant',note,failure FROM sophia.messages
    WHERE conversation_id=p_conversation_id AND request_id=p_request_id AND role='user'
    ON CONFLICT(conversation_id,request_id,role) DO NOTHING;
  IF NOT FOUND THEN RETURN; END IF;
  -- A falha vai para o registro global de falhas (failures), com o código; vencido por prazo, run_expired.
  PERFORM failures.record_many(jsonb_build_array(jsonb_build_object('origin','job','place','Sophia · pedido',
    'code',coalesce(code,CASE WHEN p_note IS NULL THEN 'run_expired' ELSE 'run_failed' END),'actorId',p_actor_id::text,'correlationId',p_request_id::text)));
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
-- p_attempt (22/12/2026): com token, só a tentativa que abriu o pedido o conclui; sem token, como antes.
CREATE FUNCTION sophia.require_running(p_conversation_id uuid,p_request_id uuid,p_attempt uuid DEFAULT NULL)
RETURNS void LANGUAGE plpgsql STABLE SET search_path=pg_catalog AS $$
BEGIN
  IF NOT EXISTS(SELECT 1 FROM sophia.messages u WHERE u.conversation_id=p_conversation_id AND u.request_id=p_request_id
      AND u.role='user' AND u.status='active' AND u.run_until>clock_timestamp()
      AND (p_attempt IS NULL OR u.run_attempt IS NOT DISTINCT FROM p_attempt))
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

-- p_attempt (22/12/2026, docs/plans/idempotencia-dos-pedidos.md): a mesma tentativa que já abriu o pedido o reabre
-- (a confirmação se perdeu no caminho), sem novo evento; outra tentativa é recusada.
CREATE FUNCTION sophia.prepare_run(p_auth_id uuid,p_actor_id uuid,p_conversation_id uuid,p_request_id uuid,p_timeout_ms integer,p_attempt uuid DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SET search_path=pg_catalog AS $$
DECLARE actor jsonb; conversation sophia.conversations; position integer; records jsonb; lease timestamptz; owner uuid; retried timestamptz;
BEGIN
  actor:=users.resolve_sophia_actor(p_auth_id,p_actor_id);
  PERFORM set_config('request.jwt.claim.sub',p_auth_id::text,true);
  IF p_timeout_ms IS NULL OR p_timeout_ms NOT BETWEEN 1 AND 1800000 THEN RAISE EXCEPTION 'invalid_request' USING ERRCODE='22023'; END IF;
  SELECT * INTO conversation FROM sophia.conversations WHERE id=p_conversation_id AND owner_id=p_actor_id AND status='active' FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'conversation_not_found' USING ERRCODE='P0001'; END IF;
  SELECT turn_index,run_until,run_attempt,retried_at INTO position,lease,owner,retried FROM sophia.messages WHERE conversation_id=p_conversation_id AND request_id=p_request_id AND role='user' AND status='active';
  IF NOT FOUND THEN RAISE EXCEPTION 'run_not_found' USING ERRCODE='P0001'; END IF;
  IF EXISTS(SELECT 1 FROM sophia.messages WHERE conversation_id=p_conversation_id AND request_id=p_request_id AND role='assistant') THEN RAISE EXCEPTION 'run_not_pending' USING ERRCODE='P0001'; END IF;
  IF lease IS NOT NULL AND NOT (p_attempt IS NOT NULL AND owner=p_attempt AND lease>clock_timestamp()) THEN RAISE EXCEPTION 'run_already_started' USING ERRCODE='P0001'; END IF;
  SELECT coalesce(jsonb_agg(jsonb_build_object('id',m.id,'requestId',m.request_id,'turn',m.turn_index,
    'role',m.role,'text',m.content,'createdAt',m.created_at,'reply',m.response->'reply') ORDER BY m.turn_index,(m.role='assistant')),'[]'::jsonb)
  INTO records FROM (SELECT * FROM sophia.messages WHERE conversation_id=p_conversation_id AND status='active'
    AND turn_index>conversation.summarized_through_turn AND turn_index<=position ORDER BY turn_index,(role='assistant') LIMIT 201)m;
  IF jsonb_array_length(records)>200 THEN RAISE EXCEPTION 'context_too_large' USING ERRCODE='P0001'; END IF;
  -- Reaberto pela mesma tentativa: prazo e evento já estão gravados.
  IF lease IS NULL THEN
    UPDATE sophia.messages SET run_until=clock_timestamp()+((p_timeout_ms+30000)*interval '1 millisecond'),run_attempt=p_attempt,
      run_started_at=coalesce(run_started_at,clock_timestamp())
      WHERE conversation_id=p_conversation_id AND request_id=p_request_id AND role='user';
    INSERT INTO audit.events(event_type,actor_id,source_schema,source_table,record_id,notes)
      VALUES('sophia.started',p_actor_id::text,'backend','sophia_runs',p_request_id::text,'');
  END IF;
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
    'context',jsonb_build_object('summary',conversation.summary,'summarizedThroughTurn',conversation.summarized_through_turn,'messages',records),
    -- Reenvio (fase 3): desde quando a pessoa espera além do normal, para o aviso depois de 5 s.
    'retry',CASE WHEN retried IS NULL THEN NULL ELSE jsonb_build_object('retriedAt',retried,'extraSince',
      (SELECT run_started_at FROM sophia.messages WHERE conversation_id=p_conversation_id AND request_id=p_request_id AND role='user')) END);
END;
$$;

CREATE FUNCTION sophia.finish_run(p_auth_id uuid,p_actor_id uuid,p_conversation_id uuid,p_request_id uuid,p_result jsonb,p_attempt uuid DEFAULT NULL)
RETURNS void LANGUAGE plpgsql SET search_path=pg_catalog AS $$
DECLARE conversation sophia.conversations;
BEGIN
  PERFORM users.resolve_sophia_actor(p_auth_id,p_actor_id);
  PERFORM set_config('request.jwt.claim.sub',p_auth_id::text,true);
  SELECT * INTO conversation FROM sophia.conversations WHERE id=p_conversation_id AND owner_id=p_actor_id AND status='active' FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'conversation_not_found' USING ERRCODE='P0001'; END IF;
  PERFORM sophia.require_running(p_conversation_id,p_request_id,p_attempt);
  IF jsonb_typeof(p_result) IS DISTINCT FROM 'object' OR nullif(btrim(p_result->>'text'),'') IS NULL OR length(p_result->>'text')>12000
    OR p_result#>>'{reply,conversationId}' IS DISTINCT FROM p_conversation_id::text
    OR p_result#>>'{reply,requestId}' IS DISTINCT FROM p_request_id::text THEN RAISE EXCEPTION 'invalid_model_response' USING ERRCODE='22023'; END IF;
  INSERT INTO sophia.messages(conversation_id,request_id,turn_index,role,content,response)
    SELECT conversation_id,request_id,turn_index,'assistant',p_result->>'text',p_result FROM sophia.messages
    WHERE conversation_id=p_conversation_id AND request_id=p_request_id AND role='user';
  IF NOT FOUND THEN RAISE EXCEPTION 'run_not_found' USING ERRCODE='P0001'; END IF;
  -- Modelo e tokens sao uso, gravados em ai.usage (22/12/2026); o evento diz so o que aconteceu.
  INSERT INTO audit.events(event_type,actor_id,source_schema,source_table,record_id,notes)
    VALUES('sophia.completed',p_actor_id::text,'backend','sophia_runs',p_request_id::text,'');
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

-- Treinamento do escritorio, criado na tela ou confirmado no chat.
CREATE FUNCTION sophia.create_training(p_auth uuid,p_actor uuid,p_id uuid,p_content text,p_documents uuid[],p_conversation uuid)
RETURNS timestamptz LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE modified timestamptz; source_id uuid; linked integer:=0;
BEGIN
 PERFORM users.resolve_sophia_actor(p_auth,p_actor);
 IF p_id IS NULL OR nullif(btrim(p_content),'') IS NULL OR length(btrim(p_content))>32000 OR cardinality(coalesce(p_documents,'{}'))>10 THEN
   RAISE EXCEPTION 'invalid_request' USING ERRCODE='22023';
 END IF;
 IF p_conversation IS NOT NULL AND NOT EXISTS(SELECT 1 FROM sophia.conversations WHERE id=p_conversation AND owner_id=p_actor AND status='active') THEN
   RAISE EXCEPTION 'conversation_not_found' USING ERRCODE='P0001';
 END IF;
 PERFORM set_config('request.jwt.claim.sub',p_auth::text,true);
 INSERT INTO sophia.trainings(id,owner_id,understanding,source_conversation_id,published_at)
 VALUES(p_id,p_actor,btrim(p_content),p_conversation,clock_timestamp()) RETURNING updated_at INTO modified;
 -- Os anexos do chat usados como fonte, guardados no Backblaze (area ai) ao confirmar, viram arquivos de referencia do treinamento.
 FOR source_id IN SELECT DISTINCT unnest(coalesce(p_documents,'{}')) ORDER BY 1 LOOP
   PERFORM 1 FROM documents.documents d
    WHERE d.id=source_id AND d.status='active' AND d.area='ai' AND d.retention='archive' AND d.original_file_id IS NOT NULL
      AND (d.owner_id=p_actor OR d.scope='organization') FOR UPDATE OF d;
   -- Anexo que nao chegou ao Backblaze (original vencido) fica de fora: o texto do treinamento ja traz o conteudo.
   CONTINUE WHEN NOT FOUND;
   UPDATE documents.documents SET scope='organization' WHERE id=source_id AND scope<>'organization';
   INSERT INTO documents.knowledge_documents(document_id,training_id) VALUES(source_id,p_id);
   linked:=linked+1;
 END LOOP;
 RETURN modified;
END;
$$;

CREATE FUNCTION sophia.remove_training(p_auth uuid,p_actor uuid,p_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 PERFORM users.resolve_sophia_actor(p_auth,p_actor);
 PERFORM set_config('request.jwt.claim.sub',p_auth::text,true);
 PERFORM 1 FROM sophia.trainings WHERE id=p_id FOR UPDATE;
 IF NOT FOUND THEN RETURN; END IF;
 PERFORM users.resolve_sophia_actor(p_auth,p_actor);
 UPDATE sophia.trainings SET status='inactive' WHERE id=p_id AND status='active';
END;
$$;

-- Conclui o turno e efetiva apenas a proposta ja apresentada neste chat.
CREATE FUNCTION sophia.finish_knowledge_run(p_auth uuid,p_actor uuid,p_conversation uuid,p_request uuid,p_result jsonb,p_event jsonb,p_attempt uuid DEFAULT NULL)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE
  actor jsonb;
  previous jsonb;
  previous_message uuid;
  proposal jsonb;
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
  PERFORM sophia.require_running(p_conversation,p_request,p_attempt);
  actor:=users.resolve_sophia_actor(p_auth,p_actor);

  SELECT id,response->'knowledgeEvent' INTO previous_message,previous FROM sophia.messages
    WHERE conversation_id=p_conversation AND role='assistant' AND status='active' AND response?'knowledgeEvent'
    ORDER BY turn_index DESC LIMIT 1;

  IF event_kind='proposal' THEN
    IF p_event#>>'{proposal,id}' IS DISTINCT FROM p_request::text
      OR nullif(btrim(p_event#>>'{proposal,preview}'),'') IS NULL
      OR nullif(btrim(p_event#>>'{proposal,question}'),'') IS NULL
      OR coalesce(p_event#>>'{proposal,operation}','') NOT IN
        ('personal_memory','publish_office_memory','create_training','update_training')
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
        WHEN 'create_training' THEN
          PERFORM sophia.create_training(p_auth,p_actor,target,proposal->>'content',
            ARRAY(SELECT value::uuid FROM jsonb_array_elements_text(coalesce(proposal->'documentIds','[]')) value),p_conversation);
        WHEN 'update_training' THEN
          UPDATE sophia.trainings SET understanding=proposal->>'content' WHERE id=(proposal->>'trainingId')::uuid
            AND owner_id=p_actor AND source_conversation_id=p_conversation AND status='active' AND understanding=proposal->>'previousContent';
          IF NOT FOUND THEN RAISE EXCEPTION 'knowledge_conflict' USING ERRCODE='P0001'; END IF;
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
  PERFORM sophia.finish_run(p_auth,p_actor,p_conversation,p_request,p_result||jsonb_build_object('knowledgeEvent',p_event),p_attempt);
END;
$$;

-- Edicao humana pela area de gestao. O timestamp preserva a precisao da leitura.
CREATE FUNCTION sophia.edit_training(p_auth uuid,p_actor uuid,p_id uuid,p_content text,p_expected timestamptz)
RETURNS timestamptz LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE
  training sophia.trainings;
  modified timestamptz;
  cleaned_content text := btrim(p_content);
BEGIN
  PERFORM users.resolve_sophia_actor(p_auth,p_actor);
  IF p_id IS NULL OR p_expected IS NULL OR nullif(cleaned_content,'') IS NULL OR length(cleaned_content)>32000 THEN
    RAISE EXCEPTION 'invalid_request' USING ERRCODE='22023';
  END IF;
  PERFORM set_config('request.jwt.claim.sub',p_auth::text,true);
  SELECT * INTO training FROM sophia.trainings WHERE id=p_id AND status='active' FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'training_not_found' USING ERRCODE='P0001'; END IF;
  PERFORM users.resolve_sophia_actor(p_auth,p_actor);
  IF training.updated_at IS DISTINCT FROM p_expected THEN RAISE EXCEPTION 'knowledge_conflict' USING ERRCODE='P0001'; END IF;
  UPDATE sophia.trainings SET understanding=cleaned_content
  WHERE id=p_id AND understanding IS DISTINCT FROM cleaned_content RETURNING updated_at INTO modified;
  RETURN coalesce(modified,training.updated_at);
END;
$$;

-- Ficha de contexto de um treinamento ou de uma instrucao, gravada pelo worker (autor edict). So grava se o conjunto
-- (texto + arquivos ativos) ainda for o mesmo de quando a ficha foi gerada; senao a proxima geracao refaz.
CREATE FUNCTION sophia.save_knowledge_context(p_training uuid,p_instruction uuid,p_context text,p_hash text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE cleaned text:=nullif(btrim(p_context),'');
BEGIN
  IF num_nonnulls(p_training,p_instruction)<>1 OR cleaned IS NULL OR length(cleaned)>2000 THEN
    RAISE EXCEPTION 'invalid_request' USING ERRCODE='22023'; END IF;
  IF documents.knowledge_hash(p_training,p_instruction) IS DISTINCT FROM p_hash THEN RETURN false; END IF;
  IF p_training IS NOT NULL THEN
    UPDATE sophia.trainings SET context=cleaned,context_hash=p_hash WHERE id=p_training AND status='active';
  ELSE
    UPDATE sophia.instructions SET context=cleaned,context_hash=p_hash WHERE id=p_instruction AND status='active';
  END IF;
  RETURN FOUND;
END;
$$;

-- Fase 3 de docs/plans/idempotencia-dos-pedidos.md (23/12/2026). Gravada antes da primeira chamada ao modelo de um pedido,
-- pela tentativa dona: sem a marca, nenhum modelo foi chamado e o pedido pode ser reenviado sem cobrança em dobro.
CREATE FUNCTION sophia.mark_model_started(p_auth_id uuid,p_actor_id uuid,p_conversation_id uuid,p_request_id uuid,p_attempt uuid)
RETURNS void LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN
  PERFORM users.resolve_sophia_actor(p_auth_id,p_actor_id);
  UPDATE sophia.messages u SET model_started_at=coalesce(u.model_started_at,clock_timestamp())
    FROM sophia.conversations c
    WHERE c.id=u.conversation_id AND c.owner_id=p_actor_id AND c.status='active'
      AND u.conversation_id=p_conversation_id AND u.request_id=p_request_id AND u.role='user' AND u.status='active'
      AND u.run_attempt IS NOT DISTINCT FROM p_attempt AND u.run_until>clock_timestamp()
      AND NOT EXISTS(SELECT 1 FROM sophia.messages a WHERE a.conversation_id=u.conversation_id AND a.request_id=u.request_id AND a.role='assistant');
  -- Outra tentativa assumiu, o prazo venceu ou o pedido terminou (inclusive cancelado): o modelo não é chamado.
  IF NOT FOUND THEN RAISE EXCEPTION 'run_not_pending' USING ERRCODE='P0001'; END IF;
END;
$$;

-- A única nova tentativa de um pedido: só sem resposta (concluído, falho ou cancelado nunca volta), sem chamada de modelo
-- iniciada e sem reenvio anterior. Libera o prazo e o token para a próxima tentativa abrir o pedido. Só quem concede
-- recebe true: a trava da conversa ordena chamadas simultâneas, e a segunda (ou uma repetição) recebe false.
CREATE FUNCTION sophia.claim_retry(p_auth_id uuid,p_actor_id uuid,p_conversation_id uuid,p_request_id uuid)
RETURNS boolean LANGUAGE plpgsql SET search_path=pg_catalog AS $$
DECLARE row_id uuid; model_at timestamptz; retried timestamptz; lease timestamptz;
BEGIN
  PERFORM users.resolve_sophia_actor(p_auth_id,p_actor_id);
  PERFORM 1 FROM sophia.conversations WHERE id=p_conversation_id AND owner_id=p_actor_id AND status='active' FOR UPDATE;
  IF NOT FOUND THEN RETURN false; END IF;
  SELECT u.id,u.model_started_at,u.retried_at,u.run_until INTO row_id,model_at,retried,lease FROM sophia.messages u
    WHERE u.conversation_id=p_conversation_id AND u.request_id=p_request_id AND u.role='user' AND u.status='active'
      AND NOT EXISTS(SELECT 1 FROM sophia.messages a WHERE a.conversation_id=u.conversation_id AND a.request_id=u.request_id AND a.role='assistant');
  IF row_id IS NULL OR model_at IS NOT NULL THEN RETURN false; END IF;
  IF retried IS NOT NULL THEN RETURN false; END IF;
  -- A espera extra conta desde a primeira tentativa; se ela falhou ao abrir, desde o registro do pedido.
  UPDATE sophia.messages SET run_until=NULL,run_attempt=NULL,retried_at=clock_timestamp(),run_started_at=coalesce(run_started_at,created_at) WHERE id=row_id;
  INSERT INTO audit.events(event_type,actor_id,source_schema,source_table,record_id,notes)
    VALUES('sophia.retried',p_actor_id::text,'backend','sophia_runs',p_request_id::text,'');
  RETURN true;
END;
$$;

-- Varredura dos pedidos com prazo vencido e sem resposta. SKIP LOCKED: duas varreduras simultâneas nunca pegam o mesmo
-- pedido, e o estado muda na mesma transação (prazo liberado ou resposta de falha), então não volta na próxima.
-- Reenviável (sem modelo iniciado e sem reenvio anterior): libera para a nova tentativa. Senão: falha por prazo vencido.
CREATE FUNCTION sophia.sweep_expired_runs(p_limit integer)
RETURNS TABLE(conversation_id uuid,request_id uuid,actor_id uuid,auth_id uuid,action text) LANGUAGE plpgsql SET search_path=pg_catalog AS $$
DECLARE r record;
BEGIN
  IF p_limit IS NULL OR p_limit NOT BETWEEN 1 AND 100 THEN RAISE EXCEPTION 'invalid_request' USING ERRCODE='22023'; END IF;
  FOR r IN SELECT u.id,u.conversation_id AS conversation,u.request_id AS request,c.owner_id,p.auth_user_id,
      (u.model_started_at IS NULL AND u.retried_at IS NULL) AS retryable
    FROM sophia.messages u JOIN sophia.conversations c ON c.id=u.conversation_id AND c.status='active'
    JOIN users.users p ON p.id=c.owner_id
    WHERE u.role='user' AND u.status='active' AND u.run_until<=clock_timestamp()
      AND NOT EXISTS(SELECT 1 FROM sophia.messages a WHERE a.conversation_id=u.conversation_id AND a.request_id=u.request_id AND a.role='assistant')
    ORDER BY u.run_until LIMIT p_limit FOR UPDATE OF u SKIP LOCKED LOOP
    conversation_id:=r.conversation;request_id:=r.request;actor_id:=r.owner_id;auth_id:=r.auth_user_id;
    IF r.retryable THEN
      UPDATE sophia.messages SET run_until=NULL,run_attempt=NULL,retried_at=clock_timestamp(),run_started_at=coalesce(run_started_at,created_at) WHERE id=r.id;
      INSERT INTO audit.events(event_type,actor_id,source_schema,source_table,record_id,notes)
        VALUES('sophia.retried',r.owner_id::text,'backend','sophia_runs',r.request::text,'');
      action:='retry';
    ELSE
      PERFORM sophia.fail_run(r.auth_user_id,r.owner_id,r.conversation,r.request,NULL,'run_expired');
      action:='failed';
    END IF;
    RETURN NEXT;
  END LOOP;
END;
$$;
