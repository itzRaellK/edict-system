-- Operacoes aplicadas e conferidas em 2026-12-01T13:20:10.241974Z (Supabase PostgreSQL 17.12).
-- Edict | schema audit | functions
-- Base imutavel para movimentacoes de secrets. Ordem e limites: readme.md.

CREATE FUNCTION audit.reject_event_mutation()
RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog AS $$
BEGIN
  RAISE EXCEPTION 'Eventos de auditoria sao imutaveis.' USING ERRCODE = '42501';
END;
$$;

-- Painel de Auditoria (10/12/2026). Movimentacao legivel a partir do tipo gravado pela origem.
CREATE FUNCTION audit.event_action(p_event_type text)
RETURNS text LANGUAGE sql IMMUTABLE SET search_path=pg_catalog AS $$
  SELECT CASE
    WHEN p_event_type='created' OR p_event_type LIKE '%.insert' THEN 'created'
    WHEN p_event_type='updated' OR p_event_type LIKE '%.update' THEN 'updated'
    WHEN p_event_type='deleted' OR p_event_type LIKE '%.delete' THEN 'deleted'
    WHEN p_event_type IN ('inactivated','reactivated') THEN p_event_type
    WHEN p_event_type='runpod.pod_start' THEN 'pod_start'
    WHEN p_event_type='runpod.pod_stop' THEN 'pod_stop'
    WHEN p_event_type LIKE '%.started' THEN 'started'
    WHEN p_event_type LIKE '%.completed' THEN 'completed'
    WHEN p_event_type LIKE '%.failed' THEN 'failed'
    ELSE 'other' END;
$$;

-- Contagem do grafico por dia ou por mes (horario de Brasilia): todas as movimentacoes e, separadas, as falhas.
-- Le a tabela pelo indice de data e so faz as juncoes da busca livre quando ha texto. Contagem e RPC por decisao do
-- usuario; listagem e pela view.
CREATE FUNCTION audit.event_counts(p_from timestamptz, p_to timestamptz, p_bucket text,
  p_actions text[] DEFAULT NULL, p_sources text[] DEFAULT NULL, p_actor uuid DEFAULT NULL, p_search text DEFAULT NULL)
