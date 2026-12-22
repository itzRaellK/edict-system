-- Edict | schema ai | functions
-- Sem RPC de CRUD: funcionalidades e precos vem do codigo (copia pelo worker); RPC para a gravacao do uso e os totais.

-- ai.usage nao e alterado nem apagado, por ninguem.
CREATE FUNCTION ai.reject_mutation()
RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN
  RAISE EXCEPTION 'usage_immutable' USING ERRCODE='P0001';
END;
$$;

-- Copia as funcionalidades do codigo: grava so o que mudou e inativa o que saiu. Devolve quantas linhas mudaram.
CREATE FUNCTION ai.sync_features(p_features jsonb)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE total integer:=0; changed integer;
BEGIN
  IF jsonb_typeof(p_features) IS DISTINCT FROM 'array' OR jsonb_array_length(p_features)=0 THEN
    RAISE EXCEPTION 'invalid_request' USING ERRCODE='22023';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('ai.sync_features',0));
  UPDATE ai.features f SET status='inactive' WHERE f.status='active'
    AND NOT EXISTS (SELECT 1 FROM jsonb_array_elements(p_features) e WHERE e->>'code'=f.code);
  GET DIAGNOSTICS changed=ROW_COUNT; total:=total+changed;
  INSERT INTO ai.features AS f (code,name)
    SELECT e->>'code',e->>'name' FROM jsonb_array_elements(p_features) e
  ON CONFLICT (code) DO UPDATE SET name=excluded.name,status='active'
    WHERE (f.name,f.status) IS DISTINCT FROM (excluded.name,'active');
  GET DIAGNOSTICS changed=ROW_COUNT; total:=total+changed;
  RETURN total;
END;
$$;

-- Copia os precos do codigo: grava so o que mudou e inativa o que saiu. Devolve quantas linhas mudaram.
CREATE FUNCTION ai.sync_prices(p_prices jsonb)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE total integer:=0; changed integer;
BEGIN
  IF jsonb_typeof(p_prices) IS DISTINCT FROM 'array' OR jsonb_array_length(p_prices)=0 THEN
    RAISE EXCEPTION 'invalid_request' USING ERRCODE='22023';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('ai.sync_prices',0));
  UPDATE ai.prices p SET status='inactive' WHERE p.status='active'
    AND NOT EXISTS (SELECT 1 FROM jsonb_array_elements(p_prices) e
      WHERE e->>'provider'=p.provider AND e->>'model'=p.model AND (e->>'valid_from')::timestamptz=p.valid_from);
  GET DIAGNOSTICS changed=ROW_COUNT; total:=total+changed;
  INSERT INTO ai.prices AS p (provider,model,input_price,cached_input_price,output_price,currency,valid_from)
    SELECT r.provider,r.model,r.input_price,r.cached_input_price,r.output_price,r.currency,r.valid_from
    FROM jsonb_to_recordset(p_prices) AS r(provider text,model text,input_price numeric,cached_input_price numeric,output_price numeric,currency char(3),valid_from timestamptz)
  ON CONFLICT (provider,model,valid_from) WHERE status='active' DO UPDATE SET input_price=excluded.input_price,cached_input_price=excluded.cached_input_price,
      output_price=excluded.output_price,currency=excluded.currency
    WHERE (p.input_price,p.cached_input_price,p.output_price,p.currency) IS DISTINCT FROM (excluded.input_price,excluded.cached_input_price,excluded.output_price,excluded.currency);
  GET DIAGNOSTICS changed=ROW_COUNT; total:=total+changed;
  RETURN total;
END;
$$;

-- Grava um lote de chamadas (ate 500) com o custo pelo preco vigente no momento de cada uma.
-- Funcionalidade e agente chegam pelo codigo; agente desconhecido fica nulo, funcionalidade desconhecida recusa o lote.
CREATE FUNCTION ai.record_usage(p_items jsonb)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE inserted integer;
BEGIN
  IF jsonb_typeof(p_items) IS DISTINCT FROM 'array' OR jsonb_array_length(p_items) NOT BETWEEN 1 AND 500 THEN
    RAISE EXCEPTION 'invalid_request' USING ERRCODE='22023';
  END IF;
  INSERT INTO ai.usage (occurred_at,provider,model,tier,kind,feature_id,agent_id,actor_id,request_id,
    input_tokens,cached_input_tokens,output_tokens,cost,currency)
  SELECT r.occurred_at,r.provider,r.model,r.tier,r.kind,f.id,a.id,r.actor_id,r.request_id,
    r.input_tokens,coalesce(r.cached_input_tokens,0),coalesce(r.output_tokens,0),
    CASE WHEN p.id IS NOT NULL THEN round(((r.input_tokens-coalesce(r.cached_input_tokens,0))*p.input_price
      +coalesce(r.cached_input_tokens,0)*coalesce(p.cached_input_price,p.input_price)
      +coalesce(r.output_tokens,0)*p.output_price)/1000000,6) END,
    p.currency
  FROM jsonb_to_recordset(p_items) AS r(occurred_at timestamptz,provider text,model text,tier text,kind text,feature text,agent text,
    actor_id uuid,request_id text,input_tokens integer,cached_input_tokens integer,output_tokens integer)
  LEFT JOIN ai.features f ON f.code=r.feature AND f.status='active'
  LEFT JOIN agents.agents a ON a.code=r.agent
  LEFT JOIN LATERAL (SELECT x.id,x.input_price,x.cached_input_price,x.output_price,x.currency FROM ai.prices x
    WHERE x.status='active' AND x.provider=r.provider AND x.model=r.model AND x.valid_from<=r.occurred_at
    ORDER BY x.valid_from DESC LIMIT 1) p ON true;
  GET DIAGNOSTICS inserted=ROW_COUNT;
  RETURN inserted;
