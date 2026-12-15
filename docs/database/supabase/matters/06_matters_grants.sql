-- Edict | schema matters | grants

REVOKE ALL ON SCHEMA matters FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON ALL TABLES IN SCHEMA matters FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA matters FROM PUBLIC, anon, authenticated, service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA matters REVOKE ALL ON TABLES FROM PUBLIC, anon, authenticated, service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA matters REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC, anon, authenticated, service_role;

GRANT USAGE ON SCHEMA matters TO authenticated;
GRANT SELECT ON matters.practice_areas_overview, matters.matter_types_overview TO authenticated;

-- Pastas de processos dos clientes.
REVOKE ALL ON matters.cases FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON matters.client_cases TO authenticated;

-- Processos e fluxo.
REVOKE ALL ON matters.case_situations, matters.case_stages, matters.case_activities, matters.case_matter_types, matters.case_progress
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION matters.advance_case(uuid,uuid) FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON matters.cases_overview, matters.case_options, matters.case_flow, matters.case_situations_overview, matters.case_progress_overview TO authenticated;
GRANT EXECUTE ON FUNCTION matters.advance_case(uuid,uuid) TO authenticated;

-- Escrita direta (06/12/2026): grants por coluna; campos universais pelo trigger set_record_metadata.
GRANT SELECT (id), INSERT (name,sort_order), UPDATE (name,sort_order,status), DELETE ON matters.practice_areas TO authenticated;
GRANT SELECT (id), INSERT (practice_area_id,name,sort_order), UPDATE (practice_area_id,name,sort_order,status), DELETE ON matters.matter_types TO authenticated;
GRANT SELECT (id),
  INSERT (client_id,practice_area_id,matter_type_id,responsible_user_id,protocol_number,lawsuit_number,stage_id),
  UPDATE (practice_area_id,matter_type_id,responsible_user_id,protocol_number,lawsuit_number,situation_id,status),
  DELETE ON matters.cases TO authenticated;
GRANT SELECT (id,case_id,matter_type_id,status), INSERT (case_id,matter_type_id), UPDATE (status) ON matters.case_matter_types TO authenticated;

GRANT USAGE ON SCHEMA matters TO edict_backend;
GRANT SELECT ON matters.cases_overview, matters.case_record_details, matters.case_record_options TO edict_backend;
GRANT SELECT (id,status,updated_at),
  INSERT (client_id,practice_area_id,matter_type_id,responsible_user_id,protocol_number,lawsuit_number,stage_id),
  UPDATE (practice_area_id,matter_type_id,responsible_user_id,protocol_number,lawsuit_number,situation_id,status),
  DELETE ON matters.cases TO edict_backend;
GRANT SELECT (case_id,matter_type_id,status), INSERT (case_id,matter_type_id), UPDATE (status) ON matters.case_matter_types TO edict_backend;
