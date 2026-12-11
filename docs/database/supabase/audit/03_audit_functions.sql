-- Operacoes aplicadas e conferidas em 2026-12-01T13:20:10.241974Z (Supabase PostgreSQL 17.12).
-- Edict | schema audit | functions
-- Base imutavel para movimentacoes de secrets. Ordem e limites: readme.md.

CREATE FUNCTION audit.reject_event_mutation()
RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog AS $$
BEGIN
  RAISE EXCEPTION 'Eventos de auditoria sao imutaveis.' USING ERRCODE = '42501';
END;
$$;

-- Painel de Auditoria (10/12/2026). Movimentacao legivel a partir do tipo gravado pela origem.
CREATE FUNCTION audit.event_action(p_event_type text)
RETURNS text LANGUAGE sql IMMUTABLE SET search_path=pg_catalog AS $$
  SELECT CASE
    WHEN p_event_type='created' OR p_event_type LIKE '%.insert' THEN 'created'
    WHEN p_event_type='updated' OR p_event_type LIKE '%.update' THEN 'updated'
    WHEN p_event_type='deleted' OR p_event_type LIKE '%.delete' THEN 'deleted'
    WHEN p_event_type IN ('inactivated','reactivated') THEN p_event_type
    WHEN p_event_type='runpod.pod_start' THEN 'pod_start'
    WHEN p_event_type='runpod.pod_stop' THEN 'pod_stop'
    WHEN p_event_type LIKE '%.started' THEN 'started'
    WHEN p_event_type LIKE '%.completed' THEN 'completed'
    WHEN p_event_type LIKE '%.failed' THEN 'failed'
    ELSE 'other' END;
$$;

-- Contagem do grafico por dia ou por mes (horario de Brasilia): todas as movimentacoes e, separadas, as falhas.
-- Le a tabela pelo indice de data e so faz as juncoes da busca livre quando ha texto. Contagem e RPC por decisao do
-- usuario; listagem e pela view.
CREATE FUNCTION audit.event_counts(p_from timestamptz, p_to timestamptz, p_bucket text,
  p_actions text[] DEFAULT NULL, p_sources text[] DEFAULT NULL, p_actor uuid DEFAULT NULL, p_search text DEFAULT NULL)
