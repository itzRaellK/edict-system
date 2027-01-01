-- Edict | schema users | rls
-- Clean installation only. The grants determine the columns available for direct access.
ALTER TABLE users.units ENABLE ROW LEVEL SECURITY;
ALTER TABLE users.sectors ENABLE ROW LEVEL SECURITY;
ALTER TABLE users.roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE users.contract_types ENABLE ROW LEVEL SECURITY;
ALTER TABLE users.job_positions ENABLE ROW LEVEL SECURITY;
ALTER TABLE users.gender_types ENABLE ROW LEVEL SECURITY;
ALTER TABLE users.users ENABLE ROW LEVEL SECURITY;
ALTER TABLE users.salaries ENABLE ROW LEVEL SECURITY;
ALTER TABLE users.bank_accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE users.pix ENABLE ROW LEVEL SECURITY;

-- The restricted backend role must exist before installation.
CREATE POLICY edict_backend_read ON users.users FOR SELECT TO edict_backend USING (true);
CREATE POLICY edict_backend_read ON users.roles FOR SELECT TO edict_backend USING (true);

-- Direct writes require an active actor.
CREATE POLICY session_select ON users.users FOR SELECT TO authenticated USING ((SELECT users.current_actor_id()) IS NOT NULL);
CREATE POLICY session_insert ON users.users FOR INSERT TO authenticated WITH CHECK ((SELECT users.current_actor_id()) IS NOT NULL);
CREATE POLICY session_update ON users.users FOR UPDATE TO authenticated USING ((SELECT users.current_actor_id()) IS NOT NULL) WITH CHECK ((SELECT users.current_actor_id()) IS NOT NULL);
CREATE POLICY session_delete ON users.users FOR DELETE TO authenticated USING ((SELECT users.current_actor_id()) IS NOT NULL);
CREATE POLICY session_select ON users.sectors FOR SELECT TO authenticated USING ((SELECT users.current_actor_id()) IS NOT NULL);
CREATE POLICY session_insert ON users.sectors FOR INSERT TO authenticated WITH CHECK ((SELECT users.current_actor_id()) IS NOT NULL);
CREATE POLICY session_update ON users.sectors FOR UPDATE TO authenticated USING ((SELECT users.current_actor_id()) IS NOT NULL) WITH CHECK ((SELECT users.current_actor_id()) IS NOT NULL);
CREATE POLICY session_delete ON users.sectors FOR DELETE TO authenticated USING ((SELECT users.current_actor_id()) IS NOT NULL);
CREATE POLICY session_select ON users.units FOR SELECT TO authenticated USING ((SELECT users.current_actor_id()) IS NOT NULL);
CREATE POLICY session_insert ON users.units FOR INSERT TO authenticated WITH CHECK ((SELECT users.current_actor_id()) IS NOT NULL);
CREATE POLICY session_update ON users.units FOR UPDATE TO authenticated USING ((SELECT users.current_actor_id()) IS NOT NULL) WITH CHECK ((SELECT users.current_actor_id()) IS NOT NULL);
CREATE POLICY session_delete ON users.units FOR DELETE TO authenticated USING ((SELECT users.current_actor_id()) IS NOT NULL);
CREATE POLICY session_select ON users.job_positions FOR SELECT TO authenticated USING ((SELECT users.current_actor_id()) IS NOT NULL);
CREATE POLICY session_insert ON users.job_positions FOR INSERT TO authenticated WITH CHECK ((SELECT users.current_actor_id()) IS NOT NULL);
CREATE POLICY session_update ON users.job_positions FOR UPDATE TO authenticated USING ((SELECT users.current_actor_id()) IS NOT NULL) WITH CHECK ((SELECT users.current_actor_id()) IS NOT NULL);
CREATE POLICY session_delete ON users.job_positions FOR DELETE TO authenticated USING ((SELECT users.current_actor_id()) IS NOT NULL);
CREATE POLICY session_select ON users.contract_types FOR SELECT TO authenticated USING ((SELECT users.current_actor_id()) IS NOT NULL);
CREATE POLICY session_insert ON users.contract_types FOR INSERT TO authenticated WITH CHECK ((SELECT users.current_actor_id()) IS NOT NULL);
CREATE POLICY session_update ON users.contract_types FOR UPDATE TO authenticated USING ((SELECT users.current_actor_id()) IS NOT NULL) WITH CHECK ((SELECT users.current_actor_id()) IS NOT NULL);
CREATE POLICY session_delete ON users.contract_types FOR DELETE TO authenticated USING ((SELECT users.current_actor_id()) IS NOT NULL);
CREATE POLICY session_select ON users.roles FOR SELECT TO authenticated USING ((SELECT users.current_actor_id()) IS NOT NULL);
CREATE POLICY session_insert ON users.roles FOR INSERT TO authenticated WITH CHECK ((SELECT users.current_actor_id()) IS NOT NULL);
CREATE POLICY session_update ON users.roles FOR UPDATE TO authenticated USING ((SELECT users.current_actor_id()) IS NOT NULL) WITH CHECK ((SELECT users.current_actor_id()) IS NOT NULL);
CREATE POLICY session_delete ON users.roles FOR DELETE TO authenticated USING ((SELECT users.current_actor_id()) IS NOT NULL);

-- BEGIN SESSION PERMISSIONS
ALTER TABLE users.permissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE users.role_permissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE users.settings_access_guard ENABLE ROW LEVEL SECURITY;

CREATE POLICY edict_backend_read ON users.permissions FOR SELECT TO edict_backend USING (true);
CREATE POLICY edict_backend_insert ON users.permissions FOR INSERT TO edict_backend WITH CHECK (true);
CREATE POLICY edict_backend_update ON users.permissions FOR UPDATE TO edict_backend USING (true) WITH CHECK (true);
-- END SESSION PERMISSIONS
