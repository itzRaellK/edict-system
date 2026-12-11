-- Edict | schema runpod | grants

REVOKE ALL ON SCHEMA runpod FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON ALL TABLES IN SCHEMA runpod FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA runpod FROM PUBLIC, anon, authenticated, service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA runpod REVOKE ALL ON TABLES FROM PUBLIC, anon, authenticated, service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA runpod REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC, anon, authenticated, service_role;

-- Desktop: leitura pelas views, totais por RPC e escrita direta da configuracao do pod (grants por coluna).
GRANT USAGE ON SCHEMA runpod TO authenticated;
GRANT SELECT ON runpod.pods_overview, runpod.balances_overview, runpod.charges_overview TO authenticated;
GRANT EXECUTE ON FUNCTION runpod.charge_totals(timestamptz,timestamptz) TO authenticated;
GRANT SELECT (id),
  INSERT (integration_id,pod_id,name,automatic,start_time,stop_time,weekdays,idle_minutes),
  UPDATE (name,automatic,start_time,stop_time,weekdays,idle_minutes,status),
  DELETE ON runpod.pods TO authenticated;

-- Backend: le a configuracao do pod e grava saldo e gastos lidos da API do RunPod.
GRANT USAGE ON SCHEMA runpod TO edict_backend;
GRANT SELECT ON runpod.pods_overview, runpod.balances_overview, runpod.charges_overview TO edict_backend;
GRANT SELECT (id,pod_id,automatic,start_time,stop_time,weekdays,idle_minutes,status) ON runpod.pods TO edict_backend;
-- Sem sessao (agendamento e leitura de documentos): configuracao dos pods ativos.
GRANT EXECUTE ON FUNCTION runpod.backend_pods() TO edict_backend;
GRANT SELECT (id), INSERT (read_at,balance,currency) ON runpod.balances TO edict_backend;
GRANT SELECT (id,pod_id,period_start), INSERT (pod_id,period_start,period_end,amount,currency), UPDATE (period_end,amount,currency) ON runpod.charges TO edict_backend;
