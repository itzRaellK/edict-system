import {checkUsersSchema,people} from './users-sandbox.mjs';

checkUsersSchema(`${people}
SET request.jwt.claim.sub = '10000000-0000-4000-8000-000000000001';
SET ROLE authenticated;
DO $$
DECLARE
  own_id constant uuid := '20000000-0000-4000-8000-000000000001';
  other_id constant uuid := '20000000-0000-4000-8000-000000000002';
  gender_option uuid;
  original_version timestamptz;
  changed integer;
BEGIN
  SELECT value::uuid INTO STRICT gender_option FROM users.user_filter_options WHERE field='gender' AND label='Outros';
  UPDATE users.my_personal_profile SET gender_id=gender_option WHERE id=own_id;
  IF NOT EXISTS (SELECT 1 FROM users.my_personal_profile WHERE gender_id=gender_option AND gender_label='Outros') THEN
    RAISE EXCEPTION 'profile_gender_identity_mismatch';
  END IF;
  UPDATE users.my_personal_profile SET gender_id=NULL WHERE id=other_id;
  IF FOUND THEN RAISE EXCEPTION 'personal_profile_owner_scope_changed'; END IF;
  BEGIN
    UPDATE users.my_personal_profile SET corporate_email='changed@example.invalid' WHERE id=own_id;
    RAISE EXCEPTION 'personal_profile_changed_corporate_email';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;

  BEGIN
    UPDATE users.users SET cpf='123' WHERE id=other_id;
    RAISE EXCEPTION 'partial_cpf_accepted';
  EXCEPTION WHEN check_violation THEN NULL;
  END;
  UPDATE users.users SET cpf='12345678909' WHERE id=other_id;
  IF NOT EXISTS (SELECT 1 FROM users.user_overview WHERE id=other_id AND cpf='12345678909') THEN
    RAISE EXCEPTION 'valid_cpf_not_returned';
  END IF;
  UPDATE users.users SET cpf=NULL WHERE id=other_id;

  SELECT updated_at INTO STRICT original_version FROM users.users WHERE id=other_id;
  UPDATE users.users SET name='Edited Fixture' WHERE id=other_id AND updated_at=original_version;
  IF NOT FOUND THEN RAISE EXCEPTION 'versioned_write_failed'; END IF;
  UPDATE users.users SET name='Stale Fixture' WHERE id=other_id AND updated_at=original_version;
  GET DIAGNOSTICS changed=ROW_COUNT;
  IF changed<>0 THEN RAISE EXCEPTION 'stale_write_accepted'; END IF;

  UPDATE users.users SET sector_id=(SELECT id FROM users.sectors_overview WHERE name='Service') WHERE id=own_id;
  IF EXISTS (SELECT 1 FROM users.user_edit_details WHERE id=own_id AND (fields->>'is_sector_leader')::boolean)
    OR NOT EXISTS (SELECT 1 FROM users.user_edit_details WHERE id=own_id AND (fields->>'is_unit_manager')::boolean) THEN
    RAISE EXCEPTION 'sector_move_flags_mismatch';
  END IF;
  UPDATE users.users SET unit_id=(SELECT id FROM users.units_overview WHERE name='Unit B') WHERE id=own_id;
  IF EXISTS (SELECT 1 FROM users.user_edit_details WHERE id=own_id AND (fields->>'is_unit_manager')::boolean) THEN
    RAISE EXCEPTION 'unit_move_kept_manager_flag';
  END IF;
  UPDATE users.users SET status='inactive' WHERE id=own_id;
END;
$$;
RESET ROLE;
DO $$
DECLARE own_id constant text := '20000000-0000-4000-8000-000000000001';
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM audit.events e JOIN audit.event_snapshots s ON s.event_id=e.id
    WHERE e.source_schema='users' AND e.source_table='users' AND e.record_id=own_id
      AND e.event_type='inactivated' AND e.actor_id=own_id
      AND s.content LIKE '%inactivated_at:%' AND s.content LIKE '%inactivated_by:%'
  ) THEN RAISE EXCEPTION 'self_inactivation_audit_missing'; END IF;
END;
$$;
SET request.jwt.claim.sub = '10000000-0000-4000-8000-000000000002';
SET ROLE authenticated;
UPDATE users.users SET status='active' WHERE id='20000000-0000-4000-8000-000000000001';
RESET ROLE;
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM users.users WHERE id='20000000-0000-4000-8000-000000000001' AND (status<>'active' OR inactivated_at IS NOT NULL OR inactivated_by IS NOT NULL)) THEN
    RAISE EXCEPTION 'reactivation_metadata_mismatch';
  END IF;
END;
$$;
SET ROLE authenticated;
DELETE FROM users.users WHERE id='20000000-0000-4000-8000-000000000002';
RESET ROLE;
DO $$
DECLARE deleted_actor constant text := '20000000-0000-4000-8000-000000000002';
BEGIN
  IF EXISTS (SELECT FROM users.users WHERE id=deleted_actor::uuid) OR NOT EXISTS (
    SELECT FROM audit.events WHERE source_schema='users' AND source_table='users' AND event_type='deleted'
      AND record_id=deleted_actor AND actor_id=deleted_actor
  ) THEN RAISE EXCEPTION 'self_delete_audit_missing'; END IF;
END;
$$;
`);
