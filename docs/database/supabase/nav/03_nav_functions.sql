-- Next | nav | Funcoes de metadados sao as universais de users.
CREATE FUNCTION nav.guard_hard_delete()
RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN
  IF NOT users.is_admin() THEN
    RAISE EXCEPTION 'Hard delete exige admin ativo.' USING ERRCODE='42501';
  END IF;
  RETURN OLD;
END;
$$;
CREATE FUNCTION nav.log_movement()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE item_id uuid;
BEGIN
  IF TG_OP='DELETE' THEN item_id:=OLD.id; ELSE item_id:=NEW.id; END IF;
  INSERT INTO audit.events(event_type,actor_id,source_schema,source_table,record_id,notes)
  VALUES('nav.'||TG_TABLE_NAME||'.'||lower(TG_OP),coalesce(users.current_actor_id()::text,'system'),
    TG_TABLE_SCHEMA,TG_TABLE_NAME,item_id::text,lower(TG_OP));
  IF TG_OP='DELETE' THEN RETURN OLD; ELSE RETURN NEW; END IF;
END;
$$;
