-- Edict | schema traces | grants
-- Registro imutavel de execucao da Sophia. Regras, retencao e ordem: readme.md.

REVOKE ALL ON SCHEMA traces FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON ALL TABLES IN SCHEMA traces FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA traces FROM PUBLIC, anon, authenticated, service_role;

-- Pre-requisito global: edict_backend. So INSERT; sem SELECT, UPDATE ou DELETE.
GRANT USAGE ON SCHEMA traces TO edict_backend;
GRANT INSERT (id,request_id,conversation_id,actor_id,provider,started_at,finished_at,outcome,error_code,question,answer)
  ON traces.runs TO edict_backend;
GRANT INSERT (id,run_id,parent_id,sequence,kind,name,model,input_tokens,output_tokens,started_at,duration_ms,outcome,error_code,input,output)
  ON traces.steps TO edict_backend;
GRANT EXECUTE ON FUNCTION traces.purge_expired() TO edict_backend;
