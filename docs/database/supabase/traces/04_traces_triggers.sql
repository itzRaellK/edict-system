-- Edict | schema traces | triggers
-- Registro imutavel de execucao da Sophia. Regras, retencao e ordem: readme.md.

CREATE TRIGGER reject_run_update BEFORE UPDATE ON traces.runs
FOR EACH ROW EXECUTE FUNCTION traces.reject_mutation();
CREATE TRIGGER reject_run_truncate BEFORE TRUNCATE ON traces.runs
FOR EACH STATEMENT EXECUTE FUNCTION traces.reject_mutation();
CREATE TRIGGER reject_step_update BEFORE UPDATE ON traces.steps
FOR EACH ROW EXECUTE FUNCTION traces.reject_mutation();
CREATE TRIGGER reject_step_truncate BEFORE TRUNCATE ON traces.steps
FOR EACH STATEMENT EXECUTE FUNCTION traces.reject_mutation();
