-- Edict | schema twilio | functions
-- Sem RPC de CRUD. As funcoes abaixo sao os fluxos do provedor, sem pessoa na sessao, todos pelo edict_backend: o receptor
-- do webhook (rota publica da API) e o envio, a conciliacao e a sincronizacao de custos (worker).
-- O Auth Token so e lido aqui dentro, para conferir a assinatura; nunca sai do banco.

-- Ordem dos estados de entrega, comum ao estado da Twilio e ao de messaging. Empate mantem o atual.
CREATE FUNCTION twilio.status_rank(p_status text)
RETURNS integer LANGUAGE sql IMMUTABLE SET search_path=pg_catalog AS $$
  SELECT CASE p_status
    WHEN 'queued' THEN 0 WHEN 'accepted' THEN 0 WHEN 'scheduled' THEN 0
    WHEN 'sending' THEN 1 WHEN 'sent' THEN 2
    WHEN 'delivered' THEN 3 WHEN 'failed' THEN 3 WHEN 'undelivered' THEN 3 WHEN 'canceled' THEN 3
    WHEN 'read' THEN 4 WHEN 'received' THEN 4
    ELSE -1 END;
$$;

-- Estado da Twilio traduzido para o estado de entrega das Conversas.
CREATE FUNCTION twilio.delivery_status(p_status text)
RETURNS text LANGUAGE sql IMMUTABLE SET search_path=pg_catalog AS $$
  SELECT CASE
    WHEN p_status IN ('queued','accepted','scheduled') THEN 'queued'
    WHEN p_status IN ('sending','sent','delivered','read') THEN p_status
    WHEN p_status IN ('failed','undelivered','canceled') THEN 'failed'
  END;
$$;