RETURNS TABLE(bucket date, total bigint, failed bigint)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
  IF NOT coalesce((SELECT allowed FROM users.session_access),false) THEN RAISE EXCEPTION 'Sessao necessaria.' USING ERRCODE='42501'; END IF;
  IF p_bucket NOT IN ('day','month') OR p_to<=p_from OR p_to-p_from>interval '13 months' THEN RAISE EXCEPTION 'invalid_period' USING ERRCODE='22023'; END IF;
  IF nullif(btrim(p_search),'') IS NULL THEN
    RETURN QUERY
    SELECT date_trunc(p_bucket,e.occurred_at AT TIME ZONE 'America/Sao_Paulo')::date,count(*),count(*) FILTER (WHERE audit.event_action(e.event_type)='failed')
    FROM audit.events e
    WHERE e.occurred_at>=p_from AND e.occurred_at<p_to
      AND (p_actions IS NULL OR audit.event_action(e.event_type)=ANY(p_actions))
      AND (p_sources IS NULL OR e.source_schema||'.'||e.source_table=ANY(p_sources))
      AND (p_actor IS NULL OR e.actor_id=p_actor::text)
    GROUP BY 1 ORDER BY 1;
  ELSE
    RETURN QUERY
    SELECT date_trunc(p_bucket,v.occurred_at AT TIME ZONE 'America/Sao_Paulo')::date,count(*),count(*) FILTER (WHERE v.action='failed')
    FROM audit.events_overview v
    WHERE v.occurred_at>=p_from AND v.occurred_at<p_to
      AND (p_actions IS NULL OR v.action=ANY(p_actions))
      AND (p_sources IS NULL OR v.source=ANY(p_sources))
      AND (p_actor IS NULL OR v.actor_id=p_actor::text)
      AND v.search ILIKE '%'||replace(replace(replace(btrim(p_search),'\','\\'),'%','\%'),'_','\_')||'%'
    GROUP BY 1 ORDER BY 1;
  END IF;
END;
$$;

-- Valor de um campo na foto (decisao do usuario em 23/12/2026): credenciais e segredos ficam fora (NULL: a linha nao entra);
-- colunas de dado pessoal sao mascaradas, mantendo so os dois ultimos caracteres; nos demais textos, CPF, CNPJ, e-mail, telefone e
-- CEP escritos no meio do texto viram marcadores (ids, chaves e hashes ficam como estao). Nomes de pessoas ficam como estao
-- (identificam o registro na tela de Auditoria). Sem SET search_path e com as funcoes qualificadas (pg_catalog.): assim o
-- PostgreSQL a embute na consulta da foto, sem trocar a configuracao a cada campo (custava 10 vezes mais).
CREATE FUNCTION audit.snapshot_value(p_key text, p_value text)
RETURNS text LANGUAGE sql IMMUTABLE PARALLEL SAFE AS $$
  SELECT CASE
    WHEN p_key ~* '(password|senha|secret|token|api_?key|private_?key|credential|authtoken)' THEN NULL
    WHEN p_key IN ('cpf','document','identity_number','address','address_number','address_complement','neighborhood','postal_code','birth_date',
      'phone','personal_email','corporate_email','account_number','branch_number','key_value','oab')
      THEN CASE WHEN pg_catalog.char_length(p_value)<=4 THEN '***' ELSE pg_catalog.repeat('*',pg_catalog.char_length(p_value)-2)||pg_catalog.right(p_value,2) END
    -- Ids, chaves e hashes: os padroes de texto casariam com pedacos de um uuid ("1234-5678").
    WHEN p_key ~ '(^id$|_id$|_key$|_sid$|sha256|fingerprint)' THEN p_value
    -- Fast path: datas e textos sem digito nem arroba nao tem o que mascarar (evita as expressoes em quase todo campo).
    WHEN p_key ~ '(_at|_on|_date)$' OR p_value !~ '[0-9@]' THEN p_value
    ELSE pg_catalog.regexp_replace(pg_catalog.regexp_replace(pg_catalog.regexp_replace(pg_catalog.regexp_replace(pg_catalog.regexp_replace(p_value,
      '\m\d{2}\.?\d{3}\.?\d{3}/?\d{4}-?\d{2}\M','[CNPJ]','g'),
      '\m\d{3}\.?\d{3}\.?\d{3}-?\d{2}\M','[CPF]','g'),
      '[[:alnum:]._%+-]+@[[:alnum:].-]+\.[[:alpha:]]{2,}','[E-MAIL]','g'),
      '(\(?\m\d{2}\)?[ ]?)?\m9?\d{4}-?\d{4}\M','[TELEFONE]','g'),
      '\m\d{5}-\d{3}\M','[CEP]','g')
  END
$$;

-- Registro em texto puro: um campo por linha ("campo: valor"), sem os vazios, com os valores pela audit.snapshot_value. Numa
-- alteracao, a primeira linha diz quais campos mudaram (fora a data e o autor da alteracao) e cada um ganha uma linha com o valor
-- anterior e o novo ("campo: antes -> depois"); os outros campos so aparecem com o valor atual. Credencial nao entra nem no antes.
CREATE FUNCTION audit.snapshot_text(p_row jsonb, p_previous jsonb DEFAULT NULL)
RETURNS text LANGUAGE sql IMMUTABLE SET search_path=pg_catalog AS $$
  WITH changed AS (
    SELECT n.key,n.value AS now_value,p_previous->n.key AS before_value FROM jsonb_each(p_row) n
    WHERE p_previous IS NOT NULL AND n.key NOT IN ('updated_at','updated_by') AND n.value IS DISTINCT FROM p_previous->n.key
  ),
  shown AS (
    SELECT key,audit.snapshot_value(key,CASE jsonb_typeof(value) WHEN 'string' THEN value#>>'{}' ELSE value::text END) AS text
    FROM jsonb_each(p_row) WHERE jsonb_typeof(value)<>'null'
  )
  SELECT left(concat_ws(E'\n',
    CASE WHEN p_previous IS NOT NULL THEN 'Campos alterados: '||coalesce((SELECT string_agg(key,', ' ORDER BY key) FROM changed),'nenhum') END,
    (SELECT string_agg(key||': '||coalesce(audit.snapshot_value(key,CASE jsonb_typeof(before_value) WHEN 'string' THEN before_value#>>'{}' ELSE before_value::text END),'(vazio)')
       ||' -> '||coalesce(audit.snapshot_value(key,CASE jsonb_typeof(now_value) WHEN 'string' THEN now_value#>>'{}' ELSE now_value::text END),'(vazio)'),E'\n' ORDER BY key)
     FROM changed WHERE key !~* '(password|senha|secret|token|api_?key|private_?key|credential|authtoken)'),
    (SELECT string_agg(key||': '||text,E'\n' ORDER BY key) FROM shown WHERE text IS NOT NULL)),50000);
$$;

-- Quanto dura a foto de cada tabela (decisao do usuario em 23/12/2026): sem prazo (NULL) so para a configuracao do catalogo de
-- tipos de documento, que nao tem dado pessoal; 90 dias para todas as outras. Lista fechada no SQL: nenhuma tela torna uma tabela
-- de clientes permanente. Mudar a lista e DDL aprovado.
CREATE FUNCTION audit.snapshot_keep(p_schema text, p_table text)
RETURNS interval LANGUAGE sql IMMUTABLE PARALLEL SAFE SET search_path=pg_catalog AS $$
  SELECT CASE WHEN p_schema='documents' AND p_table IN ('document_types','document_type_aliases','document_type_markers','document_type_settings')
    THEN NULL ELSE interval '90 days' END
$$;

-- Trigger unico de auditoria para qualquer tabela de qualquer schema: grava o evento (criado, alterado, inativado,
-- reativado ou excluido, com o autor da sessao) e a foto do registro. O autor fica guardado na transacao para
-- operacoes encadeadas sem sessao (cascatas). Serve como BEFORE ou AFTER.
CREATE FUNCTION audit.log_change()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE actor uuid:=users.current_actor_id(); kind text; entry jsonb; event uuid; record_key text;
BEGIN
  IF actor IS NOT NULL THEN PERFORM set_config('edict.audit_actor',actor::text,true);
  ELSE actor:=nullif(current_setting('edict.audit_actor',true),'')::uuid; END IF;
  IF TG_OP='DELETE' THEN kind:='deleted';entry:=to_jsonb(OLD);
  ELSIF TG_OP='INSERT' THEN kind:='created';entry:=to_jsonb(NEW);
  ELSE entry:=to_jsonb(NEW);
    kind:=CASE WHEN entry->'status' IS DISTINCT FROM to_jsonb(OLD)->'status'
      THEN CASE WHEN entry->>'status'='inactive' THEN 'inactivated' ELSE 'reactivated' END ELSE 'updated' END;
  END IF;
  IF TG_NARGS > 0 THEN
    SELECT string_agg(entry->>field, ':' ORDER BY position) INTO record_key
    FROM unnest(TG_ARGV) WITH ORDINALITY AS keys(field, position);
  ELSE record_key:=entry->>'id'; END IF;
  INSERT INTO audit.events(event_type,actor_id,source_schema,source_table,record_id,notes)
  VALUES(kind,coalesce(actor::text,'edict'),TG_TABLE_SCHEMA,TG_TABLE_NAME,coalesce(record_key,''),kind)
  RETURNING id INTO event;
  INSERT INTO audit.event_snapshots(event_id,content)
  VALUES(event,audit.snapshot_text(entry,CASE WHEN TG_OP='UPDATE' THEN to_jsonb(OLD) END));
  IF TG_OP='DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END;
$$;

-- Limpeza diaria do backend: apaga so as fotos vencidas pelo prazo da tabela de origem (audit.snapshot_keep); as do catalogo de
-- tipos de documento ficam. Registra quantas apagou.
CREATE FUNCTION audit.purge_snapshots()
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE removed integer;
BEGIN
  DELETE FROM audit.event_snapshots s USING audit.events e
  WHERE e.id=s.event_id AND audit.snapshot_keep(e.source_schema,e.source_table) IS NOT NULL
    AND s.created_at < clock_timestamp() - audit.snapshot_keep(e.source_schema,e.source_table);
  GET DIAGNOSTICS removed = ROW_COUNT;
  IF removed > 0 THEN
    INSERT INTO audit.events(event_type,actor_id,source_schema,source_table,record_id,notes)
      VALUES('audit.snapshots_purged','backend','audit','event_snapshots','retention',removed::text||' fotos vencidas');
  END IF;
  RETURN removed;
END;
$$;

-- Fotos nao sao alteradas; so a limpeza de 90 dias as apaga.
CREATE FUNCTION audit.reject_snapshot_update()
RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN
  RAISE EXCEPTION 'Fotos de auditoria nao sao alteradas.' USING ERRCODE='42501';
END;
$$;

-- Resumo do periodo para o audit_inspector: movimentacoes por origem e por pessoa (as dez maiores), contagem por RPC.
CREATE FUNCTION audit.event_breakdown(p_from timestamptz, p_to timestamptz)
RETURNS TABLE(kind text, value text, label text, total bigint)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
  (SELECT 'source',e.source_schema||'.'||e.source_table,NULL::text,count(*) FROM audit.events e
    WHERE e.occurred_at>=p_from AND e.occurred_at<p_to AND audit.event_action(e.event_type)<>'failed' AND (SELECT allowed FROM users.session_access)
    GROUP BY 2 ORDER BY 4 DESC LIMIT 10)
  UNION ALL
  (SELECT 'actor',e.actor_id,coalesce(a.name,'Edict'),count(*) FROM audit.events e
    LEFT JOIN users.users a ON a.id=CASE WHEN e.actor_id ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN e.actor_id::uuid END
    WHERE e.occurred_at>=p_from AND e.occurred_at<p_to AND audit.event_action(e.event_type)<>'failed' AND (SELECT allowed FROM users.session_access)
    GROUP BY 2,3 ORDER BY 4 DESC LIMIT 10);
$$;
