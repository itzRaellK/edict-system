-- Next | schema users | functions
-- Scripts de criacao para schema novo; nao sao migrations.
-- Aplicado e conferido no Supabase PostgreSQL 17.12 em 2026-11-30T15:16:14.206078Z.
-- Escopo observado: somente users; sem dados pessoais nestes arquivos.
-- Ordem de instalacao e dependencias: readme.md.

CREATE FUNCTION users.current_actor_id()
RETURNS uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
  SELECT u.id
  FROM users.users AS u
  WHERE u.auth_user_id = auth.uid()
    AND u.status = 'active';
$$;

CREATE FUNCTION users.is_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM users.users AS u
    JOIN users.roles AS r ON r.id = u.role_id
    WHERE u.auth_user_id = auth.uid()
      AND u.status = 'active'
      AND r.status = 'active'
      AND r.code = 'admin'
  );
$$;

CREATE FUNCTION users.set_record_metadata()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog
AS $$
DECLARE
  actor_id uuid := users.current_actor_id();
  operation_time timestamptz := clock_timestamp();
BEGIN
  IF TG_OP = 'INSERT' THEN
    NEW.created_at := operation_time;
    NEW.created_by := actor_id;
  ELSE
    NEW.created_at := OLD.created_at;
    NEW.created_by := OLD.created_by;
  END IF;

  NEW.updated_at := operation_time;
  NEW.updated_by := actor_id;

  IF NEW.status = 'active' THEN
    NEW.inactivated_at := NULL;
    NEW.inactivated_by := NULL;
  ELSIF NEW.status = 'inactive' THEN
    IF TG_OP = 'INSERT' THEN
      NEW.inactivated_at := operation_time;
      NEW.inactivated_by := actor_id;
    ELSIF OLD.status IS DISTINCT FROM NEW.status THEN
      NEW.inactivated_at := operation_time;
      NEW.inactivated_by := actor_id;
    ELSE
      NEW.inactivated_at := OLD.inactivated_at;
      NEW.inactivated_by := OLD.inactivated_by;
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

-- Nenhuma exclusão física é liberada sem registrar a movimentação em audit.
-- A integração de audit será construída após a revisão de seu contrato.
CREATE FUNCTION users.guard_hard_delete()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog
AS $$
BEGIN
  IF NOT users.is_admin() THEN
    RAISE EXCEPTION 'Hard delete exige um usuario ativo com papel admin.'
      USING ERRCODE = '42501';
  END IF;

  RAISE EXCEPTION 'Hard delete bloqueado: integracao com audit ainda nao implementada.'
    USING ERRCODE = '55000';
END;
$$;
