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
