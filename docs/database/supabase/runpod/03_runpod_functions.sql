-- Edict | schema runpod | functions
-- Sem RPC de CRUD: so o audit por trigger e os totais do painel (contagem por RPC, decisao do usuario).

CREATE FUNCTION runpod.log_change()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE actor uuid:=users.current_actor_id(); kind text; target uuid;
BEGIN
  IF TG_OP='DELETE' THEN kind:='deleted';target:=OLD.id;
  ELSIF TG_OP='INSERT' THEN kind:='created';target:=NEW.id;
  ELSE target:=NEW.id;kind:=CASE WHEN OLD.status IS DISTINCT FROM NEW.status THEN CASE WHEN NEW.status='inactive' THEN 'inactivated' ELSE 'reactivated' END ELSE 'updated' END; END IF;
  INSERT INTO audit.events(event_type,actor_id,source_schema,source_table,record_id,notes)
  VALUES(kind,coalesce(actor::text,'system'),TG_TABLE_SCHEMA,TG_TABLE_NAME,target::text,'Movimentacao do RunPod: '||kind||'.');
  IF TG_OP='DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END;
$$;

-- Gasto do periodo por moeda (somado sobre os valores completos, sem arredondar parcelas).
CREATE FUNCTION runpod.charge_totals(p_from timestamptz, p_to timestamptz)
RETURNS TABLE(currency char(3), amount numeric, periods integer)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
  SELECT c.currency,sum(c.amount),count(*)::int FROM runpod.charges c
  WHERE c.status='active' AND c.period_start>=p_from AND c.period_start<p_to AND (SELECT allowed FROM users.session_access)
  GROUP BY c.currency ORDER BY c.currency;
$$;
