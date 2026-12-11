-- Gestao administrativa users.users aplicada e conferida em 02/12/2026.
-- Edict | schema users | triggers
-- Scripts de criacao para schema novo; nao sao migrations.
-- Aplicado e conferido no Supabase PostgreSQL 17.12 em 2026-11-30T15:16:14.206078Z.
-- Escopo observado: somente users; sem dados pessoais nestes arquivos.
-- Ordem de instalacao e dependencias: readme.md.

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

-- BEGIN USER MANAGEMENT
-- Auditoria do cadastro users.users.
CREATE TRIGGER audit_user_change BEFORE INSERT OR UPDATE OR DELETE ON users.users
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

-- Validacoes das escritas diretas.
CREATE TRIGGER check_user BEFORE INSERT OR UPDATE ON users.users FOR EACH ROW EXECUTE FUNCTION users.check_user();
CREATE TRIGGER require_active_references BEFORE INSERT OR UPDATE ON users.users FOR EACH ROW EXECUTE FUNCTION users.require_active_references(
  'unit_id:users.units','sector_id:users.sectors','role_id:users.roles','job_position_id:users.job_positions','contract_type_id:users.contract_types');

-- Dados de RH no audit (11/12/2026, decisao do usuario): trigger unico, com foto do registro por 90 dias.
CREATE TRIGGER audit_change AFTER INSERT OR UPDATE OR DELETE ON users.salaries FOR EACH ROW EXECUTE FUNCTION audit.log_change();
CREATE TRIGGER audit_change AFTER INSERT OR UPDATE OR DELETE ON users.bank_accounts FOR EACH ROW EXECUTE FUNCTION audit.log_change();
CREATE TRIGGER audit_change AFTER INSERT OR UPDATE OR DELETE ON users.pix FOR EACH ROW EXECUTE FUNCTION audit.log_change();
