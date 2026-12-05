-- Gestao administrativa users.users aplicada e conferida em 02/12/2026.
-- Edict | schema users | triggers
-- Scripts de criacao para schema novo; nao sao migrations.
-- Aplicado e conferido no Supabase PostgreSQL 17.12 em 2026-11-30T15:16:14.206078Z.
-- Escopo observado: somente users; sem dados pessoais nestes arquivos.
-- Ordem de instalacao e dependencias: readme.md.

CREATE TRIGGER set_record_metadata
BEFORE INSERT OR UPDATE ON users.units
FOR EACH ROW EXECUTE FUNCTION users.set_record_metadata();

CREATE TRIGGER guard_hard_delete
BEFORE DELETE ON users.units
FOR EACH ROW EXECUTE FUNCTION users.guard_hard_delete();

CREATE TRIGGER set_record_metadata
BEFORE INSERT OR UPDATE ON users.sectors
FOR EACH ROW EXECUTE FUNCTION users.set_record_metadata();

CREATE TRIGGER guard_hard_delete
BEFORE DELETE ON users.sectors
FOR EACH ROW EXECUTE FUNCTION users.guard_hard_delete();

CREATE TRIGGER set_record_metadata
BEFORE INSERT OR UPDATE ON users.roles
FOR EACH ROW EXECUTE FUNCTION users.set_record_metadata();

CREATE TRIGGER guard_hard_delete
BEFORE DELETE ON users.roles
FOR EACH ROW EXECUTE FUNCTION users.guard_hard_delete();

CREATE TRIGGER set_record_metadata
BEFORE INSERT OR UPDATE ON users.permissions
FOR EACH ROW EXECUTE FUNCTION users.set_record_metadata();

CREATE TRIGGER guard_hard_delete
BEFORE DELETE ON users.permissions
FOR EACH ROW EXECUTE FUNCTION users.guard_hard_delete();

CREATE TRIGGER set_record_metadata
BEFORE INSERT OR UPDATE ON users.contract_types
FOR EACH ROW EXECUTE FUNCTION users.set_record_metadata();

CREATE TRIGGER guard_hard_delete
BEFORE DELETE ON users.contract_types
FOR EACH ROW EXECUTE FUNCTION users.guard_hard_delete();

CREATE TRIGGER set_record_metadata
BEFORE INSERT OR UPDATE ON users.job_positions
FOR EACH ROW EXECUTE FUNCTION users.set_record_metadata();

CREATE TRIGGER guard_hard_delete
BEFORE DELETE ON users.job_positions
FOR EACH ROW EXECUTE FUNCTION users.guard_hard_delete();

CREATE TRIGGER set_record_metadata
BEFORE INSERT OR UPDATE ON users.users
FOR EACH ROW EXECUTE FUNCTION users.set_record_metadata();

CREATE TRIGGER guard_hard_delete
BEFORE DELETE ON users.users
FOR EACH ROW EXECUTE FUNCTION users.guard_hard_delete();

CREATE TRIGGER set_record_metadata
BEFORE INSERT OR UPDATE ON users.role_permissions
FOR EACH ROW EXECUTE FUNCTION users.set_record_metadata();

CREATE TRIGGER guard_hard_delete
BEFORE DELETE ON users.role_permissions
FOR EACH ROW EXECUTE FUNCTION users.guard_hard_delete();

CREATE TRIGGER set_record_metadata
BEFORE INSERT OR UPDATE ON users.salaries
FOR EACH ROW EXECUTE FUNCTION users.set_record_metadata();

CREATE TRIGGER guard_hard_delete
BEFORE DELETE ON users.salaries
FOR EACH ROW EXECUTE FUNCTION users.guard_hard_delete();

CREATE TRIGGER set_record_metadata
BEFORE INSERT OR UPDATE ON users.bank_accounts
FOR EACH ROW EXECUTE FUNCTION users.set_record_metadata();

CREATE TRIGGER guard_hard_delete
BEFORE DELETE ON users.bank_accounts
FOR EACH ROW EXECUTE FUNCTION users.guard_hard_delete();

CREATE TRIGGER set_record_metadata
BEFORE INSERT OR UPDATE ON users.pix
FOR EACH ROW EXECUTE FUNCTION users.set_record_metadata();

CREATE TRIGGER guard_hard_delete
BEFORE DELETE ON users.pix
FOR EACH ROW EXECUTE FUNCTION users.guard_hard_delete();

-- BEGIN USER MANAGEMENT
-- Auditoria e protecao administrativa somente do cadastro users.users.
CREATE TRIGGER audit_user_change BEFORE INSERT OR UPDATE OR DELETE ON users.users
FOR EACH ROW EXECUTE FUNCTION users.log_user_change();
CREATE TRIGGER protect_last_admin BEFORE UPDATE OR DELETE ON users.users
FOR EACH ROW EXECUTE FUNCTION users.protect_last_admin();

-- BEGIN CATALOG MANAGEMENT
CREATE TRIGGER audit_catalog_change AFTER INSERT OR UPDATE OR DELETE ON users.sectors
FOR EACH ROW EXECUTE FUNCTION users.log_catalog_change();
CREATE TRIGGER audit_catalog_change AFTER INSERT OR UPDATE OR DELETE ON users.units
FOR EACH ROW EXECUTE FUNCTION users.log_catalog_change();
CREATE TRIGGER audit_catalog_change AFTER INSERT OR UPDATE OR DELETE ON users.job_positions
FOR EACH ROW EXECUTE FUNCTION users.log_catalog_change();
CREATE TRIGGER audit_catalog_change AFTER INSERT OR UPDATE OR DELETE ON users.contract_types
FOR EACH ROW EXECUTE FUNCTION users.log_catalog_change();
CREATE TRIGGER audit_catalog_change AFTER INSERT OR UPDATE OR DELETE ON users.roles
FOR EACH ROW EXECUTE FUNCTION users.log_catalog_change();
CREATE TRIGGER audit_catalog_change AFTER INSERT OR UPDATE OR DELETE ON users.role_permissions
FOR EACH ROW EXECUTE FUNCTION users.log_catalog_change();
CREATE TRIGGER protect_admin_role BEFORE UPDATE OR DELETE ON users.roles
FOR EACH ROW EXECUTE FUNCTION users.protect_admin_role();
