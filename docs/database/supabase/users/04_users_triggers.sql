-- Next | schema users | triggers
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
