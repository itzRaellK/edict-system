-- Edict | schema failures | functions

-- Registro global de falhas (edict-backend/src/failures.ts): cada item vira uma ocorrencia e soma na sua issue, na mesma
-- transacao. Uma issue resolvida volta a aberta quando acontece de novo; ignorada continua ignorada. So o edict_backend.
CREATE FUNCTION failures.record_many(p_items jsonb)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE item jsonb; issue uuid; occurrence uuid; at timestamptz:=clock_timestamp(); total integer:=0;
  origin text; client text; place text; code text;
BEGIN
  IF jsonb_typeof(p_items)<>'array' OR jsonb_array_length(p_items)>100 THEN RAISE EXCEPTION 'invalid_request' USING ERRCODE='22023'; END IF;
  FOR item IN SELECT value FROM jsonb_array_elements(p_items) LOOP
    origin:=item->>'origin'; client:=nullif(item->>'client','');
    place:=left(coalesce(nullif(btrim(item->>'place'),''),'desconhecido'),300);
    code:=CASE WHEN item->>'code' ~ '^[a-z][a-z0-9_]{2,59}$' THEN item->>'code' ELSE 'other' END;
    INSERT INTO failures.issues AS i(fingerprint,origin,client,place,code,occurrences,first_seen_at,last_seen_at)
      VALUES(encode(sha256(convert_to(origin||'|'||coalesce(client,'')||'|'||place||'|'||code,'UTF8')),'hex'),origin,client,place,code,1,at,at)
      ON CONFLICT (fingerprint) DO UPDATE SET occurrences=i.occurrences+1,last_seen_at=greatest(i.last_seen_at,at),
        state=CASE WHEN i.state='resolved' THEN 'open' ELSE i.state END
      RETURNING i.id INTO issue;
    INSERT INTO failures.occurrences(issue_id,occurred_at,actor_id,correlation_id,exception_type,exception_message,exception_stacktrace,detail,app_version)
      VALUES(issue,at,
        CASE WHEN item->>'actorId' ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN (item->>'actorId')::uuid END,
        left(item->>'correlationId',120),left(item->>'exceptionType',80),left(item->>'exceptionMessage',500),
        left(item->>'exceptionStacktrace',2000),left(item->>'detail',1500),left(item->>'appVersion',40))
      RETURNING id INTO occurrence;
    UPDATE failures.issues SET last_occurrence_id=occurrence WHERE id=issue;
    total:=total+1;
  END LOOP;
  RETURN total;
END;
$$;

-- Estado da issue mudado por uma pessoa (ou reaberto por uma nova ocorrencia): autoria e data da resolucao.
CREATE FUNCTION failures.set_issue_state()
RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN
  IF NEW.state IS DISTINCT FROM OLD.state THEN
    NEW.updated_at:=now(); NEW.updated_by:=users.current_actor_id();
    IF NEW.state='resolved' THEN NEW.resolved_at:=now(); NEW.resolved_by:=users.current_actor_id();
    ELSE NEW.resolved_at:=NULL; NEW.resolved_by:=NULL; END IF;
  END IF;
  RETURN NEW;
END;
$$;

-- Numeros da aba Falhas: issues abertas e ocorrencias do periodo (contagem por RPC, decisao do usuario).
CREATE FUNCTION failures.summary(p_from timestamptz, p_to timestamptz)
RETURNS TABLE(open_issues bigint, occurrences bigint, issues_in_period bigint, people bigint)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
  SELECT (SELECT count(*) FROM failures.issues WHERE state='open'),
    count(*),count(DISTINCT o.issue_id),count(DISTINCT o.actor_id)
  FROM failures.occurrences o
  WHERE o.occurred_at>=p_from AND o.occurred_at<p_to AND (SELECT allowed FROM users.session_access);
$$;

-- Retencao: ocorrencias com mais de 90 dias saem; as issues e suas contagens ficam. Registra a purga em audit.
CREATE FUNCTION failures.purge_expired()
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE removed integer;
BEGIN
  DELETE FROM failures.occurrences WHERE occurred_at < clock_timestamp() - interval '90 days';
  GET DIAGNOSTICS removed = ROW_COUNT;
  IF removed > 0 THEN
    UPDATE failures.issues i SET last_occurrence_id=NULL
      WHERE last_occurrence_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM failures.occurrences o WHERE o.id=i.last_occurrence_id);
    INSERT INTO audit.events(event_type,actor_id,source_schema,source_table,record_id,notes)
      VALUES('failures.occurrences_purged','edict','failures','occurrences','retention',removed::text||' ocorrencias com mais de 90 dias');
  END IF;
  RETURN removed;
END;
$$;
