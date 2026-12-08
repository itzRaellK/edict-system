-- Edict | schema context | functions
-- Sem RPC de CRUD: escritas diretas nas tabelas. Aqui ficam audit e validacoes.

-- Eventos sem dados pessoais nem relato: somente tipo, autor, origem e identificador.
CREATE FUNCTION context.log_change()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE actor uuid:=users.current_actor_id(); kind text; target uuid;
BEGIN
  IF TG_OP='DELETE' THEN kind:='deleted';target:=OLD.id;
  ELSIF TG_OP='INSERT' THEN kind:='created';target:=NEW.id;
  ELSE target:=NEW.id;kind:=CASE WHEN OLD.status IS DISTINCT FROM NEW.status THEN CASE WHEN NEW.status='inactive' THEN 'inactivated' ELSE 'reactivated' END ELSE 'updated' END; END IF;
  INSERT INTO audit.events(event_type,actor_id,source_schema,source_table,record_id,notes)
  VALUES(kind,coalesce(actor::text,'system'),TG_TABLE_SCHEMA,TG_TABLE_NAME,target::text,'Movimentacao em context: '||kind||'. Relato e dados pessoais nao registrados.');
  IF TG_OP='DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END;
$$;

-- Documento da pessoa: CPF/CNPJ do cliente ou CPF do lead. E a identidade usada para ligar registros.
CREATE FUNCTION context.person_document(p_client_id uuid,p_lead_id uuid)
RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
  SELECT coalesce((SELECT c.document FROM customers.clients c WHERE c.id=p_client_id),
    (SELECT l.cpf FROM customers.leads l WHERE l.id=p_lead_id));
$$;

-- Ligacoes so entre registros da mesma pessoa; o processo da demanda tambem e dessa pessoa.
CREATE FUNCTION context.check_person()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE expected text; actual text;
BEGIN
  IF TG_TABLE_NAME='demands' THEN
    IF NEW.client_id IS NOT NULL AND NEW.lead_id IS NOT NULL
       AND context.person_document(NEW.client_id,NULL) IS DISTINCT FROM context.person_document(NULL,NEW.lead_id) THEN
      RAISE EXCEPTION 'person_mismatch' USING ERRCODE='22023';
    END IF;
    IF NEW.case_id IS NOT NULL AND (TG_OP='INSERT' OR NEW.case_id IS DISTINCT FROM OLD.case_id) THEN
      SELECT c.document INTO actual FROM matters.cases k JOIN customers.clients c ON c.id=k.client_id WHERE k.id=NEW.case_id;
      IF actual IS DISTINCT FROM context.person_document(NEW.client_id,NEW.lead_id) THEN RAISE EXCEPTION 'person_mismatch' USING ERRCODE='22023'; END IF;
    END IF;
  ELSIF TG_TABLE_NAME='interactions' THEN
    IF NEW.client_id IS NOT NULL AND NEW.lead_id IS NOT NULL
       AND context.person_document(NEW.client_id,NULL) IS DISTINCT FROM context.person_document(NULL,NEW.lead_id) THEN
      RAISE EXCEPTION 'person_mismatch' USING ERRCODE='22023';
    END IF;
  ELSIF TG_TABLE_NAME='interaction_demands' THEN
    SELECT context.person_document(i.client_id,i.lead_id) INTO actual FROM context.interactions i WHERE i.id=NEW.interaction_id;
    SELECT context.person_document(d.client_id,d.lead_id) INTO expected FROM context.demands d WHERE d.id=NEW.demand_id;
    IF actual IS DISTINCT FROM expected THEN RAISE EXCEPTION 'person_mismatch' USING ERRCODE='22023'; END IF;
  ELSIF TG_TABLE_NAME='demand_documents' THEN
    SELECT c.document INTO actual FROM documents.documents d JOIN customers.clients c ON c.id=d.client_id WHERE d.id=NEW.document_id;
    SELECT context.person_document(d.client_id,d.lead_id) INTO expected FROM context.demands d WHERE d.id=NEW.demand_id;
    IF actual IS NULL OR actual IS DISTINCT FROM expected THEN RAISE EXCEPTION 'person_mismatch' USING ERRCODE='22023'; END IF;
  END IF;
  RETURN NEW;
END;
$$;
