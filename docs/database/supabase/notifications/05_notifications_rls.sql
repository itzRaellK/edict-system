-- Edict | schema notifications | rls
-- A pessoa le e marca como lidos so os proprios avisos; o backend grava avisos para quem pediu e para o responsavel.
ALTER TABLE notifications.notifications ENABLE ROW LEVEL SECURITY;
CREATE POLICY own_select ON notifications.notifications FOR SELECT TO authenticated USING (user_id=(SELECT users.current_actor_id()));
CREATE POLICY own_update ON notifications.notifications FOR UPDATE TO authenticated
  USING (user_id=(SELECT users.current_actor_id())) WITH CHECK (user_id=(SELECT users.current_actor_id()));
CREATE POLICY backend_insert ON notifications.notifications FOR INSERT TO edict_backend WITH CHECK ((SELECT users.current_actor_id()) IS NOT NULL);
