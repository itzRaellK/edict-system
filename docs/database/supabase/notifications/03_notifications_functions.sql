-- Edict | schema notifications | functions
-- Sem RPC de CRUD: marcar como lido e escrita direta em read_at; RPC so para a contagem (decisao do usuario).

-- Avisos nao lidos de quem esta na sessao.
CREATE FUNCTION notifications.unread_count()
RETURNS integer LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
  SELECT count(*)::int FROM notifications.notifications n
  WHERE n.status='active' AND n.read_at IS NULL AND n.user_id=(SELECT users.current_actor_id());
$$;
