-- Edict | schema users | triggers
-- Installation order and prerequisites are documented in readme.md.

CREATE TRIGGER set_record_metadata
BEFORE INSERT OR UPDATE ON users.units
FOR EACH ROW EXECUTE FUNCTION users.set_record_metadata();

CREATE TRIGGER set_record_metadata
BEFORE INSERT OR UPDATE ON users.sectors
FOR EACH ROW EXECUTE FUNCTION users.set_record_metadata();

CREATE TRIGGER set_record_metadata
BEFORE INSERT OR UPDATE ON users.roles
FOR EACH ROW EXECUTE FUNCTION users.set_record_metadata();

CREATE TRIGGER set_record_metadata
BEFORE INSERT OR UPDATE ON users.contract_types
FOR EACH ROW EXECUTE FUNCTION users.set_record_metadata();

CREATE TRIGGER set_record_metadata
BEFORE INSERT OR UPDATE ON users.job_positions
FOR EACH ROW EXECUTE FUNCTION users.set_record_metadata();

CREATE TRIGGER set_record_metadata
BEFORE INSERT OR UPDATE ON users.gender_types
FOR EACH ROW EXECUTE FUNCTION users.set_record_metadata();

CREATE TRIGGER set_record_metadata
BEFORE INSERT OR UPDATE ON users.users
FOR EACH ROW EXECUTE FUNCTION users.set_record_metadata();

CREATE TRIGGER set_record_metadata
BEFORE INSERT OR UPDATE ON users.salaries
FOR EACH ROW EXECUTE FUNCTION users.set_record_metadata();

CREATE TRIGGER set_record_metadata
BEFORE INSERT OR UPDATE ON users.bank_accounts
FOR EACH ROW EXECUTE FUNCTION users.set_record_metadata();

CREATE TRIGGER set_record_metadata
BEFORE INSERT OR UPDATE ON users.pix
FOR EACH ROW EXECUTE FUNCTION users.set_record_metadata();

-- BEFORE retains the actor for self-inactivation and self-deletion. The name orders it after metadata.
CREATE TRIGGER user_change_audit BEFORE INSERT OR UPDATE OR DELETE ON users.users
FOR EACH ROW EXECUTE FUNCTION audit.log_change();

-- BEGIN CATALOG MANAGEMENT
CREATE TRIGGER audit_catalog_change AFTER INSERT OR UPDATE OR DELETE ON users.sectors
FOR EACH ROW EXECUTE FUNCTION audit.log_change();
CREATE TRIGGER audit_catalog_change AFTER INSERT OR UPDATE OR DELETE ON users.units
FOR EACH ROW EXECUTE FUNCTION audit.log_change();
CREATE TRIGGER audit_catalog_change AFTER INSERT OR UPDATE OR DELETE ON users.job_positions
FOR EACH ROW EXECUTE FUNCTION audit.log_change();
CREATE TRIGGER audit_catalog_change AFTER INSERT OR UPDATE OR DELETE ON users.contract_types
FOR EACH ROW EXECUTE FUNCTION audit.log_change();
CREATE TRIGGER audit_catalog_change AFTER INSERT OR UPDATE OR DELETE ON users.roles
FOR EACH ROW EXECUTE FUNCTION audit.log_change();

CREATE TRIGGER audit_catalog_change AFTER INSERT OR UPDATE OR DELETE ON users.gender_types
FOR EACH ROW EXECUTE FUNCTION audit.log_change();

-- Validate direct writes.
CREATE TRIGGER check_user BEFORE INSERT OR UPDATE ON users.users FOR EACH ROW EXECUTE FUNCTION users.check_user();
CREATE TRIGGER require_active_references BEFORE INSERT OR UPDATE ON users.users FOR EACH ROW EXECUTE FUNCTION users.require_active_references(
  'unit_id:users.units','sector_id:users.sectors','role_id:users.roles','job_position_id:users.job_positions',
  'contract_type_id:users.contract_types','gender_id:users.gender_types');

-- HR changes use the shared audit trigger and standard snapshot retention.
CREATE TRIGGER audit_change AFTER INSERT OR UPDATE OR DELETE ON users.salaries FOR EACH ROW EXECUTE FUNCTION audit.log_change();
CREATE TRIGGER audit_change AFTER INSERT OR UPDATE OR DELETE ON users.bank_accounts FOR EACH ROW EXECUTE FUNCTION audit.log_change();
CREATE TRIGGER audit_change AFTER INSERT OR UPDATE OR DELETE ON users.pix FOR EACH ROW EXECUTE FUNCTION audit.log_change();
