-- Edict | schema messaging | contagens e triggers
CREATE FUNCTION messaging.inbox_counts()
RETURNS TABLE(view_id uuid,total int)
LANGUAGE sql STABLE SET search_path=pg_catalog AS $$
  SELECT i.view_id,count(DISTINCT i.conversation_id)::int
  FROM messaging.conversation_inboxes i
  JOIN messaging.conversations_overview c ON c.id=i.conversation_id
  GROUP BY i.view_id;
$$;

-- A ordem da lista acompanha a última mensagem, mantendo o histórico independente.
CREATE FUNCTION messaging.update_last_message()
RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN
  UPDATE messaging.conversations SET last_message_at=NEW.occurred_at
  WHERE id=NEW.conversation_id AND last_message_at<NEW.occurred_at;
  RETURN NEW;
END;
$$;

-- O trigger comum de audit fotografa a linha inteira. Aqui a trilha recebe apenas metadados internos.
CREATE FUNCTION messaging.audit_change()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE kind text; source_id uuid;
BEGIN
  IF TG_OP='DELETE' THEN
    kind:='deleted'; source_id:=OLD.id;
  ELSIF TG_OP='INSERT' THEN
    kind:='created'; source_id:=NEW.id;
  ELSE
    source_id:=NEW.id;
    kind:=CASE WHEN OLD.status=NEW.status THEN 'updated'
      WHEN NEW.status='inactive' THEN 'inactivated' ELSE 'reactivated' END;
  END IF;
  INSERT INTO audit.events(event_type,actor_id,source_schema,source_table,record_id,notes)
  VALUES(kind,coalesce(users.current_actor_id()::text,'edict'),TG_TABLE_SCHEMA,TG_TABLE_NAME,source_id::text,kind);
  RETURN NULL;
END;
$$;

