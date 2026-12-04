-- A linha representa o contexto da execução do fluxo.
CREATE SCHEMA workflows;

CREATE TABLE workflows.contexts (
  id uuid PRIMARY KEY,
  owner_id uuid NOT NULL REFERENCES users.users(id) ON DELETE RESTRICT,
  contributions jsonb NOT NULL DEFAULT '[]' CHECK(jsonb_typeof(contributions)='array'),
  status text NOT NULL DEFAULT 'active' CHECK(status IN ('active','inactive')),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  created_by uuid REFERENCES users.users(id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_by uuid REFERENCES users.users(id) ON DELETE SET NULL,
  inactivated_at timestamptz,
  inactivated_by uuid REFERENCES users.users(id) ON DELETE SET NULL,
  CHECK((status='active' AND inactivated_at IS NULL AND inactivated_by IS NULL) OR (status='inactive' AND inactivated_at IS NOT NULL))
);
