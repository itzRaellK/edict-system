-- Edict | schema customers | triggers

CREATE TRIGGER set_record_metadata BEFORE INSERT OR UPDATE ON customers.lead_situations
FOR EACH ROW EXECUTE FUNCTION users.set_record_metadata();
CREATE TRIGGER audit_change AFTER INSERT OR UPDATE OR DELETE ON customers.lead_situations
FOR EACH ROW EXECUTE FUNCTION customers.log_change();

CREATE TRIGGER set_record_metadata BEFORE INSERT OR UPDATE ON customers.guides
FOR EACH ROW EXECUTE FUNCTION users.set_record_metadata();
CREATE TRIGGER audit_change AFTER INSERT OR UPDATE OR DELETE ON customers.guides
FOR EACH ROW EXECUTE FUNCTION customers.log_change();

CREATE TRIGGER set_record_metadata BEFORE INSERT OR UPDATE ON customers.leads
FOR EACH ROW EXECUTE FUNCTION users.set_record_metadata();
CREATE TRIGGER audit_change AFTER INSERT OR UPDATE OR DELETE ON customers.leads
FOR EACH ROW EXECUTE FUNCTION customers.log_change();

CREATE TRIGGER set_record_metadata BEFORE INSERT OR UPDATE ON customers.origins
FOR EACH ROW EXECUTE FUNCTION users.set_record_metadata();
CREATE TRIGGER audit_change AFTER INSERT OR UPDATE OR DELETE ON customers.origins
FOR EACH ROW EXECUTE FUNCTION customers.log_change();

CREATE TRIGGER set_record_metadata BEFORE INSERT OR UPDATE ON customers.clients
FOR EACH ROW EXECUTE FUNCTION users.set_record_metadata();
CREATE TRIGGER audit_change AFTER INSERT OR UPDATE OR DELETE ON customers.clients
FOR EACH ROW EXECUTE FUNCTION customers.log_change();

-- Validacoes das escritas diretas (users.require_active_references e comum).
CREATE TRIGGER check_lead BEFORE INSERT OR UPDATE ON customers.leads FOR EACH ROW EXECUTE FUNCTION customers.check_lead();
CREATE TRIGGER require_active_references BEFORE INSERT OR UPDATE ON customers.leads FOR EACH ROW EXECUTE FUNCTION users.require_active_references(
  'unit_id:users.units','matter_type_id:matters.matter_types','situation_id:customers.lead_situations','guide_id:customers.guides','city_id:geo.cities','origin_id:customers.origins');
CREATE TRIGGER require_active_references BEFORE INSERT OR UPDATE ON customers.clients FOR EACH ROW EXECUTE FUNCTION users.require_active_references(
  'unit_id:users.units','origin_id:customers.origins','city_id:geo.cities','state_id:geo.states','lead_id:customers.leads');
CREATE TRIGGER require_active_references BEFORE INSERT OR UPDATE ON customers.origins FOR EACH ROW EXECUTE FUNCTION users.require_active_references('user_id:users.users');

CREATE TRIGGER clients_lead_situation AFTER INSERT OR UPDATE OF lead_id ON customers.clients FOR EACH ROW EXECUTE FUNCTION customers.complete_converted_lead();

CREATE TRIGGER remove_person_context BEFORE DELETE ON customers.clients FOR EACH ROW EXECUTE FUNCTION customers.remove_person_context();
CREATE TRIGGER remove_person_context BEFORE DELETE ON customers.leads FOR EACH ROW EXECUTE FUNCTION customers.remove_person_context();