-- Aplica um estado conhecido da Twilio a uma mensagem enviada, sem regredir (um sent atrasado nao desfaz um read).
CREATE FUNCTION twilio.apply_outbound_state(p_message uuid, p_sid text, p_status text, p_error integer, p_price numeric, p_currency text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE current_status text; mapped text;
BEGIN
  IF p_status IS NOT NULL AND p_status !~ '^[a-z_]{3,20}$' THEN p_status:=NULL; END IF;
  IF p_sid IS NOT NULL AND p_sid !~ '^(SM|MM)[0-9a-f]{32}$' THEN RAISE EXCEPTION 'twilio_invalid_sid' USING ERRCODE='22023'; END IF;
  SELECT delivery_status INTO current_status FROM messaging.messages
    WHERE id=p_message AND direction='outbound' FOR UPDATE;
  IF NOT FOUND THEN RETURN false; END IF;
  mapped:=twilio.delivery_status(p_status);
  IF mapped IS NOT NULL AND twilio.status_rank(mapped)>twilio.status_rank(current_status) THEN
    UPDATE messaging.messages SET delivery_status=mapped,
      delivery_code=CASE WHEN mapped='failed' THEN 'twilio_'||coalesce(p_error::text,p_status) END,
      provider_message_id=coalesce(provider_message_id,p_sid)
    WHERE id=p_message;
  ELSIF p_sid IS NOT NULL THEN
    UPDATE messaging.messages SET provider_message_id=p_sid WHERE id=p_message AND provider_message_id IS NULL;
  END IF;
  IF p_sid IS NOT NULL THEN
    INSERT INTO twilio.messages AS t (message_id,message_sid,direction,twilio_status,error_code,price,currency)
    VALUES (p_message,p_sid,'outbound',coalesce(p_status,'queued'),nullif(p_error,0),p_price,CASE WHEN p_price IS NOT NULL THEN upper(p_currency) END)
    ON CONFLICT (message_id) DO UPDATE SET
      twilio_status=CASE WHEN twilio.status_rank(EXCLUDED.twilio_status)>twilio.status_rank(t.twilio_status) THEN EXCLUDED.twilio_status ELSE t.twilio_status END,
      error_code=coalesce(EXCLUDED.error_code,t.error_code),
      price=coalesce(EXCLUDED.price,t.price),currency=coalesce(EXCLUDED.currency,t.currency)
    WHERE twilio.status_rank(EXCLUDED.twilio_status)>twilio.status_rank(t.twilio_status)
      OR (EXCLUDED.error_code IS NOT NULL AND t.error_code IS NULL)
      OR (EXCLUDED.price IS NOT NULL AND t.price IS NULL);
  END IF;
  RETURN true;
END;
$$;

-- Mensagem recebida pelo WhatsApp: contato, conversa, chamado na fila padrao do canal e mensagem, numa transacao.
CREATE FUNCTION twilio.apply_inbound(p_params jsonb)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE channel messaging.channels%ROWTYPE; phone text; address uuid; person uuid; thread uuid; ticket uuid; stage uuid;
  content text; message uuid; arrived timestamptz;
BEGIN
  SELECT * INTO channel FROM messaging.channels
    WHERE provider='twilio' AND provider_channel_id=p_params->>'To' AND provider_account_id=p_params->>'AccountSid' AND status='active';
  IF NOT FOUND THEN RETURN 'ignored'; END IF;
  phone:=coalesce(nullif(regexp_replace(coalesce(p_params->>'WaId',''),'\D','','g'),''),
    nullif(regexp_replace(coalesce(p_params->>'From',''),'\D','','g'),''));
  IF phone IS NULL OR phone !~ '^[0-9]{5,15}$' THEN RAISE EXCEPTION 'twilio_sender_unknown' USING ERRCODE='22023'; END IF;
  -- Duas primeiras mensagens simultaneas do mesmo numero criam um unico contato.
  PERFORM pg_advisory_xact_lock(hashtextextended('twilio:'||channel.id::text||':'||phone,0));
  SELECT id INTO address FROM messaging.channel_contacts WHERE channel_id=channel.id AND phone_digits=phone;
  IF address IS NULL THEN
    INSERT INTO messaging.contacts (display_name)
      VALUES (nullif(left(btrim(coalesce(p_params->>'ProfileName','')),160),'')) RETURNING id INTO person;
    INSERT INTO messaging.channel_contacts (channel_id,contact_id,phone_digits) VALUES (channel.id,person,phone) RETURNING id INTO address;
    -- Numero novo: procura o dono entre clientes e leads (com e sem o 9) e vincula quando ha um so.
    PERFORM messaging.identify_contact(person);
  END IF;
  SELECT id INTO thread FROM messaging.conversations WHERE channel_contact_id=address;
  IF thread IS NULL THEN
    INSERT INTO messaging.conversations (channel_contact_id) VALUES (address) RETURNING id INTO thread;
  END IF;
  SELECT t.id INTO ticket FROM messaging.tickets t JOIN messaging.ticket_stages s ON s.id=t.stage_id
    WHERE t.conversation_id=thread AND t.status='active' AND s.category<>'closed'
    ORDER BY t.created_at DESC,t.id DESC LIMIT 1;
  IF ticket IS NULL AND channel.default_queue_id IS NOT NULL THEN
    SELECT s.id INTO stage FROM messaging.ticket_stages s JOIN messaging.queues q ON q.id=s.queue_id AND q.status='active'
      WHERE s.queue_id=channel.default_queue_id AND s.status='active' AND s.is_initial;
    IF stage IS NOT NULL THEN
      INSERT INTO messaging.tickets (conversation_id,queue_id,stage_id) VALUES (thread,channel.default_queue_id,stage) RETURNING id INTO ticket;
      INSERT INTO messaging.ticket_progress (ticket_id,to_stage_id) VALUES (ticket,stage);
    END IF;
  END IF;
  -- Horario real da mensagem quando conhecido (date_created da Twilio, vindo da busca pela API); no webhook, que nao traz
  -- horario, vale a chegada. Fora de uma faixa plausivel, tambem vale a chegada.
  arrived:=CASE WHEN p_params->>'_OccurredAt' ~ '^\d{4}-\d\d-\d\dT' THEN (p_params->>'_OccurredAt')::timestamptz END;
  IF arrived IS NULL OR arrived<now()-interval '7 days' OR arrived>now()+interval '1 minute' THEN arrived:=clock_timestamp(); END IF;
  -- O piloto guarda texto; anexo, localizacao e outros formatos aparecem como aviso ate terem tratamento proprio.
  content:=left(btrim(coalesce(p_params->>'Body','')),4096);
  IF content='' THEN content:='[Anexo recebido]'; END IF;
  INSERT INTO messaging.messages (conversation_id,ticket_id,direction,kind,body,provider_message_id,occurred_at)
    VALUES (thread,ticket,'inbound','text',content,p_params->>'MessageSid',arrived)
    ON CONFLICT (conversation_id,provider_message_id) DO NOTHING RETURNING id INTO message;
  IF message IS NOT NULL THEN
    INSERT INTO twilio.messages (message_id,message_sid,direction,twilio_status) VALUES (message,p_params->>'MessageSid','inbound','received');
  END IF;
  RETURN 'processed';
END;
$$;

-- Entrada de um evento da Twilio ja autenticado (webhook com assinatura conferida ou mensagem lida da API com a key):
-- grava o evento antes de processar (repetido, e ignorado) e aplica a mensagem recebida ou o status de entrega.
-- p_url e o endereco do webhook, que leva o id da mensagem nos status; p_place diz por onde chegou, para o registro de falhas.
CREATE FUNCTION twilio.ingest_event(p_params jsonb, p_url text, p_place text)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE sid text; state text; failure_code integer; kind text; event uuid; outcome text; target uuid; code text;
BEGIN
  sid:=p_params->>'MessageSid';
  IF sid IS NULL OR sid !~ '^(SM|MM)[0-9a-f]{32}$' THEN RETURN 'ignored'; END IF;
  state:=lower(coalesce(p_params->>'MessageStatus',p_params->>'SmsStatus'));
  IF state !~ '^[a-z_]{3,20}$' THEN state:=NULL; END IF;
  failure_code:=CASE WHEN p_params->>'ErrorCode' ~ '^[1-9][0-9]{0,8}$' THEN (p_params->>'ErrorCode')::integer END;
  kind:=CASE WHEN state='received' THEN 'message' ELSE 'status' END;
  INSERT INTO twilio.webhook_events (event_key,kind,message_sid,twilio_status,error_code)
    VALUES (CASE kind WHEN 'message' THEN 'message:'||sid ELSE 'status:'||sid||':'||coalesce(state,'unknown') END,kind,sid,state,failure_code)
    ON CONFLICT (event_key) DO NOTHING RETURNING id INTO event;
  IF event IS NULL THEN RETURN 'duplicate'; END IF;

  BEGIN
    IF kind='message' THEN
      outcome:=twilio.apply_inbound(p_params);
    ELSE
      -- O envio leva o id da mensagem no endereco do status; sem ele, procura pelo SID ja conhecido.
      target:=substring(coalesce(p_url,'') FROM '[?&]message=([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})')::uuid;
      IF target IS NULL THEN SELECT message_id INTO target FROM twilio.messages WHERE message_sid=sid; END IF;
      outcome:=CASE WHEN target IS NOT NULL AND twilio.apply_outbound_state(target,sid,state,failure_code,NULL,NULL)
        THEN 'processed' ELSE 'ignored' END;
    END IF;
    UPDATE twilio.webhook_events SET processing_state=outcome WHERE id=event;
  EXCEPTION WHEN OTHERS THEN
    code:=CASE WHEN SQLERRM ~ '^[a-z][a-z0-9_]{2,59}$' THEN SQLERRM ELSE 'webhook_processing_failed' END;
    UPDATE twilio.webhook_events SET processing_state='failed' WHERE id=event;
    PERFORM failures.record_many(jsonb_build_array(jsonb_build_object('origin','request',
      'place',p_place||' · '||CASE kind WHEN 'message' THEN 'mensagem recebida' ELSE 'status de entrega' END,
      'code',code,'detail','SQLSTATE '||SQLSTATE,'correlationId',sid)));
  END;
  RETURN 'accepted';
END;
$$;

-- Receptor do webhook (mensagem recebida e status de entrega). A rota da API repassa o endereco publico chamado, a assinatura
-- e os parametros do formulario como pares [nome, valor]. A assinatura e conferida com o Auth Token do Vault
-- (HMAC-SHA1 do endereco seguido dos pares em ordem de nome) e o Account SID precisa ser o da conta.
CREATE FUNCTION twilio.receive_webhook(p_url text, p_signature text, p_params jsonb)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE account text; token text; expected text; params jsonb;
BEGIN
  IF p_url IS NULL OR length(p_url)>2000 OR p_signature IS NULL OR length(p_signature)>200
    OR jsonb_typeof(p_params)<>'array' OR jsonb_array_length(p_params)>200 THEN
    RETURN 'invalid_request';
  END IF;
  SELECT max(btrim(v.decrypted_secret)) FILTER (WHERE s.name='TWILIO_ACCOUNT_SID'),
    max(btrim(v.decrypted_secret)) FILTER (WHERE s.name='TWILIO_AUTH_TOKEN')
  INTO account,token
  FROM integrations.secrets s JOIN integrations.integrations i ON i.id=s.integration_id AND i.status='active'
  JOIN vault.decrypted_secrets v ON v.id=s.id
  WHERE s.status='active' AND s.name IN ('TWILIO_ACCOUNT_SID','TWILIO_AUTH_TOKEN');
  IF account IS NULL OR token IS NULL THEN RETURN 'not_configured'; END IF;
  SELECT encode(extensions.hmac(convert_to(p_url||coalesce(string_agg((e->>0)||(e->>1),''
      ORDER BY (e->>0) COLLATE "C",(e->>1) COLLATE "C"),''),'UTF8'),convert_to(token,'UTF8'),'sha1'),'base64')
  INTO expected FROM jsonb_array_elements(p_params) e;
  IF expected IS DISTINCT FROM p_signature THEN RETURN 'invalid_signature'; END IF;
  SELECT jsonb_object_agg(e->>0,e->>1) INTO params FROM jsonb_array_elements(p_params) e;
  IF params->>'AccountSid' IS DISTINCT FROM account THEN RETURN 'invalid_signature'; END IF;
  RETURN CASE twilio.ingest_event(params,p_url,'POST /v1/twilio/webhook') WHEN 'duplicate' THEN 'duplicate' ELSE 'accepted' END;
END;
$$;

-- Remetentes dos canais Twilio ativos (whatsapp:+...), para a busca de mensagens recebidas pelo worker, sem pessoa na sessao.
CREATE FUNCTION twilio.backend_channels()
RETURNS TABLE(address text, account_sid text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
  SELECT c.provider_channel_id::text,c.provider_account_id::text FROM messaging.channels c
  WHERE c.provider='twilio' AND c.status='active' ORDER BY c.created_at,c.id;
$$;

-- Mensagens recebidas lidas da API da Twilio (key restrita), pelo mesmo caminho do webhook. Recupera o que o webhook nao
-- entregou (conta trial, tunel ou maquina fora do ar); as ja gravadas sao ignoradas pela chave do evento.
-- Itens: [{"sid","accountSid","from","to","body","createdAt"}], so mensagens com direction inbound; createdAt (ISO) e o
-- date_created da Twilio, quando ela recebeu a mensagem, e vira o horario da mensagem na conversa.
CREATE FUNCTION twilio.import_inbound(p_items jsonb)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE item jsonb; total integer:=0;
BEGIN
  IF jsonb_typeof(p_items)<>'array' OR jsonb_array_length(p_items)>200 THEN RAISE EXCEPTION 'invalid_request' USING ERRCODE='22023'; END IF;
  FOR item IN SELECT value FROM jsonb_array_elements(p_items) LOOP
    IF twilio.ingest_event(jsonb_build_object('AccountSid',item->>'accountSid','MessageSid',item->>'sid','SmsStatus','received',
        'From',item->>'from','To',item->>'to','Body',coalesce(item->>'body',''),
        'WaId',regexp_replace(coalesce(item->>'from',''),'\D','','g'),'_OccurredAt',item->>'createdAt'),NULL,'Worker · busca de mensagens recebidas')='accepted' THEN
      total:=total+1;
    END IF;
  END LOOP;
  RETURN total;
END;
$$;

-- Envio pelo worker: reserva a mensagem em fila (queued -> sending) e devolve remetente, destino e texto.
-- Uma segunda chamada para a mesma mensagem nao devolve nada, para nunca enviar duas vezes.
-- Ordem (recomendacao da Twilio: a seguinte so depois da anterior avancar): enquanto uma mensagem anterior da mesma
-- conversa, do ultimo minuto, ainda nao chegou a sent (segue em queued ou sending), devolve blocked e nao reserva; o worker
-- espera e tenta de novo. p_force ignora a espera (anterior presa, sem resposta da Twilio).
CREATE FUNCTION twilio.claim_outbound(p_message uuid, p_force boolean)
RETURNS TABLE(from_address text, to_address text, body text, blocked boolean)
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
#variable_conflict use_column
BEGIN
  IF NOT p_force AND EXISTS (
    SELECT 1 FROM messaging.messages m JOIN messaging.messages earlier ON earlier.conversation_id=m.conversation_id
    WHERE m.id=p_message AND earlier.id<>m.id AND earlier.direction='outbound' AND earlier.status='active'
      AND earlier.delivery_status IN ('queued','sending')
      AND (earlier.occurred_at,earlier.id)<(m.occurred_at,m.id) AND earlier.occurred_at>now()-interval '1 minute'
  ) THEN
    RETURN QUERY SELECT NULL::text,NULL::text,NULL::text,true;
    RETURN;
  END IF;
  RETURN QUERY
  WITH target AS (
    SELECT m.id,ch.provider_channel_id::text AS from_address,
      coalesce(cc.provider_contact_id,'whatsapp:+'||cc.phone_digits)::text AS to_address
    FROM messaging.messages m
    JOIN messaging.conversations c ON c.id=m.conversation_id AND c.status='active'
    JOIN messaging.channel_contacts cc ON cc.id=c.channel_contact_id
    JOIN messaging.channels ch ON ch.id=cc.channel_id AND ch.provider='twilio' AND ch.status='active'
    WHERE m.id=p_message AND m.direction='outbound' AND m.delivery_status='queued' AND m.status='active'
    FOR UPDATE OF m
  )
  UPDATE messaging.messages m SET delivery_status='sending' FROM target
  WHERE m.id=target.id
  RETURNING target.from_address,target.to_address,m.body,false;
END;
$$;

-- Resultado do envio: com SID, a Twilio aceitou (o estado avanca pelos status seguintes);
-- sem SID, recusou, e a mensagem fica como falha com o codigo devolvido.
CREATE FUNCTION twilio.finish_outbound(p_message uuid, p_sid text, p_status text, p_error integer)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
  IF p_sid IS NOT NULL THEN
    PERFORM twilio.apply_outbound_state(p_message,p_sid,p_status,p_error,NULL,NULL);
  ELSE
    UPDATE messaging.messages SET delivery_status='failed',delivery_code='twilio_'||coalesce(p_error::text,'refused')
    WHERE id=p_message AND direction='outbound' AND delivery_status IN ('queued','sending');
  END IF;
END;
$$;

-- Mensagens dos ultimos sete dias ainda sem preco ou sem estado final, para o worker conferir na Twilio.
CREATE FUNCTION twilio.pending_reconciliation(p_limit integer)
RETURNS TABLE(message_sid text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
  SELECT t.message_sid::text FROM twilio.messages t
  WHERE t.status='active' AND t.created_at>now()-interval '7 days'
    AND (t.price IS NULL OR twilio.status_rank(t.twilio_status)<3)
  ORDER BY t.created_at LIMIT least(greatest(p_limit,1),100);
$$;

-- Estado e preco lidos da Twilio (GET da mensagem), aplicados como um status recebido.
-- Itens: [{"sid","status","errorCode","price","currency"}]; preco positivo (a Twilio informa custo com sinal negativo).
CREATE FUNCTION twilio.reconcile_messages(p_items jsonb)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE item jsonb; row_target twilio.messages%ROWTYPE; total integer:=0; amount numeric; unit text; failure_code integer; state text;
BEGIN
  IF jsonb_typeof(p_items)<>'array' OR jsonb_array_length(p_items)>100 THEN RAISE EXCEPTION 'invalid_request' USING ERRCODE='22023'; END IF;
  FOR item IN SELECT value FROM jsonb_array_elements(p_items) LOOP
    SELECT * INTO row_target FROM twilio.messages WHERE message_sid=item->>'sid';
    IF NOT FOUND THEN CONTINUE; END IF;
    amount:=CASE WHEN item->>'price' ~ '^-?[0-9]+(\.[0-9]+)?$' THEN abs((item->>'price')::numeric) END;
    unit:=CASE WHEN item->>'currency' ~* '^[a-z]{3}$' THEN upper(item->>'currency') END;
    IF unit IS NULL THEN amount:=NULL; END IF;
    failure_code:=CASE WHEN item->>'errorCode' ~ '^[1-9][0-9]{0,8}$' THEN (item->>'errorCode')::integer END;
    state:=CASE WHEN item->>'status' ~ '^[a-z_]{3,20}$' THEN item->>'status' END;
    IF row_target.direction='outbound' THEN
      PERFORM twilio.apply_outbound_state(row_target.message_id,row_target.message_sid,state,failure_code,amount,unit);
    ELSIF amount IS NOT NULL AND row_target.price IS NULL THEN
      UPDATE twilio.messages SET price=amount,currency=unit WHERE id=row_target.id;
    END IF;
    total:=total+1;
  END LOOP;
  RETURN total;
END;
$$;

-- Saldo lido pelo worker: grava quando muda ou quando a ultima leitura tem mais de um dia, para o historico nao repetir.
CREATE FUNCTION twilio.save_balance(p_balance numeric, p_currency text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE last twilio.balances%ROWTYPE;
BEGIN
  IF p_balance IS NULL OR p_currency !~* '^[a-z]{3}$' THEN RAISE EXCEPTION 'invalid_request' USING ERRCODE='22023'; END IF;
  SELECT * INTO last FROM twilio.balances WHERE status='active' ORDER BY read_at DESC,id DESC LIMIT 1;
  IF FOUND AND last.balance=p_balance AND last.currency=upper(p_currency) AND last.read_at>now()-interval '1 day' THEN RETURN false; END IF;
  INSERT INTO twilio.balances (read_at,balance,currency) VALUES (clock_timestamp(),p_balance,upper(p_currency));
  RETURN true;
END;
$$;

-- Uso diario por categoria lido pelo worker. Itens: [{"date","category","description","count","countUnit","usage","usageUnit","price","currency"}].
-- So atualiza o dia quando algum valor mudou.
CREATE FUNCTION twilio.save_usage(p_items jsonb)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE total integer;
BEGIN
  IF jsonb_typeof(p_items)<>'array' OR jsonb_array_length(p_items)>1000 THEN RAISE EXCEPTION 'invalid_request' USING ERRCODE='22023'; END IF;
  WITH items AS (
    SELECT (i->>'date')::date AS usage_date,i->>'category' AS category,left(coalesce(i->>'description',i->>'category'),160) AS description,
      CASE WHEN i->>'count' ~ '^-?[0-9]+(\.[0-9]+)?$' THEN (i->>'count')::numeric END AS count,nullif(left(i->>'countUnit',40),'') AS count_unit,
      CASE WHEN i->>'usage' ~ '^-?[0-9]+(\.[0-9]+)?$' THEN (i->>'usage')::numeric END AS usage,nullif(left(i->>'usageUnit',40),'') AS usage_unit,
      CASE WHEN i->>'price' ~ '^-?[0-9]+(\.[0-9]+)?$' THEN abs((i->>'price')::numeric) ELSE 0 END AS price,upper(i->>'currency') AS currency
    FROM jsonb_array_elements(p_items) i
  ), saved AS (
    INSERT INTO twilio.usage_records AS u (usage_date,category,description,count,count_unit,usage,usage_unit,price,currency)
    SELECT * FROM items
    ON CONFLICT (usage_date,category) DO UPDATE SET description=EXCLUDED.description,count=EXCLUDED.count,count_unit=EXCLUDED.count_unit,
      usage=EXCLUDED.usage,usage_unit=EXCLUDED.usage_unit,price=EXCLUDED.price,currency=EXCLUDED.currency
    WHERE (u.description,u.count,u.count_unit,u.usage,u.usage_unit,u.price,u.currency)
      IS DISTINCT FROM (EXCLUDED.description,EXCLUDED.count,EXCLUDED.count_unit,EXCLUDED.usage,EXCLUDED.usage_unit,EXCLUDED.price,EXCLUDED.currency)
    RETURNING 1
  ) SELECT count(*)::integer INTO total FROM saved;
  RETURN total;
END;
$$;

-- Gasto do periodo por moeda, para os cartoes da aba Twilio (contagem por RPC, decisao do usuario).
CREATE FUNCTION twilio.usage_totals(p_from date, p_to date)
RETURNS TABLE(currency char(3), amount numeric)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
  SELECT u.currency,sum(u.price) FROM twilio.usage_records u
  WHERE u.status='active' AND u.category='totalprice' AND u.usage_date>=p_from AND u.usage_date<p_to
    AND (SELECT allowed FROM users.session_access)
  GROUP BY u.currency ORDER BY u.currency;
$$;
