-- Escritas privadas do executor; clientes nunca recebem acesso ao Vault/storage.
CREATE FUNCTION documents.save_upload(p_auth uuid,p_actor uuid,p_document uuid,p_version uuid,p_name text,p_mime text,p_size bigint,p_hash text,p_key text,p_file text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE item documents.versions;
BEGIN
  PERFORM users.resolve_nav_actor(p_auth,p_actor);
  PERFORM set_config('request.jwt.claim.sub',p_auth::text,true);
  IF p_key !~ ('^ai/materials/'||p_document||'/versions/'||p_version||'/original[.](pdf|docx|xlsx|csv|txt|png|jpg|jpeg|webp)$')
    OR length(p_name)>255 OR nullif(btrim(p_name),'') IS NULL
    OR p_mime NOT IN ('application/pdf','application/vnd.openxmlformats-officedocument.wordprocessingml.document','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet','text/csv','text/plain','image/png','image/jpeg','image/webp')
    THEN RAISE EXCEPTION 'invalid_request' USING ERRCODE='22023'; END IF;
  INSERT INTO documents.documents(id,owner_id,name) VALUES(p_document,p_actor,p_name) ON CONFLICT(id) DO NOTHING;
  PERFORM 1 FROM documents.documents WHERE id=p_document AND owner_id=p_actor AND status='active' AND name=p_name AND scope='personal' AND area='ai' FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'document_not_found' USING ERRCODE='P0001'; END IF;
  PERFORM users.resolve_nav_actor(p_auth,p_actor);
  INSERT INTO documents.versions(id,document_id,original_key,mime_type,byte_size,sha256)
    VALUES(p_version,p_document,p_key,p_mime,p_size,p_hash) ON CONFLICT(id) DO NOTHING;
  SELECT * INTO item FROM documents.versions WHERE id=p_version AND document_id=p_document AND status='active' FOR UPDATE;
  IF NOT FOUND OR item.sha256<>p_hash OR item.byte_size<>p_size OR item.mime_type<>p_mime OR item.original_key<>p_key THEN
    RAISE EXCEPTION 'document_conflict' USING ERRCODE='P0001'; END IF;
  IF p_file IS NOT NULL THEN
    IF length(p_file)>300 THEN RAISE EXCEPTION 'document_conflict' USING ERRCODE='P0001'; END IF;
    UPDATE documents.versions SET original_file_id=p_file WHERE id=p_version AND original_file_id IS NULL;
  END IF;
  RETURN to_jsonb(item);
END;
$$;

CREATE FUNCTION documents.claim_processing(p_auth uuid,p_actor uuid,p_version uuid,p_request uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE item documents.versions;
BEGIN
  PERFORM users.resolve_nav_actor(p_auth,p_actor);
  PERFORM set_config('request.jwt.claim.sub',p_auth::text,true);
  SELECT v.* INTO item FROM documents.versions v JOIN documents.documents d ON d.id=v.document_id
    WHERE v.id=p_version AND d.owner_id=p_actor AND d.status='active' AND v.status='active' AND v.original_file_id IS NOT NULL FOR UPDATE OF v;
  IF NOT FOUND THEN RAISE EXCEPTION 'document_not_found' USING ERRCODE='P0001'; END IF;
  PERFORM users.resolve_nav_actor(p_auth,p_actor);
  IF item.processing_state='ready' THEN RETURN to_jsonb(item); END IF;
  IF item.processing_state='processing' AND item.processing_until>clock_timestamp() THEN
    RAISE EXCEPTION 'document_busy' USING ERRCODE='P0001'; END IF;
  UPDATE documents.versions SET processing_state='processing',processing_request_id=p_request,processing_until=clock_timestamp()+interval '10 minutes',error_code=NULL
    WHERE id=p_version RETURNING * INTO item;
  RETURN to_jsonb(item);
END;
$$;

CREATE FUNCTION documents.finish_processing(p_auth uuid,p_actor uuid,p_version uuid,p_request uuid,p_data jsonb,p_sections jsonb)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE item documents.versions; section jsonb; expected integer:=0; is_chat boolean;
BEGIN
  PERFORM users.resolve_nav_actor(p_auth,p_actor);
  PERFORM set_config('request.jwt.claim.sub',p_auth::text,true);
  SELECT v.* INTO item FROM documents.versions v JOIN documents.documents d ON d.id=v.document_id
    WHERE v.id=p_version AND d.owner_id=p_actor AND v.status='active' AND d.status='active' FOR UPDATE OF v;
  IF NOT FOUND THEN RAISE EXCEPTION 'document_not_found' USING ERRCODE='P0001'; END IF;
  PERFORM users.resolve_nav_actor(p_auth,p_actor);
  IF item.processing_state<>'processing' OR item.processing_request_id IS DISTINCT FROM p_request OR item.processing_until<clock_timestamp() THEN
    RAISE EXCEPTION 'document_conflict' USING ERRCODE='P0001'; END IF;
  IF p_data->>'error' IS NOT NULL THEN
    UPDATE documents.versions SET processing_state='failed',processing_until=NULL,error_code=left(p_data->>'error',64) WHERE id=p_version;
    RETURN;
  END IF;
  SELECT retention='chat' INTO is_chat FROM documents.documents WHERE id=item.document_id;
  IF (NOT is_chat AND p_data->>'key' IS DISTINCT FROM regexp_replace(item.original_key,'original[.][^/]+$','extracted.json')) OR (is_chat AND jsonb_typeof(p_data->'extraction') IS DISTINCT FROM 'object')
    OR p_data->>'coverage' NOT IN ('full','partial') OR jsonb_typeof(p_data->'analysis') IS DISTINCT FROM 'object'
    OR jsonb_typeof(p_sections) IS DISTINCT FROM 'array' OR jsonb_array_length(p_sections)>40000
    THEN RAISE EXCEPTION 'invalid_request' USING ERRCODE='22023'; END IF;
  FOR section IN SELECT value FROM jsonb_array_elements(p_sections) LOOP
    IF (section->>'ordinal')::integer<>expected THEN RAISE EXCEPTION 'invalid_request' USING ERRCODE='22023'; END IF;
    INSERT INTO documents.sections(version_id,ordinal,unit_label,start_offset,end_offset,content,embedding)
      VALUES(p_version,expected,section->>'unit',(section->>'start')::integer,(section->>'end')::integer,section->>'text',(section->'embedding')::text::extensions.vector)
      ON CONFLICT(version_id,ordinal) DO UPDATE SET unit_label=excluded.unit_label,start_offset=excluded.start_offset,end_offset=excluded.end_offset,content=excluded.content,embedding=excluded.embedding;
    expected:=expected+1;
  END LOOP;
  IF EXISTS(SELECT 1 FROM documents.sections WHERE version_id=p_version AND ordinal>=expected) THEN RAISE EXCEPTION 'document_conflict' USING ERRCODE='P0001'; END IF;
  UPDATE documents.versions SET processing_state='ready',processing_until=NULL,extracted_key=p_data->>'key',extraction=CASE WHEN is_chat THEN p_data->'extraction' ELSE NULL END,unit_count=(p_data->>'units')::integer,
    processed_units=(p_data->>'processed')::integer,coverage=p_data->>'coverage',analysis=p_data->'analysis',error_code=NULL WHERE id=p_version;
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
DECLARE item_id uuid;
BEGIN
  IF TG_OP='DELETE' THEN item_id:=OLD.id; ELSE item_id:=NEW.id; END IF;
  INSERT INTO audit.events(event_type,actor_id,source_schema,source_table,record_id,notes)
    VALUES('documents.'||TG_TABLE_NAME||'.'||lower(TG_OP),coalesce(users.current_actor_id()::text,'system'),TG_TABLE_SCHEMA,TG_TABLE_NAME,item_id::text,lower(TG_OP));
  IF TG_OP='DELETE' THEN RETURN OLD; ELSE RETURN NEW; END IF;
END;
$$;


CREATE FUNCTION documents.save_chat_upload(p_auth uuid,p_actor uuid,p_document uuid,p_version uuid,p_conversation uuid,p_name text,p_mime text,p_size bigint,p_hash text,p_key text,p_file text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE item documents.versions;
BEGIN
 PERFORM users.resolve_nav_actor(p_auth,p_actor);PERFORM set_config('request.jwt.claim.sub',p_auth::text,true);
 IF p_key !~ ('^'||p_actor||'/'||p_version||'[.](pdf|docx|xlsx|csv|txt|png|jpg|jpeg|webp)$') OR p_conversation IS NULL OR nullif(btrim(p_name),'') IS NULL OR length(p_name)>255 THEN RAISE EXCEPTION 'invalid_request' USING ERRCODE='22023'; END IF;
 INSERT INTO nav.conversations(id,owner_id,title) VALUES(p_conversation,p_actor,'Nova conversa') ON CONFLICT(id) DO NOTHING;
 PERFORM 1 FROM nav.conversations WHERE id=p_conversation AND owner_id=p_actor AND status='active' FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'conversation_not_found' USING ERRCODE='P0001'; END IF;
 PERFORM users.resolve_nav_actor(p_auth,p_actor);
 INSERT INTO documents.documents(id,owner_id,name,retention,conversation_id) VALUES(p_document,p_actor,p_name,'chat',p_conversation) ON CONFLICT(id) DO NOTHING;
 PERFORM 1 FROM documents.documents WHERE id=p_document AND owner_id=p_actor AND name=p_name AND retention='chat' AND conversation_id=p_conversation AND status='active' FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'document_not_found' USING ERRCODE='P0001'; END IF;
 INSERT INTO documents.versions(id,document_id,original_key,mime_type,byte_size,sha256) VALUES(p_version,p_document,p_key,p_mime,p_size,p_hash) ON CONFLICT(id) DO NOTHING;
 SELECT * INTO item FROM documents.versions WHERE id=p_version AND document_id=p_document AND status='active' FOR UPDATE;
 IF NOT FOUND OR item.sha256<>p_hash OR item.byte_size<>p_size OR item.mime_type<>p_mime OR item.original_key<>p_key THEN RAISE EXCEPTION 'document_conflict' USING ERRCODE='P0001'; END IF;
 IF p_file IS NOT NULL THEN UPDATE documents.versions SET original_file_id=p_file WHERE id=p_version AND original_file_id IS NULL; END IF;
 RETURN to_jsonb(item);
END;
$$;

CREATE FUNCTION documents.guard_hard_delete()
RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
DECLARE document_id uuid; allowed boolean;
BEGIN
 IF TG_TABLE_NAME='documents' THEN document_id:=OLD.id;
 ELSIF TG_TABLE_NAME='versions' THEN document_id:=OLD.document_id;
 ELSE SELECT v.document_id INTO document_id FROM documents.versions v WHERE v.id=OLD.version_id; END IF;
 SELECT d.retention='chat' AND d.owner_id=users.current_actor_id() INTO allowed FROM documents.documents d WHERE d.id=document_id;
 IF coalesce(allowed,false) OR users.is_admin() THEN RETURN OLD; END IF;
 RAISE EXCEPTION 'access_denied' USING ERRCODE='42501';
END;
$$;

CREATE FUNCTION documents.delete_chat_materials(p_auth uuid,p_actor uuid,p_conversations uuid[])
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE ids uuid[];
BEGIN
 PERFORM users.resolve_nav_actor(p_auth,p_actor);PERFORM set_config('request.jwt.claim.sub',p_auth::text,true);
 SELECT array_agg(id) INTO ids FROM (SELECT d.id FROM documents.documents d JOIN nav.conversations c ON c.id=d.conversation_id WHERE d.retention='chat' AND c.id=ANY(p_conversations) AND c.owner_id=p_actor AND d.owner_id=p_actor FOR UPDATE OF d) matched;
 IF ids IS NULL THEN RETURN; END IF;
 PERFORM users.resolve_nav_actor(p_auth,p_actor);
 DELETE FROM documents.message_documents WHERE version_id IN (SELECT id FROM documents.versions WHERE document_id=ANY(ids));
 DELETE FROM documents.sections WHERE version_id IN (SELECT id FROM documents.versions WHERE document_id=ANY(ids));
 DELETE FROM documents.versions WHERE document_id=ANY(ids);
 DELETE FROM documents.documents WHERE id=ANY(ids);
END;
$$;

CREATE FUNCTION documents.archive_chat_version(p_auth uuid,p_actor uuid,p_conversation uuid,p_request uuid,p_version uuid,p_original_key text,p_file_id text,p_extracted_key text,p_sections jsonb)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE item documents.versions; parent documents.documents; entry jsonb; ordinal integer:=0; prefix text;
BEGIN
 PERFORM users.resolve_nav_actor(p_auth,p_actor);PERFORM set_config('request.jwt.claim.sub',p_auth::text,true);
 PERFORM 1 FROM nav.conversations WHERE id=p_conversation AND owner_id=p_actor AND status='active' AND active_request_id=p_request AND active_request_until>clock_timestamp() FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'run_not_pending' USING ERRCODE='P0001'; END IF;
 SELECT v.* INTO item FROM documents.versions v JOIN documents.documents d ON d.id=v.document_id WHERE v.id=p_version AND v.status='active' AND d.owner_id=p_actor AND d.status='active' FOR UPDATE OF v;
 IF NOT FOUND THEN RAISE EXCEPTION 'document_not_found' USING ERRCODE='P0001'; END IF;
 SELECT * INTO parent FROM documents.documents WHERE id=item.document_id FOR UPDATE;
 PERFORM users.resolve_nav_actor(p_auth,p_actor);
 IF parent.retention='archive' THEN RETURN; END IF;
 IF parent.conversation_id IS DISTINCT FROM p_conversation OR item.processing_state<>'ready' OR item.extraction IS NULL THEN RAISE EXCEPTION 'document_not_ready' USING ERRCODE='P0001'; END IF;
 prefix:='ai/materials/'||parent.id||'/versions/'||item.id||'/';
 IF p_original_key IS DISTINCT FROM prefix||'original'||substring(item.original_key from '[.][^.]+$') OR p_extracted_key IS DISTINCT FROM prefix||'extracted.json' OR nullif(p_file_id,'') IS NULL OR length(p_file_id)>300 OR jsonb_typeof(p_sections) IS DISTINCT FROM 'array' OR jsonb_array_length(p_sections)>40000 THEN RAISE EXCEPTION 'invalid_request' USING ERRCODE='22023'; END IF;
 FOR entry IN SELECT value FROM jsonb_array_elements(p_sections) LOOP
  IF (entry->>'ordinal')::integer<>ordinal THEN RAISE EXCEPTION 'invalid_request' USING ERRCODE='22023'; END IF;
  INSERT INTO documents.sections(version_id,ordinal,unit_label,start_offset,end_offset,content,embedding) VALUES(item.id,ordinal,entry->>'unit',(entry->>'start')::integer,(entry->>'end')::integer,entry->>'text',(entry->'embedding')::text::extensions.vector);
  ordinal:=ordinal+1;
 END LOOP;
 UPDATE documents.versions SET original_key=p_original_key,original_file_id=p_file_id,extracted_key=p_extracted_key,extraction=NULL WHERE id=item.id;
 UPDATE documents.documents SET retention='archive',conversation_id=NULL WHERE id=parent.id;
END;
$$;


-- Claim only archives used by knowledge before, with no live knowledge or message references.
CREATE FUNCTION documents.claim_knowledge_cleanup(p_limit integer)
RETURNS TABLE(id uuid,original_key text,extracted_key text)
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE item documents.versions; reference jsonb;
BEGIN
 FOR item IN
  SELECT v.* FROM documents.versions v JOIN documents.documents d ON d.id=v.document_id
  WHERE d.area='ai' AND d.retention='archive' AND v.storage_purged_at IS NULL AND v.processing_state='ready'
    AND (EXISTS(SELECT 1 FROM nav.trainings t WHERE t.source_content @> jsonb_build_array(jsonb_build_object('id',v.id)))
      OR EXISTS(SELECT 1 FROM nav.skills s WHERE s.source_content @> jsonb_build_array(jsonb_build_object('id',v.id))))
    AND NOT EXISTS(SELECT 1 FROM nav.trainings t WHERE t.status='active' AND t.source_content @> jsonb_build_array(jsonb_build_object('id',v.id)))
    AND NOT EXISTS(SELECT 1 FROM nav.skills s WHERE s.status='active' AND s.source_content @> jsonb_build_array(jsonb_build_object('id',v.id)))
    AND NOT EXISTS(SELECT 1 FROM documents.message_documents md WHERE md.version_id=v.id AND md.status='active')
  ORDER BY v.updated_at,v.id LIMIT least(greatest(coalesce(p_limit,1),1),25) FOR UPDATE OF v SKIP LOCKED
 LOOP
  reference:=jsonb_build_array(jsonb_build_object('id',item.id));
  IF EXISTS(SELECT 1 FROM nav.trainings t WHERE t.status='active' AND t.source_content @> reference)
    OR EXISTS(SELECT 1 FROM nav.skills s WHERE s.status='active' AND s.source_content @> reference)
    OR EXISTS(SELECT 1 FROM documents.message_documents md WHERE md.version_id=item.id AND md.status='active') THEN CONTINUE; END IF;
  IF item.status='active' THEN UPDATE documents.versions v SET status='inactive' WHERE v.id=item.id; END IF;
  RETURN QUERY SELECT item.id,item.original_key,item.extracted_key;
 END LOOP;
END;
$$;

CREATE FUNCTION documents.finish_knowledge_cleanup(p_version uuid)
RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog AS $$
 UPDATE documents.versions SET storage_purged_at=clock_timestamp()
 WHERE id=p_version AND status='inactive' AND storage_purged_at IS NULL;
$$;
