-- Edict | schema customers | grants

REVOKE ALL ON SCHEMA customers FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON ALL TABLES IN SCHEMA customers FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA customers FROM PUBLIC, anon, authenticated, service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA customers REVOKE ALL ON TABLES FROM PUBLIC, anon, authenticated, service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA customers REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC, anon, authenticated, service_role;

-- session_permissions, channel_access e client_access continuam privadas.
GRANT USAGE ON SCHEMA customers TO authenticated;
GRANT SELECT ON customers.leads_overview, customers.lead_edit_details, customers.lead_options, customers.lead_filter_options,
  customers.guides_overview, customers.lead_situations_overview TO authenticated;
GRANT EXECUTE ON FUNCTION customers.save_lead(uuid,text,jsonb), customers.set_lead_record_status(uuid,text),
  customers.delete_lead(uuid), customers.save_catalog(text,uuid,jsonb), customers.set_catalog_status(text,uuid,text),
  customers.delete_catalog(text,uuid) TO authenticated;
GRANT SELECT ON customers.clients_overview, customers.client_edit_details, customers.client_options, customers.client_filter_options,
  customers.origins_overview, customers.origin_user_options TO authenticated;
GRANT EXECUTE ON FUNCTION customers.save_client(uuid,jsonb), customers.set_client_status(uuid,text), customers.delete_client(uuid),
  customers.save_origin(uuid,jsonb), customers.set_origin_status(uuid,text), customers.delete_origin(uuid),
  customers.resolve_postal_city(text,text) TO authenticated;
