-- Edict | schema messaging | triggers

CREATE TRIGGER set_record_metadata BEFORE INSERT OR UPDATE ON messaging.queues
  FOR EACH ROW EXECUTE FUNCTION users.set_record_metadata();
CREATE TRIGGER audit_change AFTER INSERT OR UPDATE OR DELETE ON messaging.queues
  FOR EACH ROW EXECUTE FUNCTION messaging.audit_change();

CREATE TRIGGER set_record_metadata BEFORE INSERT OR UPDATE ON messaging.ticket_stages
  FOR EACH ROW EXECUTE FUNCTION users.set_record_metadata();
CREATE TRIGGER audit_change AFTER INSERT OR UPDATE OR DELETE ON messaging.ticket_stages
  FOR EACH ROW EXECUTE FUNCTION messaging.audit_change();

CREATE TRIGGER set_record_metadata BEFORE INSERT OR UPDATE ON messaging.inbox_views
  FOR EACH ROW EXECUTE FUNCTION users.set_record_metadata();
CREATE TRIGGER audit_change AFTER INSERT OR UPDATE OR DELETE ON messaging.inbox_views
  FOR EACH ROW EXECUTE FUNCTION messaging.audit_change();

CREATE TRIGGER set_record_metadata BEFORE INSERT OR UPDATE ON messaging.inbox_view_queues
  FOR EACH ROW EXECUTE FUNCTION users.set_record_metadata();
CREATE TRIGGER audit_change AFTER INSERT OR UPDATE OR DELETE ON messaging.inbox_view_queues
  FOR EACH ROW EXECUTE FUNCTION messaging.audit_change();

CREATE TRIGGER set_record_metadata BEFORE INSERT OR UPDATE ON messaging.channels
  FOR EACH ROW EXECUTE FUNCTION users.set_record_metadata();
CREATE TRIGGER audit_change AFTER INSERT OR UPDATE OR DELETE ON messaging.channels
  FOR EACH ROW EXECUTE FUNCTION messaging.audit_change();

CREATE TRIGGER set_record_metadata BEFORE INSERT OR UPDATE ON messaging.contacts
  FOR EACH ROW EXECUTE FUNCTION users.set_record_metadata();
CREATE TRIGGER audit_change AFTER INSERT OR UPDATE OR DELETE ON messaging.contacts
  FOR EACH ROW EXECUTE FUNCTION messaging.audit_change();

CREATE TRIGGER set_record_metadata BEFORE INSERT OR UPDATE ON messaging.channel_contacts
  FOR EACH ROW EXECUTE FUNCTION users.set_record_metadata();
CREATE TRIGGER audit_change AFTER INSERT OR UPDATE OR DELETE ON messaging.channel_contacts
  FOR EACH ROW EXECUTE FUNCTION messaging.audit_change();

CREATE TRIGGER set_record_metadata BEFORE INSERT OR UPDATE ON messaging.conversations
  FOR EACH ROW EXECUTE FUNCTION users.set_record_metadata();
CREATE TRIGGER audit_change AFTER INSERT OR UPDATE OR DELETE ON messaging.conversations
  FOR EACH ROW EXECUTE FUNCTION messaging.audit_change();

CREATE TRIGGER set_record_metadata BEFORE INSERT OR UPDATE ON messaging.tickets
  FOR EACH ROW EXECUTE FUNCTION users.set_record_metadata();
CREATE TRIGGER audit_change AFTER INSERT OR UPDATE OR DELETE ON messaging.tickets
  FOR EACH ROW EXECUTE FUNCTION messaging.audit_change();

CREATE TRIGGER set_record_metadata BEFORE INSERT OR UPDATE ON messaging.ticket_progress
  FOR EACH ROW EXECUTE FUNCTION users.set_record_metadata();
CREATE TRIGGER audit_change AFTER INSERT OR UPDATE OR DELETE ON messaging.ticket_progress
  FOR EACH ROW EXECUTE FUNCTION messaging.audit_change();

CREATE TRIGGER set_record_metadata BEFORE INSERT OR UPDATE ON messaging.messages
  FOR EACH ROW EXECUTE FUNCTION users.set_record_metadata();
CREATE TRIGGER audit_change AFTER INSERT OR UPDATE OR DELETE ON messaging.messages
  FOR EACH ROW EXECUTE FUNCTION messaging.audit_change();

CREATE TRIGGER update_last_message AFTER INSERT ON messaging.messages
  FOR EACH ROW EXECUTE FUNCTION messaging.update_last_message();
