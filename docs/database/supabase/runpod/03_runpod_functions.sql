-- Edict | schema runpod | functions
-- Sem RPC de CRUD: so o audit por trigger e os totais do painel (contagem por RPC, decisao do usuario).

-- runpod.log_change foi substituida pelo trigger unico audit.log_change() em 11/12/2026.

-- Gasto do periodo por moeda (somado sobre os valores completos, sem arredondar parcelas).
CREATE FUNCTION runpod.charge_totals(p_from timestamptz, p_to timestamptz)
RETURNS TABLE(currency char(3), amount numeric, periods integer)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
  SELECT c.currency,sum(c.amount),count(*)::int FROM runpod.charges c
  WHERE c.status='active' AND c.period_start>=p_from AND c.period_start<p_to AND (SELECT allowed FROM users.session_access)
  GROUP BY c.currency ORDER BY c.currency;
$$;
