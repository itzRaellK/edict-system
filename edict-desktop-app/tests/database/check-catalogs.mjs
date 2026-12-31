import {checkUsersSchema,people} from './users-sandbox.mjs';

checkUsersSchema(`${people}
SET request.jwt.claim.sub = '10000000-0000-4000-8000-000000000001';
SET ROLE authenticated;
DO $$
DECLARE
  role_id uuid;
  role_name text;
BEGIN
  SELECT id INTO STRICT role_id FROM users.roles_overview WHERE name='Member';
  UPDATE users.roles SET name='Member Renamed' WHERE id=role_id;
  SELECT users.get_my_profile()->'role'->>'name' INTO role_name;
  IF role_name IS DISTINCT FROM 'Member Renamed' OR (users.get_my_profile()->'role'->>'id')::uuid IS DISTINCT FROM role_id THEN
    RAISE EXCEPTION 'role_rename_changed_identity';
  END IF;
  BEGIN
    DELETE FROM users.roles WHERE id=role_id;
    RAISE EXCEPTION 'linked_role_deleted';
  EXCEPTION WHEN foreign_key_violation OR restrict_violation THEN NULL;
  END;
  INSERT INTO users.roles(name,description) VALUES ('Temporary Role','Fixture') RETURNING id INTO role_id;
  IF role_id IS NULL THEN RAISE EXCEPTION 'role_id_not_generated'; END IF;
  UPDATE users.roles SET status='inactive' WHERE id=role_id;
  IF NOT EXISTS (SELECT 1 FROM users.catalog_filter_options WHERE catalog='roles' AND field='status' AND value='inactive' AND label='inactive') THEN
    RAISE EXCEPTION 'catalog_status_is_not_technical';
  END IF;
  DELETE FROM users.roles WHERE id=role_id;
END;
$$;
RESET ROLE;

SET ROLE authenticated;
UPDATE users.my_personal_profile SET gender_id=(SELECT value::uuid FROM users.user_filter_options WHERE field='gender' AND label='Outros');
RESET ROLE;
UPDATE users.gender_types SET name='Other Fixture' WHERE name='Outros';
SET ROLE authenticated;
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM users.my_personal_profile WHERE gender_id IS NOT NULL AND gender_label='Other Fixture') THEN
    RAISE EXCEPTION 'gender_rename_changed_identity';
  END IF;
END;
$$;
RESET ROLE;
`);
