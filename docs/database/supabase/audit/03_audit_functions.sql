-- Operacoes aplicadas e conferidas em 2026-12-01T13:20:10.241974Z (Supabase PostgreSQL 17.12).
-- Edict | schema audit | functions
-- Base imutavel para movimentacoes de secrets. Ordem e limites: readme.md.

CREATE FUNCTION audit.reject_event_mutation()
RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog AS $$
BEGIN
  RAISE EXCEPTION 'Eventos de auditoria sao imutaveis.' USING ERRCODE = '42501';
END;
$$;
