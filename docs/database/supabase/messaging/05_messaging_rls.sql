-- Edict | schema messaging | RLS do papel técnico, na sessão do colaborador
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'queues', 'ticket_stages', 'inbox_views', 'inbox_view_queues', 'channels', 'contacts', 'channel_contacts', 'conversations', 'tickets', 'ticket_progress', 'messages'
  ] LOOP
    EXECUTE format('ALTER TABLE messaging.%I ENABLE ROW LEVEL SECURITY',t);
    EXECUTE format('CREATE POLICY session_select ON messaging.%I FOR SELECT TO edict_backend
      USING ((SELECT users.current_actor_id()) IS NOT NULL)',t);
  END LOOP;

  FOREACH t IN ARRAY ARRAY['channels','contacts','channel_contacts','conversations','tickets','ticket_progress','messages'] LOOP
    EXECUTE format('CREATE POLICY session_insert ON messaging.%I FOR INSERT TO edict_backend
      WITH CHECK ((SELECT users.current_actor_id()) IS NOT NULL)',t);
  END LOOP;
END;
$$;

CREATE POLICY session_update ON messaging.conversations FOR UPDATE TO edict_backend
  USING ((SELECT users.current_actor_id()) IS NOT NULL) WITH CHECK ((SELECT users.current_actor_id()) IS NOT NULL);

-- Troca do vinculo do contato (dono do numero) por escrita direta na sessao.
CREATE POLICY session_update ON messaging.contacts FOR UPDATE TO edict_backend
  USING ((SELECT users.current_actor_id()) IS NOT NULL) WITH CHECK ((SELECT users.current_actor_id()) IS NOT NULL);
