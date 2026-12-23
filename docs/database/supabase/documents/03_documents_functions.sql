-- Escritas privadas do executor; clientes nunca recebem acesso ao Vault/storage.
CREATE FUNCTION documents.save_upload(p_auth uuid,p_actor uuid,p_document uuid,p_name text,p_mime text,p_size bigint,p_hash text,p_key text,p_file text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE item documents.documents;
BEGIN
  PERFORM users.resolve_sophia_actor(p_auth,p_actor);
  PERFORM set_config('request.jwt.claim.sub',p_auth::text,true);
  IF p_key !~ ('^ai/materials/'||p_document||'/original[.](pdf|docx|xlsx|csv|txt|png|jpg|jpeg|webp)$')
    OR length(p_name)>255 OR nullif(btrim(p_name),'') IS NULL
    OR p_mime NOT IN ('application/pdf','application/vnd.openxmlformats-officedocument.wordprocessingml.document','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet','text/csv','text/plain','image/png','image/jpeg','image/webp')
    THEN RAISE EXCEPTION 'invalid_request' USING ERRCODE='22023'; END IF;
  INSERT INTO documents.documents(id,owner_id,name,original_key,mime_type,byte_size,sha256)
    VALUES(p_document,p_actor,p_name,p_key,p_mime,p_size,p_hash) ON CONFLICT(id) DO NOTHING;
  SELECT * INTO item FROM documents.documents WHERE id=p_document AND owner_id=p_actor AND status='active'
    AND name=p_name AND scope='personal' AND area='ai' AND retention='archive' FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'document_not_found' USING ERRCODE='P0001'; END IF;
  PERFORM users.resolve_sophia_actor(p_auth,p_actor);
  IF NOT FOUND OR item.sha256<>p_hash OR item.byte_size<>p_size OR item.mime_type<>p_mime OR item.original_key<>p_key THEN
    RAISE EXCEPTION 'document_conflict' USING ERRCODE='P0001'; END IF;
  IF p_file IS NOT NULL THEN
    IF length(p_file)>300 THEN RAISE EXCEPTION 'document_conflict' USING ERRCODE='P0001'; END IF;
    UPDATE documents.documents SET original_file_id=p_file WHERE id=p_document AND original_file_id IS NULL;
  END IF;
  RETURN to_jsonb(item);
END;
$$;

CREATE FUNCTION documents.claim_processing(p_auth uuid,p_actor uuid,p_document uuid,p_request uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE item documents.documents;
BEGIN
  PERFORM users.resolve_sophia_actor(p_auth,p_actor);
  PERFORM set_config('request.jwt.claim.sub',p_auth::text,true);
  SELECT * INTO item FROM documents.documents
    WHERE id=p_document AND (owner_id=p_actor OR area='client') AND status='active' AND original_file_id IS NOT NULL FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'document_not_found' USING ERRCODE='P0001'; END IF;
  PERFORM users.resolve_sophia_actor(p_auth,p_actor);
  IF item.processing_state='ready' THEN RETURN to_jsonb(item); END IF;
  IF item.processing_state='processing' AND item.processing_until>clock_timestamp() THEN
    RAISE EXCEPTION 'document_busy' USING ERRCODE='P0001'; END IF;
  UPDATE documents.documents SET processing_state='processing',processing_request_id=p_request,processing_until=clock_timestamp()+interval '10 minutes',error_code=NULL
    WHERE id=p_document RETURNING * INTO item;
  RETURN to_jsonb(item);
END;
$$;

CREATE FUNCTION documents.finish_processing(p_auth uuid,p_actor uuid,p_document uuid,p_request uuid,p_data jsonb,p_sections jsonb)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE item documents.documents; section jsonb; expected integer:=0; is_chat boolean;
BEGIN
  PERFORM users.resolve_sophia_actor(p_auth,p_actor);
  PERFORM set_config('request.jwt.claim.sub',p_auth::text,true);
  SELECT * INTO item FROM documents.documents
    WHERE id=p_document AND (owner_id=p_actor OR area='client') AND status='active' FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'document_not_found' USING ERRCODE='P0001'; END IF;
  PERFORM users.resolve_sophia_actor(p_auth,p_actor);
  IF item.processing_state<>'processing' OR item.processing_request_id IS DISTINCT FROM p_request OR item.processing_until<clock_timestamp() THEN
    RAISE EXCEPTION 'document_conflict' USING ERRCODE='P0001'; END IF;
  IF p_data->>'error' IS NOT NULL THEN
    UPDATE documents.documents SET processing_state='failed',processing_until=NULL,error_code=left(p_data->>'error',64) WHERE id=p_document;
    RETURN;
  END IF;
  is_chat:=item.retention='chat';
  IF (NOT is_chat AND p_data->>'key' IS DISTINCT FROM CASE WHEN item.area='client' THEN 'clients/'||item.client_id||'/contexts/'||item.id||'.json' ELSE regexp_replace(item.original_key,'original[.][^/]+$','extracted.json') END) OR (is_chat AND jsonb_typeof(p_data->'extraction') IS DISTINCT FROM 'object')
    OR p_data->>'coverage' NOT IN ('full','partial','none') OR jsonb_typeof(p_data->'analysis') IS DISTINCT FROM 'object'
    OR jsonb_typeof(p_sections) IS DISTINCT FROM 'array' OR jsonb_array_length(p_sections)>40000
    THEN RAISE EXCEPTION 'invalid_request' USING ERRCODE='22023'; END IF;
  IF p_data->>'mode' IN ('publish_context','restore_context') THEN
    IF item.area<>'client' OR jsonb_array_length(p_sections)<>0 THEN
      RAISE EXCEPTION 'invalid_request' USING ERRCODE='22023'; END IF;
    UPDATE documents.documents SET extracted_key=p_data->>'key',unit_count=(p_data->>'units')::integer,
      processed_units=(p_data->>'processed')::integer,coverage=p_data->>'coverage',analysis=p_data->'analysis',
      processing_state=CASE WHEN p_data->>'mode'='restore_context' THEN 'stored' ELSE item.processing_state END,
      processing_until=CASE WHEN p_data->>'mode'='restore_context' THEN NULL ELSE item.processing_until END,
      error_code=NULL WHERE id=p_document;
    RETURN;
  END IF;
  FOR section IN SELECT value FROM jsonb_array_elements(p_sections) LOOP
    IF (section->>'ordinal')::integer<>expected THEN RAISE EXCEPTION 'invalid_request' USING ERRCODE='22023'; END IF;
    INSERT INTO documents.sections(document_id,ordinal,unit_label,start_offset,end_offset,content,embedding,embedding_model)
      VALUES(p_document,expected,section->>'unit',(section->>'start')::integer,(section->>'end')::integer,section->>'text',(section->'embedding')::text::extensions.vector,nullif(btrim(section->>'embedding_model'),''))
      ON CONFLICT(document_id,ordinal) DO UPDATE SET unit_label=excluded.unit_label,start_offset=excluded.start_offset,end_offset=excluded.end_offset,content=excluded.content,embedding=excluded.embedding,embedding_model=excluded.embedding_model;
    expected:=expected+1;
  END LOOP;
  IF EXISTS(SELECT 1 FROM documents.sections WHERE document_id=p_document AND ordinal>=expected) THEN RAISE EXCEPTION 'document_conflict' USING ERRCODE='P0001'; END IF;
  UPDATE documents.documents SET processing_state='ready',processing_until=NULL,extracted_key=p_data->>'key',extraction=CASE WHEN is_chat THEN p_data->'extraction' ELSE NULL END,unit_count=(p_data->>'units')::integer,
    processed_units=(p_data->>'processed')::integer,coverage=p_data->>'coverage',analysis=p_data->'analysis',error_code=NULL WHERE id=p_document;
END;
$$;

CREATE FUNCTION documents.detach_message()
RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN
  IF NEW.message_id IS NULL AND OLD.message_id IS NOT NULL THEN NEW.status:='inactive'; END IF;
  RETURN NEW;
END;
$$;

CREATE FUNCTION documents.log_movement()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE item_id uuid; kind text:=lower(TG_OP); event_type text;
BEGIN
  IF TG_OP='DELETE' THEN item_id:=OLD.id; ELSE item_id:=NEW.id; END IF;
  IF TG_OP='UPDATE' AND OLD.status IS DISTINCT FROM NEW.status THEN
    kind:=CASE WHEN NEW.status='inactive' THEN 'inactivated' ELSE 'reactivated' END;
    event_type:=kind;
  ELSE
    event_type:='documents.'||TG_TABLE_NAME||'.'||kind;
  END IF;
  INSERT INTO audit.events(event_type,actor_id,source_schema,source_table,record_id,notes)
  VALUES(event_type,coalesce(users.current_actor_id()::text,'edict'),TG_TABLE_SCHEMA,TG_TABLE_NAME,item_id::text,kind);
  IF TG_OP='DELETE' THEN RETURN OLD; ELSE RETURN NEW; END IF;
END;
$$;

CREATE FUNCTION documents.save_chat_upload(p_auth uuid,p_actor uuid,p_document uuid,p_conversation uuid,p_name text,p_mime text,p_size bigint,p_hash text,p_key text,p_file text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE item documents.documents;
BEGIN
 PERFORM users.resolve_sophia_actor(p_auth,p_actor);PERFORM set_config('request.jwt.claim.sub',p_auth::text,true);
 IF p_key !~ ('^'||p_actor||'/'||p_document||'[.][a-z0-9]{1,8}$') OR p_conversation IS NULL OR nullif(btrim(p_name),'') IS NULL OR length(p_name)>255 THEN RAISE EXCEPTION 'invalid_request' USING ERRCODE='22023'; END IF;
 INSERT INTO sophia.conversations(id,owner_id,title) VALUES(p_conversation,p_actor,'Nova conversa') ON CONFLICT(id) DO NOTHING;
 PERFORM 1 FROM sophia.conversations WHERE id=p_conversation AND owner_id=p_actor AND status='active' FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'conversation_not_found' USING ERRCODE='P0001'; END IF;
 PERFORM users.resolve_sophia_actor(p_auth,p_actor);
 INSERT INTO documents.documents(id,owner_id,name,retention,conversation_id,original_key,mime_type,byte_size,sha256)
   VALUES(p_document,p_actor,p_name,'chat',p_conversation,p_key,p_mime,p_size,p_hash) ON CONFLICT(id) DO NOTHING;
 SELECT * INTO item FROM documents.documents WHERE id=p_document AND owner_id=p_actor AND name=p_name
   AND retention='chat' AND conversation_id=p_conversation AND status='active' FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'document_not_found' USING ERRCODE='P0001'; END IF;
 PERFORM users.resolve_sophia_actor(p_auth,p_actor);
 IF NOT FOUND OR item.sha256<>p_hash OR item.byte_size<>p_size OR item.mime_type<>p_mime OR item.original_key<>p_key THEN RAISE EXCEPTION 'document_conflict' USING ERRCODE='P0001'; END IF;
 IF p_file IS NOT NULL THEN UPDATE documents.documents SET original_file_id=p_file WHERE id=p_document AND original_file_id IS NULL; END IF;
 RETURN to_jsonb(item);
END;
$$;

CREATE FUNCTION documents.delete_chat_materials(p_auth uuid,p_actor uuid,p_conversations uuid[])
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE ids uuid[];
BEGIN
 PERFORM users.resolve_sophia_actor(p_auth,p_actor);PERFORM set_config('request.jwt.claim.sub',p_auth::text,true);
 SELECT array_agg(id) INTO ids FROM (SELECT d.id FROM documents.documents d JOIN sophia.conversations c ON c.id=d.conversation_id WHERE d.retention='chat' AND c.id=ANY(p_conversations) AND c.owner_id=p_actor AND d.owner_id=p_actor FOR UPDATE OF d) matched;
 IF ids IS NULL THEN RETURN; END IF;
 PERFORM users.resolve_sophia_actor(p_auth,p_actor);
 DELETE FROM documents.message_documents WHERE document_id=ANY(ids);
 DELETE FROM documents.sections WHERE document_id=ANY(ids);
 DELETE FROM documents.documents WHERE id=ANY(ids);
END;
$$;

CREATE FUNCTION documents.archive_chat_document(p_auth uuid,p_actor uuid,p_conversation uuid,p_request uuid,p_document uuid,p_original_key text,p_file_id text,p_extracted_key text,p_sections jsonb)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE item documents.documents; entry jsonb; ordinal integer:=0; prefix text;
BEGIN
 PERFORM users.resolve_sophia_actor(p_auth,p_actor);PERFORM set_config('request.jwt.claim.sub',p_auth::text,true);
 PERFORM 1 FROM sophia.conversations WHERE id=p_conversation AND owner_id=p_actor AND status='active' FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'run_not_pending' USING ERRCODE='P0001'; END IF;
 PERFORM sophia.require_running(p_conversation,p_request);
 SELECT * INTO item FROM documents.documents WHERE id=p_document AND owner_id=p_actor AND status='active' FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'document_not_found' USING ERRCODE='P0001'; END IF;
 PERFORM users.resolve_sophia_actor(p_auth,p_actor);
 IF item.retention='archive' THEN RETURN; END IF;
 IF item.conversation_id IS DISTINCT FROM p_conversation OR item.processing_state<>'ready' OR item.extraction IS NULL THEN RAISE EXCEPTION 'document_not_ready' USING ERRCODE='P0001'; END IF;
 prefix:='ai/materials/'||item.id||'/';
 IF p_original_key IS DISTINCT FROM prefix||'original'||substring(item.original_key from '[.][^.]+$') OR p_extracted_key IS DISTINCT FROM prefix||'extracted.json' OR nullif(p_file_id,'') IS NULL OR length(p_file_id)>300 OR jsonb_typeof(p_sections) IS DISTINCT FROM 'array' OR jsonb_array_length(p_sections)>40000 THEN RAISE EXCEPTION 'invalid_request' USING ERRCODE='22023'; END IF;
 FOR entry IN SELECT value FROM jsonb_array_elements(p_sections) LOOP
  IF (entry->>'ordinal')::integer<>ordinal THEN RAISE EXCEPTION 'invalid_request' USING ERRCODE='22023'; END IF;
  INSERT INTO documents.sections(document_id,ordinal,unit_label,start_offset,end_offset,content,embedding,embedding_model) VALUES(item.id,ordinal,entry->>'unit',(entry->>'start')::integer,(entry->>'end')::integer,entry->>'text',(entry->'embedding')::text::extensions.vector,nullif(btrim(entry->>'embedding_model'),''));
  ordinal:=ordinal+1;
 END LOOP;
 UPDATE documents.documents SET original_key=p_original_key,original_file_id=p_file_id,extracted_key=p_extracted_key,
  extraction=NULL,retention='archive',conversation_id=NULL WHERE id=item.id;
END;
$$;

-- Arquivo de referencia ainda em uso: vinculo ativo com treinamento ou instrucao ativos.
CREATE FUNCTION documents.knowledge_in_use(p_document uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
  SELECT EXISTS(SELECT 1 FROM documents.knowledge_documents kd
    LEFT JOIN sophia.trainings t ON t.id=kd.training_id LEFT JOIN sophia.instructions i ON i.id=kd.instruction_id
    WHERE kd.document_id=p_document AND kd.status='active' AND coalesce(t.status,i.status)='active');
$$;

-- Claim only archives used by knowledge before, with no live knowledge or message references.
CREATE FUNCTION documents.claim_knowledge_cleanup(p_limit integer)
RETURNS TABLE(id uuid,original_key text,extracted_key text)
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE item documents.documents;
BEGIN
 FOR item IN
  SELECT v.* FROM documents.documents v
  WHERE v.area='ai' AND v.retention='archive' AND v.storage_purged_at IS NULL AND v.processing_state='ready'
    AND EXISTS(SELECT 1 FROM documents.knowledge_documents kd WHERE kd.document_id=v.id)
    AND NOT documents.knowledge_in_use(v.id)
    AND NOT EXISTS(SELECT 1 FROM documents.message_documents md WHERE md.document_id=v.id AND md.status='active')
  ORDER BY v.updated_at,v.id LIMIT least(greatest(coalesce(p_limit,1),1),25) FOR UPDATE OF v SKIP LOCKED
 LOOP
  IF documents.knowledge_in_use(item.id)
    OR EXISTS(SELECT 1 FROM documents.message_documents md WHERE md.document_id=item.id AND md.status='active') THEN CONTINUE; END IF;
  IF item.status='active' THEN UPDATE documents.documents v SET status='inactive' WHERE v.id=item.id; END IF;
  RETURN QUERY SELECT item.id,item.original_key,item.extracted_key;
 END LOOP;
END;
$$;

CREATE FUNCTION documents.finish_knowledge_cleanup(p_document uuid)
RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog AS $$
 UPDATE documents.documents SET storage_purged_at=clock_timestamp()
 WHERE id=p_document AND status='inactive' AND storage_purged_at IS NULL;
$$;

-- ===== Documentos de clientes =====
CREATE FUNCTION documents.client_document_row(p_id uuid)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
  SELECT to_jsonb(v) FROM documents.client_documents v WHERE v.id=p_id;
$$;

-- ===== Executor do backend: envio, download e exclusao definitiva =====
-- Confirma a pessoa ativa ligada a identidade Auth e prepara a sessao para metadados/autorizacao.
CREATE FUNCTION documents.client_actor(p_auth uuid,p_actor uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
  IF NOT EXISTS(SELECT 1 FROM users.users u WHERE u.id=p_actor AND u.auth_user_id=p_auth AND u.status='active') THEN
    RAISE EXCEPTION 'access_denied' USING ERRCODE='42501';
  END IF;
  PERFORM set_config('request.jwt.claim.sub',p_auth::text,true);
END;
$$;

-- Nome e caminho no Backblaze: clients/{client}/{personal|office|financial[/{folder}]|lawsuits/{lawsuit}}/{CPF/CNPJ com mascara} - {titulo}[ (n)].{ext}
-- p_exclude ignora o proprio documento ao renomear/mover.
CREATE FUNCTION documents.client_document_key(p_client uuid,p_category text,p_case uuid,p_title text,p_ext text,p_exclude uuid DEFAULT NULL,p_folder uuid DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE client customers.clients; folder text; base text; candidate text; masked text; number integer:=1; clean_title text;
BEGIN
  SELECT * INTO client FROM customers.clients WHERE id=p_client AND status='active';
  IF NOT FOUND THEN RAISE EXCEPTION 'client_not_found' USING ERRCODE='P0002'; END IF;
  IF p_category IS NULL OR p_category NOT IN ('personal','office','process','financial') OR (p_category='process')<>(p_case IS NOT NULL) THEN RAISE EXCEPTION 'invalid_request' USING ERRCODE='22023'; END IF;
  IF p_case IS NOT NULL AND NOT EXISTS(SELECT 1 FROM matters.cases k WHERE k.id=p_case AND k.client_id=p_client AND k.status='active') THEN RAISE EXCEPTION 'invalid_request' USING ERRCODE='22023'; END IF;
  IF p_folder IS NOT NULL AND (p_category<>'financial' OR NOT EXISTS(SELECT 1 FROM documents.folders f WHERE f.id=p_folder AND f.client_id=p_client AND f.status='active')) THEN RAISE EXCEPTION 'invalid_request' USING ERRCODE='22023'; END IF;
  clean_title:=btrim(regexp_replace(regexp_replace(coalesce(p_title,''),'[/\\[:cntrl:]]+',' ','g'),'\s+',' ','g'));
  IF clean_title='' OR char_length(clean_title)>120 OR p_ext IS NULL OR p_ext !~ '^[a-z0-9]{1,8}$' THEN RAISE EXCEPTION 'invalid_request' USING ERRCODE='22023'; END IF;
  masked:=CASE client.person_type WHEN 'company'
    THEN substr(client.document,1,2)||'.'||substr(client.document,3,3)||'.'||substr(client.document,6,3)||'-'||substr(client.document,9,4)||'-'||substr(client.document,13,2)
    ELSE substr(client.document,1,3)||'.'||substr(client.document,4,3)||'.'||substr(client.document,7,3)||'-'||substr(client.document,10,2) END;
  folder:='clients/'||p_client||'/'||CASE p_category WHEN 'personal' THEN 'personal' WHEN 'office' THEN 'office' WHEN 'financial' THEN 'financial'||coalesce('/'||p_folder,'') ELSE 'lawsuits/'||p_case END;
  base:=masked||' - '||clean_title;
  candidate:=base||'.'||p_ext;
  WHILE EXISTS(SELECT 1 FROM documents.documents d WHERE d.original_key=folder||'/'||candidate AND d.id IS DISTINCT FROM p_exclude) LOOP
    number:=number+1;candidate:=base||' ('||number||').'||p_ext;
  END LOOP;
  RETURN jsonb_build_object('name',candidate,'key',folder||'/'||candidate,'title',clean_title);
END;
$$;

CREATE FUNCTION documents.plan_client_document(p_auth uuid,p_actor uuid,p_client uuid,p_category text,p_case uuid,p_title text,p_ext text,p_folder uuid DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
  PERFORM documents.client_actor(p_auth,p_actor);
  RETURN documents.client_document_key(p_client,p_category,p_case,p_title,p_ext,NULL,p_folder)||jsonb_build_object('id',gen_random_uuid());
END;
$$;

-- Renomear ou trocar de pasta: o backend copia no Backblaze para o novo caminho, aplica e so entao apaga o antigo.
CREATE FUNCTION documents.plan_client_document_change(p_auth uuid,p_actor uuid,p_id uuid,p_category text,p_case uuid,p_title text,p_folder uuid DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE item documents.documents; ext text;
BEGIN
  PERFORM documents.client_actor(p_auth,p_actor);
  SELECT d.* INTO item FROM documents.documents d JOIN documents.client_documents v ON v.id=d.id WHERE d.id=p_id AND d.status='active';
  IF NOT FOUND THEN RAISE EXCEPTION 'document_not_found' USING ERRCODE='P0002'; END IF;
  ext:=lower(substring(item.name from '\.([A-Za-z0-9]{1,8})$'));
  RETURN documents.client_document_key(item.client_id,p_category,p_case,p_title,ext,p_id,p_folder)
    ||jsonb_build_object('old_key',item.original_key,'file_id',item.original_file_id,'mime_type',item.mime_type);
END;
$$;

CREATE FUNCTION documents.apply_client_document_change(p_auth uuid,p_actor uuid,p_id uuid,p_old_key text,p_key text,p_name text,p_category text,p_case uuid,p_title text,p_file text,p_folder uuid DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE item documents.documents; planned jsonb;
BEGIN
  PERFORM documents.client_actor(p_auth,p_actor);
  SELECT * INTO item FROM documents.documents WHERE id=p_id AND area='client' AND status='active' FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'document_not_found' USING ERRCODE='P0002'; END IF;
  -- Outra alteracao mudou o documento depois do planejamento.
  IF item.original_key<>p_old_key THEN RAISE EXCEPTION 'document_conflict' USING ERRCODE='P0001'; END IF;
  planned:=documents.client_document_key(item.client_id,p_category,p_case,p_title,lower(substring(item.name from '\.([A-Za-z0-9]{1,8})$')),p_id,p_folder);
  IF planned->>'key'<>p_key OR planned->>'name'<>p_name THEN RAISE EXCEPTION 'document_conflict' USING ERRCODE='P0001'; END IF;
  IF length(coalesce(p_file,''))>300 THEN RAISE EXCEPTION 'invalid_request' USING ERRCODE='22023'; END IF;
  UPDATE documents.documents SET name=p_name,original_key=p_key,original_file_id=coalesce(p_file,original_file_id),
    category=p_category,case_id=p_case,folder_id=p_folder,title=planned->>'title' WHERE id=p_id;
  -- Um documento que passa a pertencer a um processo deixa de ser referencia em outros processos.
  IF p_category='process' THEN UPDATE documents.case_documents SET status='inactive' WHERE document_id=p_id AND status='active'; END IF;
  RETURN documents.client_document_row(p_id);
END;
$$;

CREATE FUNCTION documents.save_client_document(p_auth uuid,p_actor uuid,p_id uuid,p_client uuid,p_category text,p_case uuid,p_title text,p_name text,p_key text,p_mime text,p_size bigint,p_hash text,p_file text,p_folder uuid DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
  PERFORM documents.client_actor(p_auth,p_actor);
  IF NOT EXISTS(SELECT 1 FROM customers.clients WHERE id=p_client AND status='active') THEN RAISE EXCEPTION 'client_not_found' USING ERRCODE='P0002'; END IF;
  IF p_key IS NULL OR p_key NOT LIKE 'clients/'||p_client||'/%' OR right(p_key,char_length(p_name)+1)<>'/'||p_name OR p_hash !~ '^[0-9a-f]{64}$' OR length(coalesce(p_file,''))>300 THEN
    RAISE EXCEPTION 'invalid_request' USING ERRCODE='22023';
  END IF;
  INSERT INTO documents.documents(id,owner_id,area,scope,retention,name,original_key,original_file_id,mime_type,byte_size,sha256,client_id,category,case_id,title,folder_id)
  VALUES(p_id,p_actor,'client','organization','archive',p_name,p_key,p_file,p_mime,p_size,p_hash,p_client,p_category,p_case,p_title,p_folder);
  RETURN documents.client_document_row(p_id);
END;
$$;

CREATE FUNCTION documents.client_document_file(p_auth uuid,p_actor uuid,p_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE item jsonb;
BEGIN
  PERFORM documents.client_actor(p_auth,p_actor);
  SELECT jsonb_build_object('key',d.original_key,'file_id',d.original_file_id,'name',v.name,'mime_type',v.mime_type,'byte_size',v.byte_size,'thumbnail_key',d.thumbnail_key) INTO item
  FROM documents.client_documents v JOIN documents.documents d ON d.id=v.id WHERE v.id=p_id;
  IF item IS NULL THEN RAISE EXCEPTION 'document_not_found' USING ERRCODE='P0002'; END IF;
  RETURN item;
END;
$$;

-- Documentos do cliente: quem usa o sistema exclui (os clientes são abertos a todos os usuários ativos).
CREATE FUNCTION documents.delete_client_document(p_auth uuid,p_actor uuid,p_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE item documents.documents;
BEGIN
  PERFORM documents.client_actor(p_auth,p_actor);
  SELECT * INTO item FROM documents.documents WHERE id=p_id AND area='client' FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'document_not_found' USING ERRCODE='P0002'; END IF;
  DELETE FROM documents.case_documents WHERE document_id=p_id;
  DELETE FROM documents.sections WHERE document_id=p_id;
  DELETE FROM documents.documents WHERE id=p_id;
  RETURN jsonb_build_object('key',item.original_key,'file_id',item.original_file_id,'thumbnail_key',item.thumbnail_key,'context_key',item.extracted_key);
END;
$$;

CREATE FUNCTION documents.set_client_document_thumbnail(p_auth uuid,p_actor uuid,p_id uuid,p_key text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
  PERFORM documents.client_actor(p_auth,p_actor);
  UPDATE documents.documents SET thumbnail_key=p_key
  WHERE id=p_id AND area='client' AND p_key='clients/'||client_id||'/thumbnails/'||id||'.jpg';
  IF NOT FOUND THEN RAISE EXCEPTION 'invalid_request' USING ERRCODE='22023'; END IF;
END;
$$;

-- Cliente ativo e visivel a sessao pelo CPF/CNPJ (so digitos); usado para entregar documentos preparados pela Sophia.
CREATE FUNCTION documents.find_client_by_document(p_auth uuid,p_actor uuid,p_document text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE found jsonb; total integer;
BEGIN
  PERFORM documents.client_actor(p_auth,p_actor);
  IF p_document IS NULL OR p_document !~ '^([0-9]{11}|[0-9]{14})$' THEN RAISE EXCEPTION 'invalid_request' USING ERRCODE='22023'; END IF;
  SELECT count(*),(array_agg(jsonb_build_object('id',v.id,'name',v.name)))[1] INTO total,found
  FROM customers.clients_overview v WHERE v.document=p_document AND v.status='active';
  IF total>1 THEN RAISE EXCEPTION 'client_ambiguous' USING ERRCODE='P0001'; END IF;
  RETURN found;
END;
$$;

CREATE FUNCTION documents.find_clients_by_name(p_auth uuid,p_actor uuid,p_name text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE words text[];
BEGIN
  PERFORM documents.client_actor(p_auth,p_actor);
  words:=array(SELECT w FROM regexp_split_to_table(translate(lower(coalesce(p_name,'')),'áàâãäéèêëíìîïóòôõöúùûüç','aaaaaeeeeiiiiooooouuuuc'),'[^a-z0-9]+') w WHERE length(w)>=2);
  IF coalesce(array_length(words,1),0)=0 OR length(p_name)>120 THEN RAISE EXCEPTION 'invalid_request' USING ERRCODE='22023'; END IF;
  RETURN coalesce((SELECT jsonb_agg(jsonb_build_object('id',x.id,'name',x.name,'document',x.document) ORDER BY x.name) FROM (
    SELECT v.id,v.name,v.document FROM customers.clients_overview v
    WHERE v.status='active' AND NOT EXISTS (SELECT 1 FROM unnest(words) w
      WHERE strpos(translate(lower(v.name),'áàâãäéèêëíìîïóòôõöúùûüç','aaaaaeeeeiiiiooooouuuuc'),w)=0)
    ORDER BY v.name LIMIT 11) x),'[]'::jsonb);
END;
$$;

-- Vinculo de documento com processo: escrita direta em case_documents, validada aqui.
CREATE FUNCTION documents.check_case_document()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
  IF TG_OP='UPDATE' AND (NEW.case_id<>OLD.case_id OR NEW.document_id<>OLD.document_id) THEN RAISE EXCEPTION 'invalid_reference' USING ERRCODE='22023'; END IF;
  -- Ao ativar: processo ativo e documento ativo do mesmo cliente, de outra pasta.
  IF NEW.status='active' AND (TG_OP='INSERT' OR OLD.status<>'active') AND NOT EXISTS(
    SELECT 1 FROM matters.cases c JOIN documents.documents d ON d.client_id=c.client_id
    WHERE c.id=NEW.case_id AND c.status='active' AND d.id=NEW.document_id AND d.status='active' AND d.category<>'process') THEN
    RAISE EXCEPTION 'invalid_document' USING ERRCODE='22023';
  END IF;
  RETURN NEW;
END;
$$;

-- Pasta do Financeiro: escrita direta, validada aqui. O cliente e o processo da pasta nao mudam; o nome sim.
CREATE FUNCTION documents.check_folder()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
  IF TG_OP='UPDATE' AND (NEW.client_id<>OLD.client_id OR NEW.case_id IS DISTINCT FROM OLD.case_id) THEN RAISE EXCEPTION 'invalid_folder' USING ERRCODE='22023'; END IF;
  IF TG_OP='INSERT' AND NOT EXISTS(SELECT 1 FROM customers.clients c WHERE c.id=NEW.client_id AND c.status='active'
    AND (NEW.case_id IS NULL OR EXISTS(SELECT 1 FROM matters.cases k WHERE k.id=NEW.case_id AND k.client_id=c.id AND k.status='active'))) THEN
    RAISE EXCEPTION 'invalid_folder' USING ERRCODE='22023';
  END IF;
  NEW.name:=btrim(regexp_replace(NEW.name,'\s+',' ','g'));
  RETURN NEW;
END;
$$;

-- ===== Arquivos de referencia dos treinamentos e das instrucoes =====
-- Hash do conjunto que a ficha descreve: o texto do registro (procedimento do treinamento ou texto da instrucao) e o sha256 dos arquivos ativos, em ordem.
CREATE FUNCTION documents.knowledge_hash(p_training uuid,p_instruction uuid)
RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
  SELECT encode(sha256(convert_to(
    coalesce((SELECT t.understanding FROM sophia.trainings t WHERE t.id=p_training),
             (SELECT coalesce(i.notes,'') FROM sophia.instructions i WHERE i.id=p_instruction),'')
    ||coalesce((SELECT string_agg(E'\n'||d.sha256,'' ORDER BY d.sha256) FROM documents.knowledge_documents kd
      JOIN documents.documents d ON d.id=kd.document_id
      WHERE kd.status='active' AND kd.training_id IS NOT DISTINCT FROM p_training AND kd.instruction_id IS NOT DISTINCT FROM p_instruction),''),
    'UTF8')),'hex');
$$;

-- Treinamento ou instrucao ativos, travados para a contagem de arquivos nao correr em paralelo. Qualquer usuario ativo pode alterar.
CREATE FUNCTION documents.lock_knowledge_record(p_training uuid,p_instruction uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
  IF num_nonnulls(p_training,p_instruction)<>1 THEN RAISE EXCEPTION 'invalid_request' USING ERRCODE='22023'; END IF;
  IF p_training IS NOT NULL THEN
    PERFORM 1 FROM sophia.trainings t WHERE t.id=p_training AND t.status='active' FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'training_not_found' USING ERRCODE='P0001'; END IF;
  ELSE
    PERFORM 1 FROM sophia.instructions i WHERE i.id=p_instruction AND i.status='active' FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'instruction_not_found' USING ERRCODE='P0001'; END IF;
  END IF;
END;
$$;

-- Grava um arquivo de referencia ja enviado ao Backblaze e o liga ao registro. p_replaces (documento) troca um
-- arquivo pelo novo na mesma transacao. Repetir com o mesmo id e hash devolve o mesmo vinculo.
CREATE FUNCTION documents.save_knowledge_upload(p_auth uuid,p_actor uuid,p_document uuid,p_training uuid,p_instruction uuid,
  p_name text,p_mime text,p_size bigint,p_hash text,p_key text,p_file text,p_replaces uuid DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE item documents.documents; active_count integer;
BEGIN
  PERFORM users.resolve_sophia_actor(p_auth,p_actor);
  PERFORM set_config('request.jwt.claim.sub',p_auth::text,true);
  IF p_key !~ ('^ai/materials/'||p_document||'/original[.](pdf|docx)$')
    OR length(p_name)>255 OR nullif(btrim(p_name),'') IS NULL OR nullif(btrim(p_file),'') IS NULL OR length(p_file)>300
    OR p_size>10485760
    OR p_mime NOT IN ('application/pdf','application/vnd.openxmlformats-officedocument.wordprocessingml.document')
    THEN RAISE EXCEPTION 'invalid_request' USING ERRCODE='22023'; END IF;
  PERFORM documents.lock_knowledge_record(p_training,p_instruction);
  SELECT * INTO item FROM documents.documents WHERE id=p_document;
  IF FOUND THEN
    IF item.sha256<>p_hash OR item.original_key<>p_key OR NOT EXISTS(SELECT 1 FROM documents.knowledge_documents kd
      WHERE kd.document_id=p_document AND kd.training_id IS NOT DISTINCT FROM p_training AND kd.instruction_id IS NOT DISTINCT FROM p_instruction)
      THEN RAISE EXCEPTION 'document_conflict' USING ERRCODE='P0001'; END IF;
    RETURN to_jsonb(item);
  END IF;
  IF p_replaces IS NOT NULL THEN
    UPDATE documents.knowledge_documents SET status='inactive' WHERE document_id=p_replaces AND status='active'
      AND training_id IS NOT DISTINCT FROM p_training AND instruction_id IS NOT DISTINCT FROM p_instruction;
    IF NOT FOUND THEN RAISE EXCEPTION 'document_not_found' USING ERRCODE='P0001'; END IF;
  END IF;
  SELECT count(*) INTO active_count FROM documents.knowledge_documents
    WHERE status='active' AND training_id IS NOT DISTINCT FROM p_training AND instruction_id IS NOT DISTINCT FROM p_instruction;
  IF active_count>=10 THEN RAISE EXCEPTION 'knowledge_files_limit' USING ERRCODE='P0001'; END IF;
  INSERT INTO documents.documents(id,owner_id,area,scope,name,original_key,original_file_id,mime_type,byte_size,sha256)
    VALUES(p_document,p_actor,'ai','organization',btrim(p_name),p_key,p_file,p_mime,p_size,p_hash) RETURNING * INTO item;
  INSERT INTO documents.knowledge_documents(document_id,training_id,instruction_id) VALUES(p_document,p_training,p_instruction);
  RETURN to_jsonb(item);
END;
$$;

-- Tira um arquivo de referencia do registro. O original fica sem uso e a limpeza o apaga do Backblaze.
CREATE FUNCTION documents.remove_knowledge_document(p_auth uuid,p_actor uuid,p_document uuid,p_training uuid,p_instruction uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
  PERFORM users.resolve_sophia_actor(p_auth,p_actor);
  PERFORM set_config('request.jwt.claim.sub',p_auth::text,true);
  PERFORM documents.lock_knowledge_record(p_training,p_instruction);
  UPDATE documents.knowledge_documents SET status='inactive' WHERE document_id=p_document AND status='active'
    AND training_id IS NOT DISTINCT FROM p_training AND instruction_id IS NOT DISTINCT FROM p_instruction;
  IF NOT FOUND THEN RAISE EXCEPTION 'document_not_found' USING ERRCODE='P0001'; END IF;
END;
$$;

-- ===== Catalogo de tipos de documento (aplicado em 23/12/2026) =====
-- Criar antes das tabelas do catalogo (indices e CHECKs as usam). Sem extensao: a comparacao sem acento e sem maiuscula e feita
-- por translate e lower, imutaveis, para servir aos indices unicos.
CREATE FUNCTION documents.plain_name(p_value text)
RETURNS text LANGUAGE sql IMMUTABLE PARALLEL SAFE SET search_path=pg_catalog AS $$
  SELECT lower(regexp_replace(btrim(translate(p_value,
    'ÁÀÂÃÄÅáàâãäåÉÈÊËéèêëÍÌÎÏíìîïÓÒÔÕÖóòôõöÚÙÛÜúùûüÇçÑñ',
    'AAAAAAaaaaaaEEEEeeeeIIIIiiiiOOOOOoooooUUUUuuuuCcNn')),'\s+',' ','g'))
$$;

-- Padrao de nome do arquivo: so os marcadores {tipo}, {titular} e {data}, com {tipo} obrigatorio; sem caracteres proibidos em nome
-- de arquivo nem chaves soltas. O CPF/CNPJ na frente e a limpeza final sao do codigo.
CREATE FUNCTION documents.valid_title_pattern(p_value text)
RETURNS boolean LANGUAGE sql IMMUTABLE PARALLEL SAFE SET search_path=pg_catalog AS $$
  SELECT btrim(p_value)<>'' AND position('{tipo}' in p_value)>0
    AND regexp_replace(p_value,'\{(tipo|titular|data)\}','','g') !~ '[{}<>:"/\\|?*\x01-\x1f]'
    AND char_length(p_value)<=200
$$;

-- Um nome leva a um so tipo ATIVO: nome, sinonimo e o nome de outro tipo nao se repetem entre tipos ativos (sem acento e sem
-- maiuscula). Um tipo inativo nao trava nada; ao reativar um tipo, seus sinonimos e marcadores ativos sao conferidos de novo.
-- Serializado por trava da transacao, para inclusoes simultaneas. Em plpgsql: o corpo so e conferido na execucao, entao estas
-- funcoes podem ser criadas antes das tabelas (ordem de 03 antes de 01).
CREATE FUNCTION documents.document_type_name_taken(p_name text, p_type uuid, p_alias uuid)
RETURNS boolean LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
  RETURN EXISTS(SELECT 1 FROM documents.document_types t WHERE t.status='active' AND t.id<>p_type AND documents.plain_name(t.name)=documents.plain_name(p_name))
    OR EXISTS(SELECT 1 FROM documents.document_type_aliases a JOIN documents.document_types t ON t.id=a.type_id
      WHERE a.status='active' AND t.status='active' AND a.id IS DISTINCT FROM p_alias AND documents.plain_name(a.alias)=documents.plain_name(p_name)
        AND (p_alias IS NOT NULL OR a.type_id<>p_type));
END;
$$;
CREATE FUNCTION documents.document_type_marker_taken(p_phrase text, p_place text, p_type uuid, p_marker uuid)
RETURNS boolean LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
  RETURN EXISTS(SELECT 1 FROM documents.document_type_markers m JOIN documents.document_types t ON t.id=m.type_id
    WHERE m.status='active' AND t.status='active' AND m.id IS DISTINCT FROM p_marker AND m.type_id<>p_type AND m.place=p_place
      AND documents.plain_name(m.phrase)=documents.plain_name(p_phrase));
END;
$$;

CREATE FUNCTION documents.check_document_type_name()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE item record;
BEGIN
  IF TG_TABLE_NAME='document_types' THEN NEW.name:=btrim(regexp_replace(NEW.name,'\s+',' ','g'));
  ELSE NEW.alias:=btrim(regexp_replace(NEW.alias,'\s+',' ','g')); END IF;
  IF NEW.status<>'active' THEN RETURN NEW; END IF;
  PERFORM pg_advisory_xact_lock(hashtext('documents.document_type_names'));
  IF TG_TABLE_NAME='document_types' THEN
    IF documents.document_type_name_taken(NEW.name,NEW.id,NULL) THEN RAISE EXCEPTION 'document_type_name_ambiguous' USING ERRCODE='23505'; END IF;
    -- Reactivation: the type's own active aliases and markers must not collide with the types active now.
    IF TG_OP='UPDATE' AND OLD.status<>'active' THEN
      FOR item IN SELECT a.id,a.alias FROM documents.document_type_aliases a WHERE a.type_id=NEW.id AND a.status='active' LOOP
        IF documents.document_type_name_taken(item.alias,NEW.id,item.id) THEN RAISE EXCEPTION 'document_type_name_ambiguous' USING ERRCODE='23505'; END IF;
      END LOOP;
      FOR item IN SELECT m.id,m.phrase,m.place FROM documents.document_type_markers m WHERE m.type_id=NEW.id AND m.status='active' LOOP
        IF documents.document_type_marker_taken(item.phrase,item.place,NEW.id,item.id) THEN RAISE EXCEPTION 'document_type_marker_ambiguous' USING ERRCODE='23505'; END IF;
      END LOOP;
    END IF;
  ELSIF documents.document_type_name_taken(NEW.alias,NEW.type_id,NEW.id) THEN
    RAISE EXCEPTION 'document_type_name_ambiguous' USING ERRCODE='23505';
  END IF;
  RETURN NEW;
END;
$$;

-- Marcador: frase normalizada (espacos); a mesma frase no mesmo lugar nao reconhece dois tipos ativos.
CREATE FUNCTION documents.check_document_type_marker()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
  NEW.phrase:=btrim(regexp_replace(NEW.phrase,'\s+',' ','g'));
  IF NEW.status<>'active' THEN RETURN NEW; END IF;
  PERFORM pg_advisory_xact_lock(hashtext('documents.document_type_names'));
  IF documents.document_type_marker_taken(NEW.phrase,NEW.place,NEW.type_id,NEW.id) THEN
    RAISE EXCEPTION 'document_type_marker_ambiguous' USING ERRCODE='23505';
  END IF;
  RETURN NEW;
END;
$$;

-- Grava o tipo e a sua configuracao numa unica transacao (decisao do usuario em 23/12/2026): se a configuracao for recusada (padrao
-- de nome, por exemplo), o tipo tambem nao fica. E a unica escrita do catalogo por funcao; roda como quem chama (SECURITY INVOKER),
-- com o RLS, os grants por coluna, os triggers e o audit de sempre. p_settings NULL: o tipo fica sem configuracao (padrao do Edict).
CREATE FUNCTION documents.save_document_type(p_id uuid, p_settings_id uuid, p_type jsonb, p_settings jsonb)
RETURNS uuid LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog AS $$
DECLARE saved uuid:=p_id;
BEGIN
  IF saved IS NULL THEN
    INSERT INTO documents.document_types(name,description) VALUES(p_type->>'name',p_type->>'description') RETURNING id INTO saved;
  ELSE
    UPDATE documents.document_types SET name=p_type->>'name',description=p_type->>'description' WHERE id=saved;
    IF NOT FOUND THEN RAISE EXCEPTION 'not_found' USING ERRCODE='P0002'; END IF;
  END IF;
  IF p_settings IS NOT NULL THEN
    IF p_settings_id IS NULL THEN
      INSERT INTO documents.document_type_settings(type_id,category,title_pattern,review_back_side,review_valid_days)
      VALUES(saved,p_settings->>'category',p_settings->>'title_pattern',coalesce((p_settings->>'review_back_side')::boolean,false),(p_settings->>'review_valid_days')::integer);
    ELSE
      UPDATE documents.document_type_settings SET category=p_settings->>'category',title_pattern=p_settings->>'title_pattern',
        review_back_side=coalesce((p_settings->>'review_back_side')::boolean,false),review_valid_days=(p_settings->>'review_valid_days')::integer
      WHERE id=p_settings_id AND type_id=saved;
      IF NOT FOUND THEN RAISE EXCEPTION 'not_found' USING ERRCODE='P0002'; END IF;
    END IF;
  END IF;
  RETURN saved;
END;
$$;