RETURNS TABLE(bucket date, total bigint, failed bigint)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
  IF NOT coalesce((SELECT allowed FROM users.session_access),false) THEN RAISE EXCEPTION 'Sessao necessaria.' USING ERRCODE='42501'; END IF;
  IF p_bucket NOT IN ('day','month') OR p_to<=p_from OR p_to-p_from>interval '13 months' THEN RAISE EXCEPTION 'invalid_period' USING ERRCODE='22023'; END IF;
  IF nullif(btrim(p_search),'') IS NULL THEN
    RETURN QUERY
    SELECT date_trunc(p_bucket,e.occurred_at AT TIME ZONE 'America/Sao_Paulo')::date,count(*),count(*) FILTER (WHERE audit.event_action(e.event_type)='failed')
    FROM audit.events e
    WHERE e.occurred_at>=p_from AND e.occurred_at<p_to
      AND (p_actions IS NULL OR audit.event_action(e.event_type)=ANY(p_actions))
      AND (p_sources IS NULL OR e.source_schema||'.'||e.source_table=ANY(p_sources))
      AND (p_actor IS NULL OR e.actor_id=p_actor::text)
    GROUP BY 1 ORDER BY 1;
  ELSE
    RETURN QUERY
    SELECT date_trunc(p_bucket,v.occurred_at AT TIME ZONE 'America/Sao_Paulo')::date,count(*),count(*) FILTER (WHERE v.action='failed')
    FROM audit.events_overview v
    WHERE v.occurred_at>=p_from AND v.occurred_at<p_to
      AND (p_actions IS NULL OR v.action=ANY(p_actions))
      AND (p_sources IS NULL OR v.source=ANY(p_sources))
      AND (p_actor IS NULL OR v.actor_id=p_actor::text)
      AND v.search ILIKE '%'||replace(replace(replace(btrim(p_search),'\','\\'),'%','\%'),'_','\_')||'%'
    GROUP BY 1 ORDER BY 1;
  END IF;
END;
$$;

-- Registro em texto puro: um campo por linha ("campo: valor"), sem os vazios; numa alteracao, a primeira linha diz
-- quais campos mudaram (fora a data e o autor da alteracao).
CREATE FUNCTION audit.snapshot_text(p_row jsonb, p_previous jsonb DEFAULT NULL)
RETURNS text LANGUAGE sql IMMUTABLE SET search_path=pg_catalog AS $$
  SELECT left(concat_ws(E'\n',
    CASE WHEN p_previous IS NOT NULL THEN 'Campos alterados: '||coalesce((
      SELECT string_agg(key,', ' ORDER BY key) FROM jsonb_each(p_row) n
      WHERE key NOT IN ('updated_at','updated_by') AND n.value IS DISTINCT FROM p_previous->key),'nenhum') END,
    (SELECT string_agg(key||': '||CASE jsonb_typeof(value) WHEN 'string' THEN value#>>'{}' ELSE value::text END,E'\n' ORDER BY key)
     FROM jsonb_each(p_row) WHERE jsonb_typeof(value)<>'null')),50000);
$$;

-- Trigger unico de auditoria para qualquer tabela de qualquer schema: grava o evento (criado, alterado, inativado,
-- reativado ou excluido, com o autor da sessao) e a foto do registro. O autor fica guardado na transacao para
-- operacoes encadeadas sem sessao (cascatas). Serve como BEFORE ou AFTER.
CREATE FUNCTION audit.log_change()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE actor uuid:=users.current_actor_id(); kind text; entry jsonb; event uuid;
BEGIN
  IF actor IS NOT NULL THEN PERFORM set_config('edict.audit_actor',actor::text,true);
  ELSE actor:=nullif(current_setting('edict.audit_actor',true),'')::uuid; END IF;
  IF TG_OP='DELETE' THEN kind:='deleted';entry:=to_jsonb(OLD);
  ELSIF TG_OP='INSERT' THEN kind:='created';entry:=to_jsonb(NEW);
  ELSE entry:=to_jsonb(NEW);
    kind:=CASE WHEN entry->'status' IS DISTINCT FROM to_jsonb(OLD)->'status'
      THEN CASE WHEN entry->>'status'='inactive' THEN 'inactivated' ELSE 'reactivated' END ELSE 'updated' END;
  END IF;
  INSERT INTO audit.events(event_type,actor_id,source_schema,source_table,record_id,notes)
  VALUES(kind,coalesce(actor::text,'system'),TG_TABLE_SCHEMA,TG_TABLE_NAME,coalesce(entry->>'id',''),kind)
  RETURNING id INTO event;
  INSERT INTO audit.event_snapshots(event_id,content)
  VALUES(event,audit.snapshot_text(entry,CASE WHEN TG_OP='UPDATE' THEN to_jsonb(OLD) END));
  IF TG_OP='DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END;
$$;

-- Escada de 90 dias: apaga so as fotos vencidas, da limpeza diaria do backend; registra quantas apagou.
CREATE FUNCTION audit.purge_snapshots()
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE removed integer;
BEGIN
  DELETE FROM audit.event_snapshots WHERE created_at < clock_timestamp() - interval '90 days';
  GET DIAGNOSTICS removed = ROW_COUNT;
  IF removed > 0 THEN
    INSERT INTO audit.events(event_type,actor_id,source_schema,source_table,record_id,notes)
      VALUES('audit.snapshots_purged','backend','audit','event_snapshots','retention',removed::text||' fotos com mais de 90 dias');
  END IF;
  RETURN removed;
END;
$$;

-- Fotos nao sao alteradas; so a limpeza de 90 dias as apaga.
CREATE FUNCTION audit.reject_snapshot_update()
RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN
  RAISE EXCEPTION 'Fotos de auditoria nao sao alteradas.' USING ERRCODE='42501';
END;
$$;

-- Resumo do periodo para o audit_inspector: movimentacoes por origem e por pessoa (as dez maiores), contagem por RPC.
CREATE FUNCTION audit.event_breakdown(p_from timestamptz, p_to timestamptz)
RETURNS TABLE(kind text, value text, label text, total bigint)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
  (SELECT 'source',e.source_schema||'.'||e.source_table,NULL::text,count(*) FROM audit.events e
    WHERE e.occurred_at>=p_from AND e.occurred_at<p_to AND audit.event_action(e.event_type)<>'failed' AND (SELECT allowed FROM users.session_access)
    GROUP BY 2 ORDER BY 4 DESC LIMIT 10)
  UNION ALL
  (SELECT 'actor',e.actor_id,coalesce(a.name,'Edict'),count(*) FROM audit.events e
    LEFT JOIN users.users a ON a.id=CASE WHEN e.actor_id ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN e.actor_id::uuid END
    WHERE e.occurred_at>=p_from AND e.occurred_at<p_to AND audit.event_action(e.event_type)<>'failed' AND (SELECT allowed FROM users.session_access)
    GROUP BY 2,3 ORDER BY 4 DESC LIMIT 10);
$$;
