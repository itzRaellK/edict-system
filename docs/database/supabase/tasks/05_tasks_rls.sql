-- Edict | schema tasks | rls
-- Leituras pela view protegida; escritas diretas por usuario logado e ativo.
ALTER TABLE tasks.task_types ENABLE ROW LEVEL SECURITY;
ALTER TABLE tasks.tasks ENABLE ROW LEVEL SECURITY;
ALTER TABLE tasks.task_followers ENABLE ROW LEVEL SECURITY;

CREATE POLICY session_select ON tasks.tasks FOR SELECT TO authenticated USING ((SELECT users.current_actor_id()) IS NOT NULL);
CREATE POLICY session_insert ON tasks.tasks FOR INSERT TO authenticated WITH CHECK ((SELECT users.current_actor_id()) IS NOT NULL);
CREATE POLICY session_update ON tasks.tasks FOR UPDATE TO authenticated USING ((SELECT users.current_actor_id()) IS NOT NULL) WITH CHECK ((SELECT users.current_actor_id()) IS NOT NULL);
CREATE POLICY session_delete ON tasks.tasks FOR DELETE TO authenticated USING ((SELECT users.current_actor_id()) IS NOT NULL);
CREATE POLICY session_select ON tasks.task_followers FOR SELECT TO authenticated USING ((SELECT users.current_actor_id()) IS NOT NULL);
CREATE POLICY session_insert ON tasks.task_followers FOR INSERT TO authenticated WITH CHECK ((SELECT users.current_actor_id()) IS NOT NULL);
CREATE POLICY session_update ON tasks.task_followers FOR UPDATE TO authenticated USING ((SELECT users.current_actor_id()) IS NOT NULL) WITH CHECK ((SELECT users.current_actor_id()) IS NOT NULL);

-- O backend, na sessao da pessoa, le a tarefa e grava a peca que ela colocou na fila.
CREATE POLICY backend_select ON tasks.tasks FOR SELECT TO edict_backend USING ((SELECT users.current_actor_id()) IS NOT NULL);
CREATE POLICY backend_update ON tasks.tasks FOR UPDATE TO edict_backend USING ((SELECT users.current_actor_id()) IS NOT NULL) WITH CHECK ((SELECT users.current_actor_id()) IS NOT NULL);
CREATE POLICY backend_select ON tasks.task_types FOR SELECT TO edict_backend USING ((SELECT users.current_actor_id()) IS NOT NULL);
