-- Edict | schema failures | triggers
-- So a mudanca de estado de uma issue entra na trilha de auditoria (quem resolveu, ignorou ou reabriu); cada ocorrencia nao.

CREATE TRIGGER set_issue_state BEFORE UPDATE OF state ON failures.issues FOR EACH ROW EXECUTE FUNCTION failures.set_issue_state();
CREATE TRIGGER audit_change AFTER UPDATE OF state ON failures.issues FOR EACH ROW
  WHEN (OLD.state IS DISTINCT FROM NEW.state) EXECUTE FUNCTION audit.log_change();
