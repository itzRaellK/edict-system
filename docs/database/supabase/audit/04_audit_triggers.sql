-- Operacoes aplicadas e conferidas em 2026-12-01T13:20:10.241974Z (Supabase PostgreSQL 17.12).
-- Edict | schema audit | triggers
-- Base imutavel para movimentacoes de secrets. Ordem e limites: readme.md.

CREATE TRIGGER reject_event_mutation BEFORE UPDATE OR DELETE ON audit.events
FOR EACH ROW EXECUTE FUNCTION audit.reject_event_mutation();
CREATE TRIGGER reject_event_truncate BEFORE TRUNCATE ON audit.events
FOR EACH STATEMENT EXECUTE FUNCTION audit.reject_event_mutation();

CREATE TRIGGER reject_snapshot_update BEFORE UPDATE ON audit.event_snapshots FOR EACH ROW EXECUTE FUNCTION audit.reject_snapshot_update();
