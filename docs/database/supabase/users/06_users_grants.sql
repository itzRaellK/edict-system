-- Edict | schema users | grants
-- Clean installation only. See readme.md for dependencies.

-- Start from private objects, then grant access to the entry points below.
REVOKE ALL ON SCHEMA users FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON ALL TABLES IN SCHEMA users FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA users FROM PUBLIC, anon, authenticated, service_role;

ALTER DEFAULT PRIVILEGES IN SCHEMA users
  REVOKE ALL ON TABLES FROM PUBLIC, anon, authenticated, service_role;

ALTER DEFAULT PRIVILEGES IN SCHEMA users
  REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC, anon, authenticated, service_role;

-- Profile and session entry points.
GRANT USAGE ON SCHEMA users TO authenticated;
REVOKE ALL ON FUNCTION users.get_my_profile() FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION users.get_my_profile() TO authenticated;

-- Restricted backend reads for identity and session checks.
GRANT USAGE ON SCHEMA users TO edict_backend;
GRANT SELECT (id,auth_user_id,name,role_id,status) ON users.users TO edict_backend;
GRANT SELECT (id,status) ON users.roles TO edict_backend;
GRANT EXECUTE ON FUNCTION users.current_actor_id(),users.set_record_metadata() TO edict_backend;
GRANT EXECUTE ON FUNCTION users.current_actor_id() TO authenticated;

-- Personal data is writable only through the owner's projection.
GRANT SELECT ON users.my_personal_profile TO authenticated;
GRANT UPDATE (name,gender_id,personal_email,birth_date,phone,postal_code,address,address_number,address_complement,neighborhood,city_id,clothing_size,oab)
ON users.my_personal_profile TO authenticated;

REVOKE ALL ON FUNCTION users.resolve_postal_city(text,text) FROM PUBLIC,anon,service_role;
GRANT EXECUTE ON FUNCTION users.resolve_postal_city(text,text) TO authenticated;


-- Only the backend can resolve an explicit identity or read the professional directory.
REVOKE ALL ON FUNCTION users.resolve_sophia_actor(uuid,uuid),users.get_organizational_context(uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION users.resolve_sophia_actor(uuid,uuid),users.get_organizational_context(uuid) TO edict_backend;

-- Management views are read-only for authenticated users.
REVOKE ALL ON users.sectors_overview,users.units_overview,users.job_positions_overview,
 users.contract_types_overview,users.roles_overview FROM PUBLIC,anon,authenticated,service_role,edict_backend;

REVOKE ALL ON users.session_access FROM PUBLIC,anon,authenticated,service_role,edict_backend;
GRANT SELECT ON users.user_overview,
 users.sectors_overview,
 users.units_overview,
 users.job_positions_overview,
 users.contract_types_overview,
 users.roles_overview,
 users.user_edit_details,
 users.catalog_filter_options,
 users.user_filter_options TO authenticated;

-- Private directory and its backend entry point.
REVOKE ALL ON users.organization_directory FROM PUBLIC,anon,authenticated,service_role,edict_backend;
REVOKE ALL ON FUNCTION users.organization_search_key(text),users.organization_profile(uuid),users.query_organization(uuid,jsonb) FROM PUBLIC,anon,authenticated,service_role,edict_backend;
GRANT EXECUTE ON FUNCTION users.query_organization(uuid,jsonb) TO edict_backend;

-- The desktop reads the row ID and version when reconciling direct writes.
GRANT SELECT (id,updated_at),
  INSERT (name,cpf,corporate_email,unit_id,sector_id,job_position_id,contract_type_id,role_id,is_unit_manager,is_sector_leader),
  UPDATE (name,cpf,corporate_email,unit_id,sector_id,job_position_id,contract_type_id,role_id,is_unit_manager,is_sector_leader,status),
  DELETE ON users.users TO authenticated;
GRANT SELECT (id), INSERT (name,description), UPDATE (name,description,status), DELETE
  ON users.sectors, users.units, users.job_positions, users.contract_types, users.roles TO authenticated;

-- BEGIN SESSION PERMISSIONS
REVOKE ALL ON users.permissions, users.role_permissions, users.settings_access_guard
  FROM PUBLIC, anon, authenticated, service_role, edict_backend;
REVOKE ALL ON FUNCTION users.my_permissions(), users.has_permission(text), users.guard_settings_access()
  FROM PUBLIC, anon, authenticated, service_role, edict_backend;
GRANT EXECUTE ON FUNCTION users.my_permissions(), users.has_permission(text) TO authenticated, edict_backend;
GRANT SELECT (code, name, description, status), INSERT (code, name, description), UPDATE (name, description, status)
  ON users.permissions TO edict_backend;
-- END SESSION PERMISSIONS

REVOKE ALL ON FUNCTION users.guard_own_settings_permission()
  FROM PUBLIC, anon, authenticated, service_role, edict_backend;
