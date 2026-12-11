-- Edict | schema runpod | functions
-- Sem RPC de CRUD: so o audit por trigger e os totais do painel (contagem por RPC, decisao do usuario).

-- Configuracao dos pods ativos lida sem pessoa na sessao (agendamento do worker, leitura de documentos), so pelo
-- edict_backend. Aplicada em 11/12/2026.
CREATE FUNCTION runpod.backend_pods()
RETURNS TABLE(id uuid, pod_id text, name text, automatic boolean, start_time time, stop_time time, weekdays smallint[], idle_minutes integer)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
  SELECT p.id,p.pod_id::text,p.name::text,p.automatic,p.start_time,p.stop_time,p.weekdays,p.idle_minutes
  FROM runpod.pods p WHERE p.status='active' ORDER BY p.created_at,p.id;
$$;

-- runpod.log_change foi substituida pelo trigger unico audit.log_change() em 11/12/2026.

-- Gasto do periodo por moeda (somado sobre os valores completos, sem arredondar parcelas).
CREATE FUNCTION runpod.charge_totals(p_from timestamptz, p_to timestamptz)
RETURNS TABLE(currency char(3), amount numeric, periods integer)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
  SELECT c.currency,sum(c.amount),count(*)::int FROM runpod.charges c
  WHERE c.status='active' AND c.period_start>=p_from AND c.period_start<p_to AND (SELECT allowed FROM users.session_access)
  GROUP BY c.currency ORDER BY c.currency;
$$;
