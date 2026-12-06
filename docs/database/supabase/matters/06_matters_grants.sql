-- Edict | schema matters | grants

REVOKE ALL ON SCHEMA matters FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON ALL TABLES IN SCHEMA matters FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA matters FROM PUBLIC, anon, authenticated, service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA matters REVOKE ALL ON TABLES FROM PUBLIC, anon, authenticated, service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA matters REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC, anon, authenticated, service_role;

GRANT USAGE ON SCHEMA matters TO authenticated;
GRANT SELECT ON matters.practice_areas_overview, matters.matter_types_overview TO authenticated;
GRANT EXECUTE ON FUNCTION matters.save_catalog(text,uuid,jsonb), matters.set_catalog_status(text,uuid,text),
  matters.delete_catalog(text,uuid) TO authenticated;

-- Pastas de processos dos clientes.
REVOKE ALL ON matters.cases FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON matters.client_cases TO authenticated;
GRANT EXECUTE ON FUNCTION matters.save_case(uuid,jsonb), matters.set_case_status(uuid,text) TO authenticated;

-- Processos e fluxo.
REVOKE ALL ON matters.case_situations, matters.case_stages, matters.case_activities, matters.case_matter_types, matters.case_progress
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION matters.advance_case(uuid,uuid), matters.set_case_situation(uuid,uuid) FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON matters.cases_overview, matters.case_flow, matters.case_situations_overview, matters.case_progress_overview TO authenticated;
GRANT EXECUTE ON FUNCTION matters.advance_case(uuid,uuid), matters.set_case_situation(uuid,uuid) TO authenticated;
