-- Edict | schema context | functions
-- Sem RPC de CRUD: escritas diretas nas tabelas. Aqui ficam audit e validacoes.

-- context.log_change foi substituida pelo trigger unico audit.log_change() em 11/12/2026.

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
