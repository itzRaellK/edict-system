-- Edict | schema traces | functions
-- Registro imutavel de execucao da Sophia. Regras, retencao e ordem: readme.md.

-- Traces nao sao alterados: so inseridos e, por retencao ou exclusao da conversa, apagados.
CREATE FUNCTION traces.reject_mutation()
RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN
  RAISE EXCEPTION 'traces_immutable' USING ERRCODE='P0001';
END;
$$;

-- Retencao de 30 dias, chamada pela limpeza diaria do backend; registra a remocao em audit.
CREATE FUNCTION traces.purge_expired()
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE removed integer;
BEGIN
  DELETE FROM traces.runs WHERE started_at < clock_timestamp() - interval '30 days';
  GET DIAGNOSTICS removed = ROW_COUNT;
  IF removed > 0 THEN
    INSERT INTO audit.events(event_type,actor_id,source_schema,source_table,record_id,notes)
      VALUES('traces.purged','backend','traces','runs','retention',removed::text||' pedidos com mais de 30 dias');
  END IF;
  RETURN removed;
END;
$$;
