-- Edict | schema twilio | triggers
-- Campos universais e audit por trigger comum. Sem pessoa na sessao (webhook e worker), o autor e o Edict.

CREATE TRIGGER set_record_metadata BEFORE INSERT OR UPDATE ON twilio.messages FOR EACH ROW EXECUTE FUNCTION users.set_record_metadata();
CREATE TRIGGER audit_change AFTER INSERT OR UPDATE OR DELETE ON twilio.messages FOR EACH ROW EXECUTE FUNCTION audit.log_change();
CREATE TRIGGER set_record_metadata BEFORE INSERT OR UPDATE ON twilio.webhook_events FOR EACH ROW EXECUTE FUNCTION users.set_record_metadata();
CREATE TRIGGER audit_change AFTER INSERT OR UPDATE OR DELETE ON twilio.webhook_events FOR EACH ROW EXECUTE FUNCTION audit.log_change();
CREATE TRIGGER set_record_metadata BEFORE INSERT OR UPDATE ON twilio.balances FOR EACH ROW EXECUTE FUNCTION users.set_record_metadata();
CREATE TRIGGER audit_change AFTER INSERT OR UPDATE OR DELETE ON twilio.balances FOR EACH ROW EXECUTE FUNCTION audit.log_change();
CREATE TRIGGER set_record_metadata BEFORE INSERT OR UPDATE ON twilio.usage_records FOR EACH ROW EXECUTE FUNCTION users.set_record_metadata();
CREATE TRIGGER audit_change AFTER INSERT OR UPDATE OR DELETE ON twilio.usage_records FOR EACH ROW EXECUTE FUNCTION audit.log_change();
CREATE TRIGGER set_record_metadata BEFORE INSERT OR UPDATE ON twilio.error_codes FOR EACH ROW EXECUTE FUNCTION users.set_record_metadata();
CREATE TRIGGER audit_change AFTER INSERT OR UPDATE OR DELETE ON twilio.error_codes FOR EACH ROW EXECUTE FUNCTION audit.log_change();
