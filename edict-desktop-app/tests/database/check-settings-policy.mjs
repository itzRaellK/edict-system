import {checkUsersSchema,people} from './users-sandbox.mjs';

checkUsersSchema(`${people}
UPDATE users.roles SET status='inactive' WHERE name='Member';
SET request.jwt.claim.sub = '10000000-0000-4000-8000-000000000001';
SET ROLE authenticated;
DO $$
BEGIN
  IF users.get_my_profile() IS NULL OR users.current_actor_id() IS NULL OR NOT EXISTS (SELECT 1 FROM users.user_overview) THEN
    RAISE EXCEPTION 'role_status_changed_session_access';
  END IF;
END;
$$;
SET ROLE edict_backend;
DO $$
BEGIN
  IF users.resolve_sophia_actor('10000000-0000-4000-8000-000000000001')->>'id' IS DISTINCT FROM '20000000-0000-4000-8000-000000000001' THEN
    RAISE EXCEPTION 'backend_actor_mismatch';
  END IF;
END;
$$;
RESET ROLE;
UPDATE users.users SET status='inactive' WHERE id='20000000-0000-4000-8000-000000000001';
SET ROLE authenticated;
DO $$
BEGIN
  IF users.get_my_profile() IS NOT NULL OR users.current_actor_id() IS NOT NULL OR EXISTS (SELECT 1 FROM users.user_overview) THEN
    RAISE EXCEPTION 'inactive_user_session_still_allowed';
  END IF;
END;
$$;
SET ROLE edict_backend;
DO $$
BEGIN
  PERFORM users.resolve_sophia_actor('10000000-0000-4000-8000-000000000001');
  RAISE EXCEPTION 'inactive_backend_actor_still_allowed';
EXCEPTION WHEN insufficient_privilege THEN NULL;
END;
$$;
RESET ROLE;
SET request.jwt.claim.sub = '10000000-0000-4000-8000-000000000099';
SET ROLE authenticated;
DO $$
BEGIN
  IF users.get_my_profile() IS NOT NULL OR users.current_actor_id() IS NOT NULL OR EXISTS (SELECT 1 FROM users.user_overview) THEN
    RAISE EXCEPTION 'unlinked_auth_session_allowed';
  END IF;
END;
$$;
RESET ROLE;
`);
