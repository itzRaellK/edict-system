-- Edict | schema customers | grants

REVOKE ALL ON SCHEMA customers FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON ALL TABLES IN SCHEMA customers FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA customers FROM PUBLIC, anon, authenticated, service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA customers REVOKE ALL ON TABLES FROM PUBLIC, anon, authenticated, service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA customers REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC, anon, authenticated, service_role;

-- users.session_access continua privada.
GRANT USAGE ON SCHEMA customers TO authenticated;
GRANT SELECT ON customers.leads_overview, customers.lead_edit_details, customers.lead_options, customers.lead_filter_options,
  customers.guides_overview, customers.lead_situations_overview TO authenticated;
GRANT SELECT ON customers.clients_overview, customers.client_edit_details, customers.client_options, customers.client_filter_options,
  customers.origins_overview, customers.origin_user_options TO authenticated;
GRANT EXECUTE ON FUNCTION customers.resolve_postal_city(text,text) TO authenticated;
REVOKE ALL ON FUNCTION customers.check_lead() FROM PUBLIC, anon, authenticated, service_role;

-- Escrita direta (06/12/2026): grants por coluna; campos universais pelo trigger set_record_metadata.
GRANT USAGE ON SCHEMA customers TO authenticated;
GRANT SELECT (id),
  INSERT (channel,name,cpf,phone,address,neighborhood,city_id,city_name,unit_id,matter_type_id,guide_id,situation_id,origin_id,notes),
  UPDATE (name,cpf,phone,address,neighborhood,city_id,city_name,unit_id,matter_type_id,guide_id,situation_id,origin_id,notes,status),
  DELETE ON customers.leads TO authenticated;
GRANT SELECT (id),
  INSERT (person_type,name,document,identity_number,phone,postal_code,address,neighborhood,city_id,city_name,state_id,unit_id,origin_id,lead_id,notes),
  UPDATE (person_type,name,document,identity_number,phone,postal_code,address,neighborhood,city_id,city_name,state_id,unit_id,origin_id,notes,status),
  DELETE ON customers.clients TO authenticated;
GRANT SELECT (id), INSERT (name,user_id,description), UPDATE (name,user_id,description,status), DELETE ON customers.origins TO authenticated;
GRANT SELECT (id), INSERT (name,notes), UPDATE (name,notes,status), DELETE ON customers.guides TO authenticated;
GRANT SELECT (id), INSERT (name,sort_order), UPDATE (name,sort_order,status), DELETE ON customers.lead_situations TO authenticated;

-- Executor da Sophia: cadastro de clientes (inclusive conversao de lead, com lead_id), checagem de versao e opcoes de referencias.
GRANT USAGE ON SCHEMA customers TO edict_backend;
GRANT SELECT ON customers.clients_overview, customers.client_edit_details, customers.client_options TO edict_backend;
GRANT SELECT (id,status,updated_at),
  INSERT (person_type,name,document,identity_number,phone,postal_code,address,neighborhood,city_id,city_name,state_id,unit_id,origin_id,lead_id,notes),
  UPDATE (person_type,name,document,identity_number,phone,postal_code,address,neighborhood,city_id,city_name,state_id,unit_id,origin_id,notes,status),
  DELETE ON customers.clients TO edict_backend;

-- Executor da Sophia (contrato universal de cadastros): leads em todas as operacoes, consulta e opcoes do formulario.
GRANT SELECT ON customers.leads_overview, customers.lead_options, customers.lead_edit_details TO edict_backend;
GRANT SELECT (id,status,updated_at),
  INSERT (channel,name,cpf,phone,address,neighborhood,city_id,city_name,unit_id,matter_type_id,guide_id,origin_id,situation_id,notes),
  UPDATE (name,cpf,phone,address,neighborhood,city_id,city_name,unit_id,matter_type_id,guide_id,origin_id,situation_id,notes,status),
  DELETE ON customers.leads TO edict_backend;

REVOKE ALL ON FUNCTION customers.complete_converted_lead() FROM PUBLIC,anon,authenticated,service_role;

REVOKE ALL ON FUNCTION customers.remove_person_context() FROM PUBLIC,anon,authenticated,service_role;

-- Chave do telefone (com e sem o 9), usada nas buscas e na identificacao de contatos das Conversas.
GRANT EXECUTE ON FUNCTION customers.phone_key(text) TO authenticated, edict_backend;
