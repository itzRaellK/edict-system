-- Edict | schema messaging | contagens e triggers
CREATE FUNCTION messaging.message_counts(p_conversation_ids uuid[])
RETURNS TABLE(conversation_id uuid,total int)
LANGUAGE plpgsql STABLE SET search_path=pg_catalog AS $$
BEGIN
  IF cardinality(p_conversation_ids)>100 THEN
    RAISE EXCEPTION 'invalid_conversation_batch' USING ERRCODE='22023';
  END IF;
  RETURN QUERY
    SELECT m.conversation_id,count(*)::int FROM messaging.messages m
    WHERE m.status='active' AND m.conversation_id=ANY(p_conversation_ids)
    GROUP BY m.conversation_id;
END;
$$;

CREATE FUNCTION messaging.inbox_counts()
RETURNS TABLE(view_id uuid,total int)
LANGUAGE sql STABLE SET search_path=pg_catalog AS $$
  SELECT i.view_id,count(DISTINCT i.conversation_id)::int
  FROM messaging.conversation_inboxes i
  JOIN messaging.conversations_overview c ON c.id=i.conversation_id
  GROUP BY i.view_id;
$$;

-- A ordem da lista acompanha a última mensagem, mantendo o histórico independente.
CREATE FUNCTION messaging.update_last_message()
RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN
  UPDATE messaging.conversations SET last_message_at=NEW.occurred_at
  WHERE id=NEW.conversation_id AND last_message_at<NEW.occurred_at;
  RETURN NEW;
END;
$$;

-- O trigger comum de audit fotografa a linha inteira. Aqui a trilha recebe apenas metadados internos.
CREATE FUNCTION messaging.audit_change()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE kind text; source_id uuid;
BEGIN
  IF TG_OP='DELETE' THEN
    kind:='deleted'; source_id:=OLD.id;
  ELSIF TG_OP='INSERT' THEN
    kind:='created'; source_id:=NEW.id;
  ELSE
    source_id:=NEW.id;
    kind:=CASE WHEN OLD.status=NEW.status THEN 'updated'
      WHEN NEW.status='inactive' THEN 'inactivated' ELSE 'reactivated' END;
  END IF;
  INSERT INTO audit.events(event_type,actor_id,source_schema,source_table,record_id,notes)
  VALUES(kind,coalesce(users.current_actor_id()::text,'edict'),TG_TABLE_SCHEMA,TG_TABLE_NAME,source_id::text,kind);
  RETURN NULL;
END;
$$;
