-- Edict | schema agents | triggers
-- Fichas dos agentes. O codigo e a origem; o worker copia ao iniciar. Regras e ordem: readme.md.

CREATE TRIGGER set_record_metadata BEFORE INSERT OR UPDATE ON agents.agents FOR EACH ROW EXECUTE FUNCTION users.set_record_metadata();
CREATE TRIGGER audit_change AFTER INSERT OR UPDATE OR DELETE ON agents.agents FOR EACH ROW EXECUTE FUNCTION audit.log_change();
CREATE TRIGGER set_record_metadata BEFORE INSERT OR UPDATE ON agents.tools FOR EACH ROW EXECUTE FUNCTION users.set_record_metadata();
CREATE TRIGGER audit_change AFTER INSERT OR UPDATE OR DELETE ON agents.tools FOR EACH ROW EXECUTE FUNCTION audit.log_change();
CREATE TRIGGER set_record_metadata BEFORE INSERT OR UPDATE ON agents.agent_tools FOR EACH ROW EXECUTE FUNCTION users.set_record_metadata();
CREATE TRIGGER audit_change AFTER INSERT OR UPDATE OR DELETE ON agents.agent_tools FOR EACH ROW EXECUTE FUNCTION audit.log_change();
CREATE TRIGGER set_record_metadata BEFORE INSERT OR UPDATE ON agents.tool_resources FOR EACH ROW EXECUTE FUNCTION users.set_record_metadata();
CREATE TRIGGER audit_change AFTER INSERT OR UPDATE OR DELETE ON agents.tool_resources FOR EACH ROW EXECUTE FUNCTION audit.log_change();
