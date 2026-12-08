-- Edict | schema context | triggers

CREATE TRIGGER set_record_metadata BEFORE INSERT OR UPDATE ON context.interaction_kinds
FOR EACH ROW EXECUTE FUNCTION users.set_record_metadata();
CREATE TRIGGER audit_change AFTER INSERT OR UPDATE OR DELETE ON context.interaction_kinds
FOR EACH ROW EXECUTE FUNCTION context.log_change();

CREATE TRIGGER set_record_metadata BEFORE INSERT OR UPDATE ON context.demands
FOR EACH ROW EXECUTE FUNCTION users.set_record_metadata();
CREATE TRIGGER audit_change AFTER INSERT OR UPDATE OR DELETE ON context.demands
FOR EACH ROW EXECUTE FUNCTION context.log_change();

CREATE TRIGGER set_record_metadata BEFORE INSERT OR UPDATE ON context.interactions
FOR EACH ROW EXECUTE FUNCTION users.set_record_metadata();
CREATE TRIGGER audit_change AFTER INSERT OR UPDATE OR DELETE ON context.interactions
FOR EACH ROW EXECUTE FUNCTION context.log_change();

CREATE TRIGGER set_record_metadata BEFORE INSERT OR UPDATE ON context.interaction_demands
FOR EACH ROW EXECUTE FUNCTION users.set_record_metadata();
CREATE TRIGGER audit_change AFTER INSERT OR UPDATE OR DELETE ON context.interaction_demands
FOR EACH ROW EXECUTE FUNCTION context.log_change();

CREATE TRIGGER set_record_metadata BEFORE INSERT OR UPDATE ON context.demand_documents
FOR EACH ROW EXECUTE FUNCTION users.set_record_metadata();
CREATE TRIGGER audit_change AFTER INSERT OR UPDATE OR DELETE ON context.demand_documents
FOR EACH ROW EXECUTE FUNCTION context.log_change();

-- Referencias escolhidas precisam estar ativas (users.require_active_references e comum).
CREATE TRIGGER require_active_references BEFORE INSERT OR UPDATE ON context.demands FOR EACH ROW EXECUTE FUNCTION users.require_active_references(
  'client_id:customers.clients','lead_id:customers.leads','matter_type_id:matters.matter_types','case_id:matters.cases');
CREATE TRIGGER require_active_references BEFORE INSERT OR UPDATE ON context.interactions FOR EACH ROW EXECUTE FUNCTION users.require_active_references(
  'client_id:customers.clients','lead_id:customers.leads','kind_id:context.interaction_kinds','unit_id:users.units');
CREATE TRIGGER require_active_references BEFORE INSERT OR UPDATE ON context.interaction_demands FOR EACH ROW EXECUTE FUNCTION users.require_active_references(
  'interaction_id:context.interactions','demand_id:context.demands');
CREATE TRIGGER require_active_references BEFORE INSERT OR UPDATE ON context.demand_documents FOR EACH ROW EXECUTE FUNCTION users.require_active_references(
  'demand_id:context.demands','document_id:documents.documents');

-- Ligacoes so entre registros da mesma pessoa.
CREATE TRIGGER check_person BEFORE INSERT OR UPDATE ON context.demands FOR EACH ROW EXECUTE FUNCTION context.check_person();
CREATE TRIGGER check_person BEFORE INSERT OR UPDATE ON context.interactions FOR EACH ROW EXECUTE FUNCTION context.check_person();
CREATE TRIGGER check_person BEFORE INSERT OR UPDATE ON context.interaction_demands FOR EACH ROW EXECUTE FUNCTION context.check_person();
CREATE TRIGGER check_person BEFORE INSERT OR UPDATE ON context.demand_documents FOR EACH ROW EXECUTE FUNCTION context.check_person();