-- Identifica o dono do numero de um contato ainda sem vinculo, pela chave do telefone (com e sem o 9).
-- Um unico cliente vincula; sem cliente, um unico lead (o mais recente do mesmo CPF) vincula. Mais de um: devolve os
-- candidatos para a pessoa escolher. Nenhum: unknown, para a tela oferecer o cadastro. Vinculo existente nao e alterado.
-- Chamada na chegada da mensagem (sem pessoa na sessao) e ao abrir a conversa.
CREATE FUNCTION messaging.identify_contact(p_contact uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE linked boolean; key text; found_clients jsonb; found_leads jsonb; client_total integer; lead_total integer;
BEGIN
  SELECT num_nonnulls(lead_id,client_id,user_id)>0 INTO linked FROM messaging.contacts WHERE id=p_contact AND status='active';
  IF linked IS NULL THEN RAISE EXCEPTION 'messaging_conversation_not_found' USING ERRCODE='P0002'; END IF;
  IF linked THEN RETURN jsonb_build_object('state','linked','candidates','[]'::jsonb); END IF;
  SELECT customers.phone_key(cc.phone_digits) INTO key FROM messaging.channel_contacts cc
    WHERE cc.contact_id=p_contact AND cc.status='active' AND cc.phone_digits IS NOT NULL ORDER BY cc.created_at LIMIT 1;
  IF key IS NULL THEN RETURN jsonb_build_object('state','unknown','candidates','[]'::jsonb); END IF;
  SELECT coalesce(jsonb_agg(jsonb_build_object('kind','client','id',cl.id,'name',cl.name,'document',cl.document) ORDER BY cl.name,cl.id),'[]'),count(*)
    INTO found_clients,client_total
    FROM customers.clients cl WHERE cl.status='active' AND customers.phone_key(cl.phone)=key;
  -- Leads podem repetir o CPF: a mesma pessoa conta uma vez, pelo cadastro mais recente.
  SELECT coalesce(jsonb_agg(jsonb_build_object('kind','lead','id',x.id,'name',x.name,'document',x.cpf) ORDER BY x.name,x.id),'[]'),count(*)
    INTO found_leads,lead_total
    FROM (SELECT DISTINCT ON (ld.cpf) ld.id,ld.name,ld.cpf FROM customers.leads ld
      WHERE ld.status='active' AND customers.phone_key(ld.phone)=key
        AND NOT EXISTS (SELECT 1 FROM customers.clients cl WHERE cl.lead_id=ld.id AND cl.status='active')
      ORDER BY ld.cpf,ld.updated_at DESC,ld.id) x;
  IF client_total=1 THEN
    UPDATE messaging.contacts SET client_id=(found_clients->0->>'id')::uuid WHERE id=p_contact;
    RETURN jsonb_build_object('state','linked','candidates','[]'::jsonb);
  ELSIF client_total=0 AND lead_total=1 THEN
    UPDATE messaging.contacts SET lead_id=(found_leads->0->>'id')::uuid WHERE id=p_contact;
    RETURN jsonb_build_object('state','linked','candidates','[]'::jsonb);
  ELSIF client_total+lead_total=0 THEN
    RETURN jsonb_build_object('state','unknown','candidates','[]'::jsonb);
  END IF;
  RETURN jsonb_build_object('state','ambiguous','candidates',
    (SELECT coalesce(jsonb_agg(value),'[]') FROM (SELECT value FROM jsonb_array_elements(found_clients||found_leads) LIMIT 10) v));
END;
$$;

-- Conversa com uma pessoa pelo numero da aba: o canal Twilio cuja fila padrao esta na aba. Reaproveita o
-- endereco do mesmo numero no canal (chave com e sem o 9), vincula o contato ainda sem vinculo e abre um chamado na fila
-- padrao quando nao ha um aberto. Funcao de fluxo, na sessao do colaborador.
CREATE FUNCTION messaging.open_conversation(p_view uuid, p_kind text, p_person uuid)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE channel messaging.channels%ROWTYPE; person_name text; phone text; key text; address uuid; contact uuid;
  thread uuid; ticket uuid; stage uuid; digits text;
BEGIN
  IF users.current_actor_id() IS NULL THEN RAISE EXCEPTION 'access_denied' USING ERRCODE='42501'; END IF;
  SELECT ch.* INTO channel FROM messaging.channels ch
    JOIN messaging.inbox_view_queues vq ON vq.queue_id=ch.default_queue_id AND vq.view_id=p_view AND vq.status='active'
    WHERE ch.status='active' AND ch.provider='twilio' ORDER BY ch.created_at,ch.id LIMIT 1;
  IF NOT FOUND THEN RAISE EXCEPTION 'messaging_channel_unavailable' USING ERRCODE='P0001'; END IF;
  IF p_kind='client' THEN
    SELECT name,cl.phone INTO person_name,phone FROM customers.clients cl WHERE cl.id=p_person AND cl.status='active';
  ELSIF p_kind='lead' THEN
    SELECT name,ld.phone INTO person_name,phone FROM customers.leads ld WHERE ld.id=p_person AND ld.status='active';
  ELSE RAISE EXCEPTION 'invalid_request' USING ERRCODE='22023';
  END IF;
  IF person_name IS NULL THEN RAISE EXCEPTION 'messaging_person_not_found' USING ERRCODE='P0002'; END IF;
  key:=customers.phone_key(phone);
  IF key IS NULL THEN RAISE EXCEPTION 'messaging_person_without_phone' USING ERRCODE='P0001'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('twilio:'||channel.id::text||':'||key,0));
  SELECT cc.id,cc.contact_id INTO address,contact FROM messaging.channel_contacts cc
    WHERE cc.channel_id=channel.id AND cc.status='active' AND customers.phone_key(cc.phone_digits)=key ORDER BY cc.created_at,cc.id LIMIT 1;
  IF address IS NULL THEN
    digits:=regexp_replace(phone,'\D','','g');
    IF length(digits) IN (10,11) THEN digits:='55'||digits; END IF;
    INSERT INTO messaging.contacts (display_name,client_id,lead_id)
      VALUES (left(person_name,160),CASE WHEN p_kind='client' THEN p_person END,CASE WHEN p_kind='lead' THEN p_person END)
      RETURNING id INTO contact;
    INSERT INTO messaging.channel_contacts (channel_id,contact_id,phone_digits) VALUES (channel.id,contact,digits) RETURNING id INTO address;
  ELSE
    UPDATE messaging.contacts SET client_id=CASE WHEN p_kind='client' THEN p_person END,lead_id=CASE WHEN p_kind='lead' THEN p_person END
      WHERE id=contact AND num_nonnulls(lead_id,client_id,user_id)=0;
  END IF;
  SELECT id INTO thread FROM messaging.conversations WHERE channel_contact_id=address;
  IF thread IS NULL THEN
    INSERT INTO messaging.conversations (channel_contact_id) VALUES (address) RETURNING id INTO thread;
  END IF;
  SELECT t.id INTO ticket FROM messaging.tickets t JOIN messaging.ticket_stages s ON s.id=t.stage_id
    WHERE t.conversation_id=thread AND t.status='active' AND s.category<>'closed' LIMIT 1;
  IF ticket IS NULL THEN
    SELECT s.id INTO stage FROM messaging.ticket_stages s WHERE s.queue_id=channel.default_queue_id AND s.status='active' AND s.is_initial;
    IF stage IS NOT NULL THEN
      INSERT INTO messaging.tickets (conversation_id,queue_id,stage_id) VALUES (thread,channel.default_queue_id,stage) RETURNING id INTO ticket;
      INSERT INTO messaging.ticket_progress (ticket_id,to_stage_id) VALUES (ticket,stage);
    END IF;
  END IF;
  RETURN thread;
END;
$$;
