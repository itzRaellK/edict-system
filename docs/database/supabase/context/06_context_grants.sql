-- Edict | schema context | grants

REVOKE ALL ON SCHEMA context FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON ALL TABLES IN SCHEMA context FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA context FROM PUBLIC, anon, authenticated, service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA context REVOKE ALL ON TABLES FROM PUBLIC, anon, authenticated, service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA context REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC, anon, authenticated, service_role;

-- Funcoes de trigger e de identidade ficam privadas.
REVOKE ALL ON FUNCTION context.log_change(), context.check_person(), context.person_document(uuid,uuid) FROM PUBLIC, anon, authenticated, service_role;

-- Tela: leitura pelas views; escrita direta com grants por coluna (a pessoa nao muda depois de criada; as ligacoes, que so tem IDs, leem os dois lados).
GRANT USAGE ON SCHEMA context TO authenticated;
GRANT SELECT ON context.interaction_kinds_overview, context.demands_overview, context.demand_edit_details, context.interactions_overview,
  context.interaction_edit_details, context.demand_documents_overview, context.options, context.timeline TO authenticated;
GRANT SELECT (id,status,updated_at), INSERT (name,sort_order), UPDATE (name,sort_order,status), DELETE ON context.interaction_kinds TO authenticated;
GRANT SELECT (id,status,updated_at), INSERT (client_id,lead_id,matter_type_id,case_id), UPDATE (matter_type_id,case_id,status), DELETE ON context.demands TO authenticated;
GRANT SELECT (id,status,updated_at), INSERT (client_id,lead_id,kind_id,occurred_at,unit_id,report,pending), UPDATE (kind_id,occurred_at,unit_id,report,pending,status), DELETE ON context.interactions TO authenticated;
GRANT SELECT (id,status,updated_at,interaction_id,demand_id), INSERT (interaction_id,demand_id), UPDATE (status), DELETE ON context.interaction_demands TO authenticated;
GRANT SELECT (id,status,updated_at,demand_id,document_id), INSERT (demand_id,document_id), UPDATE (status), DELETE ON context.demand_documents TO authenticated;

-- Executor da Sophia (contrato universal de cadastros): leitura pelas views; escrita direta com grants por coluna (a pessoa nao muda depois de criada; as ligacoes, que so tem IDs, leem os dois lados).
GRANT USAGE ON SCHEMA context TO edict_backend;
GRANT SELECT ON context.interaction_kinds_overview, context.demands_overview, context.demand_edit_details, context.interactions_overview,
  context.interaction_edit_details, context.demand_documents_overview, context.options, context.timeline TO edict_backend;
GRANT SELECT (id,status,updated_at), INSERT (name,sort_order), UPDATE (name,sort_order,status), DELETE ON context.interaction_kinds TO edict_backend;
GRANT SELECT (id,status,updated_at), INSERT (client_id,lead_id,matter_type_id,case_id), UPDATE (matter_type_id,case_id,status), DELETE ON context.demands TO edict_backend;
GRANT SELECT (id,status,updated_at), INSERT (client_id,lead_id,kind_id,occurred_at,unit_id,report,pending), UPDATE (kind_id,occurred_at,unit_id,report,pending,status), DELETE ON context.interactions TO edict_backend;
GRANT SELECT (id,status,updated_at,interaction_id,demand_id), INSERT (interaction_id,demand_id), UPDATE (status), DELETE ON context.interaction_demands TO edict_backend;
GRANT SELECT (id,status,updated_at,demand_id,document_id), INSERT (demand_id,document_id), UPDATE (status), DELETE ON context.demand_documents TO edict_backend;
