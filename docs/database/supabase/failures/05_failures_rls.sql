-- Edict | schema failures | rls
-- Escrita das falhas so pelas funcoes do edict_backend; a pessoa logada e ativa so muda o estado de uma issue.
ALTER TABLE failures.issues ENABLE ROW LEVEL SECURITY;
ALTER TABLE failures.occurrences ENABLE ROW LEVEL SECURITY;

CREATE POLICY session_select ON failures.issues FOR SELECT TO authenticated USING ((SELECT users.current_actor_id()) IS NOT NULL);
CREATE POLICY session_update ON failures.issues FOR UPDATE TO authenticated
  USING ((SELECT users.current_actor_id()) IS NOT NULL) WITH CHECK ((SELECT users.current_actor_id()) IS NOT NULL);
