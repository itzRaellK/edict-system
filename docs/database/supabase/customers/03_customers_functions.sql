-- Edict | schema customers | functions
-- Sem RPC de CRUD (06/12/2026): leads, clientes, origens, guias e situacoes sao escritas diretas nas tabelas; aqui ficam audit, validacoes e CEP.

-- customers.log_change foi substituida pelo trigger unico audit.log_change() em 11/12/2026.

-- CEP do cliente: cidade oficial pelo IBGE devolvido pelo ViaCEP, para qualquer usuario ativo; nao importa CEPs.
CREATE FUNCTION customers.resolve_postal_city(p_ibge_code text,p_state text)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
  PERFORM users.require_session();
  IF p_ibge_code IS NULL OR p_ibge_code !~ '^[0-9]{7}$' OR p_state IS NULL OR p_state !~ '^[A-Z]{2}$' THEN
    RAISE EXCEPTION 'invalid_city' USING ERRCODE='22023';
  END IF;
  RETURN (SELECT jsonb_build_object('id',c.id,'name',c.name||' - '||s.abbreviation)
    FROM geo.cities c JOIN geo.states s ON s.id=c.state_id
    WHERE c.ibge_code=p_ibge_code AND s.abbreviation=p_state AND c.status='active' AND s.status='active');
END;
$$;

CREATE FUNCTION customers.check_lead()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
  IF (TG_OP='INSERT' OR NEW.matter_type_id<>OLD.matter_type_id) AND NOT EXISTS(
    SELECT 1 FROM matters.matter_types t JOIN matters.practice_areas a ON a.id=t.practice_area_id
    WHERE t.id=NEW.matter_type_id AND a.status='active') THEN
    RAISE EXCEPTION 'invalid_matter_type' USING ERRCODE='22023';
  END IF;
  -- Quem ja e cliente (ativo ou inativo) nao recebe novo lead.
  IF (TG_OP='INSERT' OR NEW.cpf<>OLD.cpf) AND EXISTS(SELECT 1 FROM customers.clients c WHERE c.document=NEW.cpf) THEN
    RAISE EXCEPTION 'lead_client_exists' USING ERRCODE='23505';
  END IF;
  RETURN NEW;
END;
$$;

-- Lead promovido a cliente: a documentacao ficou completa (situacao pelo nome, entre as ativas).
CREATE FUNCTION customers.complete_converted_lead()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
  IF NEW.lead_id IS NOT NULL AND (TG_OP='INSERT' OR NEW.lead_id IS DISTINCT FROM OLD.lead_id) THEN
    UPDATE customers.leads l SET situation_id=s.id
      FROM customers.lead_situations s
      WHERE l.id=NEW.lead_id AND s.status='active' AND lower(s.name)=lower('Documentação completa') AND l.situation_id IS DISTINCT FROM s.id;
  END IF;
  RETURN NEW;
END;
$$;

-- Exclusao definitiva de cliente ou lead: o contexto so dessa pessoa vai junto; o que tambem pertence a outra porta
-- (lead e cliente da mesma pessoa) fica so com ela. Cada exclusao gera evento em audit pelos triggers de context.
CREATE FUNCTION customers.remove_person_context()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
  IF TG_TABLE_NAME='clients' THEN
    DELETE FROM context.interactions WHERE client_id=OLD.id AND lead_id IS NULL;
    UPDATE context.interactions SET client_id=NULL WHERE client_id=OLD.id;
    DELETE FROM context.demands WHERE client_id=OLD.id AND lead_id IS NULL;
    UPDATE context.demands SET client_id=NULL WHERE client_id=OLD.id;
  ELSE
    DELETE FROM context.interactions WHERE lead_id=OLD.id AND client_id IS NULL;
    UPDATE context.interactions SET lead_id=NULL WHERE lead_id=OLD.id;
    DELETE FROM context.demands WHERE lead_id=OLD.id AND client_id IS NULL;
    UPDATE context.demands SET lead_id=NULL WHERE lead_id=OLD.id;
  END IF;
  RETURN OLD;
END;
$$;

-- Chave de telefone brasileiro: DDD + 8 ultimos digitos. Compara numeros com e sem o 9 adicional do
-- celular, com ou sem 55 e zero de discagem. Fixo (8 digitos comecando por 2 a 5) nunca tem o 9, e celular comeca por 6 a 9,
-- entao a chave nao confunde os dois. Numero fora do padrao brasileiro devolve NULL.
CREATE FUNCTION customers.phone_key(p_phone text)
RETURNS text LANGUAGE plpgsql IMMUTABLE PARALLEL SAFE SET search_path=pg_catalog AS $$
DECLARE digits text:=regexp_replace(coalesce(p_phone,''),'\D','','g');
BEGIN
  IF length(digits) IN (12,13) AND left(digits,2)='55' THEN digits:=substr(digits,3); END IF;
  IF length(digits) IN (11,12) AND left(digits,1)='0' THEN digits:=substr(digits,2); END IF;
  IF length(digits)=11 AND substr(digits,3,1)='9' THEN RETURN left(digits,2)||right(digits,8); END IF;
  IF length(digits)=10 THEN RETURN digits; END IF;
  RETURN NULL;
END;
$$;