END;
$$;

-- Faixa de numeros do periodo: custo por moeda, chamadas, tokens e chamadas ainda sem preco.
CREATE FUNCTION ai.usage_totals(p_from timestamptz, p_to timestamptz)
RETURNS TABLE(currency char(3), cost numeric, calls bigint, input_tokens bigint, output_tokens bigint, unpriced bigint)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
  IF NOT coalesce((SELECT allowed FROM users.session_access),false) THEN RAISE EXCEPTION 'Sessao necessaria.' USING ERRCODE='42501'; END IF;
  IF p_to<=p_from OR p_to-p_from>interval '13 months' THEN RAISE EXCEPTION 'invalid_period' USING ERRCODE='22023'; END IF;
  RETURN QUERY
  SELECT u.currency,sum(u.cost),count(*),sum(u.input_tokens)::bigint,sum(u.output_tokens)::bigint,count(*) FILTER (WHERE u.cost IS NULL)
  FROM ai.usage u WHERE u.occurred_at>=p_from AND u.occurred_at<p_to
  GROUP BY u.currency ORDER BY u.currency NULLS LAST;
END;
$$;

-- Grafico: custo e chamadas por dia ou por mes, em horario de Brasilia.
CREATE FUNCTION ai.usage_counts(p_from timestamptz, p_to timestamptz, p_bucket text)
RETURNS TABLE(bucket date, cost numeric, calls bigint)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
  IF NOT coalesce((SELECT allowed FROM users.session_access),false) THEN RAISE EXCEPTION 'Sessao necessaria.' USING ERRCODE='42501'; END IF;
  IF p_bucket NOT IN ('day','month') OR p_to<=p_from OR p_to-p_from>interval '13 months' THEN RAISE EXCEPTION 'invalid_period' USING ERRCODE='22023'; END IF;
  RETURN QUERY
  SELECT date_trunc(p_bucket,u.occurred_at AT TIME ZONE 'America/Sao_Paulo')::date,coalesce(sum(u.cost),0),count(*)
  FROM ai.usage u WHERE u.occurred_at>=p_from AND u.occurred_at<p_to
  GROUP BY 1 ORDER BY 1;
END;
$$;

-- Distribuicao do periodo por modelo, funcionalidade e agente.
CREATE FUNCTION ai.usage_breakdown(p_from timestamptz, p_to timestamptz)
RETURNS TABLE(kind text, value text, label text, cost numeric, calls bigint, tokens bigint)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
  IF NOT coalesce((SELECT allowed FROM users.session_access),false) THEN RAISE EXCEPTION 'Sessao necessaria.' USING ERRCODE='42501'; END IF;
  IF p_to<=p_from OR p_to-p_from>interval '13 months' THEN RAISE EXCEPTION 'invalid_period' USING ERRCODE='22023'; END IF;
  RETURN QUERY
  SELECT 'model'::text,u.model::text,u.model::text,sum(u.cost),count(*),sum(u.input_tokens+u.output_tokens)::bigint
  FROM ai.usage u WHERE u.occurred_at>=p_from AND u.occurred_at<p_to GROUP BY u.model
  UNION ALL
  SELECT 'feature',f.id::text,f.name::text,sum(u.cost),count(*),sum(u.input_tokens+u.output_tokens)::bigint
  FROM ai.usage u JOIN ai.features f ON f.id=u.feature_id WHERE u.occurred_at>=p_from AND u.occurred_at<p_to GROUP BY f.id,f.name
  UNION ALL
  SELECT 'agent',a.id::text,a.name::text,sum(u.cost),count(*),sum(u.input_tokens+u.output_tokens)::bigint
  FROM ai.usage u JOIN agents.agents a ON a.id=u.agent_id WHERE u.occurred_at>=p_from AND u.occurred_at<p_to GROUP BY a.id,a.name;
END;
$$;
